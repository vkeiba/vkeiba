import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { calculateParimutuelSettlement } from '@/lib/payouts';
import { Bet, Horse, getRaceCode } from '@/lib/types';

const ADMIN_SECRET = process.env.ADMIN_KEY || 'vkeiba2026';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const adminKey = request.headers.get('x-admin-key');
    if (adminKey !== ADMIN_SECRET) {
      return NextResponse.json({ error: 'Unauthorized: Invalid Admin Secret' }, { status: 401 });
    }

    const { id } = await params;
    const { first_horse_id, second_horse_id, third_horse_id } = await request.json();

    if (!first_horse_id || !second_horse_id || !third_horse_id) {
      return NextResponse.json({ error: '1st, 2nd, and 3rd place horses must all be selected' }, { status: 400 });
    }

    if (
      first_horse_id === second_horse_id ||
      first_horse_id === third_horse_id ||
      second_horse_id === third_horse_id
    ) {
      return NextResponse.json({ error: 'Finishing horses must all be distinct' }, { status: 400 });
    }

    const db = getDb();

    // Verify race
    const race = db.prepare('SELECT * FROM races WHERE id = ?').get(id) as {
      id: string;
      status: string;
      race_number: number;
      name: string;
      track_name: string;
    } | undefined;
    if (!race) {
      return NextResponse.json({ error: 'Race not found' }, { status: 404 });
    }

    if (race.status === 'SETTLED') {
      return NextResponse.json({ error: 'This race has already been settled!' }, { status: 400 });
    }

    // Get horses to find their post positions
    const horses = db.prepare('SELECT * FROM horses WHERE race_id = ?').all(id) as unknown as Horse[];
    const h1 = horses.find(h => h.id === first_horse_id);
    const h2 = horses.find(h => h.id === second_horse_id);
    const h3 = horses.find(h => h.id === third_horse_id);

    if (!h1 || !h2 || !h3) {
      return NextResponse.json({ error: 'One or more selected horses do not belong to this race' }, { status: 400 });
    }

    // Get all bets for this race
    const bets = db.prepare('SELECT * FROM bets WHERE race_id = ?').all(id) as unknown as Bet[];

    // Calculate payouts
    const settlement = calculateParimutuelSettlement(
      bets,
      h1.post_position,
      h2.post_position,
      h3.post_position
    );

    // Run settlement transaction
    db.exec('BEGIN TRANSACTION;');
    try {
      const updateBet = db.prepare('UPDATE bets SET payout = ?, status = ? WHERE id = ?');
      const creditUser = db.prepare('UPDATE users SET balance = balance + ? WHERE id = ?');

      for (const bp of settlement.bet_payouts) {
        updateBet.run(bp.payout, bp.status, bp.bet_id);
        if (bp.payout > 0) {
          creditUser.run(bp.payout, bp.user_id);
        }
      }

      // Record race results
      db.prepare(`
        INSERT INTO race_results (race_id, first_horse_id, second_horse_id, third_horse_id)
        VALUES (?, ?, ?, ?)
      `).run(id, first_horse_id, second_horse_id, third_horse_id);

      // Update race status to SETTLED
      db.prepare("UPDATE races SET status = 'SETTLED' WHERE id = ?").run(id);

      // Broadcast settlement message to chat
      const settleAnnouncement = `🏆 SETTLED ${getRaceCode(race)} (${race.name}): 1st #${h1.post_position} ${h1.name} | 2nd #${h2.post_position} ${h2.name} | 3rd #${h3.post_position} ${h3.name}. Payouts credited!`;
      db.prepare('INSERT INTO chat_messages (id, user_id, message, is_system) VALUES (?, null, ?, 1)').run(
        `sys_settle_${Date.now()}`,
        settleAnnouncement
      );

      db.exec('COMMIT;');

      return NextResponse.json({
        message: 'Race settled successfully!',
        settlement,
        podium: {
          first: h1,
          second: h2,
          third: h3,
        },
      });
    } catch (txErr) {
      db.exec('ROLLBACK;');
      throw txErr;
    }
  } catch (error) {
    console.error('Settle race error:', error);
    return NextResponse.json({ error: 'Failed to settle race' }, { status: 500 });
  }
}
