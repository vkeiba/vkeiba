import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export async function POST(request: Request) {
  try {
    const db = getDb();
    const { code } = await request.json();

    if (!code || typeof code !== 'string' || code.trim().length !== 6) {
      return NextResponse.json({ error: 'Valid 6-digit code required' }, { status: 400 });
    }

    const cleanCode = code.trim();
    const syncRecord = db.prepare('SELECT * FROM sync_codes WHERE code = ?').get(cleanCode) as {
      code: string;
      user_id: string;
      expires_at: number;
      used: number;
      attempts: number;
    } | undefined;

    if (!syncRecord) {
      return NextResponse.json({ error: 'Code not found or invalid' }, { status: 404 });
    }

    // Check brute force attempts
    if (syncRecord.attempts >= 5) {
      db.prepare('DELETE FROM sync_codes WHERE code = ?').run(cleanCode);
      return NextResponse.json({ error: 'Too many failed attempts. Code destroyed.' }, { status: 429 });
    }

    // Check expiration
    if (Date.now() > syncRecord.expires_at) {
      db.prepare('DELETE FROM sync_codes WHERE code = ?').run(cleanCode);
      return NextResponse.json({ error: 'Code has expired. Please generate a new one.' }, { status: 410 });
    }

    // Check if already used
    if (syncRecord.used) {
      return NextResponse.json({ error: 'Code has already been claimed.' }, { status: 409 });
    }

    // Fetch the target user profile
    const targetUser = db.prepare(`
      SELECT u.id, u.token, u.display_name, u.club_id, u.balance, u.created_at,
             c.name as club_name, c.badge as club_badge, c.color as club_color
      FROM users u
      LEFT JOIN clubs c ON u.club_id = c.id
      WHERE u.id = ?
    `).get(syncRecord.user_id) as Record<string, unknown> | undefined;

    if (!targetUser) {
      return NextResponse.json({ error: 'Linked account no longer exists' }, { status: 404 });
    }

    // Mark as used
    db.prepare('UPDATE sync_codes SET used = 1 WHERE code = ?').run(cleanCode);

    return NextResponse.json({
      message: 'Account linked successfully!',
      user: targetUser,
      token: targetUser.token,
    });
  } catch (error) {
    console.error('Claim sync code error:', error);
    return NextResponse.json({ error: 'Failed to claim sync code' }, { status: 500 });
  }
}
