import { NextResponse } from 'next/server';
import { getDb, queryOne, runInTransaction } from '@/lib/db';
import {
  checkRateLimit,
  getClientIp,
  parseJsonBody,
  rateLimitResponse,
  setUserSessionCookie,
  verifySameOrigin,
} from '@/lib/security';

export async function POST(request: Request) {
  try {
    if (!verifySameOrigin(request)) {
      return NextResponse.json({ error: 'Forbidden: Cross-site request blocked' }, { status: 403 });
    }

    const ip = getClientIp(request);
    const ipRl = await checkRateLimit('sync_claim_ip', ip, 5, 5 * 60 * 1000);
    if (!ipRl.allowed) {
      return rateLimitResponse(
        'Too many sync attempts. Please wait before trying again.',
        ipRl.retryAfterSec
      );
    }

    const globalRl = await checkRateLimit('sync_claim_global', 'global', 20, 5 * 60 * 1000);
    if (!globalRl.allowed) {
      return rateLimitResponse(
        'Too many sync attempts across the server. Please wait before trying again.',
        globalRl.retryAfterSec
      );
    }

    const parsed = await parseJsonBody<{ code?: unknown }>(request);
    if (!parsed.ok) return parsed.response;

    const rawCode = typeof parsed.data.code === 'string' ? parsed.data.code.trim() : '';
    if (!/^\d{6}$/.test(rawCode)) {
      return NextResponse.json({ error: 'Valid 6-digit code required' }, { status: 400 });
    }

    const db = await getDb();

    const txResult = await runInTransaction(db, async tx => {
      const now = Date.now();
      const syncRecord = await queryOne<{
        code: string;
        user_id: string;
        expires_at: number;
        used: number;
        attempts: number;
      }>(tx, 'SELECT * FROM sync_codes WHERE code = ?', [rawCode]);

      if (!syncRecord) {
        return { errorResponse: NextResponse.json({ error: 'Code not found or invalid' }, { status: 404 }) };
      }

      if (Number(syncRecord.attempts) >= 5) {
        await tx.execute({ sql: 'DELETE FROM sync_codes WHERE code = ?', args: [rawCode] });
        return {
          errorResponse: NextResponse.json(
            { error: 'Too many failed attempts. Code destroyed.' },
            { status: 429 }
          ),
        };
      }

      if (now > Number(syncRecord.expires_at)) {
        await tx.execute({ sql: 'DELETE FROM sync_codes WHERE code = ?', args: [rawCode] });
        return {
          errorResponse: NextResponse.json(
            { error: 'Code has expired. Please generate a new one.' },
            { status: 410 }
          ),
        };
      }

      if (syncRecord.used) {
        await tx.execute({
          sql: 'UPDATE sync_codes SET attempts = attempts + 1 WHERE code = ?',
          args: [rawCode],
        });
        return {
          errorResponse: NextResponse.json({ error: 'Code has already been claimed.' }, { status: 409 }),
        };
      }

      const claimUpdate = await tx.execute({
        sql: 'UPDATE sync_codes SET used = 1 WHERE code = ? AND used = 0 AND expires_at > ?',
        args: [rawCode, now],
      });

      if (claimUpdate.rowsAffected !== 1) {
        return {
          errorResponse: NextResponse.json({ error: 'Code has already been claimed.' }, { status: 409 }),
        };
      }

      const targetUser = await queryOne<Record<string, unknown> & { token: string }>(
        tx,
        `
          SELECT u.id, u.token, u.display_name, u.club_id, u.balance, u.created_at,
                 c.name as club_name, c.badge as club_badge, c.color as club_color
          FROM users u
          LEFT JOIN clubs c ON u.club_id = c.id
          WHERE u.id = ?
        `,
        [syncRecord.user_id]
      );

      if (!targetUser) {
        return {
          errorResponse: NextResponse.json({ error: 'Linked account no longer exists' }, { status: 404 }),
        };
      }

      const { token: userToken, ...safeUser } = targetUser;
      return { user: safeUser, userToken };
    });

    if ('errorResponse' in txResult && txResult.errorResponse) {
      return txResult.errorResponse;
    }

    const response = NextResponse.json({
      message: 'Account linked successfully!',
      user: txResult.user,
    });
    setUserSessionCookie(response, txResult.userToken, request);
    return response;
  } catch (error) {
    console.error('Claim sync code error:', error);
    return NextResponse.json({ error: 'Failed to claim sync code' }, { status: 500 });
  }
}
