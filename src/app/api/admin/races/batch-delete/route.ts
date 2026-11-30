import { NextResponse } from 'next/server';
import { getDb, queryAll, queryOne, runInTransaction } from '@/lib/db';
import { parseJsonBody, requireAdmin } from '@/lib/security';
import crypto from 'node:crypto';
import type { InStatement } from '@libsql/client';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const authError = requireAdmin(request);
    if (authError) return authError;

    const parsed = await parseJsonBody<{ race_ids?: unknown }>(request);
    if (!parsed.ok) return parsed.response;

    const { race_ids } = parsed.data;
    if (!Array.isArray(race_ids) || race_ids.length === 0 || race_ids.length > 100) {
      return NextResponse.json(
        { error: 'Please select between 1 and 100 races to delete' },
        { status: 400 }
      );
    }

    const cleanIds: string[] = [];
    for (const rid of race_ids) {
      if (typeof rid !== 'string' || !rid.trim()) {
        return NextResponse.json({ error: 'All race_ids must be non-empty strings' }, { status: 400 });
      }
      cleanIds.push(rid.trim());
    }
    const uniqueIds = Array.from(new Set(cleanIds));

    const db = await getDb();

    const summary = await runInTransaction(db, async tx => {
      let deletedCount = 0;
      let totalRefundedBets = 0;
      let totalRefundedAmount = 0;
      const stmts: InStatement[] = [];

      for (const rid of uniqueIds) {
        const race = await queryOne<{
          id: string;
          race_number: number;
          name: string;
          track_name: string;
          status: string;
        }>(tx, 'SELECT id, race_number, name, track_name, status FROM races WHERE id = ?', [rid]);

        if (!race) continue;

        if (race.status !== 'SETTLED') {
          const pendingBets = await queryAll<{ user_id: string; stake: number }>(
            tx,
            "SELECT user_id, stake FROM bets WHERE race_id = ? AND status = 'PENDING'",
            [rid]
          );
          for (const b of pendingBets) {
            stmts.push({
              sql: 'UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?',
              args: [b.stake, b.user_id],
            });
            totalRefundedBets += 1;
            totalRefundedAmount += b.stake;
          }
        }

        stmts.push(
          { sql: 'DELETE FROM bets WHERE race_id = ?', args: [rid] },
          { sql: 'DELETE FROM horses WHERE race_id = ?', args: [rid] },
          { sql: 'DELETE FROM race_results WHERE race_id = ?', args: [rid] },
          { sql: 'DELETE FROM races WHERE id = ?', args: [rid] }
        );
        deletedCount += 1;
      }

      if (totalRefundedBets > 0) {
        stmts.push({
          sql: 'INSERT INTO chat_messages (id, user_id, message, is_system) VALUES (?, null, ?, 1)',
          args: [
            `sys_batchdel_${crypto.randomUUID()}`,
            `📢 Batch removed ${deletedCount} race(s). ${totalRefundedBets} pending bet(s) (¥${Math.round(totalRefundedAmount * 100) / 100}) refunded in full!`,
          ],
        });
      }

      if (stmts.length > 0) {
        await tx.batch(stmts);
      }

      return { deletedCount, totalRefundedBets, totalRefundedAmount: Math.round(totalRefundedAmount * 100) / 100 };
    });

    return NextResponse.json({
      message: `Successfully deleted ${summary.deletedCount} race(s).`,
      count: summary.deletedCount,
      refunded_bets: summary.totalRefundedBets,
      refunded_amount: summary.totalRefundedAmount,
    });
  } catch (error) {
    console.error('Batch delete error:', error);
    return NextResponse.json({ error: 'Failed to batch delete races' }, { status: 500 });
  }
}
