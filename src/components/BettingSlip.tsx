'use client';

import React, { useState, useEffect } from 'react';
import { Race, Horse, User, Bet, BetType } from '@/lib/types';
import { Ticket, Coins, CheckCircle, Clock, AlertTriangle, ArrowRight, Sparkles } from 'lucide-react';
import confetti from 'canvas-confetti';

interface BettingSlipProps {
  race: Race | null;
  user: User | null;
  myBets: Bet[];
  selectedHorse: Horse | null;
  onSelectHorse: (horse: Horse | null) => void;
  onBetPlaced: (newBalance: number) => void;
}

interface BetTypeDef {
  type: BetType;
  label: string;
  kanji: string;
  desc: string;
  count: number;
  exact: boolean;
}

const BET_TYPES: BetTypeDef[] = [
  { type: 'WIN', label: 'Win', kanji: '単勝', desc: '1st place', count: 1, exact: true },
  { type: 'PLACE', label: 'Place', kanji: '複勝', desc: 'Top 3 finish', count: 1, exact: false },
  { type: 'QUINELLA', label: 'Quinella', kanji: '馬連', desc: '1st & 2nd (Any order)', count: 2, exact: false },
  { type: 'WIDE', label: 'Wide', kanji: 'ワイド', desc: '2 in Top 3 (Any order)', count: 2, exact: false },
  { type: 'EXACTA', label: 'Exacta', kanji: '馬単', desc: '1st & 2nd (Exact order)', count: 2, exact: true },
  { type: 'TRIO', label: 'Trio', kanji: '3連複', desc: 'Top 3 (Any order)', count: 3, exact: false },
  { type: 'TRIFECTA', label: 'Trifecta', kanji: '3連単', desc: 'Top 3 (Exact order)', count: 3, exact: true },
];

