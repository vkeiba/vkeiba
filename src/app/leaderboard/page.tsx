'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { ArrowLeft, Trophy, Users, Shield, TrendingUp, Sparkles, RefreshCw } from 'lucide-react';
import { LeaderboardUser, ClubLeaderboardEntry } from '@/lib/types';

export default function LeaderboardPage() {
  const [activeTab, setActiveTab] = useState<'individual' | 'clubs'>('individual');
  const [individual, setIndividual] = useState<LeaderboardUser[]>([]);
  const [clubs, setClubs] = useState<ClubLeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);

  async function fetchLeaderboard() {
    setLoading(true);
    try {
      const res = await fetch('/api/leaderboard');
      const data = await res.json();
      setIndividual(data.individual || []);
      setClubs(data.clubs || []);
    } catch (err) {
      console.error('Failed to fetch leaderboard:', err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchLeaderboard();
  }, []);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans">
      {/* Header */}
      <header className="border-b border-zinc-800 bg-zinc-900/60 sticky top-0 z-20 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link
            href="/"
            className="flex items-center space-x-2 text-zinc-400 hover:text-white transition-colors text-sm font-semibold"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Paddock</span>
          </Link>

          <div className="flex items-center space-x-2">
            <Trophy className="w-5 h-5 text-amber-400" />
            <span className="font-black text-lg text-white">vKeiba Leaderboard</span>
          </div>

          <button
            onClick={fetchLeaderboard}
            className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 transition-colors"
            title="Refresh rankings"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Tab Controls */}
        <div className="flex items-center justify-center mb-8">
          <div className="bg-zinc-900 p-1.5 rounded-2xl border border-zinc-800 flex space-x-1 shadow-lg">
            <button
              onClick={() => setActiveTab('individual')}
              className={`px-6 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center space-x-2 ${
                activeTab === 'individual'
                  ? 'bg-amber-500 text-zinc-950 shadow-md shadow-amber-500/20'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Trophy className="w-4 h-4" />
              <span>Individual Bettors</span>
            </button>
            <button
              onClick={() => setActiveTab('clubs')}
              className={`px-6 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center space-x-2 ${
                activeTab === 'clubs'
                  ? 'bg-emerald-500 text-zinc-950 shadow-md shadow-emerald-500/20'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Shield className="w-4 h-4" />
              <span>Club Derby Standings</span>
            </button>
          </div>
        </div>

        {/* Individual Bettors Table */}
        {activeTab === 'individual' && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl">
            <div className="p-4 border-b border-zinc-800 bg-zinc-950/60 flex items-center justify-between">
              <span className="font-bold text-sm text-zinc-200">Top Bettors by Chip Bankroll</span>
              <span className="text-xs text-zinc-400">Baseline Starting Balance: 1,000 PTS</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-zinc-950 text-zinc-400 font-mono uppercase text-[11px] border-b border-zinc-800">
                  <tr>
                    <th className="py-3 px-4">Rank</th>
                    <th className="py-3 px-4">Bettor</th>
                    <th className="py-3 px-4">Club</th>
                    <th className="py-3 px-4 text-right">Chips</th>
                    <th className="py-3 px-4 text-right">Net Profit</th>
                    <th className="py-3 px-4 text-right">Win Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 font-sans">
                  {individual.map((u, index) => {
                    const isTop3 = index < 3;
                    const rankMedal = index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : `#${index + 1}`;
                    const isProfit = u.profit >= 0;

                    return (
                      <tr key={u.id} className="hover:bg-zinc-800/40 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-sm text-zinc-300">
                          {rankMedal}
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-white flex items-center space-x-2">
                          <span>{u.display_name}</span>
                          {index === 0 && <Sparkles className="w-3.5 h-3.5 text-amber-400" />}
                        </td>
                        <td className="py-3.5 px-4 text-zinc-300">
                          <span className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-zinc-800 text-[11px]">
                            {u.club_badge ? <span>{u.club_badge}</span> : <span style={{ backgroundColor: u.club_color || '#a1a1aa' }} className="w-2 h-2 rounded-full inline-block" />}
                            <span>{u.club_name}</span>
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-amber-300 text-sm">
                          {Math.floor(u.balance).toLocaleString()} PTS
                        </td>
                        <td className={`py-3.5 px-4 text-right font-mono font-bold ${isProfit ? 'text-emerald-400' : 'text-red-400'}`}>
                          {isProfit ? '+' : ''}{Math.floor(u.profit).toLocaleString()} PTS
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-zinc-300">
                          {u.win_rate}% ({u.won_bets}/{u.total_bets})
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Club Standings Table */}
        {activeTab === 'clubs' && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl">
            <div className="p-4 border-b border-zinc-800 bg-zinc-950/60 flex items-center justify-between">
              <span className="font-bold text-sm text-zinc-200">Club Derby Trophy Standings</span>
              <span className="text-xs text-zinc-400">Aggregated across all anonymous club members</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-zinc-950 text-zinc-400 font-mono uppercase text-[11px] border-b border-zinc-800">
                  <tr>
                    <th className="py-3 px-4">Rank</th>
                    <th className="py-3 px-4">Club</th>
                    <th className="py-3 px-4 text-center">Members</th>
                    <th className="py-3 px-4 text-right">Total Bankroll</th>
                    <th className="py-3 px-4 text-right">Total Net Profit</th>
                    <th className="py-3 px-4 text-right">Avg Member Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 font-sans">
                  {clubs.map((c, index) => {
                    const isProfit = c.total_profit >= 0;
                    const rankMedal = index === 0 ? '👑' : index === 1 ? '🥈' : index === 2 ? '🥉' : `#${index + 1}`;

                    return (
                      <tr key={c.id} className="hover:bg-zinc-800/40 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-sm text-zinc-300">
                          {rankMedal}
                        </td>
                        <td className="py-3.5 px-4 font-bold text-white flex items-center space-x-2.5">
                          {c.badge ? (
                            <span className="text-xl">{c.badge}</span>
                          ) : (
                            <span
                              style={{ backgroundColor: c.color }}
                              className="w-3.5 h-3.5 rounded-full inline-block shrink-0"
                            />
                          )}
                          <span className="text-sm">{c.name}</span>
                        </td>
                        <td className="py-3.5 px-4 text-center text-zinc-400 font-mono">
                          {c.member_count}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-emerald-400 text-sm">
                          {Math.floor(c.total_balance).toLocaleString()} PTS
                        </td>
                        <td className={`py-3.5 px-4 text-right font-mono font-bold ${isProfit ? 'text-emerald-400' : 'text-red-400'}`}>
                          {isProfit ? '+' : ''}{Math.floor(c.total_profit).toLocaleString()} PTS
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-zinc-300">
                          {Math.floor(c.avg_balance).toLocaleString()} PTS
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
