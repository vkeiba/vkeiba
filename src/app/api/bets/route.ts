import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { BetType } from '@/lib/types';
import { normalizeSelection } from '@/lib/payouts';
import crypto from 'node:crypto';

export async function GET(request: Request) {
  try {
    const db = getDb();
    const token = request.headers.get('x-user-token');

    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = db.prepare('SELECT id FROM users WHERE token = ?').get(token) as { id: string } | undefined;
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const bets = db.prepare(`
      SELECT b.*, r.name as race_name, r.status as race_status
      FROM bets b
      JOIN races r ON b.race_id = r.id
      WHERE b.user_id = ?
      ORDER BY b.created_at DESC
      LIMIT 100
    `).all(user.id);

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

export async function POST(request: Request) {
  try {
    const db = getDb();
    const token = request.headers.get('x-user-token');

    if (!token) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { race_id, bet_type, selection, stake } = await request.json();

    const numStake = Number(stake);
    if (!numStake || isNaN(numStake) || numStake <= 0) {
      return NextResponse.json({ error: 'Stake must be a positive number' }, { status: 400 });
    }

    if (!VALID_BET_TYPES.includes(bet_type)) {
      return NextResponse.json({ error: 'Invalid bet type' }, { status: 400 });
    }

    if (!selection || typeof selection !== 'string') {
      return NextResponse.json({ error: 'Selection is required' }, { status: 400 });
    }

    // Normalize selection (e.g. for Quinella/Wide/Trio, sort post numbers)
    const normalizedSel = normalizeSelection(bet_type, selection.trim());

    // Check race status and scheduled post time
    const race = db.prepare('SELECT status, closes_at FROM races WHERE id = ?').get(race_id) as { status: string; closes_at?: string } | undefined;
    if (!race) {
      return NextResponse.json({ error: 'Race not found' }, { status: 404 });
    }
    if (race.status !== 'OPEN') {
      return NextResponse.json({ error: `Wagers locked! This race is currently ${race.status}.` }, { status: 403 });
    }
    if (race.closes_at) {
      const closeMs = new Date(race.closes_at).getTime();
      if (!isNaN(closeMs) && Date.now() >= closeMs) {
        try {
          db.prepare("UPDATE races SET status = 'LOCKED' WHERE id = ?").run(race_id);
        } catch {}
        return NextResponse.json({ error: 'Betting is closed for this race: Post time reached (Gates Locked)!' }, { status: 403 });
      }
    }

    // Atomic transaction for deducting balance and placing bet
    db.exec('BEGIN TRANSACTION;');
    try {
      const user = db.prepare('SELECT id, balance FROM users WHERE token = ?').get(token) as {
        id: string;
        balance: number;
      } | undefined;

      if (!user) {
        db.exec('ROLLBACK;');
        return NextResponse.json({ error: 'User not found' }, { status: 404 });
      }

      if (user.balance < numStake) {
        db.exec('ROLLBACK;');
        return NextResponse.json({
          error: `Insufficient chips! Your balance is ${user.balance.toFixed(2)}, required: ${numStake.toFixed(2)}`,
        }, { status: 400 });
      }

      // Deduct balance
      db.prepare('UPDATE users SET balance = balance - ? WHERE id = ?').run(numStake, user.id);

      // Create bet
      const betId = crypto.randomUUID();
      db.prepare(`
        INSERT INTO bets (id, user_id, race_id, bet_type, selection, stake, payout, status)
        VALUES (?, ?, ?, ?, ?, ?, 0.0, 'PENDING')
      `).run(betId, user.id, race_id, bet_type, normalizedSel, numStake);

      const updatedUser = db.prepare('SELECT balance FROM users WHERE id = ?').get(user.id) as { balance: number };

      db.exec('COMMIT;');

      return NextResponse.json({
        message: 'Bet placed successfully!',
        bet_id: betId,
        new_balance: updatedUser.balance,
      });
    } catch (txError) {
      db.exec('ROLLBACK;');
      throw txError;
    }
  } catch (error: unknown) {
    console.error('Place bet error:', error);
    const message = error instanceof Error ? error.message : 'Failed to place bet';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

