import { NextResponse } from 'next/server';
import { executeSql, getDb, queryOne, runInTransaction } from '@/lib/db';
import {
  isValidHexColor,
  parseJsonBody,
  requireAdmin,
  sanitizeOptionalText,
  sanitizeText,
} from '@/lib/security';

export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authError = requireAdmin(request);
    if (authError) return authError;

    const { id } = await params;
    const parsed = await parseJsonBody<{
      name?: unknown;
      badge?: unknown;
      color?: unknown;
      description?: unknown;
    }>(request);
    if (!parsed.ok) return parsed.response;

    const cleanName = sanitizeText(parsed.data.name, 60);
    if (!cleanName) {
      return NextResponse.json({ error: 'Club name is required (1-60 characters)' }, { status: 400 });
    }

    const cleanBadge = sanitizeOptionalText(parsed.data.badge, 16);
    if (cleanBadge === null) {
      return NextResponse.json({ error: 'Badge must be a string up to 16 characters' }, { status: 400 });
    }

    const rawColor = parsed.data.color === undefined || parsed.data.color === '' ? '#3b82f6' : parsed.data.color;
    if (!isValidHexColor(rawColor)) {
      return NextResponse.json({ error: 'Color must be a 6-digit hex code (e.g. #3b82f6)' }, { status: 400 });
    }

    const cleanDesc = sanitizeOptionalText(parsed.data.description, 200);
    if (cleanDesc === null) {
      return NextResponse.json({ error: 'Description must be a string up to 200 characters' }, { status: 400 });
    }

    const db = await getDb();
    const existing = await queryOne(db, 'SELECT id FROM clubs WHERE id = ?', [id]);
    if (!existing) {
      return NextResponse.json({ error: 'Club not found' }, { status: 404 });
    }

    await executeSql(
      db,
      `
        UPDATE clubs
        SET name = ?,
            badge = ?,
            color = ?,
            description = ?
        WHERE id = ?
      `,
      [cleanName, cleanBadge, rawColor.trim(), cleanDesc, id]
    );

    const updated = await queryOne(db, 'SELECT * FROM clubs WHERE id = ?', [id]);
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
    const authError = requireAdmin(request);
    if (authError) return authError;

    const { id } = await params;
    const db = await getDb();

    const txResult = await runInTransaction(db, async tx => {
      const existing = await queryOne(tx, 'SELECT id FROM clubs WHERE id = ?', [id]);
      if (!existing) {
        return NextResponse.json({ error: 'Club not found' }, { status: 404 });
      }

      const countRow = await queryOne<{ count: number }>(tx, 'SELECT COUNT(*) as count FROM clubs');
      if (!countRow || Number(countRow.count) <= 1) {
        return NextResponse.json({ error: 'Cannot delete the only remaining club' }, { status: 400 });
      }

      const fallbackClub = await queryOne<{ id: string }>(
        tx,
        'SELECT id FROM clubs WHERE id != ? LIMIT 1',
        [id]
      );
      if (!fallbackClub) {
        return NextResponse.json({ error: 'No fallback club found' }, { status: 400 });
      }

      await tx.batch([
        { sql: 'UPDATE users SET club_id = ? WHERE club_id = ?', args: [fallbackClub.id, id] },
        { sql: 'DELETE FROM clubs WHERE id = ?', args: [id] },
      ]);
      return null;
    });

    if (txResult) return txResult;
    return NextResponse.json({ message: 'Club deleted successfully. Members reassigned.' });
  } catch (error) {
    console.error('Delete club error:', error);
    return NextResponse.json({ error: 'Failed to delete club' }, { status: 500 });
  }
}
