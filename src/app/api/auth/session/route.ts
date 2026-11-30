import { NextResponse } from 'next/server';
import { executeSql, getDb, queryAll, queryOne } from '@/lib/db';
import crypto from 'node:crypto';
import {
  checkRateLimit,
  getClientIp,
  getUserTokenFromRequest,
  parseJsonBody,
  rateLimitResponse,
  sanitizeText,
  setUserSessionCookie,
  USER_COOKIE_NAME,
  verifySameOrigin,
} from '@/lib/security';

const USER_SELECT_SQL = `
  SELECT u.id, u.display_name, u.club_id, u.balance, u.created_at,
         c.name as club_name, c.badge as club_badge, c.color as club_color
  FROM users u
  LEFT JOIN clubs c ON u.club_id = c.id
`;

export async function GET(request: Request) {
  try {
    const db = await getDb();
    const { token, source } = getUserTokenFromRequest(request);

    if (!token) {
      return NextResponse.json({ error: 'Token missing' }, { status: 401 });
    }

    const user = await queryOne(db, `${USER_SELECT_SQL} WHERE u.token = ?`, [token]);

    if (!user) {
      const res = NextResponse.json({ error: 'User not found' }, { status: 404 });
      if (source === 'cookie') {
        res.cookies.delete(USER_COOKIE_NAME);
      }
      return res;
    }

    const clubs = await queryAll(db, 'SELECT * FROM clubs ORDER BY name ASC');
    const response = NextResponse.json({ user, clubs });
    if (source === 'header') {
      setUserSessionCookie(response, token, request);
    }
    return response;
  } catch (error) {
    console.error('Session error:', error);
    return NextResponse.json({ error: 'Failed to retrieve session' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    if (!verifySameOrigin(request)) {
      return NextResponse.json({ error: 'Forbidden: Cross-site request blocked' }, { status: 403 });
    }

    const db = await getDb();
    const parsed = await parseJsonBody<{
      token?: unknown;
      display_name?: unknown;
      club_id?: unknown;
    }>(request);
    if (!parsed.ok) return parsed.response;

    const bodyToken =
      typeof parsed.data.token === 'string' && parsed.data.token.trim()
        ? parsed.data.token.trim()
        : null;
    const { token: requestToken } = getUserTokenFromRequest(request);
    const activeToken = requestToken || bodyToken;

    let cleanName: string | undefined;
    if (parsed.data.display_name !== undefined) {
      const sanitized = sanitizeText(parsed.data.display_name, 20);
      if (!sanitized) {
        return NextResponse.json({ error: 'Display name must be 1-20 characters' }, { status: 400 });
      }
      cleanName = sanitized;
    }

    let validClubId: string | undefined;
    if (parsed.data.club_id !== undefined && parsed.data.club_id !== '') {
      if (typeof parsed.data.club_id !== 'string') {
        return NextResponse.json({ error: 'Invalid club_id' }, { status: 400 });
      }
      const club = await queryOne<{ id: string }>(
        db,
        'SELECT id FROM clubs WHERE id = ?',
        [parsed.data.club_id.trim()]
      );
      if (!club) {
        return NextResponse.json({ error: 'Selected club does not exist' }, { status: 400 });
      }
      validClubId = club.id;
    }

    if (activeToken) {
      const existing = await queryOne<{ id: string }>(
        db,
        'SELECT id FROM users WHERE token = ?',
        [activeToken]
      );
      if (existing) {
        if (cleanName !== undefined || validClubId !== undefined) {
          await executeSql(
            db,
            `
              UPDATE users
              SET display_name = COALESCE(?, display_name),
                  club_id = COALESCE(?, club_id)
              WHERE token = ?
            `,
            [cleanName ?? null, validClubId ?? null, activeToken]
          );
        }

        const updated = await queryOne(db, `${USER_SELECT_SQL} WHERE u.token = ?`, [activeToken]);
        const response = NextResponse.json({ user: updated });
        setUserSessionCookie(response, activeToken, request);
        return response;
      }
    }

    // Rate-limit new anonymous account creation to prevent club leaderboard flooding
    const ip = getClientIp(request);
    const rl = await checkRateLimit('session_create', ip, 10, 60 * 60 * 1000);
    if (!rl.allowed) {
      return rateLimitResponse(
        'Too many new profiles created from this address. Please try again later.',
        rl.retryAfterSec
      );
    }

    const firstClub = await queryOne<{ id: string }>(db, 'SELECT id FROM clubs LIMIT 1');
    const fallbackClubId = firstClub ? firstClub.id : 'club_spica';

    const newId = crypto.randomUUID();
    const newToken = crypto.randomBytes(24).toString('hex');
    const randomSuffix = crypto.randomInt(100, 1000);
    const initialName = cleanName || `Neigha-${randomSuffix}`;
    const initialClub = validClubId || fallbackClubId;

    await executeSql(
      db,
      `
        INSERT INTO users (id, token, display_name, club_id, balance)
        VALUES (?, ?, ?, ?, 1000.0)
      `,
      [newId, newToken, initialName, initialClub]
    );

    const [newUser, clubs] = await Promise.all([
      queryOne(db, `${USER_SELECT_SQL} WHERE u.id = ?`, [newId]),
      queryAll(db, 'SELECT * FROM clubs ORDER BY name ASC'),
    ]);

    const response = NextResponse.json({ user: newUser, clubs });
    setUserSessionCookie(response, newToken, request);
    return response;
  } catch (error) {
    console.error('Session create/update error:', error);
    return NextResponse.json({ error: 'Failed to create session' }, { status: 500 });
  }
}
