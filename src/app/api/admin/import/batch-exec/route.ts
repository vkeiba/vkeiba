import { NextResponse } from 'next/server';
import { getDb, queryOne, runInTransaction } from '@/lib/db';
import { parseNetkeibaRace } from '@/lib/netkeiba';
import { parseJsonBody, requireAdmin, validateNetkeibaRaceId } from '@/lib/security';
import { type StreamType, validateAndNormalizeStreamUrl } from '@/lib/streams';
import crypto from 'node:crypto';
import type { InStatement } from '@libsql/client';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(request: Request) {
  try {
    const authError = requireAdmin(request);
    if (authError) return authError;

    const parsed = await parseJsonBody<{
      race_ids?: unknown;
      stream_type?: unknown;
      stream_url?: unknown;
    }>(request);
    if (!parsed.ok) return parsed.response;

    const { race_ids, stream_type, stream_url } = parsed.data;

    if (!Array.isArray(race_ids) || race_ids.length === 0 || race_ids.length > 36) {
      return NextResponse.json(
        { error: 'Please select between 1 and 36 races to import' },
        { status: 400 }
      );
    }

    const validRaceIds: string[] = [];
    for (const rawRid of race_ids) {
      const validRid = validateNetkeibaRaceId(rawRid);
      if (!validRid) {
        return NextResponse.json(
          { error: 'All race_ids must be valid 12-digit Netkeiba race IDs' },
          { status: 400 }
        );
      }
      validRaceIds.push(validRid);
    }
    const uniqueRaceIds = Array.from(new Set(validRaceIds));

    const sType = (stream_type ?? 'kick') as StreamType;
    if (!['youtube', 'kick', 'none'].includes(sType)) {
      return NextResponse.json({ error: 'stream_type must be youtube, kick, or none' }, { status: 400 });
    }

    if (stream_url !== undefined && stream_url !== null && typeof stream_url !== 'string') {
      return NextResponse.json({ error: 'stream_url must be a string' }, { status: 400 });
    }
    const rawStreamUrl =
      typeof stream_url === 'string' && stream_url.trim()
        ? stream_url
        : sType === 'kick'
        ? 'https://player.kick.com/b01doghos'
        : '';

    const normalizedStream = validateAndNormalizeStreamUrl(sType, rawStreamUrl);
    if (!normalizedStream.ok) {
      return NextResponse.json({ error: normalizedStream.error }, { status: 400 });
    }

    const parsedRaces = await Promise.all(
      uniqueRaceIds.map(async rid => {
        try {
          return await parseNetkeibaRace(rid);
        } catch (err) {
          console.error(`Failed to parse race ${rid}:`, err);
          return null;
        }
      })
    );

    const validRaces = parsedRaces.filter(
      (r): r is NonNullable<typeof r> => r !== null && r.horses.length >= 3
    );

    if (validRaces.length === 0) {
      return NextResponse.json(
        { error: 'Failed to retrieve valid card data (3+ runners) for any selected race.' },
        { status: 502 }
      );
    }

    const db = await getDb();
    const imported = await runInTransaction(db, async tx => {
      const result: { id: string; race_number: number; name: string; runners: number }[] = [];
      const stmts: InStatement[] = [];

      for (const r of validRaces) {
        let raceDbId = `race_${r.race_id}`;
        const existing = await queryOne(tx, 'SELECT id FROM races WHERE id = ?', [raceDbId]);

        if (existing) {
          const betsResult = await queryOne<{ count: number }>(
            tx,
            'SELECT COUNT(*) as count FROM bets WHERE race_id = ?',
            [raceDbId]
          );
          if (betsResult && Number(betsResult.count) > 0) {
            raceDbId = `race_${r.race_id}_${crypto.randomUUID().slice(0, 8)}`;
          } else {
            stmts.push(
              { sql: 'DELETE FROM horses WHERE race_id = ?', args: [raceDbId] },
              { sql: 'DELETE FROM race_results WHERE race_id = ?', args: [raceDbId] },
              { sql: 'DELETE FROM races WHERE id = ?', args: [raceDbId] }
            );
          }
        }

        const isExpired = r.closes_at ? Date.now() >= new Date(r.closes_at).getTime() : false;
        const initialStatus = isExpired ? 'LOCKED' : 'OPEN';

        stmts.push({
          sql: `
            INSERT INTO races (id, race_number, name, track_name, stream_type, stream_url, status, post_time, closes_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          `,
          args: [
            raceDbId,
            r.race_number,
            r.name,
            r.track_name,
            sType,
            normalizedStream.storedUrl,
            initialStatus,
            r.post_time || '',
            r.closes_at || '',
          ],
        });

        for (let i = 0; i < r.horses.length; i++) {
          const h = r.horses[i];
          const pos = h.post_position || i + 1;
          stmts.push({
            sql: `
              INSERT INTO horses (id, race_id, post_position, name, jockey, silk_color, morning_line_odds)
              VALUES (?, ?, ?, ?, ?, ?, ?)
            `,
            args: [
              `h_${raceDbId}_${pos}`,
              raceDbId,
              pos,
              h.name || `Runner #${pos}`,
              h.jockey || 'JRA Jockey',
              h.silk_color || '#3b82f6',
              Number(h.morning_line_odds) || 3.0,
            ],
          });
        }

        result.push({
          id: raceDbId,
          race_number: r.race_number,
          name: r.name,
          runners: r.horses.length,
        });
      }

      if (stmts.length > 0) {
        await tx.batch(stmts);
      }

      return result;
    });

    return NextResponse.json({
      message: `Successfully imported ${imported.length} race(s) from Netkeiba!`,
      count: imported.length,
      imported_races: imported,
    });
  } catch (error) {
    console.error('Batch import execution error:', error);
    return NextResponse.json({ error: 'Failed to execute batch import' }, { status: 500 });
  }
}
