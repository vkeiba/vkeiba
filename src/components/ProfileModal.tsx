'use client';

import React, { useState } from 'react';
import { X, UserCheck, Shield } from 'lucide-react';
import { User, Club } from '@/lib/types';

interface ProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  clubs: Club[];
  onProfileUpdated: (updatedUser: User) => void;
}

export default function ProfileModal({
  isOpen,
  onClose,
  user,
  clubs,
  onProfileUpdated,
}: ProfileModalProps) {
  const [displayName, setDisplayName] = useState(user?.display_name || '');
  const [selectedClub, setSelectedClub] = useState(user?.club_id || clubs[0]?.id || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!displayName.trim()) {
      setError('Please provide a nickname');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: localStorage.getItem('vkeiba_token'),
          display_name: displayName.trim(),
          club_id: selectedClub,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update profile');

      onProfileUpdated(data.user);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error updating profile');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between p-5 border-b border-zinc-800">
          <div className="flex items-center space-x-2">
            <Shield className="w-5 h-5 text-amber-400" />
            <h2 className="font-bold text-white text-base">Trainer & Club Profile</h2>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-4">
          {error && <div className="p-2.5 bg-red-950/60 border border-red-500/30 rounded-lg text-xs text-red-300">{error}</div>}

          <div>
            <label className="block text-xs font-semibold text-zinc-300 uppercase tracking-wider mb-1.5">
              Anonymous Handle
            </label>
            <input
              type="text"
              maxLength={20}
              value={displayName}
              onChange={e => setDisplayName(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-700 rounded-xl text-white text-sm focus:outline-none focus:border-amber-400"
              placeholder="e.g. LuckyStallion"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 uppercase tracking-wider mb-2">
              Club Affiliation
            </label>
            <div className="space-y-2">
              {clubs.map(c => {
                const isSelected = selectedClub === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedClub(c.id)}
                    className={`w-full flex items-center justify-between p-3 rounded-xl border text-left text-xs transition-colors ${
                      isSelected
                        ? 'border-amber-400/80 bg-amber-500/10 text-white'
                        : 'border-zinc-800 bg-zinc-950/50 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                    }`}
                  >
                    <div className="flex items-center space-x-2.5">
                      {c.badge ? (
                        <span className="text-lg">{c.badge}</span>
                      ) : (
                        <span
                          style={{ backgroundColor: c.color }}
                          className="w-3.5 h-3.5 rounded-full inline-block shrink-0"
                        />
                      )}
                      <div>
                        <div className="font-bold text-zinc-200">{c.name}</div>
                        {c.description && <div className="text-[11px] text-zinc-400">{c.description}</div>}
                      </div>
                    </div>
                    {isSelected && <span className="text-amber-400 font-bold">Selected</span>}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full mt-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold rounded-xl text-sm transition-colors shadow-lg shadow-amber-500/20 flex items-center justify-center space-x-2 disabled:opacity-50"
          >
            <UserCheck className="w-4 h-4" />
            <span>{loading ? 'Saving...' : 'Save Profile'}</span>
          </button>
        </form>
      </div>
    </div>
  );
}
