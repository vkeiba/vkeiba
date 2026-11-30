import { NextResponse } from 'next/server';
import { getDb, queryAll, queryOne, runInTransaction } from '@/lib/db';
import type { BetType } from '@/lib/types';
import { parseAndValidateSelection } from '@/lib/payouts';
import crypto from 'node:crypto';
import {
  checkRateLimit,
  getUserTokenFromRequest,
  parseJsonBody,
  rateLimitResponse,
  verifySameOrigin,
} from '@/lib/security';

export async function GET(request: Request) {
  try {
    const db = await getDb();
    const { token } = getUserTokenFromRequest(request);

    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = await queryOne<{ id: string }>(db, 'SELECT id FROM users WHERE token = ?', [token]);
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const bets = await queryAll(
      db,
      `
        SELECT b.*, r.name as race_name, r.status as race_status
        FROM bets b
        JOIN races r ON b.race_id = r.id
        WHERE b.user_id = ?
        ORDER BY b.created_at DESC
        LIMIT 100
      `,
      [user.id]
    );

    return NextResponse.json({ bets });
  } catch (error) {
    console.error('Fetch bets error:', error);
    return NextResponse.json({ error: 'Failed to fetch bets' }, { status: 500 });
  }
}

const VALID_BET_TYPES: BetType[] = [
  'WIN',
  'PLACE',
  'QUINELLA',
  'WIDE',
  'EXACTA',
  'TRIO',
  'TRIFECTA',
];

const MAX_STAKE = 1_000_000_000;

export async function POST(request: Request) {
  try {
    if (!verifySameOrigin(request)) {
      return NextResponse.json({ error: 'Forbidden: Cross-site request blocked' }, { status: 403 });
    }

    const db = await getDb();
    const { token } = getUserTokenFromRequest(request);

    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const rl = await checkRateLimit('place_bet', token, 30, 60 * 1000);
    if (!rl.allowed) {
      return rateLimitResponse('Too many bets submitted too quickly. Slow down.', rl.retryAfterSec);
    }

    const parsed = await parseJsonBody<{
      race_id?: unknown;
      bet_type?: unknown;
      selection?: unknown;
      stake?: unknown;
    }>(request);
    if (!parsed.ok) return parsed.response;

    const { race_id, bet_type, selection, stake } = parsed.data;

    if (typeof race_id !== 'string' || !race_id.trim()) {
      return NextResponse.json({ error: 'Valid race_id is required' }, { status: 400 });
    }
    const cleanRaceId = race_id.trim();

    if (typeof stake !== 'number' && typeof stake !== 'string') {
      return NextResponse.json({ error: 'Stake must be a valid number' }, { status: 400 });
    }
    const numStake = Number(stake);
    if (
      !Number.isFinite(numStake) ||
      numStake < 1 ||
      numStake > MAX_STAKE ||
      Math.round(numStake * 100) / 100 !== numStake
    ) {
      return NextResponse.json(
        { error: 'Stake must be a finite amount of at least 1 PTS (up to 2 decimal places)' },
        { status: 400 }
      );
    }

    if (typeof bet_type !== 'string' || !VALID_BET_TYPES.includes(bet_type as BetType)) {
      return NextResponse.json({ error: 'Invalid bet type' }, { status: 400 });
    }
    const validBetType = bet_type as BetType;

    if (typeof selection !== 'string' || !selection.trim()) {
      return NextResponse.json({ error: 'Selection is required' }, { status: 400 });
    }

    const txResult = await runInTransaction(db, async tx => {
      const race = await queryOne<{ status: string; closes_at?: string }>(
        tx,
        'SELECT status, closes_at FROM races WHERE id = ?',
        [cleanRaceId]
      );

      if (!race) {
        return { response: NextResponse.json({ error: 'Race not found' }, { status: 404 }) };
      }

      if (race.status !== 'OPEN') {
        return {
          response: NextResponse.json(
            { error: `Wagers locked! This race is currently ${race.status}.` },
            { status: 403 }
          ),
        };
      }

      if (race.closes_at) {
        const closeMs = new Date(race.closes_at).getTime();
        if (!isNaN(closeMs) && Date.now() >= closeMs) {
          await tx.execute({
            sql: "UPDATE races SET status = 'LOCKED' WHERE id = ? AND status = 'OPEN'",
            args: [cleanRaceId],
          });
          return {
            response: NextResponse.json(
              { error: 'Betting is closed for this race: Post time reached (Gates Locked)!' },
              { status: 403 }
            ),
          };
        }
      }

      const horseRows = await queryAll<{ post_position: number }>(
        tx,
        'SELECT post_position FROM horses WHERE race_id = ?',
        [cleanRaceId]
      );
      const validPositions = new Set(horseRows.map(h => Number(h.post_position)));
      const normalizedSel = parseAndValidateSelection(validBetType, selection, validPositions);

      if (!normalizedSel) {
        return {
          response: NextResponse.json(
            { error: 'Invalid runner selection for this bet type or race' },
            { status: 400 }
          ),
        };
      }

      const user = await queryOne<{ id: string; balance: number }>(
        tx,
        'SELECT id, balance FROM users WHERE token = ?',
        [token]
      );

      if (!user) {
        return { response: NextResponse.json({ error: 'User not found' }, { status: 404 }) };
      }

      const balance = Number(user.balance);
      if (balance < numStake) {
        return {
          response: NextResponse.json(
            {
              error: `Insufficient chips! Your balance is ${balance.toFixed(2)}, required: ${numStake.toFixed(2)}`,
            },
            { status: 400 }
          ),
        };
      }

      const deduct = await tx.execute({
        sql: 'UPDATE users SET balance = ROUND(balance - ?, 2) WHERE id = ? AND balance >= ?',
        args: [numStake, user.id, numStake],
      });

      if (deduct.rowsAffected !== 1) {
        return { response: NextResponse.json({ error: 'Insufficient chips!' }, { status: 400 }) };
      }

      const betId = crypto.randomUUID();
      await tx.execute({
        sql: `
          INSERT INTO bets (id, user_id, race_id, bet_type, selection, stake, payout, status)
          VALUES (?, ?, ?, ?, ?, ?, 0.0, 'PENDING')
        `,
        args: [betId, user.id, cleanRaceId, validBetType, normalizedSel, numStake],
      });

      const updatedUser = await queryOne<{ balance: number }>(
        tx,
        'SELECT balance FROM users WHERE id = ?',
        [user.id]
      );

      return { betId, newBalance: Number(updatedUser?.balance ?? 0) };
    });

    if ('response' in txResult && txResult.response) {
      return txResult.response;
    }

    return NextResponse.json({
      message: 'Bet placed successfully!',
      bet_id: txResult.betId,
      new_balance: txResult.newBalance,
    });
  } catch (error) {
    console.error('Place bet error:', error);
    return NextResponse.json({ error: 'Failed to place bet' }, { status: 500 });
  }
}
