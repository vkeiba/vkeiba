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
    const existing = db.prepare('SELECT status FROM races WHERE id = ?').get(id) as { status: string } | undefined;
    if (!existing) {
      return NextResponse.json({ error: 'Race not found' }, { status: 404 });
    }

    if (existing.status === 'SETTLED') {
      return NextResponse.json({ error: 'Cannot change status of an already settled race' }, { status: 400 });
    }

    db.prepare('UPDATE races SET status = ? WHERE id = ?').run(status, id);

    return NextResponse.json({ message: `Race status updated to ${status}`, race_id: id, status });
  } catch (error) {
    console.error('Update race status error:', error);
    return NextResponse.json({ error: 'Failed to update race status' }, { status: 500 });
  }
}
