import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { getRaceCode } from '@/lib/types';

const ADMIN_SECRET = process.env.ADMIN_KEY || 'vkeiba2026';

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const adminKey = request.headers.get('x-admin-key');
    if (adminKey !== ADMIN_SECRET) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const db = getDb();

    // Check race
    const race = db.prepare('SELECT * FROM races WHERE id = ?').get(id) as {
      id: string;
      race_number: number;
      name: string;
      track_name: string;
      status: string;
    } | undefined;

    if (!race) {
      return NextResponse.json({ error: 'Race not found' }, { status: 404 });
    }

    db.exec('BEGIN TRANSACTION;');
    try {
      // 1. If race was not settled (OPEN or LOCKED), refund all pending bets!
      if (race.status !== 'SETTLED') {
        const pendingBets = db.prepare(`
          SELECT user_id, stake FROM bets 
          WHERE race_id = ? AND status = 'PENDING'
        `).all(id) as unknown as { user_id: string; stake: number }[];

        const refundUser = db.prepare('UPDATE users SET balance = balance + ? WHERE id = ?');
        for (const b of pendingBets) {
          refundUser.run(b.stake, b.user_id);
        }

        if (pendingBets.length > 0) {
          db.prepare(`
            INSERT INTO chat_messages (id, user_id, message, is_system)
            VALUES (?, null, ?, 1)
          `).run(
            `sys_del_${Date.now()}`,
            `📢 ${getRaceCode(race)} (${race.name}) was removed. ${pendingBets.length} pending bet(s) were refunded in full!`
          );
        }
      }

      // 2. Remove race and related records
      db.prepare('DELETE FROM bets WHERE race_id = ?').run(id);
      db.prepare('DELETE FROM horses WHERE race_id = ?').run(id);
      db.prepare('DELETE FROM race_results WHERE race_id = ?').run(id);
      db.prepare('DELETE FROM races WHERE id = ?').run(id);

      db.exec('COMMIT;');

      return NextResponse.json({
        message: 'Race deleted successfully. Player balances and earnings preserved.',
        race_id: id,
      });
    } catch (txErr) {
      db.exec('ROLLBACK;');
      throw txErr;
    }
  } catch (error) {
    console.error('Delete race error:', error);
    return NextResponse.json({ error: 'Failed to delete race' }, { status: 500 });
  }
}
