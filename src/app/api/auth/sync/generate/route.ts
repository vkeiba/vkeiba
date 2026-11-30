import { NextResponse } from 'next/server';
import { getDb, queryOne, runInTransaction } from '@/lib/db';
import crypto from 'node:crypto';
import {
  checkRateLimit,
  getUserTokenFromRequest,
  rateLimitResponse,
  verifySameOrigin,
} from '@/lib/security';

export async function POST(request: Request) {
  try {
    if (!verifySameOrigin(request)) {
      return NextResponse.json({ error: 'Forbidden: Cross-site request blocked' }, { status: 403 });
    }

    const db = await getDb();
    const { token } = getUserTokenFromRequest(request);

    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = await queryOne<{ id: string }>(db, 'SELECT id FROM users WHERE token = ?', [token]);
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const rl = await checkRateLimit('sync_generate', user.id, 5, 60 * 1000);
    if (!rl.allowed) {
      return rateLimitResponse('Too many sync code requests. Please wait a moment.', rl.retryAfterSec);
    }

    const expiresAt = Date.now() + 5 * 60 * 1000;

    const code = await runInTransaction(db, async tx => {
      await tx.execute({
        sql: 'DELETE FROM sync_codes WHERE expires_at <= ? OR user_id = ?',
        args: [Date.now(), user.id],
      });

      for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = crypto.randomInt(100000, 1000000).toString();
        const existing = await queryOne(tx, 'SELECT code FROM sync_codes WHERE code = ?', [candidate]);
        if (!existing) {
          await tx.execute({
            sql: `
              INSERT INTO sync_codes (code, user_id, expires_at, used, attempts)
              VALUES (?, ?, ?, 0, 0)
            `,
            args: [candidate, user.id, expiresAt],
          });
          return candidate;
        }
      }
      throw new Error('Could not allocate unique sync code');
    });

    return NextResponse.json({
      code,
      expires_at: expiresAt,
      ttl_seconds: 300,
    });
  } catch (error) {
    console.error('Generate sync code error:', error);
    return NextResponse.json({ error: 'Failed to generate sync code' }, { status: 500 });
  }
}
