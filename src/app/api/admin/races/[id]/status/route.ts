import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

const ADMIN_SECRET = process.env.ADMIN_KEY || 'vkeiba2026';

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const adminKey = request.headers.get('x-admin-key');
    if (adminKey !== ADMIN_SECRET) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const { status } = await request.json();

    if (!['OPEN', 'LOCKED', 'CANCELLED'].includes(status)) {
      return NextResponse.json({ error: 'Invalid status' }, { status: 400 });
    }

    const db = getDb();
    const existing = db.prepare('SELECT status, closes_at FROM races WHERE id = ?').get(id) as { status: string; closes_at?: string } | undefined;
    if (!existing) {
      return NextResponse.json({ error: 'Race not found' }, { status: 404 });
    }

    if (existing.status === 'SETTLED') {
      return NextResponse.json({ error: 'Cannot change status of an already settled race' }, { status: 400 });
    }

    if (status === 'LOCKED') {
      // Overriding to close instantly: set status to LOCKED and closes_at to right now
      const nowIso = new Date().toISOString();
      db.prepare("UPDATE races SET status = 'LOCKED', closes_at = ? WHERE id = ?").run(nowIso, id);
    } else if (status === 'OPEN') {
      // If re-opening, clear closes_at if it was in the past so it does not auto-lock immediately
      let newClosesAt = existing.closes_at;
      if (existing.closes_at) {
        const closeMs = new Date(existing.closes_at).getTime();
        if (!isNaN(closeMs) && Date.now() >= closeMs) {
          newClosesAt = '';
        }
      }
      db.prepare("UPDATE races SET status = 'OPEN', closes_at = ? WHERE id = ?").run(newClosesAt || '', id);
    } else {
      db.prepare("UPDATE races SET status = ? WHERE id = ?").run(status, id);
    }

    return NextResponse.json({ message: `Race status updated to ${status}`, race_id: id, status });
  } catch (error) {
    console.error('Update race status error:', error);
    return NextResponse.json({ error: 'Failed to update race status' }, { status: 500 });
  }
}
