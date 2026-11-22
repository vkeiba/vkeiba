'use client';

import React, { useState, useEffect } from 'react';
import { X, Smartphone, ArrowRight, Copy, Check, Clock, ShieldCheck, AlertCircle } from 'lucide-react';
import { User } from '@/lib/types';

interface DeviceSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  onUserSynced: (newUser: User, newToken: string) => void;
}

export default function DeviceSyncModal({
  isOpen,
  onClose,
  user,
  onUserSynced,
}: DeviceSyncModalProps) {
  const [tab, setTab] = useState<'generate' | 'enter'>('generate');
  const [code, setCode] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [inputCode, setInputCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Countdown timer for generated code
  useEffect(() => {
    if (!expiresAt) return;

    const interval = setInterval(() => {
      const remaining = Math.max(0, Math.floor((expiresAt - Date.now()) / 1000));
      setTimeLeft(remaining);
      if (remaining <= 0) {
        setCode(null);
        setExpiresAt(null);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [expiresAt]);

  if (!isOpen) return null;

  async function handleGenerateCode() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/sync/generate', {
        method: 'POST',
        headers: {
          'x-user-token': localStorage.getItem('vkeiba_token') || '',
        },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to generate code');

      setCode(data.code);
      setExpiresAt(data.expires_at);
      setTimeLeft(Math.floor((data.expires_at - Date.now()) / 1000));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error generating code');
    } finally {
      setLoading(false);
    }
  }

  async function handleClaimCode(e: React.FormEvent) {
    e.preventDefault();
    if (inputCode.trim().length !== 6) {
      setError('Please enter a 6-digit number');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/sync/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: inputCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to claim code');

      localStorage.setItem('vkeiba_token', data.token);
      onUserSynced(data.user, data.token);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error linking account');
    } finally {
      setLoading(false);
    }
  }

  function handleCopy() {
    if (!code) return;
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-zinc-800">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 bg-emerald-500/10 rounded-xl border border-emerald-500/20 text-emerald-400">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-white text-base">Device Sync</h2>
              <p className="text-xs text-zinc-400">Share your chips & bets between phone & PC</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab switch */}
        <div className="grid grid-cols-2 p-1.5 bg-zinc-950/60 border-b border-zinc-800 text-xs font-semibold">
          <button
            onClick={() => { setTab('generate'); setError(null); }}
            className={`py-2 rounded-lg transition-colors ${
              tab === 'generate'
                ? 'bg-zinc-800 text-white shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Export from This Device
          </button>
          <button
            onClick={() => { setTab('enter'); setError(null); }}
            className={`py-2 rounded-lg transition-colors ${
              tab === 'enter'
                ? 'bg-zinc-800 text-white shadow'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Import to This Device
          </button>
        </div>

        {/* Content */}
        <div className="p-6">
          {error && (
            <div className="mb-4 p-3 bg-red-950/60 border border-red-500/30 rounded-xl text-red-300 text-xs flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          {tab === 'generate' ? (
            <div className="space-y-4 text-center">
              <div className="text-xs text-zinc-300 text-left bg-zinc-950/50 p-3 rounded-xl border border-zinc-800/80">
                <span className="font-semibold text-emerald-400">Current Balance: </span>
                {user?.balance.toLocaleString()} PTS
                <br />
                <span className="text-zinc-400">
                  Generate a one-time 6-digit sync code and enter it on your other device within 5 minutes.
                </span>
              </div>

              {code ? (
                <div className="p-5 bg-zinc-950 rounded-2xl border border-zinc-800 flex flex-col items-center justify-center space-y-3">
                  <span className="text-xs text-zinc-500 uppercase tracking-widest font-mono">Sync Code</span>
                  <div className="flex items-center space-x-3">
                    <span className="font-mono text-3xl font-black tracking-widest text-emerald-400">
                      {code.slice(0, 3)} {code.slice(3)}
                    </span>
                    <button
                      onClick={handleCopy}
                      className="p-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg transition-colors"
                      title="Copy Code"
                    >
                      {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                  <div className="flex items-center space-x-1.5 text-xs text-amber-400/90 font-mono">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Expires in {formatTime(timeLeft)}</span>
                  </div>
                </div>
              ) : (
                <button
                  onClick={handleGenerateCode}
                  disabled={loading}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl text-sm transition-colors shadow-lg shadow-emerald-900/30 flex items-center justify-center space-x-2 disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{loading ? 'Generating...' : 'Generate 6-Digit Code'}</span>
                </button>
              )}
            </div>
          ) : (
            <form onSubmit={handleClaimCode} className="space-y-4">
              <div className="text-xs text-zinc-400">
                Enter the 6-digit code shown on your primary device to link your profile and chips here.
              </div>

              <div>
                <input
                  type="text"
                  maxLength={6}
                  placeholder="e.g. 482910"
                  value={inputCode}
                  onChange={e => setInputCode(e.target.value.replace(/\D/g, ''))}
                  className="w-full text-center tracking-widest font-mono text-2xl py-3 px-4 bg-zinc-950 border border-zinc-700 rounded-xl text-white placeholder-zinc-600 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                />
              </div>

              <button
                type="submit"
                disabled={loading || inputCode.length !== 6}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-xl text-sm transition-colors shadow-lg shadow-emerald-900/30 flex items-center justify-center space-x-2 disabled:opacity-50"
              >
                <span>{loading ? 'Linking...' : 'Link This Device'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
