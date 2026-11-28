import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import crypto from 'node:crypto';

const ADMIN_SECRET = process.env.ADMIN_KEY || 'vkeiba2026';

export async function GET(request: Request) {
  try {
    const adminKey = request.headers.get('x-admin-key');
    if (adminKey !== ADMIN_SECRET) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const db = getDb();
    const clubs = db.prepare(`
      SELECT c.*, COUNT(u.id) as member_count
      FROM clubs c
      LEFT JOIN users u ON c.id = u.club_id
      GROUP BY c.id
      ORDER BY c.name ASC
    `).all();

    return NextResponse.json({ clubs });
  } catch (error) {
    console.error('Fetch clubs error:', error);
    return NextResponse.json({ error: 'Failed to fetch clubs' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const adminKey = request.headers.get('x-admin-key');
    if (adminKey !== ADMIN_SECRET) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { name, badge, color, description } = await request.json();
    if (!name || !name.trim()) {
      return NextResponse.json({ error: 'Club name is required' }, { status: 400 });
    }

    const db = getDb();
    const clubId = `club_${Date.now()}_${crypto.randomInt(100, 999)}`;

    db.prepare(`
      INSERT INTO clubs (id, name, badge, color, description)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      clubId,
      name.trim(),
      (badge || '').trim(),
      color || '#3b82f6',
      description ? description.trim() : ''
    );

    const created = db.prepare('SELECT * FROM clubs WHERE id = ?').get(clubId);
    return NextResponse.json({ message: 'Club created successfully', club: created });
  } catch (error) {
    console.error('Create club error:', error);
    return NextResponse.json({ error: 'Failed to create club' }, { status: 500 });
  }
}
