import { NextResponse } from 'next/server';
import { getDb, queryAll, queryOne, runInTransaction } from '@/lib/db';
import { calculateParimutuelSettlement } from '@/lib/payouts';
import { type Bet, type Horse, getRaceCode } from '@/lib/types';
import { parseJsonBody, requireAdmin } from '@/lib/security';
import crypto from 'node:crypto';
import type { InStatement } from '@libsql/client';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAdmin(request);
    if (authError) return authError;

    const { id } = await params;
    const parsed = await parseJsonBody<{
      first_horse_id?: unknown;
      second_horse_id?: unknown;
      third_horse_id?: unknown;
    }>(request);
    if (!parsed.ok) return parsed.response;

    const { first_horse_id, second_horse_id, third_horse_id } = parsed.data;
    if (
      typeof first_horse_id !== 'string' ||
      typeof second_horse_id !== 'string' ||
      typeof third_horse_id !== 'string' ||
      !first_horse_id ||
      !second_horse_id ||
      !third_horse_id
    ) {
      return NextResponse.json(
        { error: '1st, 2nd, and 3rd place horses must all be selected' },
        { status: 400 }
      );
    }

    if (
      first_horse_id === second_horse_id ||
      first_horse_id === third_horse_id ||
      second_horse_id === third_horse_id
    ) {
      return NextResponse.json({ error: 'Finishing horses must all be distinct' }, { status: 400 });
    }

    const db = await getDb();

    const txResult = await runInTransaction(db, async tx => {
      const race = await queryOne<{
        id: string;
        status: string;
        race_number: number;
        name: string;
        track_name: string;
      }>(tx, 'SELECT * FROM races WHERE id = ?', [id]);

      if (!race) {
        return { errorResponse: NextResponse.json({ error: 'Race not found' }, { status: 404 }) };
      }

      if (race.status === 'SETTLED') {
        return { errorResponse: NextResponse.json({ error: 'This race has already been settled!' }, { status: 400 }) };
      }

      if (race.status === 'CANCELLED') {
        return { errorResponse: NextResponse.json({ error: 'Cannot settle a cancelled race' }, { status: 400 }) };
      }

      const horses = await queryAll<Horse>(tx, 'SELECT * FROM horses WHERE race_id = ?', [id]);
      if (horses.length < 3) {
        return {
          errorResponse: NextResponse.json(
            { error: 'Race must have at least 3 runners to settle top-3 podium' },
            { status: 400 }
          ),
        };
      }

      const h1 = horses.find(h => h.id === first_horse_id);
      const h2 = horses.find(h => h.id === second_horse_id);
      const h3 = horses.find(h => h.id === third_horse_id);

      if (!h1 || !h2 || !h3) {
        return {
          errorResponse: NextResponse.json(
            { error: 'One or more selected horses do not belong to this race' },
            { status: 400 }
          ),
        };
      }

      const claimRace = await tx.execute({
        sql: "UPDATE races SET status = 'SETTLED' WHERE id = ? AND status IN ('OPEN', 'LOCKED')",
        args: [id],
      });
      if (claimRace.rowsAffected !== 1) {
        return {
          errorResponse: NextResponse.json({ error: 'Race is no longer eligible for settlement' }, { status: 409 }),
        };
      }

      const validPositions = new Set(horses.map(h => h.post_position));
      const bets = await queryAll<Bet>(
        tx,
        "SELECT * FROM bets WHERE race_id = ? AND status = 'PENDING'",
        [id]
      );

      const settlement = calculateParimutuelSettlement(
        bets,
        h1.post_position,
        h2.post_position,
        h3.post_position,
        validPositions
      );

      const stmts: InStatement[] = [];
      for (const bp of settlement.bet_payouts) {
        stmts.push({
          sql: "UPDATE bets SET payout = ?, status = ? WHERE id = ? AND status = 'PENDING'",
          args: [bp.payout, bp.status, bp.bet_id],
        });
        if (bp.payout > 0) {
          stmts.push({
            sql: 'UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?',
            args: [bp.payout, bp.user_id],
          });
        }
      }

      const settleAnnouncement = `🏆 SETTLED ${getRaceCode(race)} (${race.name}): 1st #${h1.post_position} ${h1.name} | 2nd #${h2.post_position} ${h2.name} | 3rd #${h3.post_position} ${h3.name}. Payouts credited!`;
      stmts.push(
        {
          sql: 'INSERT INTO race_results (race_id, first_horse_id, second_horse_id, third_horse_id) VALUES (?, ?, ?, ?)',
          args: [id, first_horse_id, second_horse_id, third_horse_id],
        },
        {
          sql: 'INSERT INTO chat_messages (id, user_id, message, is_system) VALUES (?, null, ?, 1)',
          args: [`sys_settle_${crypto.randomUUID()}`, settleAnnouncement],
        }
      );

      await tx.batch(stmts);

      return {
        settlement,
        podium: { first: h1, second: h2, third: h3 },
      };
    });

    if ('errorResponse' in txResult && txResult.errorResponse) {
      return txResult.errorResponse;
    }

    return NextResponse.json({
      message: 'Race settled successfully!',
      settlement: txResult.settlement,
      podium: txResult.podium,
    });
  } catch (error) {
    console.error('Settle race error:', error);
    return NextResponse.json({ error: 'Failed to settle race' }, { status: 500 });
  }
}
