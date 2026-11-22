import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import crypto from 'node:crypto';

export async function GET(request: Request) {
  try {
    const db = getDb();
    const token = request.headers.get('x-user-token');

    if (!token) {
      return NextResponse.json({ error: 'Token missing' }, { status: 401 });
    }

    const user = db.prepare(`
      SELECT u.id, u.token, u.display_name, u.club_id, u.balance, u.created_at,
             c.name as club_name, c.badge as club_badge, c.color as club_color
      FROM users u
      LEFT JOIN clubs c ON u.club_id = c.id
      WHERE u.token = ?
    `).get(token);

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const clubs = db.prepare('SELECT * FROM clubs ORDER BY name ASC').all();

    return NextResponse.json({ user, clubs });
  } catch (error) {
    console.error('Session error:', error);
    return NextResponse.json({ error: 'Failed to retrieve session' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const db = getDb();
    const body = await request.json().catch(() => ({}));
    const { token, display_name, club_id } = body;

    // If existing token provided, update profile
    if (token) {
      const existing = db.prepare('SELECT * FROM users WHERE token = ?').get(token) as { id: string } | undefined;
      if (existing) {
        if (display_name || club_id) {
          db.prepare(`
            UPDATE users 
            SET display_name = COALESCE(?, display_name),
                club_id = COALESCE(?, club_id)
            WHERE token = ?
          `).run(display_name || null, club_id || null, token);
        }

        const updated = db.prepare(`
          SELECT u.id, u.token, u.display_name, u.club_id, u.balance, u.created_at,
                 c.name as club_name, c.badge as club_badge, c.color as club_color
          FROM users u
          LEFT JOIN clubs c ON u.club_id = c.id
          WHERE u.token = ?
        `).get(token);

        return NextResponse.json({ user: updated });
      }
    }

    // Otherwise, create a new anonymous user
    const firstClub = db.prepare('SELECT id FROM clubs LIMIT 1').get() as { id: string } | undefined;
    const fallbackClubId = firstClub ? firstClub.id : 'club_spica';

    const newId = crypto.randomUUID();
    const newToken = crypto.randomBytes(24).toString('hex');
    const randomSuffix = Math.floor(100 + Math.random() * 900);
    const initialName = display_name || `Neigha-${randomSuffix}`;
    const initialClub = club_id || fallbackClubId;

    db.prepare(`
      INSERT INTO users (id, token, display_name, club_id, balance)
      VALUES (?, ?, ?, ?, 1000.0)
    `).run(newId, newToken, initialName, initialClub);

    const newUser = db.prepare(`
      SELECT u.id, u.token, u.display_name, u.club_id, u.balance, u.created_at,
             c.name as club_name, c.badge as club_badge, c.color as club_color
      FROM users u
      LEFT JOIN clubs c ON u.club_id = c.id
      WHERE u.id = ?
    `).get(newId);

    const clubs = db.prepare('SELECT * FROM clubs ORDER BY name ASC').all();

    return NextResponse.json({ user: newUser, clubs });
  } catch (error) {
    console.error('Session create/update error:', error);
    return NextResponse.json({ error: 'Failed to create session' }, { status: 500 });
  }
}
