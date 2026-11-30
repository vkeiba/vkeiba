import { NextResponse } from 'next/server';
import { executeSql, getDb, queryAll, queryOne } from '@/lib/db';
import crypto from 'node:crypto';
import {
  checkRateLimit,
  getUserTokenFromRequest,
  parseJsonBody,
  rateLimitResponse,
  sanitizeText,
  verifySameOrigin,
} from '@/lib/security';

export const dynamic = 'force-dynamic';

interface RawChatRow {
  id: string;
  user_id: string | null;
  message: string;
  is_system: number;
  created_at: string;
}

function toAnonymousChatMessage(row: RawChatRow, viewerId: string | null) {
  const isSystem = Boolean(row.is_system);
  return {
    id: row.id,
    ...(isSystem ? {} : { display_name: 'Neigha' }),
    message: row.message,
    is_system: isSystem,
    is_mine: !isSystem && Boolean(viewerId && row.user_id === viewerId),
    created_at: row.created_at,
  };
}

export async function GET(request: Request) {
  try {
    const db = await getDb();
    const { token } = getUserTokenFromRequest(request);

    let viewerId: string | null = null;
    if (token) {
      const viewer = await queryOne<{ id: string }>(db, 'SELECT id FROM users WHERE token = ?', [token]);
      viewerId = viewer?.id ?? null;
    }

    const raw = await queryAll<RawChatRow>(
      db,
      `
        SELECT id, user_id, message, is_system, created_at
        FROM chat_messages
        ORDER BY created_at DESC, rowid DESC
        LIMIT 60
      `
    );

    const messages = raw.reverse().map(row => toAnonymousChatMessage(row, viewerId));

    return NextResponse.json({ messages });
  } catch (error) {
    console.error('Fetch chat error:', error);
    return NextResponse.json({ error: 'Failed to fetch chat messages' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    if (!verifySameOrigin(request)) {
      return NextResponse.json({ error: 'Forbidden: Cross-site request blocked' }, { status: 403 });
    }

    const db = await getDb();
    const { token } = getUserTokenFromRequest(request);

    if (!token) {
      return NextResponse.json({ error: 'Unauthorized: missing token' }, { status: 401 });
    }

    const user = await queryOne<{ id: string }>(
      db,
      'SELECT id FROM users WHERE token = ?',
      [token]
    );

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const rl = await checkRateLimit('chat_post', user.id, 15, 30 * 1000);
    if (!rl.allowed) {
      return rateLimitResponse('You are sending messages too quickly. Please wait.', rl.retryAfterSec);
    }

    const parsed = await parseJsonBody<{ message?: unknown }>(request);
    if (!parsed.ok) return parsed.response;

    const cleanMessage = sanitizeText(parsed.data.message, 280);
    if (!cleanMessage) {
      return NextResponse.json({ error: 'Message must be 1-280 characters' }, { status: 400 });
    }

    const msgId = `msg_${crypto.randomUUID()}`;

    await executeSql(
      db,
      `
        INSERT INTO chat_messages (id, user_id, message, is_system)
        VALUES (?, ?, ?, 0)
      `,
      [msgId, user.id, cleanMessage]
    );

    const created = await queryOne<RawChatRow>(
      db,
      `
        SELECT id, user_id, message, is_system, created_at
        FROM chat_messages
        WHERE id = ?
      `,
      [msgId]
    );

    if (!created) {
      return NextResponse.json({ error: 'Failed to load created message' }, { status: 500 });
    }

    return NextResponse.json({
      message: toAnonymousChatMessage(created, user.id),
    });
  } catch (error) {
    console.error('Post chat error:', error);
    return NextResponse.json({ error: 'Failed to send message' }, { status: 500 });
  }
}
