import { NextResponse } from 'next/server';
import { getDb, queryAll, queryOne, runInTransaction } from '@/lib/db';
import { getRaceCode } from '@/lib/types';
import { requireAdmin } from '@/lib/security';
import crypto from 'node:crypto';
import type { InStatement } from '@libsql/client';

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAdmin(request);
    if (authError) return authError;

    const { id } = await params;
    const db = await getDb();

    const notFound = await runInTransaction(db, async tx => {
      const race = await queryOne<{
        id: string;
        race_number: number;
        name: string;
        track_name: string;
        status: string;
      }>(tx, 'SELECT * FROM races WHERE id = ?', [id]);

      if (!race) {
        return true;
      }

      const stmts: InStatement[] = [];

      if (race.status !== 'SETTLED') {
        const pendingBets = await queryAll<{ id: string; user_id: string; stake: number }>(
          tx,
          "SELECT id, user_id, stake FROM bets WHERE race_id = ? AND status = 'PENDING'",
          [id]
        );

        for (const b of pendingBets) {
          stmts.push({
            sql: 'UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?',
            args: [b.stake, b.user_id],
          });
        }

        if (pendingBets.length > 0) {
          stmts.push({
            sql: 'INSERT INTO chat_messages (id, user_id, message, is_system) VALUES (?, null, ?, 1)',
            args: [
              `sys_del_${crypto.randomUUID()}`,
              `📢 ${getRaceCode(race)} (${race.name}) was removed. ${pendingBets.length} pending bet(s) were refunded in full!`,
            ],
          });
        }
      }

      stmts.push(
        { sql: 'DELETE FROM bets WHERE race_id = ?', args: [id] },
        { sql: 'DELETE FROM horses WHERE race_id = ?', args: [id] },
        { sql: 'DELETE FROM race_results WHERE race_id = ?', args: [id] },
        { sql: 'DELETE FROM races WHERE id = ?', args: [id] }
      );

      await tx.batch(stmts);
      return false;
    });

    if (notFound) {
      return NextResponse.json({ error: 'Race not found' }, { status: 404 });
    }

    return NextResponse.json({
      message: 'Race deleted successfully. Player balances and earnings preserved.',
      race_id: id,
    });
  } catch (error) {
    console.error('Delete race error:', error);
    return NextResponse.json({ error: 'Failed to delete race' }, { status: 500 });
  }
}
