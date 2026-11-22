import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { Horse, Race } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const db = getDb();

    const rawRaces = db.prepare(`
      SELECT * FROM races 
      ORDER BY 
        CASE status 
          WHEN 'OPEN' THEN 1 
          WHEN 'LOCKED' THEN 2 
          WHEN 'SETTLED' THEN 3 
          ELSE 4 
        END,
        race_number ASC
    `).all() as unknown as Race[];

    const now = Date.now();
    const updateLockStmt = db.prepare("UPDATE races SET status = 'LOCKED' WHERE id = ?");

    const racesWithDetails = rawRaces.map(race => {
      // Auto-lock race if closes_at has passed and race is still marked OPEN
      if (race.status === 'OPEN' && race.closes_at) {
        const closeMs = new Date(race.closes_at).getTime();
        if (!isNaN(closeMs) && now >= closeMs) {
          race.status = 'LOCKED';
          try {
            updateLockStmt.run(race.id);
          } catch {}
        }
      }
      const horses = db.prepare(`
        SELECT * FROM horses 
        WHERE race_id = ? 
        ORDER BY post_position ASC
      `).all(race.id) as unknown as Horse[];

      // Calculate pool totals
      const poolRows = db.prepare(`
        SELECT bet_type, SUM(stake) as pool_sum
        FROM bets
        WHERE race_id = ?
        GROUP BY bet_type
      `).all(race.id) as unknown as { bet_type: string; pool_sum: number }[];

      const pools = {
        win: 0,
        place: 0,
        quinella: 0,
        wide: 0,
        exacta: 0,
        trio: 0,
        trifecta: 0,
        total: 0,
      };

      for (const row of poolRows) {
        const type = row.bet_type.toLowerCase() as keyof typeof pools;
        if (type in pools && type !== 'total') {
          pools[type] = row.pool_sum;
        }
        pools.total += row.pool_sum;
      }

      return {
        ...race,
        horses,
        pools,
      };
    });

    return NextResponse.json({ races: racesWithDetails });
  } catch (error) {
    console.error('Fetch races error:', error);
    return NextResponse.json({ error: 'Failed to fetch races' }, { status: 500 });
  }
}
