import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { parseNetkeibaRace } from '@/lib/netkeiba';

export const dynamic = 'force-dynamic';

const ADMIN_SECRET = process.env.ADMIN_KEY || 'vkeiba2026';

export async function POST(request: Request) {
  try {
    const adminKey = request.headers.get('x-admin-key');
    if (adminKey !== ADMIN_SECRET) {
      return NextResponse.json({ error: 'Unauthorized: Invalid Admin Secret' }, { status: 401 });
    }

    const { race_ids, stream_type, stream_url } = await request.json();

    if (!Array.isArray(race_ids) || race_ids.length === 0) {
      return NextResponse.json({ error: 'Please select at least one race to import' }, { status: 400 });
    }

    const sType = stream_type || 'kick';
    const sUrl = stream_url || 'https://player.kick.com/b01doghos';

    // Fetch details for all selected races concurrently
    const parsedRaces = await Promise.all(
      race_ids.map(async (rid: string) => {
        try {
          return await parseNetkeibaRace(rid);
        } catch (err) {
          console.error(`Failed to parse race ${rid}:`, err);
          return null;
        }
      })
    );

    const validRaces = parsedRaces.filter((r): r is NonNullable<typeof r> => r !== null && r.horses.length > 0);

    if (validRaces.length === 0) {
      return NextResponse.json({ error: 'Failed to retrieve card data for any of the selected races.' }, { status: 502 });
    }

    const db = getDb();
    const imported: { id: string; race_number: number; name: string; runners: number }[] = [];

    db.exec('BEGIN TRANSACTION;');
    try {
      const checkRaceStmt = db.prepare('SELECT id FROM races WHERE id = ?');
      const checkBetsStmt = db.prepare('SELECT COUNT(*) as count FROM bets WHERE race_id = ?');
      const deleteRaceStmt = db.prepare('DELETE FROM races WHERE id = ?');
      const insertRaceStmt = db.prepare(`
        INSERT INTO races (id, race_number, name, track_name, stream_type, stream_url, status, post_time, closes_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const insertHorseStmt = db.prepare(`
        INSERT INTO horses (id, race_id, post_position, name, jockey, silk_color, morning_line_odds)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);

      for (const r of validRaces) {
        let raceDbId = `race_${r.race_id}`;
        const existing = checkRaceStmt.get(raceDbId);

        if (existing) {
          const betsResult = checkBetsStmt.get(raceDbId) as unknown as { count: number };
          if (betsResult && betsResult.count > 0) {
            // Bets already exist on this race ID, make a fresh unique ID to avoid tampering with existing bets
            raceDbId = `race_${r.race_id}_${Date.now().toString(36)}`;
          } else {
            // Safe to replace cleanly
            deleteRaceStmt.run(raceDbId);
          }
        }

        const isExpired = r.closes_at ? Date.now() >= new Date(r.closes_at).getTime() : false;
        const initialStatus = isExpired ? 'LOCKED' : 'OPEN';

        insertRaceStmt.run(
          raceDbId,
          r.race_number,
          r.name,
          r.track_name,
          sType,
          sUrl,
          initialStatus,
          r.post_time || '',
          r.closes_at || ''
        );

        for (let i = 0; i < r.horses.length; i++) {
          const h = r.horses[i];
          const horseId = `h_${raceDbId}_${h.post_position || i + 1}`;
          insertHorseStmt.run(
            horseId,
            raceDbId,
            h.post_position || i + 1,
            h.name || `Runner #${h.post_position || i + 1}`,
            h.jockey || 'JRA Jockey',
            h.silk_color || '#3b82f6',
            Number(h.morning_line_odds) || 3.0
          );
        }

        imported.push({
          id: raceDbId,
          race_number: r.race_number,
          name: r.name,
          runners: r.horses.length,
        });
      }

      db.exec('COMMIT;');
      return NextResponse.json({
        message: `Successfully imported ${imported.length} race(s) from Netkeiba!`,
        count: imported.length,
        imported_races: imported,
      });
    } catch (txErr) {
      db.exec('ROLLBACK;');
      throw txErr;
    }
  } catch (error) {
    console.error('Batch import execution error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to execute batch import' },
      { status: 500 }
    );
  }
}
