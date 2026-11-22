import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import crypto from 'node:crypto';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const db = getDb();

    const raw = db.prepare(`
      SELECT 
        m.id,
        m.user_id,
        m.message,
        m.is_system,
        m.created_at,
        u.display_name,
        c.name as club_name,
        c.badge as club_badge,
        c.color as club_color
      FROM chat_messages m
      LEFT JOIN users u ON m.user_id = u.id
      LEFT JOIN clubs c ON u.club_id = c.id
      ORDER BY m.created_at DESC
      LIMIT 60
    `).all() as unknown as Record<string, unknown>[];

    // Reverse so messages appear in chronological order
    const messages = raw.reverse().map(r => ({
      ...r,
      is_system: Boolean(r.is_system),
    }));

    return NextResponse.json({ messages });
  } catch (error) {
    console.error('Fetch chat error:', error);
    return NextResponse.json({ error: 'Failed to fetch chat messages' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const db = getDb();
    const token = request.headers.get('x-user-token');

    if (!token) {
      return NextResponse.json({ error: 'Unauthorized: missing token' }, { status: 401 });
    }

    const user = db.prepare('SELECT id, display_name FROM users WHERE token = ?').get(token) as {
      id: string;
      display_name: string;
    } | undefined;

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const { message } = await request.json();
    if (!message || typeof message !== 'string' || !message.trim()) {
      return NextResponse.json({ error: 'Message cannot be empty' }, { status: 400 });
    }

    const cleanMessage = message.trim().slice(0, 280);
    const msgId = `msg_${Date.now()}_${crypto.randomInt(1000, 9999)}`;

    db.prepare(`
      INSERT INTO chat_messages (id, user_id, message, is_system)
      VALUES (?, ?, ?, 0)
    `).run(msgId, user.id, cleanMessage);

    const created = db.prepare(`
      SELECT 
        m.id,
        m.user_id,
        m.message,
        m.is_system,
        m.created_at,
        u.display_name,
        c.name as club_name,
        c.badge as club_badge,
        c.color as club_color
      FROM chat_messages m
      LEFT JOIN users u ON m.user_id = u.id
      LEFT JOIN clubs c ON u.club_id = c.id
      WHERE m.id = ?
    `).get(msgId) as unknown as Record<string, unknown>;

    return NextResponse.json({
      message: {
        ...created,
        is_system: Boolean(created?.is_system),
      },
    });
  } catch (error) {
    console.error('Post chat error:', error);
    return NextResponse.json({ error: 'Failed to send message' }, { status: 500 });
  }
}
