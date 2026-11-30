'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Navbar from '@/components/Navbar';
import LiveStreamEmbed from '@/components/LiveStreamEmbed';
import BettingSlip from '@/components/BettingSlip';
import PaddockChat from '@/components/PaddockChat';
import DeviceSyncModal from '@/components/DeviceSyncModal';
import ProfileModal from '@/components/ProfileModal';
import { User, Club, Race, Horse, Bet, getRaceCode } from '@/lib/types';
import { Lock, Unlock, CheckCircle2, Flame, RefreshCw, Trophy, Clock } from 'lucide-react';
import Link from 'next/link';

function getRaceCountdown(race: Race | null, nowMs: number) {
  if (!race?.closes_at) return null;
  const diff = new Date(race.closes_at).getTime() - nowMs;
  if (diff <= 0) return { passed: true, text: 'POST TIME REACHED' };
  const totalSecs = Math.floor(diff / 1000);
  const hours = Math.floor(totalSecs / 3600);
  const minutes = Math.floor((totalSecs % 3600) / 60);
  const seconds = totalSecs % 60;
  if (hours > 0) {
    return { passed: false, text: `${hours}h ${minutes}m ${seconds}s` };
  }
  return { passed: false, text: `${minutes}m ${seconds.toString().padStart(2, '0')}s` };
}

