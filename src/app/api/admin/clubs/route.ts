import { NextResponse } from 'next/server';
import { executeSql, getDb, queryAll, queryOne } from '@/lib/db';
import crypto from 'node:crypto';
import {
  isValidHexColor,
  parseJsonBody,
  requireAdmin,
  sanitizeOptionalText,
  sanitizeText,
} from '@/lib/security';

export async function GET(request: Request) {
  try {
    const authError = requireAdmin(request);
    if (authError) return authError;

    const db = await getDb();
    const clubs = await queryAll(
      db,
      `
        SELECT c.*, COUNT(u.id) as member_count
        FROM clubs c
        LEFT JOIN users u ON c.id = u.club_id
        GROUP BY c.id
        ORDER BY c.name ASC
      `
    );

    return NextResponse.json({ clubs });
  } catch (error) {
    console.error('Fetch clubs error:', error);
    return NextResponse.json({ error: 'Failed to fetch clubs' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const authError = requireAdmin(request);
    if (authError) return authError;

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
    const clubId = `club_${crypto.randomUUID()}`;

    await executeSql(
      db,
      `
        INSERT INTO clubs (id, name, badge, color, description)
        VALUES (?, ?, ?, ?, ?)
      `,
      [clubId, cleanName, cleanBadge, rawColor.trim(), cleanDesc]
    );

    const created = await queryOne(db, 'SELECT * FROM clubs WHERE id = ?', [clubId]);
    return NextResponse.json({ message: 'Club created successfully', club: created });
  } catch (error) {
    console.error('Create club error:', error);
    return NextResponse.json({ error: 'Failed to create club' }, { status: 500 });
  }
}
