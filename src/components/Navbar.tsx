'use client';

import React from 'react';
import Link from 'next/link';
import { User, Club } from '@/lib/types';
import { Smartphone, Trophy, ShieldAlert, Coins, UserCircle2 } from 'lucide-react';

interface NavbarProps {
  user: User | null;
  clubs: Club[];
  onOpenSync: () => void;
  onOpenProfile: () => void;
}

export default function Navbar({ user, clubs, onOpenSync, onOpenProfile }: NavbarProps) {
  const currentClub = clubs.find(c => c.id === user?.club_id);

  return (
    <header className="sticky top-0 z-40 bg-zinc-950/80 backdrop-blur-md border-b border-zinc-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        {/* Brand */}
        <div className="flex items-center space-x-6">
          <Link href="/" className="flex items-center space-x-2.5 group">
            <span className="text-2xl p-1.5 rounded-lg bg-emerald-950/80 border border-emerald-500/30 group-hover:border-emerald-500 transition-colors">
              🏇
            </span>
            <div className="flex flex-col">
              <span className="font-black text-xl tracking-tight bg-gradient-to-r from-emerald-400 via-teal-300 to-amber-300 bg-clip-text text-transparent">
                vKeiba
              </span>
              <span className="text-[10px] text-zinc-400 font-mono tracking-wider uppercase -mt-1">
                Virtual Paddock & Tote
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center space-x-1">
            <Link
              href="/"
              className="px-3 py-1.5 rounded-md text-sm font-medium text-zinc-200 hover:text-white hover:bg-zinc-800/60 transition-colors"
            >
              Race Paddock
            </Link>
            <Link
              href="/leaderboard"
              className="px-3 py-1.5 rounded-md text-sm font-medium text-zinc-400 hover:text-white hover:bg-zinc-800/60 transition-colors flex items-center space-x-1.5"
            >
              <Trophy className="w-4 h-4 text-amber-400" />
              <span>Leaderboard</span>
            </Link>
          </nav>
        </div>

        {/* Right side: Chip Balance, Club Badge, Device Sync, Profile */}
        <div className="flex items-center space-x-3">
          {/* Balance chip badge */}
          <div className="flex items-center space-x-1.5 bg-gradient-to-r from-amber-500/10 via-amber-400/20 to-amber-500/10 border border-amber-500/30 px-3 py-1.5 rounded-full shadow-inner shadow-amber-500/10">
            <Coins className="w-4 h-4 text-amber-400 animate-pulse" />
            <span className="font-mono font-bold text-amber-300 text-sm">
              {user ? Math.floor(user.balance).toLocaleString() : '...'}
            </span>
            <span className="text-[11px] text-amber-400/70 font-semibold uppercase">PTS</span>
          </div>

          {/* Club & Profile Button */}
          <button
            onClick={onOpenProfile}
            className="flex items-center space-x-2 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 px-2.5 py-1.5 rounded-lg text-xs transition-colors"
            title="Edit Profile & Club"
          >
            {currentClub?.badge ? (
              <span className="text-sm">{currentClub.badge}</span>
            ) : currentClub ? (
              <span
                style={{ backgroundColor: currentClub.color }}
                className="w-2.5 h-2.5 rounded-full inline-block"
              />
            ) : (
              <span className="text-sm">🐎</span>
            )}
            <span className="font-medium text-zinc-300 max-w-[100px] truncate hidden sm:inline">
              {user?.display_name || 'Anonymous'}
            </span>
            <UserCircle2 className="w-3.5 h-3.5 text-zinc-500" />
          </button>

          {/* Sync across devices button */}
          <button
            onClick={onOpenSync}
            className="flex items-center space-x-1.5 bg-zinc-900 hover:bg-zinc-800 hover:border-emerald-500/50 border border-zinc-700/80 px-2.5 py-1.5 rounded-lg text-xs text-zinc-300 transition-colors"
            title="Link another phone or PC"
          >
            <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden sm:inline">Sync Device</span>
          </button>

          {/* Admin link */}
          <Link
            href="/admin"
            className="p-1.5 rounded-lg text-zinc-500 hover:text-amber-400 hover:bg-zinc-900 transition-colors"
            title="Admin Suite"
          >
            <ShieldAlert className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </header>
  );
}
