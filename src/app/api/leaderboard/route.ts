import { NextResponse } from 'next/server';
import { getDb, queryAll } from '@/lib/db';
import type { LeaderboardUser, ClubLeaderboardEntry } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const db = await getDb();

    const [individualUsers, clubRows] = await Promise.all([
      queryAll<LeaderboardUser & { won_bets: number; total_bets: number }>(
        db,
        `
          SELECT
            u.id,
            u.display_name,
            u.club_id,
            c.name as club_name,
            c.badge as club_badge,
            c.color as club_color,
            u.balance,
            (u.balance - 1000.0) as profit,
            COUNT(CASE WHEN b.status IN ('WON', 'LOST') THEN 1 END) as total_bets,
            COALESCE(SUM(CASE WHEN b.status = 'WON' THEN 1 ELSE 0 END), 0) as won_bets
          FROM users u
          LEFT JOIN clubs c ON u.club_id = c.id
          LEFT JOIN bets b ON u.id = b.user_id
          GROUP BY u.id
          ORDER BY u.balance DESC
          LIMIT 100
        `
      ),
      queryAll<ClubLeaderboardEntry>(
        db,
        `
          SELECT
            c.id,
            c.name,
            c.badge,
            c.color,
            COUNT(u.id) as member_count,
            COALESCE(SUM(u.balance), 0) as total_balance,
            COALESCE(AVG(u.balance), 0) as avg_balance,
            COALESCE(SUM(u.balance - 1000.0), 0) as total_profit,
            COALESCE(AVG(u.balance - 1000.0), 0) as avg_profit
          FROM clubs c
          LEFT JOIN users u ON c.id = u.club_id
          GROUP BY c.id
          ORDER BY avg_profit DESC, total_profit DESC
        `
      ),
    ]);

    const individualWithRate = individualUsers.map(u => {
      const wonBets = Number(u.won_bets || 0);
      const totalBets = Number(u.total_bets || 0);
      return {
        ...u,
        won_bets: wonBets,
        total_bets: totalBets,
        win_rate: totalBets > 0 ? Math.round((wonBets / totalBets) * 100) : 0,
      };
    });

    return NextResponse.json({
      individual: individualWithRate,
      clubs: clubRows,
    });
  } catch (error) {
    console.error('Leaderboard error:', error);
    return NextResponse.json({ error: 'Failed to fetch leaderboard' }, { status: 500 });
  }
}
