import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';

const ADMIN_SECRET = process.env.ADMIN_KEY || 'vkeiba2026';

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const adminKey = request.headers.get('x-admin-key');
    if (adminKey !== ADMIN_SECRET) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const { name, badge, color, description } = await request.json();

    if (!name || !name.trim()) {
      return NextResponse.json({ error: 'Name is required' }, { status: 400 });
    }

    const db = getDb();
    const existing = db.prepare('SELECT id FROM clubs WHERE id = ?').get(id);
    if (!existing) {
      return NextResponse.json({ error: 'Club not found' }, { status: 404 });
    }

    db.prepare(`
      UPDATE clubs
      SET name = ?,
          badge = ?,
          color = ?,
          description = ?
      WHERE id = ?
    `).run(name.trim(), (badge || '').trim(), color || '#3b82f6', description || '', id);

    const updated = db.prepare('SELECT * FROM clubs WHERE id = ?').get(id);
    return NextResponse.json({ message: 'Club updated successfully', club: updated });
  } catch (error) {
    console.error('Update club error:', error);
    return NextResponse.json({ error: 'Failed to update club' }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const adminKey = request.headers.get('x-admin-key');
    if (adminKey !== ADMIN_SECRET) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const db = getDb();

    // Check club count (must keep at least 1 club)
    const count = (db.prepare('SELECT COUNT(*) as count FROM clubs').get() as { count: number }).count;
    if (count <= 1) {
      return NextResponse.json({ error: 'Cannot delete the only remaining club' }, { status: 400 });
    }

    // Find a fallback club to reassign members
    const fallbackClub = db.prepare('SELECT id FROM clubs WHERE id != ? LIMIT 1').get(id) as { id: string } | undefined;
    if (!fallbackClub) {
      return NextResponse.json({ error: 'No fallback club found' }, { status: 400 });
    }

    db.exec('BEGIN TRANSACTION;');
    try {
      // Reassign users to fallback club
      db.prepare('UPDATE users SET club_id = ? WHERE club_id = ?').run(fallbackClub.id, id);

      // Delete the club
      db.prepare('DELETE FROM clubs WHERE id = ?').run(id);

      db.exec('COMMIT;');
      return NextResponse.json({ message: 'Club deleted successfully. Members reassigned.' });
    } catch (txErr) {
      db.exec('ROLLBACK;');
      throw txErr;
    }
  } catch (error) {
    console.error('Delete club error:', error);
    return NextResponse.json({ error: 'Failed to delete club' }, { status: 500 });
  }
}
