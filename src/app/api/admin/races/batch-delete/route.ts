import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

export const dynamic = 'force-dynamic';

const ADMIN_SECRET = process.env.ADMIN_KEY || 'vkeiba2026';

export async function POST(request: Request) {
  try {
    const adminKey = request.headers.get('x-admin-key');
    if (adminKey !== ADMIN_SECRET) {
      return NextResponse.json({ error: 'Unauthorized: Invalid Admin Secret' }, { status: 401 });
    }

    const { race_ids } = await request.json();

    if (!Array.isArray(race_ids) || race_ids.length === 0) {
      return NextResponse.json({ error: 'Please select at least one race to delete' }, { status: 400 });
    }

    const db = getDb();

    db.exec('BEGIN TRANSACTION;');
    try {
      const getRaceStmt = db.prepare('SELECT id, race_number, name, track_name, status FROM races WHERE id = ?');
      const getPendingBetsStmt = db.prepare("SELECT user_id, stake FROM bets WHERE race_id = ? AND status = 'PENDING'");
      const refundUserStmt = db.prepare('UPDATE users SET balance = balance + ? WHERE id = ?');
      const deleteBetsStmt = db.prepare('DELETE FROM bets WHERE race_id = ?');
      const deleteHorsesStmt = db.prepare('DELETE FROM horses WHERE race_id = ?');
      const deleteResultsStmt = db.prepare('DELETE FROM race_results WHERE race_id = ?');
      const deleteRaceStmt = db.prepare('DELETE FROM races WHERE id = ?');

      let deletedCount = 0;
      let totalRefundedBets = 0;
      let totalRefundedAmount = 0;

      for (const rid of race_ids) {
        const race = getRaceStmt.get(rid) as {
          id: string;
          race_number: number;
          name: string;
          track_name: string;
          status: string;
        } | undefined;

        if (!race) continue;

        // If race was not settled, refund pending bets
        if (race.status !== 'SETTLED') {
          const pendingBets = getPendingBetsStmt.all(rid) as unknown as { user_id: string; stake: number }[];
          for (const b of pendingBets) {
            refundUserStmt.run(b.stake, b.user_id);
            totalRefundedBets += 1;
            totalRefundedAmount += b.stake;
          }
        }

        // Delete associated records & race
        deleteBetsStmt.run(rid);
        deleteHorsesStmt.run(rid);
        deleteResultsStmt.run(rid);
        deleteRaceStmt.run(rid);
        deletedCount += 1;
      }

      // If pending bets were refunded, announce in chat
      if (totalRefundedBets > 0) {
        db.prepare(`
          INSERT INTO chat_messages (id, user_id, message, is_system)
          VALUES (?, null, ?, 1)
        `).run(
          `sys_batchdel_${Date.now()}`,
          `📢 Batch removed ${deletedCount} race(s). ${totalRefundedBets} pending bet(s) (¥${totalRefundedAmount.toLocaleString()}) refunded in full!`
        );
      }

      db.exec('COMMIT;');

      return NextResponse.json({
        message: `Successfully deleted ${deletedCount} race(s).`,
        count: deletedCount,
        refunded_bets: totalRefundedBets,
        refunded_amount: totalRefundedAmount,
      });
    } catch (txErr) {
      db.exec('ROLLBACK;');
      throw txErr;
    }
  } catch (error) {
    console.error('Batch delete error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to batch delete races' },
      { status: 500 }
    );
  }
}
