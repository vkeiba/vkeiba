import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { LeaderboardUser, ClubLeaderboardEntry } from '@/lib/types';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const db = getDb();

    // Individual Bettors ranking
    const individualUsers = db.prepare(`
      SELECT 
        u.id, 
        u.display_name, 
        u.club_id, 
        c.name as club_name, 
        c.badge as club_badge, 
        c.color as club_color,
        u.balance,
        (u.balance - 1000.0) as profit,
        COUNT(b.id) as total_bets,
        SUM(CASE WHEN b.status = 'WON' THEN 1 ELSE 0 END) as won_bets
      FROM users u
      LEFT JOIN clubs c ON u.club_id = c.id
      LEFT JOIN bets b ON u.id = b.user_id
      GROUP BY u.id
      ORDER BY u.balance DESC
      LIMIT 100
    `).all() as unknown as (LeaderboardUser & { won_bets: number; total_bets: number })[];

    const individualWithRate = individualUsers.map(u => ({
      ...u,
      win_rate: u.total_bets > 0 ? Math.round((u.won_bets / u.total_bets) * 100) : 0,
    }));

    // Club Standings
    const clubRows = db.prepare(`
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
      ORDER BY total_balance DESC
    `).all() as unknown as ClubLeaderboardEntry[];

    return NextResponse.json({
      individual: individualWithRate,
      clubs: clubRows,
    });
  } catch (error) {
    console.error('Leaderboard error:', error);
    return NextResponse.json({ error: 'Failed to fetch leaderboard' }, { status: 500 });
  }
}
