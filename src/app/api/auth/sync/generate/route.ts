import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import crypto from 'node:crypto';

export async function POST(request: Request) {
  try {
    const db = getDb();
    const token = request.headers.get('x-user-token');

    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = db.prepare('SELECT id FROM users WHERE token = ?').get(token) as { id: string } | undefined;
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Invalidate any existing unused codes for this user
    db.prepare('DELETE FROM sync_codes WHERE user_id = ?').run(user.id);

    // Generate a secure 6-digit code
    const code = crypto.randomInt(100000, 999999).toString();
    const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes TTL

    db.prepare(`
      INSERT INTO sync_codes (code, user_id, expires_at, used, attempts)
      VALUES (?, ?, ?, 0, 0)
    `).run(code, user.id, expiresAt);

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
