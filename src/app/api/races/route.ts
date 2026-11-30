import { NextResponse } from 'next/server';
import { getDb, queryAll, runInTransaction } from '@/lib/db';
import type { Horse, Race, RacePools } from '@/lib/types';

export const dynamic = 'force-dynamic';

function emptyPools(): RacePools {
  return {
    win: 0,
    place: 0,
    quinella: 0,
    wide: 0,
    exacta: 0,
    trio: 0,
    trifecta: 0,
    total: 0,
  };
}

export async function GET() {
  try {
    const db = await getDb();

    const [rawRaces, allHorses, allPoolRows] = await Promise.all([
      queryAll<Race>(
        db,
        `
          SELECT * FROM races
          ORDER BY
            CASE status
              WHEN 'OPEN' THEN 1
              WHEN 'LOCKED' THEN 2
              WHEN 'SETTLED' THEN 3
              ELSE 4
            END,
            race_number ASC
        `
      ),
      queryAll<Horse>(db, 'SELECT * FROM horses ORDER BY post_position ASC'),
      queryAll<{ race_id: string; bet_type: string; pool_sum: number }>(
        db,
        'SELECT race_id, bet_type, SUM(stake) as pool_sum FROM bets GROUP BY race_id, bet_type'
      ),
    ]);

    const now = Date.now();
    const expiredIds: string[] = [];
    for (const race of rawRaces) {
      if (race.status === 'OPEN' && race.closes_at) {
        const closeMs = new Date(race.closes_at).getTime();
        if (!isNaN(closeMs) && now >= closeMs) {
          race.status = 'LOCKED';
          expiredIds.push(race.id);
        }
      }
    }

    if (expiredIds.length > 0) {
      await runInTransaction(db, async tx => {
        await tx.batch(
          expiredIds.map(rid => ({
            sql: "UPDATE races SET status = 'LOCKED' WHERE id = ? AND status = 'OPEN'",
            args: [rid],
          }))
        );
      });
    }

    const horsesByRace = new Map<string, Horse[]>();
    for (const h of allHorses) {
      const list = horsesByRace.get(h.race_id);
      if (list) {
        list.push(h);
      } else {
        horsesByRace.set(h.race_id, [h]);
      }
    }

    const poolsByRace = new Map<string, RacePools>();
    for (const row of allPoolRows) {
      let pools = poolsByRace.get(row.race_id);
      if (!pools) {
        pools = emptyPools();
        poolsByRace.set(row.race_id, pools);
      }
      const sum = Number(row.pool_sum || 0);
      const type = String(row.bet_type).toLowerCase() as keyof RacePools;
      if (type in pools && type !== 'total') {
        pools[type] = sum;
      }
      pools.total += sum;
    }

    const racesWithDetails = rawRaces.map(race => ({
      ...race,
      horses: horsesByRace.get(race.id) || [],
      pools: poolsByRace.get(race.id) || emptyPools(),
    }));

    return NextResponse.json({ races: racesWithDetails });
  } catch (error) {
    console.error('Fetch races error:', error);
    return NextResponse.json({ error: 'Failed to fetch races' }, { status: 500 });
  }
}
