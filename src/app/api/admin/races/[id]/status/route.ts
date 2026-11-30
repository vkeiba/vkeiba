import { NextResponse } from 'next/server';
import { getDb, queryAll, queryOne, runInTransaction } from '@/lib/db';
import { getRaceCode } from '@/lib/types';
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
    const parsed = await parseJsonBody<{ status?: unknown }>(request);
    if (!parsed.ok) return parsed.response;

    const { status } = parsed.data;
    if (typeof status !== 'string' || !['OPEN', 'LOCKED', 'CANCELLED'].includes(status)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
    }

    const db = await getDb();

    const errResponse = await runInTransaction(db, async tx => {
      const existing = await queryOne<{
        id: string;
        race_number: number;
        name: string;
        track_name: string;
        status: string;
        closes_at?: string;
      }>(
        tx,
        'SELECT id, race_number, name, track_name, status, closes_at FROM races WHERE id = ?',
        [id]
      );

      if (!existing) {
        return NextResponse.json({ error: 'Race not found' }, { status: 404 });
      }

      if (existing.status === 'SETTLED') {
        return NextResponse.json({ error: 'Cannot change status of an already settled race' }, { status: 400 });
      }

      if (existing.status === 'CANCELLED') {
        return NextResponse.json({ error: 'Cannot change status of a cancelled race' }, { status: 400 });
      }

      if (status === 'LOCKED') {
        const nowIso = new Date().toISOString();
        await tx.execute({
          sql: "UPDATE races SET status = 'LOCKED', closes_at = ? WHERE id = ?",
          args: [nowIso, id],
        });
      } else if (status === 'OPEN') {
        let newClosesAt = existing.closes_at;
        if (existing.closes_at) {
          const closeMs = new Date(existing.closes_at).getTime();
          if (!isNaN(closeMs) && Date.now() >= closeMs) {
            newClosesAt = '';
          }
        }
        await tx.execute({
          sql: "UPDATE races SET status = 'OPEN', closes_at = ? WHERE id = ?",
          args: [newClosesAt || '', id],
        });
      } else if (status === 'CANCELLED') {
        const pendingBets = await queryAll<{ id: string; user_id: string; stake: number }>(
          tx,
          "SELECT id, user_id, stake FROM bets WHERE race_id = ? AND status = 'PENDING'",
          [id]
        );

        const stmts: InStatement[] = [];
        for (const b of pendingBets) {
          stmts.push(
            {
              sql: 'UPDATE users SET balance = ROUND(balance + ?, 2) WHERE id = ?',
              args: [b.stake, b.user_id],
            },
            {
              sql: "UPDATE bets SET status = 'REFUNDED', payout = stake WHERE id = ?",
              args: [b.id],
            }
          );
        }

        stmts.push({
          sql: "UPDATE races SET status = 'CANCELLED' WHERE id = ?",
          args: [id],
        });

        if (pendingBets.length > 0) {
          stmts.push({
            sql: 'INSERT INTO chat_messages (id, user_id, message, is_system) VALUES (?, null, ?, 1)',
            args: [
              `sys_cancel_${crypto.randomUUID()}`,
              `📢 ${getRaceCode(existing)} (${existing.name}) was cancelled. ${pendingBets.length} pending bet(s) were refunded in full!`,
            ],
          });
        }

        await tx.batch(stmts);
      }

      return null;
    });

    if (errResponse) return errResponse;
    return NextResponse.json({ message: `Race status updated to ${status}`, race_id: id, status });
  } catch (error) {
    console.error('Update race status error:', error);
    return NextResponse.json({ error: 'Failed to update race status' }, { status: 500 });
  }
}