export default function BettingSlip({
  race,
  user,
  myBets,
  selectedHorse,
  onSelectHorse,
  onBetPlaced,
}: BettingSlipProps) {
  const [activeTab, setActiveTab] = useState<BetType>('WIN');
  const [stake, setStake] = useState<string>('50');

  // Selected runner post positions
  const [firstPick, setFirstPick] = useState<number | null>(null);
  const [secondPick, setSecondPick] = useState<number | null>(null);
  const [thirdPick, setThirdPick] = useState<number | null>(null);

  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [viewTab, setViewTab] = useState<'slip' | 'my_bets'>('slip');

  const horses = race?.horses || [];
  const currentBetDef = BET_TYPES.find(b => b.type === activeTab) || BET_TYPES[0];

  // When selectedHorse from paddock changes, assign to the next empty slot
  useEffect(() => {
    if (!selectedHorse) return;
    const pos = selectedHorse.post_position;

    if (currentBetDef.count === 1) {
      setFirstPick(pos);
    } else if (currentBetDef.count === 2) {
      if (!firstPick) {
        setFirstPick(pos);
      } else if (!secondPick && firstPick !== pos) {
        setSecondPick(pos);
      } else {
        setFirstPick(pos);
        setSecondPick(null);
      }
    } else if (currentBetDef.count === 3) {
      if (!firstPick) {
        setFirstPick(pos);
      } else if (!secondPick && firstPick !== pos) {
        setSecondPick(pos);
      } else if (!thirdPick && firstPick !== pos && secondPick !== pos) {
        setThirdPick(pos);
      } else {
        setFirstPick(pos);
        setSecondPick(null);
        setThirdPick(null);
      }
    }
  }, [selectedHorse, activeTab]);

  // Clock ticker for live countdown to post time
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const numStake = Number(stake);
  const isValidStake =
    Number.isFinite(numStake) && numStake >= 1 && Math.round(numStake * 100) / 100 === numStake;
  const isPostTimePassed = race?.closes_at ? now >= new Date(race.closes_at).getTime() : false;
  const isLocked = !race || race.status !== 'OPEN' || isPostTimePassed;

  // Construct formatted selection
  let formattedSelection = '';
  let selectionSummary = '';

  if (currentBetDef.count === 1 && firstPick) {
    formattedSelection = `${firstPick}`;
    const h = horses.find(h => h.post_position === firstPick);
    selectionSummary = `#${firstPick} ${h?.name || ''}`;
  } else if (currentBetDef.count === 2 && firstPick && secondPick) {
    if (currentBetDef.exact) {
      formattedSelection = `${firstPick}-${secondPick}`;
      selectionSummary = `1st: #${firstPick} ➔ 2nd: #${secondPick}`;
    } else {
      // Unordered: sort numerically
      const sorted = [firstPick, secondPick].sort((a, b) => a - b);
      formattedSelection = sorted.join('-');
      selectionSummary = `#${sorted[0]} & #${sorted[1]} (Any Order)`;
    }
  } else if (currentBetDef.count === 3 && firstPick && secondPick && thirdPick) {
    if (currentBetDef.exact) {
      formattedSelection = `${firstPick}-${secondPick}-${thirdPick}`;
      selectionSummary = `1st: #${firstPick} ➔ 2nd: #${secondPick} ➔ 3rd: #${thirdPick}`;
    } else {
      const sorted = [firstPick, secondPick, thirdPick].sort((a, b) => a - b);
      formattedSelection = sorted.join('-');
      selectionSummary = `#${sorted[0]}, #${sorted[1]}, #${sorted[2]} (Any Order)`;
    }
  }

  const isValidSelection = Boolean(formattedSelection);

  async function handlePlaceBet() {
    if (!race || !user) return;
    if (!isValidSelection) {
      setMessage({ type: 'error', text: 'Please complete your runner selections first.' });
      return;
    }
    if (!isValidStake) {
      setMessage({ type: 'error', text: 'Enter a valid chip stake (minimum 1 PTS, up to 2 decimals).' });
      return;
    }
    if (numStake > user.balance) {
      setMessage({ type: 'error', text: 'Insufficient chips in your bankroll.' });
      return;
    }

    setLoading(true);
    setMessage(null);

    try {
      const res = await fetch('/api/bets', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          race_id: race.id,
          bet_type: activeTab,
          selection: formattedSelection,
          stake: numStake,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to place bet');

      setMessage({ type: 'success', text: `Bet placed: ${numStake} PTS on ${currentBetDef.label} (${currentBetDef.kanji})!` });
      onBetPlaced(data.new_balance);

      confetti({ particleCount: 35, spread: 50, origin: { y: 0.8 } });

      setFirstPick(null);
      setSecondPick(null);
      setThirdPick(null);
      onSelectHorse(null);
    } catch (err: unknown) {
      setMessage({ type: 'error', text: err instanceof Error ? err.message : 'Error placing bet' });
    } finally {
      setLoading(false);
    }
  }

  const quickStakes = [10, 50, 100, 250, 500];

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-zinc-800 bg-zinc-950/70">
        <div className="flex items-center space-x-2">
          <Ticket className="w-5 h-5 text-emerald-400" />
          <span className="font-bold text-white text-sm">Keiba Tote Betting Slip</span>
        </div>
        <div className="flex space-x-1 bg-zinc-900 p-1 rounded-lg border border-zinc-800 text-xs">
          <button
            onClick={() => setViewTab('slip')}
            className={`px-3 py-1 rounded-md font-medium transition-colors ${
              viewTab === 'slip' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Slip
          </button>
          <button
            onClick={() => setViewTab('my_bets')}
            className={`px-3 py-1 rounded-md font-medium transition-colors flex items-center space-x-1 ${
              viewTab === 'my_bets' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <span>My Bets</span>
            {myBets.length > 0 && (
              <span className="bg-emerald-500/20 text-emerald-400 px-1.5 py-0.2 rounded-full text-[10px] font-bold">
                {myBets.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {viewTab === 'my_bets' ? (
        <div className="p-4 space-y-3 max-h-[550px] overflow-y-auto">
          {myBets.length === 0 ? (
            <div className="text-center py-8 text-xs text-zinc-500">
              No bets placed yet. Pick runners from the paddock!
            </div>
          ) : (
            myBets.map(b => (
              <div
                key={b.id}
                className={`p-3 rounded-xl border text-xs flex flex-col space-y-1.5 ${
                  b.status === 'WON'
                    ? 'border-emerald-500/50 bg-emerald-950/20'
                    : b.status === 'LOST'
                    ? 'border-zinc-800 bg-zinc-950/40 opacity-70'
                    : 'border-zinc-700 bg-zinc-950/60'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-1.5 font-bold">
                    <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-[10px] text-amber-300">
                      {b.bet_type}
                    </span>
                    <span className="text-zinc-200">#{b.selection}</span>
                  </div>
                  <span
                    className={`font-semibold uppercase text-[10px] px-2 py-0.5 rounded-full ${
                      b.status === 'WON'
                        ? 'bg-emerald-500/20 text-emerald-400 font-bold'
                        : b.status === 'LOST'
                        ? 'bg-zinc-800 text-zinc-400'
                        : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {b.status}
                  </span>
                </div>
                <div className="flex items-center justify-between text-zinc-400 text-[11px]">
                  <span>Stake: {b.stake} PTS</span>
                  {b.status === 'WON' && (
                    <span className="text-emerald-400 font-bold flex items-center space-x-1">
                      <Sparkles className="w-3 h-3" />
                      <span>Payout: +{b.payout} PTS</span>
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="p-4 space-y-4">
          {/* Bet Type Tabs (Full JRA Suite) */}
          <div>
            <div className="grid grid-cols-4 gap-1 bg-zinc-950 p-1 rounded-xl border border-zinc-800 text-[11px] font-bold mb-1">
              {BET_TYPES.slice(0, 4).map(b => (
                <button
                  key={b.type}
                  onClick={() => {
                    setActiveTab(b.type);
                    setFirstPick(null);
                    setSecondPick(null);
                    setThirdPick(null);
                    setMessage(null);
                  }}
                  className={`py-1.5 rounded-lg transition-all text-center flex flex-col items-center ${
                    activeTab === b.type
                      ? 'bg-emerald-600 text-white shadow-md'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span>{b.label}</span>
                  <span className="text-[9px] opacity-70">{b.kanji}</span>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-1 bg-zinc-950 p-1 rounded-xl border border-zinc-800 text-[11px] font-bold">
              {BET_TYPES.slice(4).map(b => (
                <button
                  key={b.type}
                  onClick={() => {
                    setActiveTab(b.type);
                    setFirstPick(null);
                    setSecondPick(null);
                    setThirdPick(null);
                    setMessage(null);
                  }}
                  className={`py-1.5 rounded-lg transition-all text-center flex flex-col items-center ${
                    activeTab === b.type
                      ? 'bg-emerald-600 text-white shadow-md'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <span>{b.label}</span>
                  <span className="text-[9px] opacity-70">{b.kanji}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Description of Bet Type */}
          <div className="text-[11px] text-zinc-400 bg-zinc-950/50 px-3 py-1.5 rounded-lg border border-zinc-800/80 flex items-center justify-between">
            <span className="font-semibold text-zinc-300">{currentBetDef.label} ({currentBetDef.kanji}):</span>
            <span className="text-amber-400/90">{currentBetDef.desc}</span>
          </div>

          {/* Runner Selection Pickers */}
          <div className="bg-zinc-950/70 p-3.5 rounded-xl border border-zinc-800/80 space-y-2.5">
            <div className="text-xs font-semibold text-zinc-300 uppercase tracking-wider flex items-center justify-between">
              <span>Runner Selection</span>
              <span className="text-[10px] text-zinc-500 lowercase">click horses in paddock</span>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs p-2 bg-zinc-900 rounded-lg border border-zinc-800">
                <span className="text-zinc-400 font-medium">
                  {currentBetDef.exact ? '1st Place:' : 'Horse 1:'}
                </span>
                <span className="font-bold text-amber-400">
                  {firstPick ? `#${firstPick} ${horses.find(h => h.post_position === firstPick)?.name}` : 'Click 1st horse'}
                </span>
              </div>

              {currentBetDef.count >= 2 && (
                <div className="flex items-center justify-between text-xs p-2 bg-zinc-900 rounded-lg border border-zinc-800">
                  <span className="text-zinc-400 font-medium">
                    {currentBetDef.exact ? '2nd Place:' : 'Horse 2:'}
                  </span>
                  <span className="font-bold text-blue-400">
                    {secondPick ? `#${secondPick} ${horses.find(h => h.post_position === secondPick)?.name}` : 'Click 2nd horse'}
                  </span>
                </div>
              )}

              {currentBetDef.count >= 3 && (
                <div className="flex items-center justify-between text-xs p-2 bg-zinc-900 rounded-lg border border-zinc-800">
                  <span className="text-zinc-400 font-medium">
                    {currentBetDef.exact ? '3rd Place:' : 'Horse 3:'}
                  </span>
                  <span className="font-bold text-emerald-400">
                    {thirdPick ? `#${thirdPick} ${horses.find(h => h.post_position === thirdPick)?.name}` : 'Click 3rd horse'}
                  </span>
                </div>
              )}
            </div>

            {selectionSummary && (
              <div className="text-[11px] text-zinc-300 bg-zinc-900/90 px-2.5 py-1.5 rounded-md font-mono border border-zinc-800 flex items-center justify-between">
                <span>Ticket:</span>
                <span className="text-emerald-400 font-bold">{selectionSummary}</span>
              </div>
            )}
          </div>

          {/* Stake Input */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-400 font-semibold uppercase tracking-wider">Wager Stake</span>
              <span className="text-zinc-500">
                Max: <span className="font-bold text-zinc-300">{Math.floor(user?.balance || 0)} PTS</span>
              </span>
            </div>

            <div className="relative">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <Coins className="w-4 h-4 text-amber-400" />
              </div>
              <input
                type="number"
                min="1"
                max={user?.balance || 1000}
                value={stake}
                onChange={e => setStake(e.target.value)}
                placeholder="0"
                className="w-full pl-9 pr-14 py-2.5 bg-zinc-950 border border-zinc-700 rounded-xl text-white font-mono text-base focus:outline-none focus:border-emerald-500"
              />
              <span className="absolute inset-y-0 right-0 pr-3 flex items-center text-xs text-zinc-500 font-bold">
                PTS
              </span>
            </div>

            {/* Quick Stake Buttons */}
            <div className="grid grid-cols-6 gap-1">
              {quickStakes.map(amt => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setStake(amt.toString())}
                  className="py-1.5 bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 hover:text-white rounded-lg text-xs font-mono font-semibold transition-colors"
                >
                  +{amt}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setStake(Math.floor(user?.balance || 0).toString())}
                className="py-1.5 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 rounded-lg text-xs font-mono font-bold transition-colors"
              >
                Max
              </button>
            </div>
          </div>

          {/* Status Message */}
          {message && (
            <div
              className={`p-3 rounded-xl text-xs flex items-center space-x-2 ${
                message.type === 'success'
                  ? 'bg-emerald-950/60 border border-emerald-500/40 text-emerald-300'
                  : 'bg-red-950/60 border border-red-500/40 text-red-300'
              }`}
            >
              {message.type === 'success' ? (
                <CheckCircle className="w-4 h-4 shrink-0 text-emerald-400" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 text-red-400" />
              )}
              <span>{message.text}</span>
            </div>
          )}

          {/* Lock notice or Submit button */}
          {isLocked ? (
            <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-300 text-xs flex items-center justify-center space-x-2 font-medium">
              <Clock className="w-4 h-4 text-amber-400" />
              <span>
                {race?.status === 'SETTLED'
                  ? 'Official results declared. Race is finished.'
                  : isPostTimePassed
                  ? `Post time reached (${race?.post_time ? race.post_time + ' JST' : 'Scheduled start'}). Gates LOCKED!`
                  : 'Wagers are LOCKED for this race.'}
              </span>
            </div>
          ) : (
            <button
              onClick={handlePlaceBet}
              disabled={loading || !isValidSelection || !isValidStake}
              className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-sm transition-all shadow-lg shadow-emerald-900/40 flex items-center justify-center space-x-2 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <span>
                {loading
                  ? 'Submitting Wager...'
                  : `Place ${currentBetDef.label} Bet (${isValidStake ? numStake : 0} PTS)`}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
