export interface Club {
  id: string;
  name: string;
  badge: string;
  color: string;
  description?: string;
}

export interface User {
  id: string;
  token: string;
  display_name: string;
  club_id: string;
  balance: number;
  created_at: string;
}

export interface Horse {
  id: string;
  race_id: string;
  post_position: number;
  name: string;
  jockey: string;
  silk_color: string;
  morning_line_odds: number;
}

export type RaceStatus = 'OPEN' | 'LOCKED' | 'SETTLED' | 'CANCELLED';

export interface RacePools {
  win: number;
  place: number;
  quinella: number;
  wide: number;
  exacta: number;
  trio: number;
  trifecta: number;
  total: number;
}

export interface Race {
  id: string;
  race_number: number;
  name: string;
  track_name: string;
  stream_type: 'youtube' | 'kick' | 'none';
  stream_url: string;
  status: RaceStatus;
  post_time?: string;      // Scheduled post time in JST (e.g. '15:40')
  closes_at?: string;      // ISO 8601 UTC timestamp when betting closes
  created_at: string;
  horses?: Horse[];
  pools?: RacePools;
}

export type BetType = 
  | 'WIN'       // 単勝 (Tansho) - 1st place
  | 'PLACE'     // 複勝 (Fukusho) - Top 3
  | 'QUINELLA'  // 馬連 (Umaren) - 1st & 2nd any order
  | 'WIDE'      // ワイド (Wide) - 2 horses in top 3 any order
  | 'EXACTA'    // 馬単 (Umatan) - 1st & 2nd exact order
  | 'TRIO'      // 3連複 (Sanrenpuku) - Top 3 any order
  | 'TRIFECTA'; // 3連単 (Sanrentan) - 1st, 2nd, 3rd exact order

export type BetStatus = 'PENDING' | 'WON' | 'LOST' | 'REFUNDED';

export interface Bet {
  id: string;
  user_id: string;
  race_id: string;
  bet_type: BetType;
  selection: string;
  stake: number;
  payout: number;
  status: BetStatus;
  created_at: string;
  race_name?: string;
  user_name?: string;
  club_name?: string;
  club_badge?: string;
}

export interface RaceResult {
  race_id: string;
  first_horse_id: string;
  second_horse_id: string;
  third_horse_id: string;
  settled_at: string;
}

export interface LeaderboardUser {
  id: string;
  display_name: string;
  club_id: string;
  club_name: string;
  club_badge: string;
  club_color: string;
  balance: number;
  profit: number;
  total_bets: number;
  won_bets: number;
  win_rate: number;
}

export interface ClubLeaderboardEntry {
  id: string;
  name: string;
  badge: string;
  color: string;
  member_count: number;
  total_balance: number;
  avg_balance: number;
  total_profit: number;
  avg_profit: number;
}

export interface ChatMessage {
  id: string;
  user_id?: string;
  display_name?: string;
  club_name?: string;
  club_badge?: string;
  club_color?: string;
  message: string;
  is_system: boolean;
  created_at: string;
}

export function getRaceCode(race: { race_number: number; track_name?: string }): string {
  if (!race.track_name) return `R${race.race_number}`;
  const clean = race.track_name
    .replace(/\s*(?:Racecourse|Track|Course)\b/gi, '')
    .split(/[—–\-(]/)[0]
    .trim();
  const venue = clean || race.track_name.split(' ')[0] || '';
  return venue ? `${venue} R${race.race_number}` : `R${race.race_number}`;
}

export function isRaceOpen(race: { status: RaceStatus; closes_at?: string }): boolean {
  if (race.status !== 'OPEN') return false;
  if (race.closes_at) {
    const closeMs = new Date(race.closes_at).getTime();
    if (!isNaN(closeMs) && Date.now() >= closeMs) {
      return false;
    }
  }
  return true;
}