export default function HomePage() {
  const [user, setUser] = useState<User | null>(null);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [races, setRaces] = useState<Race[]>([]);
  const [selectedRaceId, setSelectedRaceId] = useState<string | null>(null);
  const [selectedHorse, setSelectedHorse] = useState<Horse | null>(null);
  const [myBets, setMyBets] = useState<Bet[]>([]);

  // Modals
  const [isSyncOpen, setIsSyncOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [rightColTab, setRightColTab] = useState<'slip' | 'chat'>('slip');

  // Admin instant controls
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminActionLoading, setAdminActionLoading] = useState(false);

  useEffect(() => {
    fetch('/api/admin/verify')
      .then(res => setIsAdmin(res.ok))
      .catch(() => setIsAdmin(false));
  }, []);

  async function handleAdminStatusChange(raceId: string, status: 'OPEN' | 'LOCKED') {
    if (!isAdmin) return;
    setAdminActionLoading(true);
    try {
      const res = await fetch(`/api/admin/races/${raceId}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        await fetchRaces();
      } else if (res.status === 401) {
        setIsAdmin(false);
      }
    } catch (err) {
      console.error('Failed to change status:', err);
    } finally {
      setAdminActionLoading(false);
    }
  }

  // Clock ticker for live countdowns
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Initialize or fetch user session (migrating legacy localStorage tokens to HttpOnly cookie)
  const initSession = useCallback(async () => {
    try {
      const legacyToken = localStorage.getItem('vkeiba_token');
      let res = await fetch('/api/auth/session');

      if (res.status === 401 && legacyToken) {
        res = await fetch('/api/auth/session', {
          headers: { 'x-user-token': legacyToken },
        });
      }

      if (res.ok) {
        const data = await res.json();
        if (legacyToken) localStorage.removeItem('vkeiba_token');
        if (data.user) {
          setUser(data.user);
          setClubs(data.clubs || []);
          return;
        }
      }

      if (legacyToken) {
        localStorage.removeItem('vkeiba_token');
      }

      const createRes = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      if (createRes.ok) {
        const data = await createRes.json();
        if (data.user) {
          setUser(data.user);
          setClubs(data.clubs || []);
        }
      }
    } catch (err) {
      console.error('Failed to init session:', err);
    }
  }, []);

  // Fetch races & pools
  const fetchRaces = useCallback(async () => {
    try {
      const res = await fetch('/api/races');
      const data = await res.json();
      if (data.races) {
        setRaces(data.races);
        if (data.races.length > 0) {
          setSelectedRaceId(prev => prev || data.races[0].id);
        }
      }
    } catch (err) {
      console.error('Failed to fetch races:', err);
    }
  }, []);

  // Fetch user bets
  const fetchMyBets = useCallback(async () => {
    try {
      const res = await fetch('/api/bets');
      if (!res.ok) return;
      const data = await res.json();
      if (data.bets) {
        setMyBets(data.bets);
      }
    } catch (err) {
      console.error('Failed to fetch bets:', err);
    }
  }, []);

  useEffect(() => {
    initSession();
    fetchRaces();
    fetchMyBets();

    // Poll for live pool updates and race state changes while tab is visible
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchRaces();
      fetchMyBets();
    }, 8000);

    const handleVisibilityChange = () => {
      if (!document.hidden) {
        fetchRaces();
        fetchMyBets();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [initSession, fetchRaces, fetchMyBets]);

  async function handleManualRefresh() {
    setRefreshing(true);
    await Promise.all([initSession(), fetchRaces(), fetchMyBets()]);
    setRefreshing(false);
  }

  const activeRace = races.find(r => r.id === selectedRaceId) || races[0] || null;

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans selection:bg-emerald-500 selection:text-black">
      <Navbar
        user={user}
        clubs={clubs}
        onOpenSync={() => setIsSyncOpen(true)}
        onOpenProfile={() => setIsProfileOpen(true)}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Top Race Switcher Banner */}
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6 bg-zinc-900/60 p-3 rounded-2xl border border-zinc-800">
          <div className="flex items-center space-x-2 overflow-x-auto py-1">
            <span className="text-xs font-bold text-zinc-400 uppercase tracking-wider pl-2 pr-1">Card:</span>
            {races.map(r => {
              const isSelected = r.id === activeRace?.id;
              return (
                <button
                  key={r.id}
                  onClick={() => {
                    setSelectedRaceId(r.id);
                    setSelectedHorse(null);
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all flex items-center space-x-1.5 ${
                    isSelected
                      ? 'bg-emerald-600 text-white shadow-md shadow-emerald-950'
                      : 'bg-zinc-800/80 text-zinc-300 hover:bg-zinc-700 hover:text-white'
                  }`}
                >
                  <span>{getRaceCode(r)}</span>
                  {r.post_time && (
                    <span className="text-[10px] opacity-75 font-mono ml-0.5">
                      {r.post_time}
                    </span>
                  )}
                  <span
                    className={`w-2 h-2 rounded-full ${
                      r.status === 'OPEN'
                        ? 'bg-emerald-400'
                        : r.status === 'LOCKED'
                        ? 'bg-amber-400'
                        : 'bg-zinc-500'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          <div className="flex items-center space-x-3">
            <button
              onClick={handleManualRefresh}
              className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors text-xs flex items-center space-x-1.5"
              title="Refresh odds & pools"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh Pools</span>
            </button>
            <Link
              href="/leaderboard"
              className="px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-300 hover:bg-amber-500/20 text-xs font-semibold flex items-center space-x-1.5 transition-colors"
            >
              <Trophy className="w-3.5 h-3.5" />
              <span>Leaderboard</span>
            </Link>
          </div>
        </div>

        {activeRace && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column: Live Video + Paddock Cards */}
            <div className="lg:col-span-8 space-y-6">
              {/* Live Video Embed */}
              <LiveStreamEmbed
                streamType={activeRace.stream_type}
                streamUrl={activeRace.stream_url}
              />

              {/* Race Title & Live Parimutuel Pool Summary */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-4 mb-4">
                  <div>
                    <div className="flex items-center space-x-2">
                      <span className="px-2 py-0.5 rounded-md bg-zinc-800 text-amber-400 font-mono font-bold text-xs">
                        {getRaceCode(activeRace)}
                      </span>
                      <h1 className="text-xl font-black text-white tracking-tight">{activeRace.name}</h1>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 mt-1">
                      <p className="text-xs text-zinc-400">{activeRace.track_name}</p>
                      {activeRace.post_time && (
                        <span className="text-xs font-mono text-amber-400 font-semibold bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                          ⏰ Post: {activeRace.post_time} JST
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Status Badge & Admin Overrides */}
                  <div className="flex flex-wrap items-center gap-2">
                    {(() => {
                      const countdown = getRaceCountdown(activeRace, now);
                      const isPostTimeReached = countdown?.passed;

                      if (activeRace.status === 'OPEN' && !isPostTimeReached) {
                        return (
                          <div className="flex items-center space-x-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold">
                            <Flame className="w-4 h-4 text-emerald-400 animate-pulse" />
                            <span>WAGERING OPEN</span>
                            {countdown && (
                              <span className="font-mono text-emerald-300 bg-emerald-950/80 px-2 py-0.5 rounded-full border border-emerald-500/30">
                                ⏱️ Closes in {countdown.text}
                              </span>
                            )}
                          </div>
                        );
                      }

                      if (activeRace.status === 'LOCKED' || (activeRace.status === 'OPEN' && isPostTimeReached)) {
                        return (
                          <div className="flex items-center space-x-1.5 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-bold">
                            <Lock className="w-4 h-4 text-amber-400" />
                            <span>POST TIME REACHED — LOCKED</span>
                          </div>
                        );
                      }

                      return (
                        <div className="flex items-center space-x-1.5 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/30 text-purple-400 text-xs font-bold">
                          <CheckCircle2 className="w-4 h-4 text-purple-400" />
                          <span>OFFICIAL RESULTS</span>
                        </div>
                      );
                    })()}

                    {/* Admin Instant Override Buttons */}
                    {isAdmin && activeRace.status === 'OPEN' && (
                      <button
                        onClick={() => handleAdminStatusChange(activeRace.id, 'LOCKED')}
                        disabled={adminActionLoading}
                        className="px-3 py-1.5 bg-gradient-to-r from-amber-500/25 to-red-600/30 hover:from-amber-500/40 hover:to-red-600/50 border border-amber-500/40 text-amber-200 hover:text-white text-xs font-bold rounded-full flex items-center space-x-1.5 transition-all shadow-md cursor-pointer disabled:opacity-50"
                        title="Admin Override: Instantly lock gates and close all wagering right now"
                      >
                        <Lock className="w-3.5 h-3.5 text-amber-400" />
                        <span>⚡ Close Instantly (Admin)</span>
                      </button>
                    )}

                    {isAdmin && activeRace.status === 'LOCKED' && (
                      <button
                        onClick={() => handleAdminStatusChange(activeRace.id, 'OPEN')}
                        disabled={adminActionLoading}
                        className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-300 hover:text-white text-xs font-bold rounded-full flex items-center space-x-1.5 transition-all cursor-pointer disabled:opacity-50"
                        title="Admin Override: Re-open gates for wagering"
                      >
                        <Unlock className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Re-Open Gates</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Pool Display Badges */}
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                  <div className="p-2 bg-zinc-950/80 rounded-xl border border-zinc-800/80">
                    <span className="text-[9px] text-zinc-400 uppercase font-mono block">Win (単勝)</span>
                    <span className="text-xs font-bold text-emerald-400 font-mono">
                      {(activeRace.pools?.win || 0).toLocaleString()} PTS
                    </span>
                  </div>
                  <div className="p-2 bg-zinc-950/80 rounded-xl border border-zinc-800/80">
                    <span className="text-[9px] text-zinc-400 uppercase font-mono block">Place (複勝)</span>
                    <span className="text-xs font-bold text-teal-400 font-mono">
                      {(activeRace.pools?.place || 0).toLocaleString()} PTS
                    </span>
                  </div>
                  <div className="p-2 bg-zinc-950/80 rounded-xl border border-zinc-800/80">
                    <span className="text-[9px] text-zinc-400 uppercase font-mono block">Quinella (馬連)</span>
                    <span className="text-xs font-bold text-cyan-400 font-mono">
                      {(activeRace.pools?.quinella || 0).toLocaleString()} PTS
                    </span>
                  </div>
                  <div className="p-2 bg-zinc-950/80 rounded-xl border border-zinc-800/80">
                    <span className="text-[9px] text-zinc-400 uppercase font-mono block">Wide (ワイド)</span>
                    <span className="text-xs font-bold text-indigo-400 font-mono">
                      {(activeRace.pools?.wide || 0).toLocaleString()} PTS
                    </span>
                  </div>
                  <div className="p-2 bg-zinc-950/80 rounded-xl border border-zinc-800/80">
                    <span className="text-[9px] text-zinc-400 uppercase font-mono block">Exacta (馬単)</span>
                    <span className="text-xs font-bold text-blue-400 font-mono">
                      {(activeRace.pools?.exacta || 0).toLocaleString()} PTS
                    </span>
                  </div>
                  <div className="p-2 bg-zinc-950/80 rounded-xl border border-zinc-800/80">
                    <span className="text-[9px] text-zinc-400 uppercase font-mono block">Trio (3連複)</span>
                    <span className="text-xs font-bold text-violet-400 font-mono">
                      {(activeRace.pools?.trio || 0).toLocaleString()} PTS
                    </span>
                  </div>
                  <div className="p-2 bg-zinc-950/80 rounded-xl border border-zinc-800/80">
                    <span className="text-[9px] text-zinc-400 uppercase font-mono block">Trifecta (3連単)</span>
                    <span className="text-xs font-bold text-amber-400 font-mono">
                      {(activeRace.pools?.trifecta || 0).toLocaleString()} PTS
                    </span>
                  </div>
                </div>
              </div>

              {/* Horse Paddock List */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden shadow-xl">
                <div className="px-5 py-3.5 border-b border-zinc-800 bg-zinc-950/50 flex items-center justify-between">
                  <span className="font-bold text-sm text-zinc-200">The Runners & Morning Odds</span>
                  <span className="text-xs text-zinc-400 font-mono">Click runner to pick on slip</span>
                </div>

                <div className="divide-y divide-zinc-800/60">
                  {activeRace.horses?.map(horse => {
                    const isSelected = selectedHorse?.id === horse.id;
                    return (
                      <div
                        key={horse.id}
                        onClick={() => {
                          setSelectedHorse(horse);
                          setRightColTab('slip');
                        }}
                        className={`p-4 flex items-center justify-between hover:bg-zinc-800/40 cursor-pointer transition-colors ${
                          isSelected ? 'bg-zinc-800/80 border-l-4 border-emerald-500' : ''
                        }`}
                      >
                        <div className="flex items-center space-x-3.5">
                          {/* Post position badge with silk color */}
                          <div
                            style={{ backgroundColor: horse.silk_color }}
                            className="w-8 h-8 rounded-lg flex items-center justify-center font-black text-white shadow-md text-sm shrink-0 border border-white/20"
                          >
                            {horse.post_position}
                          </div>

                          <div>
                            <div className="font-bold text-sm text-white flex items-center space-x-2">
                              <span>{horse.name}</span>
                              {isSelected && (
                                <span className="text-[10px] bg-emerald-500/20 text-emerald-400 px-1.5 py-0.5 rounded font-bold uppercase">
                                  Selected
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-zinc-400 flex items-center space-x-2">
                              <span>Jockey: {horse.jockey}</span>
                            </div>
                          </div>
                        </div>

                        {/* Morning line odds */}
                        <div className="text-right">
                          <span className="text-[10px] text-zinc-400 block font-mono">M/L Odds</span>
                          <span className="font-mono font-bold text-amber-300 text-sm">
                            {horse.morning_line_odds.toFixed(1)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right Column: Betting Slip & Paddock Live Chat */}
            <div className="lg:col-span-4">
              <div className="sticky top-20 space-y-3">
                {/* Switcher Tab */}
                <div className="grid grid-cols-2 p-1 bg-zinc-900 border border-zinc-800 rounded-xl text-xs font-bold shadow-lg">
                  <button
                    onClick={() => setRightColTab('slip')}
                    className={`py-2 rounded-lg transition-all flex items-center justify-center space-x-1.5 cursor-pointer ${
                      rightColTab === 'slip'
                        ? 'bg-emerald-600 text-white shadow-md'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <span>🎟️ Betting Slip</span>
                  </button>
                  <button
                    onClick={() => setRightColTab('chat')}
                    className={`py-2 rounded-lg transition-all flex items-center justify-center space-x-1.5 cursor-pointer ${
                      rightColTab === 'chat'
                        ? 'bg-emerald-600 text-white shadow-md'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    <span>💬 Paddock Chat</span>
                  </button>
                </div>

                {rightColTab === 'slip' ? (
                  <BettingSlip
                    race={activeRace}
                    user={user}
                    myBets={myBets.filter(b => b.race_id === activeRace.id)}
                    selectedHorse={selectedHorse}
                    onSelectHorse={setSelectedHorse}
                    onBetPlaced={newBalance => {
                      setUser(prev => (prev ? { ...prev, balance: newBalance } : null));
                      fetchRaces();
                      fetchMyBets();
                    }}
                  />
                ) : (
                  <PaddockChat user={user} />
                )}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Device Sync Modal */}
      <DeviceSyncModal
        isOpen={isSyncOpen}
        onClose={() => setIsSyncOpen(false)}
        user={user}
        onUserSynced={newUser => {
          setUser(newUser);
          fetchMyBets();
        }}
      />

      {/* Profile & Club Selector Modal */}
      {isProfileOpen && (
        <ProfileModal
          isOpen={isProfileOpen}
          onClose={() => setIsProfileOpen(false)}
          user={user}
          clubs={clubs}
          onProfileUpdated={updated => setUser(updated)}
        />
      )}
    </div>
  );
}
