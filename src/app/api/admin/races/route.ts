import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import crypto from 'node:crypto';

const ADMIN_SECRET = process.env.ADMIN_KEY || 'vkeiba2026';

export async function POST(request: Request) {
  try {
    const adminKey = request.headers.get('x-admin-key');
    if (adminKey !== ADMIN_SECRET) {
      return NextResponse.json({ error: 'Unauthorized: Invalid Admin Secret' }, { status: 401 });
    }

    const { race_number, name, track_name, stream_type, stream_url, post_time, closes_at, horses } = await request.json();

    if (!name || !race_number) {
      return NextResponse.json({ error: 'Race number and name required' }, { status: 400 });
    }

    if (!Array.isArray(horses) || horses.length < 2) {
      return NextResponse.json({ error: 'A race must have at least 2 horses' }, { status: 400 });
    }

    const db = getDb();
    const raceId = `race_${Date.now()}`;

    db.exec('BEGIN TRANSACTION;');
    try {
      db.prepare(`
        INSERT INTO races (id, race_number, name, track_name, stream_type, stream_url, status, post_time, closes_at)
        VALUES (?, ?, ?, ?, ?, ?, 'OPEN', ?, ?)
      `).run(
        raceId,
        Number(race_number),
        name,
        track_name || 'Standard Turf Course',
        stream_type || 'youtube',
        stream_url || '',
        post_time || '',
        closes_at || ''
      );

      const insertHorse = db.prepare(`
        INSERT INTO horses (id, race_id, post_position, name, jockey, silk_color, morning_line_odds)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);

      for (let i = 0; i < horses.length; i++) {
        const h = horses[i];
        const horseId = `h_${raceId}_${i + 1}`;
        insertHorse.run(
          horseId,
          raceId,
          h.post_position || i + 1,
          h.name || `Runner #${i + 1}`,
          h.jockey || 'TBD Jockey',
          h.silk_color || '#3b82f6',
          Number(h.morning_line_odds) || 3.0
        );
      }

      db.exec('COMMIT;');
      return NextResponse.json({ message: 'Race created successfully', race_id: raceId });
    } catch (txErr) {
      db.exec('ROLLBACK;');
      throw txErr;
    }
  } catch (error) {
    console.error('Create race error:', error);
    return NextResponse.json({ error: 'Failed to create race' }, { status: 500 });
  }
}
