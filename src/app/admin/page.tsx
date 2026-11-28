'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ShieldAlert,
  Lock,
  Unlock,
  CheckCircle2,
  Plus,
  Trash2,
  Tv,
  Sparkles,
  RefreshCw,
  FileText,
  HelpCircle,
  Wand2,
  Shield,
  Edit2,
  Users,
  Globe,
  Download,
  Calendar,
  CheckSquare,
  Square,
  Layers,
  ExternalLink,
} from 'lucide-react';
import { Race, Horse, Club, getRaceCode } from '@/lib/types';
import { NetkeibaDayRaceSummary, NetkeibaDayVenue } from '@/lib/netkeiba';
import confetti from 'canvas-confetti';

const PRESET_RACES = [
  {
    name: 'The Japan Cup (2400m Turf G1)',
    track: 'Tokyo Racecourse — Left Handed Turf, Firm',
    horses: [
      { post_position: 1, name: 'Special Week', jockey: 'Y. Take', silk_color: '#dc2626', morning_line_odds: 2.8 },
      { post_position: 2, name: 'Silence Suzuka', jockey: 'H. Uemura', silk_color: '#2563eb', morning_line_odds: 3.2 },
      { post_position: 3, name: 'Tokai Teio', jockey: 'T. Yasuda', silk_color: '#16a34a', morning_line_odds: 4.5 },
      { post_position: 4, name: 'Mejiro McQueen', jockey: 'N. Sugai', silk_color: '#ca8a04', morning_line_odds: 5.0 },
      { post_position: 5, name: 'Oguri Cap', jockey: 'K. Ando', silk_color: '#9333ea', morning_line_odds: 7.2 },
      { post_position: 6, name: 'Gold Ship', jockey: 'H. Uchida', silk_color: '#0891b2', morning_line_odds: 9.0 },
      { post_position: 7, name: 'Daiwa Scarlet', jockey: 'K. Ando', silk_color: '#ea580c', morning_line_odds: 11.5 },
      { post_position: 8, name: 'Vodka', jockey: 'H. Shii', silk_color: '#e11d48', morning_line_odds: 13.0 },
    ],
  },
  {
    name: 'The Arima Kinen Grand Prix (2500m Turf G1)',
    track: 'Nakayama Racecourse — Right Handed Turf',
    horses: [
      { post_position: 1, name: 'Kitasan Black', jockey: 'Y. Take', silk_color: '#000000', morning_line_odds: 2.2 },
      { post_position: 2, name: 'Satono Diamond', jockey: 'C. Lemaire', silk_color: '#2563eb', morning_line_odds: 3.4 },
      { post_position: 3, name: 'Gold Actor', jockey: 'H. Yoshida', silk_color: '#ca8a04', morning_line_odds: 5.5 },
      { post_position: 4, name: 'Marialite', jockey: 'K. Ebina', silk_color: '#ec4899', morning_line_odds: 8.0 },
      { post_position: 5, name: 'Cheval Grand', jockey: 'Y. Fukunaga', silk_color: '#16a34a', morning_line_odds: 9.5 },
      { post_position: 6, name: 'Sound of Earth', jockey: 'M. Demuro', silk_color: '#0891b2', morning_line_odds: 14.0 },
      { post_position: 7, name: 'Mikki Queen', jockey: 'S. Hamanaka', silk_color: '#dc2626', morning_line_odds: 16.0 },
      { post_position: 8, name: 'Rainbow Line', jockey: 'Y. Iwata', silk_color: '#9333ea', morning_line_odds: 22.0 },
    ],
  },
  {
    name: 'Takarazuka Kinen (2200m Turf G1)',
    track: 'Hanshin Racecourse — Inner Turf Loop',
    horses: [
      { post_position: 1, name: 'Chrono Genesis', jockey: 'C. Soumillon', silk_color: '#dc2626', morning_line_odds: 2.5 },
      { post_position: 2, name: 'Rey de Oro', jockey: 'C. Lemaire', silk_color: '#2563eb', morning_line_odds: 3.8 },
      { post_position: 3, name: 'Almond Eye', jockey: 'C. Lemaire', silk_color: '#16a34a', morning_line_odds: 4.2 },
      { post_position: 4, name: 'Lys Gracieux', jockey: 'D. Lane', silk_color: '#ca8a04', morning_line_odds: 5.0 },
      { post_position: 5, name: 'Kiseki', jockey: 'Y. Kawada', silk_color: '#9333ea', morning_line_odds: 7.5 },
      { post_position: 6, name: 'Suave Richard', jockey: 'M. Demuro', silk_color: '#0891b2', morning_line_odds: 10.0 },
    ],
  },
];

const PRESET_BADGES = ['🌟', '👑', '🍀', '🔥', '🐎', '🌸', '⚡', '💎', '🦅', '🐺', '🌙', '⚔️'];

export default function AdminPage() {
  const [adminKey, setAdminKey] = useState('');
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [adminTab, setAdminTab] = useState<'races' | 'clubs'>('races');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState(false);

  // Race data
  const [races, setRaces] = useState<Race[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Club data
  const [clubs, setClubs] = useState<(Club & { member_count?: number })[]>([]);
  const [isClubModalOpen, setIsClubModalOpen] = useState(false);
  const [editingClub, setEditingClub] = useState<Club | null>(null);
  const [clubName, setClubName] = useState('');
  const [clubBadge, setClubBadge] = useState('🌟');
  const [clubColor, setClubColor] = useState('#3b82f6');
  const [clubDesc, setClubDesc] = useState('');

  // Settlement modal state
  const [settlingRace, setSettlingRace] = useState<Race | null>(null);
  const [firstPlace, setFirstPlace] = useState('');
  const [secondPlace, setSecondPlace] = useState('');
  const [thirdPlace, setThirdPlace] = useState('');
  const [settlementReport, setSettlementReport] = useState<unknown | null>(null);

  // Create Race form state
  const [isCreating, setIsCreating] = useState(false);
  const [newRaceNum, setNewRaceNum] = useState('11');
  const [newRaceName, setNewRaceName] = useState(PRESET_RACES[0].name);
  const [newTrackName, setNewTrackName] = useState(PRESET_RACES[0].track);
  const [newPostTime, setNewPostTime] = useState('');
  const [newStreamType, setNewStreamType] = useState<'youtube' | 'kick' | 'none'>('kick');
  const [newStreamUrl, setNewStreamUrl] = useState('https://player.kick.com/b01doghos');
  const [newHorses, setNewHorses] = useState<Partial<Horse>[]>(PRESET_RACES[0].horses);

  // Bulk paste drawer
  const [bulkText, setBulkText] = useState('');
  const [showBulkPaste, setShowBulkPaste] = useState(false);

  // Netkeiba link import
  const [netkeibaUrl, setNetkeibaUrl] = useState('');
  const [importingNetkeiba, setImportingNetkeiba] = useState(false);

  async function handleImportNetkeiba() {
    if (!netkeibaUrl.trim()) return;
    setImportingNetkeiba(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/import/netkeiba', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': adminKey,
        },
        body: JSON.stringify({ url: netkeibaUrl.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to import from Netkeiba');

      const r = data.race;
      setNewRaceNum(r.race_number.toString());
      setNewRaceName(r.name);
      setNewTrackName(r.track_name);
      if (r.post_time) setNewPostTime(r.post_time);
      setNewHorses(r.horses);
      setNetkeibaUrl('');
      confetti({ particleCount: 40, spread: 60, origin: { y: 0.7 } });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error importing race');
    } finally {
      setImportingNetkeiba(false);
    }
  }

  // Batch Race Deletion state
  const [selectedAdminRaceIds, setSelectedAdminRaceIds] = useState<string[]>([]);
  const [deletingBatch, setDeletingBatch] = useState(false);

  // Netkeiba Batch Day Import state
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [batchDayUrl, setBatchDayUrl] = useState('https://en.netkeiba.com/race/race_list.html?kaisai_id=2026030306&kaisai_date=20261123&jyo_cd=03');
  const [scanningBatch, setScanningBatch] = useState(false);
  const [executingBatch, setExecutingBatch] = useState(false);
  const [batchVenue, setBatchVenue] = useState('');
  const [batchDate, setBatchDate] = useState('');
  const [scannedVenues, setScannedVenues] = useState<NetkeibaDayVenue[]>([]);
  const [activeVenueCode, setActiveVenueCode] = useState<string>('03');
  const [scannedRaces, setScannedRaces] = useState<NetkeibaDayRaceSummary[]>([]);
  const [selectedRaceIds, setSelectedRaceIds] = useState<string[]>([]);
  const [batchStreamType, setBatchStreamType] = useState<'kick' | 'youtube' | 'none'>('kick');
  const [batchStreamUrl, setBatchStreamUrl] = useState('https://player.kick.com/b01doghos');
  const [batchSuccessMsg, setBatchSuccessMsg] = useState<string | null>(null);

  async function handleScanBatch(customUrl?: string) {
    const urlToScan = customUrl || batchDayUrl;
    if (!urlToScan.trim()) return;
    setScanningBatch(true);
    setError(null);
    setBatchSuccessMsg(null);
    try {
      const res = await fetch('/api/admin/import/batch-list', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': adminKey,
        },
        body: JSON.stringify({ url: urlToScan.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to scan Netkeiba day card');

      setBatchVenue(data.venue || 'Fukushima');
      setBatchDate(data.date || '');
      setScannedVenues(data.venues || []);
      const defCode = data.default_venue_code || data.venues?.[0]?.code || '03';
      setActiveVenueCode(defCode);
      setScannedRaces(data.races || []);
      setSelectedRaceIds((data.races || []).map((r: NetkeibaDayRaceSummary) => r.race_id));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error scanning day card');
    } finally {
      setScanningBatch(false);
    }
  }

  function switchVenueTab(vCode: string) {
    setActiveVenueCode(vCode);
    if (vCode === 'ALL') {
      const allRaces = scannedVenues.flatMap(v => v.races);
      setScannedRaces(allRaces);
      setSelectedRaceIds(allRaces.map(r => r.race_id));
      setBatchVenue('All Tracks');
    } else {
      const found = scannedVenues.find(v => v.code === vCode);
      if (found) {
        setScannedRaces(found.races);
        setSelectedRaceIds(found.races.map(r => r.race_id));
        setBatchVenue(found.name);
      }
    }
  }

  function toggleRaceSelection(rid: string) {
    setSelectedRaceIds(prev =>
      prev.includes(rid) ? prev.filter(id => id !== rid) : [...prev, rid]
    );
  }

  function selectAllRaces() {
    setSelectedRaceIds(scannedRaces.map(r => r.race_id));
  }

  function deselectAllRaces() {
    setSelectedRaceIds([]);
  }

  async function handleExecuteBatchImport() {
    if (selectedRaceIds.length === 0) return;
    setExecutingBatch(true);
    setError(null);
    setBatchSuccessMsg(null);
    try {
      const res = await fetch('/api/admin/import/batch-exec', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': adminKey,
        },
        body: JSON.stringify({
          race_ids: selectedRaceIds,
          stream_type: batchStreamType,
          stream_url: batchStreamUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to batch import races');

      setBatchSuccessMsg(`Successfully imported ${data.count} race(s) for ${batchVenue}!`);
      confetti({ particleCount: 70, spread: 80, origin: { y: 0.6 } });
      await fetchRaces();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error importing batch races');
    } finally {
      setExecutingBatch(false);
    }
  }

  useEffect(() => {
    const saved = sessionStorage.getItem('vkeiba_admin_key') || localStorage.getItem('vkeiba_admin_key');
    if (saved) {
      setAdminKey(saved);
      fetch('/api/admin/verify', { headers: { 'x-admin-key': saved } })
        .then(res => {
          if (res.ok) {
            setIsAuthenticated(true);
          } else {
            sessionStorage.removeItem('vkeiba_admin_key');
            localStorage.removeItem('vkeiba_admin_key');
            setIsAuthenticated(false);
          }
        })
        .catch(() => {
          setIsAuthenticated(false);
        });
    }
  }, []);

  async function fetchRaces() {
    setLoading(true);
    try {
      const res = await fetch('/api/races');
      const data = await res.json();
      if (data.races) setRaces(data.races);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }

  async function fetchClubs() {
    try {
      const res = await fetch('/api/admin/clubs', {
        headers: { 'x-admin-key': adminKey },
      });
      const data = await res.json();
      if (data.clubs) setClubs(data.clubs);
    } catch (err) {
      console.error(err);
    }
  }

  useEffect(() => {
    if (isAuthenticated) {
      fetchRaces();
      fetchClubs();
    }
  }, [isAuthenticated]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    const key = adminKey.trim();
    if (!key) return;
    setLoginError(null);
    setLoggingIn(true);
    try {
      const res = await fetch('/api/admin/verify', {
        headers: { 'x-admin-key': key },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Invalid Admin Secret key. Default: vkeiba2026');
      }
      sessionStorage.setItem('vkeiba_admin_key', key);
      localStorage.setItem('vkeiba_admin_key', key);
      setIsAuthenticated(true);
    } catch (err: unknown) {
      setLoginError(err instanceof Error ? err.message : 'Invalid Admin Secret key (Default: vkeiba2026)');
    } finally {
      setLoggingIn(false);
    }
  }

  function loadPreset(presetIndex: number) {
    const p = PRESET_RACES[presetIndex];
    setNewRaceName(p.name);
    setNewTrackName(p.track);
    setNewHorses(p.horses);
  }

  function handleParseBulkText() {
    if (!bulkText.trim()) return;
    const lines = bulkText.trim().split('\n');
    const parsed: Partial<Horse>[] = [];
    const colors = ['#dc2626', '#2563eb', '#16a34a', '#ca8a04', '#9333ea', '#0891b2', '#ea580c', '#e11d48'];

    lines.forEach((line, index) => {
      const clean = line.replace(/^\d+[\.\)\-\s]+/, '').trim();
      const parts = clean.split(/[|,]/).map(p => p.trim());
      const name = parts[0] || `Runner #${index + 1}`;
      const jockey = parts[1] || 'JRA Jockey';
      const odds = parseFloat(parts[2]) || 5.0;

      parsed.push({
        post_position: index + 1,
        name,
        jockey,
        morning_line_odds: odds,
        silk_color: colors[index % colors.length],
      });
    });

    if (parsed.length > 0) {
      setNewHorses(parsed);
      setShowBulkPaste(false);
      setBulkText('');
    }
  }

  async function handleUpdateStatus(raceId: string, status: 'OPEN' | 'LOCKED') {
    setError(null);
    try {
      const res = await fetch(`/api/admin/races/${raceId}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': adminKey,
        },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update status');

      fetchRaces();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error updating status');
    }
  }

  async function handleDeleteRace(raceId: string, raceName: string) {
    if (!confirm(`Are you sure you want to delete "${raceName}"? Player balances and earnings are preserved, and any pending bets will be refunded in full.`)) return;
    setError(null);
    try {
      const res = await fetch(`/api/admin/races/${raceId}`, {
        method: 'DELETE',
        headers: {
          'x-admin-key': adminKey,
        },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete race');

      fetchRaces();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error deleting race');
    }
  }

  function toggleAdminRaceSelect(id: string) {
    setSelectedAdminRaceIds(prev =>
      prev.includes(id) ? prev.filter(rId => rId !== id) : [...prev, id]
    );
  }

  function selectAllAdminRaces() {
    setSelectedAdminRaceIds(races.map(r => r.id));
  }

  function deselectAllAdminRaces() {
    setSelectedAdminRaceIds([]);
  }

  async function handleBatchDeleteRaces(targetIds?: string[]) {
    const idsToDelete = targetIds || selectedAdminRaceIds;
    if (idsToDelete.length === 0) return;

    const count = idsToDelete.length;
    const confirmMsg = `Are you sure you want to batch delete ${count} race(s)?\n\n• Settled race winnings and player balances are 100% PRESERVED.\n• Any pending bets on open races will be automatically refunded in full.`;
    if (!confirm(confirmMsg)) return;

    setDeletingBatch(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/races/batch-delete', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': adminKey,
        },
        body: JSON.stringify({ race_ids: idsToDelete }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete races');

      setSelectedAdminRaceIds(prev => prev.filter(id => !idsToDelete.includes(id)));
      await fetchRaces();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error batch deleting races');
    } finally {
      setDeletingBatch(false);
    }
  }

  function handleDeleteAllSettled() {
    const settledIds = races.filter(r => r.status === 'SETTLED').map(r => r.id);
    if (settledIds.length === 0) return;
    handleBatchDeleteRaces(settledIds);
  }

  async function handleSettleRace(e: React.FormEvent) {
    e.preventDefault();
    if (!settlingRace) return;
    setError(null);
    setLoading(true);

    try {
      const res = await fetch(`/api/admin/races/${settlingRace.id}/settle`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': adminKey,
        },
        body: JSON.stringify({
          first_horse_id: firstPlace,
          second_horse_id: secondPlace,
          third_horse_id: thirdPlace,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to settle race');

      setSettlementReport(data);
      confetti({ particleCount: 70, spread: 80, origin: { y: 0.6 } });
      fetchRaces();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error settling race');
    } finally {
      setLoading(false);
    }
  }

  async function handleCreateRace(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch('/api/admin/races', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-key': adminKey,
        },
        body: JSON.stringify({
          race_number: Number(newRaceNum),
          name: newRaceName,
          track_name: newTrackName,
          stream_type: newStreamType,
          stream_url: newStreamUrl,
          post_time: newPostTime.trim() || undefined,
          horses: newHorses,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create race');

      setIsCreating(false);
      fetchRaces();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error creating race');
    } finally {
      setLoading(false);
    }
  }

  // Club Operations
  function openNewClubModal() {
    setEditingClub(null);
    setClubName('');
    setClubBadge('🌟');
    setClubColor('#3b82f6');
    setClubDesc('');
    setIsClubModalOpen(true);
  }

  function openEditClubModal(club: Club) {
    setEditingClub(club);
    setClubName(club.name);
    setClubBadge(club.badge);
    setClubColor(club.color);
    setClubDesc(club.description || '');
    setIsClubModalOpen(true);
  }

  async function handleSaveClub(e: React.FormEvent) {
    e.preventDefault();
    if (!clubName.trim()) return;
    setError(null);

    try {
      if (editingClub) {
        // Update
        const res = await fetch(`/api/admin/clubs/${editingClub.id}`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'x-admin-key': adminKey,
          },
          body: JSON.stringify({
            name: clubName.trim(),
            badge: (clubBadge || '').trim(),
            color: clubColor,
            description: clubDesc.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to update club');
      } else {
        // Create
        const res = await fetch('/api/admin/clubs', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-admin-key': adminKey,
          },
          body: JSON.stringify({
            name: clubName.trim(),
            badge: (clubBadge || '').trim(),
            color: clubColor,
            description: clubDesc.trim(),
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to create club');
      }

      setIsClubModalOpen(false);
      fetchClubs();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error saving club');
    }
  }

  async function handleDeleteClub(clubId: string, clubName: string) {
    if (!confirm(`Are you sure you want to delete "${clubName}"? Members will be reassigned to another active club.`)) return;
    setError(null);

    try {
      const res = await fetch(`/api/admin/clubs/${clubId}`, {
        method: 'DELETE',
        headers: { 'x-admin-key': adminKey },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete club');

      fetchClubs();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error deleting club');
    }
  }

  const addRunner = () => {
    const nextPos = newHorses.length + 1;
    const colors = ['#dc2626', '#2563eb', '#16a34a', '#ca8a04', '#9333ea', '#0891b2', '#ea580c', '#e11d48'];
    setNewHorses([
      ...newHorses,
      {
        post_position: nextPos,
        name: `Runner #${nextPos}`,
        jockey: 'Jockey Name',
        silk_color: colors[(nextPos - 1) % colors.length],
        morning_line_odds: 5.0,
      },
    ]);
  };

  const removeRunner = (index: number) => {
    if (newHorses.length <= 2) return;
    setNewHorses(newHorses.filter((_, i) => i !== index));
  };

  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center p-4">
        <form onSubmit={handleLogin} className="max-w-md w-full bg-zinc-900 border border-zinc-800 p-6 rounded-2xl space-y-4 shadow-2xl">
          <div className="flex items-center space-x-2 text-amber-400">
            <ShieldAlert className="w-6 h-6" />
            <h1 className="text-lg font-bold">vKeiba Admin Access</h1>
          </div>
          <p className="text-xs text-zinc-400">
            Enter your admin secret key to manage paddocks, lock races, and calculate parimutuel payouts. (Default: <code className="text-emerald-400">vkeiba2026</code>)
          </p>
          {loginError && (
            <div className="p-3 bg-red-950/80 border border-red-500/50 rounded-xl text-xs text-red-300 flex items-center justify-between">
              <span>{loginError}</span>
              <button
                type="button"
                onClick={() => { setAdminKey('vkeiba2026'); setLoginError(null); }}
                className="px-2 py-1 bg-red-900/80 hover:bg-red-800 text-white rounded text-[11px] font-bold cursor-pointer"
              >
                Use Default
              </button>
            </div>
          )}
          <input
            type="password"
            value={adminKey}
            onChange={e => { setAdminKey(e.target.value); setLoginError(null); }}
            placeholder="Admin Secret Key (e.g. vkeiba2026)"
            className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-700 rounded-xl text-white text-sm focus:outline-none focus:border-amber-400 font-mono"
          />
          <button
            type="submit"
            disabled={loggingIn || !adminKey.trim()}
            className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold rounded-xl text-sm transition-colors cursor-pointer disabled:opacity-50"
          >
            {loggingIn ? 'Verifying Key...' : 'Unlock Dashboard'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans">
      <header className="border-b border-zinc-800 bg-zinc-900/60 sticky top-0 z-20 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link
            href="/"
            className="flex items-center space-x-2 text-zinc-400 hover:text-white transition-colors text-sm font-semibold"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Paddock View</span>
          </Link>

          <div className="flex items-center space-x-2 text-amber-400 font-bold">
            <ShieldAlert className="w-5 h-5" />
            <span>Race Marshall Admin Suite</span>
          </div>

          <button
            onClick={() => {
              sessionStorage.removeItem('vkeiba_admin_key');
              localStorage.removeItem('vkeiba_admin_key');
              setIsAuthenticated(false);
            }}
            className="text-xs text-zinc-500 hover:text-zinc-300"
          >
            Logout
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {error && (
          <div className="p-4 bg-red-950/80 border border-red-500/50 rounded-xl text-xs text-red-300 flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            {error.includes('Unauthorized') && (
              <button
                onClick={() => {
                  sessionStorage.removeItem('vkeiba_admin_key');
                  localStorage.removeItem('vkeiba_admin_key');
                  setAdminKey('');
                  setIsAuthenticated(false);
                  setError(null);
                }}
                className="px-3 py-1 bg-red-800 hover:bg-red-700 text-white font-bold rounded-lg text-xs cursor-pointer"
              >
                Re-enter Admin Secret
              </button>
            )}
          </div>
        )}

        {/* Admin Navigation Tabs */}
        <div className="flex items-center justify-center">
          <div className="bg-zinc-900 p-1.5 rounded-2xl border border-zinc-800 flex space-x-1 shadow-lg">
            <button
              onClick={() => { setAdminTab('races'); setError(null); }}
              className={`px-5 py-2 rounded-xl text-xs font-bold transition-all flex items-center space-x-2 cursor-pointer ${
                adminTab === 'races'
                  ? 'bg-amber-500 text-zinc-950 shadow-md shadow-amber-500/20'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <span>🏇 Race Cards & Wagering</span>
            </button>
            <button
              onClick={() => { setAdminTab('clubs'); setError(null); }}
              className={`px-5 py-2 rounded-xl text-xs font-bold transition-all flex items-center space-x-2 cursor-pointer ${
                adminTab === 'clubs'
                  ? 'bg-emerald-500 text-zinc-950 shadow-md shadow-emerald-500/20'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Shield className="w-4 h-4" />
              <span>🛡️ Club Management ({clubs.length})</span>
            </button>
          </div>
        </div>

        {/* ================= TAB 1: RACES ================= */}
        {adminTab === 'races' && (
          <>
            {/* Quick Help Guide */}
            <div className="bg-zinc-900/80 border border-zinc-800 p-4 rounded-2xl flex items-start space-x-3 text-xs">
              <HelpCircle className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1 text-zinc-300">
                <span className="font-bold text-white block">How to Host & Manage Races:</span>
                <p className="text-zinc-400">
                  1. Click <strong className="text-emerald-400">+ Create New Race</strong> below. Pick a preset or enter runners, odds, and your Kick stream link.<br />
                  2. When horses approach the starting gate on stream, click <strong className="text-amber-400">Lock Gates</strong> to stop wagers.<br />
                  3. When the race ends, click <strong className="text-purple-400">Settle & Pay Out</strong>, pick 1st, 2nd, and 3rd place, and the system automatically divides all 7 pools among winners!
                </p>
              </div>
            </div>

            {/* Action Header */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-black text-white">Active Races & Pools</h2>
                <p className="text-xs text-zinc-400">Monitor live pools, lock betting, and declare official results</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={fetchRaces}
                  className="p-2.5 bg-zinc-900 hover:bg-zinc-800 rounded-xl border border-zinc-800 text-zinc-400 hover:text-white"
                  title="Refresh races"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                </button>
                <button
                  onClick={() => {
                    setShowBatchModal(true);
                    setBatchSuccessMsg(null);
                    setError(null);
                  }}
                  className="px-4 py-2 bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-zinc-950 font-black rounded-xl text-xs flex items-center space-x-2 shadow-lg shadow-amber-950/50 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-zinc-950" />
                  <span>⚡ Batch Import Day Card</span>
                </button>
                <button
                  onClick={() => {
                    setNewRaceNum((races.length + 1).toString());
                    setIsCreating(true);
                  }}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs flex items-center space-x-2 shadow-lg shadow-emerald-950 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>+ Create Single Race</span>
                </button>
              </div>
            </div>

            {/* Batch Selection Toolbar */}
            {races.length > 0 && (
              <div className="bg-zinc-900 border border-zinc-800 p-3 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center space-x-3">
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedAdminRaceIds.length === races.length) {
                        deselectAllAdminRaces();
                      } else {
                        selectAllAdminRaces();
                      }
                    }}
                    className="flex items-center space-x-2 text-zinc-300 hover:text-white cursor-pointer select-none"
                  >
                    <input
                      type="checkbox"
                      checked={selectedAdminRaceIds.length === races.length && races.length > 0}
                      onChange={() => {}}
                      className="rounded border-zinc-700 text-amber-500 focus:ring-amber-500 cursor-pointer"
                    />
                    <span className="font-semibold">
                      {selectedAdminRaceIds.length === races.length && races.length > 0
                        ? 'Deselect All'
                        : `Select All (${races.length})`}
                    </span>
                  </button>

                  {selectedAdminRaceIds.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 font-bold text-[11px] border border-amber-500/30">
                      {selectedAdminRaceIds.length} Selected
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedAdminRaceIds.length > 0 && (
                    <button
                      onClick={() => handleBatchDeleteRaces()}
                      disabled={deletingBatch}
                      className="px-3.5 py-1.5 bg-red-600 hover:bg-red-500 text-white font-bold rounded-xl text-xs flex items-center space-x-1.5 shadow-lg shadow-red-950 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Selected ({selectedAdminRaceIds.length})</span>
                    </button>
                  )}

                  {races.some(r => r.status === 'SETTLED') && (
                    <button
                      onClick={handleDeleteAllSettled}
                      disabled={deletingBatch}
                      className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white font-semibold rounded-xl text-xs flex items-center space-x-1.5 transition-colors cursor-pointer"
                      title="Remove all settled races from the paddock"
                    >
                      <span>🧹 Clean Settled ({races.filter(r => r.status === 'SETTLED').length})</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Races List */}
            <div className="space-y-4">
              {races.map(race => (
                <div
                  key={race.id}
                  className={`rounded-2xl p-5 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4 transition-all border ${
                    selectedAdminRaceIds.includes(race.id)
                      ? 'bg-zinc-900 border-amber-500/50 shadow-amber-950/20'
                      : 'bg-zinc-900 border-zinc-800'
                  }`}
                >
                  <div className="flex items-start space-x-3 w-full md:w-auto">
                    <div className="pt-1 shrink-0">
                      <input
                        type="checkbox"
                        checked={selectedAdminRaceIds.includes(race.id)}
                        onChange={() => toggleAdminRaceSelect(race.id)}
                        className="rounded border-zinc-700 text-amber-500 focus:ring-amber-500 cursor-pointer"
                      />
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-center space-x-2">
                        <span className="px-2 py-0.5 rounded bg-zinc-800 text-amber-400 font-mono font-bold text-xs">
                          {getRaceCode(race)}
                        </span>
                        <h3 className="font-bold text-base text-white">{race.name}</h3>
                        <span
                          className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full ${
                            race.status === 'OPEN'
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                              : race.status === 'LOCKED'
                              ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                              : 'bg-purple-500/20 text-purple-400 border border-purple-500/30'
                          }`}
                        >
                          {race.status}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-400">
                        {race.track_name} • {race.horses?.length || 0} Runners
                        {race.post_time && (
                          <span className="ml-2 font-mono text-amber-400 font-bold bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                            ⏰ Post: {race.post_time} JST
                          </span>
                        )}
                      </p>
                      <div className="text-[11px] text-zinc-500 font-mono flex flex-wrap gap-x-3 gap-y-1 pt-1">
                        <span>Win: {(race.pools?.win || 0).toLocaleString()}</span>
                        <span>Quinella: {(race.pools?.quinella || 0).toLocaleString()}</span>
                        <span>Wide: {(race.pools?.wide || 0).toLocaleString()}</span>
                        <span>Exacta: {(race.pools?.exacta || 0).toLocaleString()}</span>
                        <span>Trio: {(race.pools?.trio || 0).toLocaleString()}</span>
                        <span>Trifecta: {(race.pools?.trifecta || 0).toLocaleString()}</span>
                      </div>
                    </div>
                  </div>

                  {/* Status Action Buttons */}
                  <div className="flex items-center space-x-2 w-full md:w-auto">
                    {race.status === 'OPEN' && (
                      <button
                        onClick={() => handleUpdateStatus(race.id, 'LOCKED')}
                        className="flex-1 md:flex-none px-4 py-2 bg-gradient-to-r from-amber-500/25 to-red-500/25 hover:from-amber-500/35 hover:to-red-500/35 border border-amber-500/50 hover:border-red-500/60 text-amber-200 hover:text-red-100 font-bold rounded-xl text-xs flex items-center justify-center space-x-1.5 transition-all shadow-md shadow-amber-950 cursor-pointer"
                        title="Override scheduled post time and close betting instantly"
                      >
                        <Lock className="w-3.5 h-3.5 text-amber-400" />
                        <span>Close Instantly (Override Time)</span>
                      </button>
                    )}

                    {race.status === 'LOCKED' && (
                      <>
                        <button
                          onClick={() => handleUpdateStatus(race.id, 'OPEN')}
                          className="flex-1 md:flex-none px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold rounded-xl text-xs flex items-center justify-center space-x-1 transition-colors cursor-pointer"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          <span>Re-Open</span>
                        </button>
                        <button
                          onClick={() => {
                            setSettlingRace(race);
                            setFirstPlace('');
                            setSecondPlace('');
                            setThirdPlace('');
                            setSettlementReport(null);
                          }}
                          className="flex-1 md:flex-none px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-xl text-xs flex items-center justify-center space-x-1.5 transition-colors shadow-lg shadow-purple-950 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Settle & Pay Out</span>
                        </button>
                      </>
                    )}

                    {race.status === 'SETTLED' && (
                      <span className="text-xs text-zinc-500 font-mono italic px-2">
                        Settled
                      </span>
                    )}

                    <button
                      onClick={() => handleDeleteRace(race.id, race.name)}
                      className="p-2 bg-zinc-800/80 hover:bg-red-500/20 text-zinc-500 hover:text-red-400 rounded-xl transition-colors cursor-pointer"
                      title="Delete race"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {/* ================= TAB 2: CLUBS ================= */}
        {adminTab === 'clubs' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-black text-white">Club Derby Management</h2>
                <p className="text-xs text-zinc-400">Add, rename, or rebrand rival clubs for bettors to join</p>
              </div>

              <button
                onClick={openNewClubModal}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs flex items-center space-x-2 shadow-lg shadow-emerald-950 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>+ Add New Club</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {clubs.map(club => (
                <div
                  key={club.id}
                  className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 shadow-xl flex flex-col justify-between space-y-4 hover:border-zinc-700 transition-colors"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-3">
                        {club.badge ? (
                          <span className="text-2xl p-2 bg-zinc-950 rounded-xl border border-zinc-800">
                            {club.badge}
                          </span>
                        ) : (
                          <span
                            style={{ backgroundColor: `${club.color}25`, borderColor: `${club.color}50`, color: club.color }}
                            className="w-11 h-11 rounded-xl border flex items-center justify-center font-bold font-mono text-sm uppercase shrink-0"
                          >
                            {club.name.slice(0, 2)}
                          </span>
                        )}
                        <div>
                          <h3 className="font-bold text-white text-base">{club.name}</h3>
                          <div className="flex items-center space-x-2 mt-0.5">
                            <span
                              style={{ backgroundColor: club.color }}
                              className="w-2.5 h-2.5 rounded-full inline-block"
                            />
                            <span className="text-[10px] text-zinc-400 font-mono uppercase">{club.color}</span>
                            {!club.badge && (
                              <span className="text-[10px] text-zinc-500 font-mono italic">(No emoji)</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {club.description && (
                      <p className="text-xs text-zinc-400 line-clamp-2">{club.description}</p>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-zinc-800/80 text-xs">
                    <span className="text-zinc-500 font-mono flex items-center space-x-1">
                      <Users className="w-3.5 h-3.5" />
                      <span>{club.member_count ?? 0} Bettors</span>
                    </span>

                    <div className="flex items-center space-x-1.5">
                      <button
                        onClick={() => openEditClubModal(club)}
                        className="p-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg transition-colors cursor-pointer"
                        title="Edit club"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteClub(club.id, club.name)}
                        className="p-1.5 bg-zinc-800 hover:bg-red-500/20 text-zinc-400 hover:text-red-400 rounded-lg transition-colors cursor-pointer"
                        title="Delete club"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ================= CLUB EDIT / CREATE MODAL ================= */}
        {isClubModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <div className="flex items-center space-x-2">
                  <Shield className="w-5 h-5 text-emerald-400" />
                  <h3 className="font-bold text-white text-base">
                    {editingClub ? `Edit ${editingClub.name}` : 'Create New Club'}
                  </h3>
                </div>
                <button onClick={() => setIsClubModalOpen(false)} className="text-zinc-400 hover:text-white">✕</button>
              </div>

              <form onSubmit={handleSaveClub} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-zinc-400 mb-1">Club Name</label>
                  <input
                    type="text"
                    value={clubName}
                    onChange={e => setClubName(e.target.value)}
                    placeholder="e.g. Team Diamond"
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-white text-xs"
                    required
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-zinc-400">Club Badge Emoji</label>
                    <span className="text-[10px] text-zinc-500 font-mono">Optional</span>
                  </div>
                  <div className="flex items-center space-x-2">
                    <input
                      type="text"
                      maxLength={4}
                      value={clubBadge}
                      onChange={e => setClubBadge(e.target.value)}
                      placeholder="None"
                      className="w-16 text-center text-lg py-1.5 bg-zinc-950 border border-zinc-700 rounded-lg text-white font-mono placeholder:text-zinc-600 placeholder:text-xs"
                    />
                    <div className="flex flex-wrap gap-1 items-center">
                      <button
                        type="button"
                        onClick={() => setClubBadge('')}
                        className={`px-2 py-1 rounded text-xs transition-colors flex items-center space-x-1 cursor-pointer ${
                          !clubBadge
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold'
                            : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-400'
                        }`}
                        title="No emoji for this club"
                      >
                        <span>🚫 No Emoji</span>
                      </button>
                      {PRESET_BADGES.map(b => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setClubBadge(b)}
                          className={`p-1 rounded text-sm transition-colors cursor-pointer ${
                            clubBadge === b ? 'bg-amber-500/20 border border-amber-500/40' : 'hover:bg-zinc-800'
                          }`}
                        >
                          {b}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-400 mb-1">Color (Hex)</label>
                  <div className="flex items-center space-x-2">
                    <input
                      type="color"
                      value={clubColor}
                      onChange={e => setClubColor(e.target.value)}
                      className="w-9 h-8 bg-transparent rounded cursor-pointer border border-zinc-700"
                    />
                    <input
                      type="text"
                      value={clubColor}
                      onChange={e => setClubColor(e.target.value)}
                      className="flex-1 px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-white text-xs font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-400 mb-1">Motto / Description</label>
                  <input
                    type="text"
                    value={clubDesc}
                    onChange={e => setClubDesc(e.target.value)}
                    placeholder="e.g. Unmatched elegance and staying power"
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-white text-xs"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs transition-colors shadow-lg cursor-pointer"
                >
                  {editingClub ? 'Save Club Changes' : 'Create Club'}
                </button>
              </form>
            </div>
          </div>
        )}

        {/* ================= CREATE RACE MODAL ================= */}
        {isCreating && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto p-6 shadow-2xl space-y-5">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <div className="flex items-center space-x-2">
                  <Plus className="w-5 h-5 text-emerald-400" />
                  <h3 className="font-bold text-lg text-white">Create New Race Paddock</h3>
                </div>
                <button onClick={() => setIsCreating(false)} className="text-zinc-400 hover:text-white">✕</button>
              </div>

              {/* Netkeiba URL Importer */}
              <div className="bg-gradient-to-r from-blue-950/40 via-indigo-950/30 to-zinc-950 p-3.5 rounded-xl border border-blue-500/30 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-blue-400 flex items-center space-x-1.5">
                    <Globe className="w-3.5 h-3.5" />
                    <span>Import Directly from Netkeiba:</span>
                  </span>
                  <span className="text-[10px] text-zinc-500 font-mono">e.g. en.netkeiba.com/race/shutuba.html?race_id=...</span>
                </div>
                <div className="flex items-center space-x-2">
                  <input
                    type="text"
                    value={netkeibaUrl}
                    onChange={e => setNetkeibaUrl(e.target.value)}
                    placeholder="Paste Netkeiba race link or ID (e.g. https://en.netkeiba.com/race/shutuba.html?race_id=202605050611)"
                    className="flex-1 px-3 py-2 bg-zinc-900 border border-zinc-700 rounded-lg text-white text-xs placeholder-zinc-500 focus:outline-none focus:border-blue-400 font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleImportNetkeiba}
                    disabled={importingNetkeiba || !netkeibaUrl.trim()}
                    className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-lg text-xs transition-colors flex items-center space-x-1.5 disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    <Download className={`w-3.5 h-3.5 ${importingNetkeiba ? 'animate-bounce' : ''}`} />
                    <span>{importingNetkeiba ? 'Importing...' : 'Fetch Card'}</span>
                  </button>
                </div>
              </div>

              {/* Quick Template Presets */}
              <div className="bg-zinc-950 p-3 rounded-xl border border-zinc-800/80 space-y-2">
                <span className="text-xs font-bold text-amber-400 flex items-center space-x-1.5">
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>One-Click G1 Presets (Fast Load):</span>
                </span>
                <div className="flex flex-wrap gap-2">
                  {PRESET_RACES.map((p, idx) => (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => loadPreset(idx)}
                      className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 rounded-lg text-xs font-medium transition-colors"
                    >
                      {p.name.split(' (')[0]}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setShowBulkPaste(!showBulkPaste)}
                    className="px-2.5 py-1 bg-indigo-950/70 border border-indigo-500/40 text-indigo-300 rounded-lg text-xs font-medium flex items-center space-x-1"
                  >
                    <FileText className="w-3 h-3" />
                    <span>Paste Horse List</span>
                  </button>
                </div>
              </div>

              {/* Bulk paste drawer */}
              {showBulkPaste && (
                <div className="p-3 bg-zinc-950 rounded-xl border border-indigo-500/40 space-y-2">
                  <label className="block text-xs font-semibold text-indigo-300">
                    Paste lines like: <code>Horse Name | Jockey | Odds</code> (one per line)
                  </label>
                  <textarea
                    rows={4}
                    value={bulkText}
                    onChange={e => setBulkText(e.target.value)}
                    placeholder={"Special Week | Y. Take | 2.8\nSilence Suzuka | H. Uemura | 3.5\nTokai Teio | T. Yasuda | 4.2"}
                    className="w-full px-3 py-2 bg-zinc-900 border border-zinc-700 rounded-lg text-xs text-white font-mono"
                  />
                  <div className="flex justify-end space-x-2">
                    <button
                      type="button"
                      onClick={() => setShowBulkPaste(false)}
                      className="px-3 py-1 text-xs text-zinc-400"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleParseBulkText}
                      className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-lg text-xs"
                    >
                      Import Horses
                    </button>
                  </div>
                </div>
              )}

              <form onSubmit={handleCreateRace} className="space-y-4">
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-400 mb-1">Race #</label>
                    <input
                      type="number"
                      value={newRaceNum}
                      onChange={e => setNewRaceNum(e.target.value)}
                      className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-white text-xs font-mono"
                      required
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs font-semibold text-zinc-400 mb-1">Race Name</label>
                    <input
                      type="text"
                      value={newRaceName}
                      onChange={e => setNewRaceName(e.target.value)}
                      className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-white text-xs"
                      required
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-zinc-400 mb-1">Track & Distance</label>
                    <input
                      type="text"
                      value={newTrackName}
                      onChange={e => setNewTrackName(e.target.value)}
                      className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-400 mb-1">Post Time (JST)</label>
                    <input
                      type="text"
                      value={newPostTime}
                      onChange={e => setNewPostTime(e.target.value)}
                      placeholder="e.g. 15:40"
                      className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-white text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-400 mb-1">Live Stream Feed</label>
                    <select
                      value={newStreamType}
                      onChange={e => setNewStreamType(e.target.value as 'youtube' | 'kick' | 'none')}
                      className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-white text-xs"
                    >
                      <option value="kick">Kick Stream</option>
                      <option value="youtube">YouTube Live</option>
                      <option value="none">No Video (Card only)</option>
                    </select>
                  </div>
                  <div className="col-span-2">
                    <label className="block text-xs font-semibold text-zinc-400 mb-1">Stream Channel / URL</label>
                    <input
                      type="text"
                      value={newStreamUrl}
                      onChange={e => setNewStreamUrl(e.target.value)}
                      placeholder="e.g. kick.com/channelname or youtube link"
                      className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-white text-xs"
                    />
                  </div>
                </div>

                {/* Runners */}
                <div className="space-y-2 pt-2 border-t border-zinc-800">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-zinc-300">Runners & Morning Odds ({newHorses.length})</label>
                    <button
                      type="button"
                      onClick={addRunner}
                      className="text-xs text-emerald-400 hover:text-emerald-300 font-bold"
                    >
                      + Add Runner
                    </button>
                  </div>

                  <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                    {newHorses.map((h, i) => (
                      <div key={i} className="flex items-center space-x-2 bg-zinc-950 p-2 rounded-lg border border-zinc-800 text-xs">
                        <span className="font-mono font-bold w-6 text-center text-amber-400">#{h.post_position}</span>
                        <input
                          type="text"
                          placeholder="Horse Name"
                          value={h.name}
                          onChange={e => {
                            const updated = [...newHorses];
                            updated[i].name = e.target.value;
                            setNewHorses(updated);
                          }}
                          className="flex-1 px-2 py-1 bg-zinc-900 border border-zinc-700 rounded text-white text-xs"
                          required
                        />
                        <input
                          type="text"
                          placeholder="Jockey"
                          value={h.jockey}
                          onChange={e => {
                            const updated = [...newHorses];
                            updated[i].jockey = e.target.value;
                            setNewHorses(updated);
                          }}
                          className="w-28 px-2 py-1 bg-zinc-900 border border-zinc-700 rounded text-white text-xs"
                        />
                        <input
                          type="number"
                          step="0.1"
                          placeholder="Odds"
                          value={h.morning_line_odds}
                          onChange={e => {
                            const updated = [...newHorses];
                            updated[i].morning_line_odds = Number(e.target.value);
                            setNewHorses(updated);
                          }}
                          className="w-16 px-2 py-1 bg-zinc-900 border border-zinc-700 rounded text-white text-xs font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => removeRunner(i)}
                          className="p-1 text-zinc-500 hover:text-red-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs transition-colors shadow-lg cursor-pointer"
                >
                  Publish Race to Paddock
                </button>
              </form>
            </div>
          </div>
        )}

        {/* ================= SETTLEMENT MODAL ================= */}
        {settlingRace && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <div>
                  <h3 className="font-bold text-white text-base">Settle {getRaceCode(settlingRace)}</h3>
                  <p className="text-xs text-zinc-400">{settlingRace.name}</p>
                </div>
                <button onClick={() => setSettlingRace(null)} className="text-zinc-400 hover:text-white">✕</button>
              </div>

              {!settlementReport ? (
                <form onSubmit={handleSettleRace} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-amber-400 mb-1">🥇 1st Place (Winner)</label>
                    <select
                      value={firstPlace}
                      onChange={e => setFirstPlace(e.target.value)}
                      className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-white text-xs"
                      required
                    >
                      <option value="">Select 1st Place Runner...</option>
                      {settlingRace.horses?.map(h => (
                        <option key={h.id} value={h.id}>#{h.post_position} - {h.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-blue-400 mb-1">🥈 2nd Place</label>
                    <select
                      value={secondPlace}
                      onChange={e => setSecondPlace(e.target.value)}
                      className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-white text-xs"
                      required
                    >
                      <option value="">Select 2nd Place Runner...</option>
                      {settlingRace.horses?.map(h => (
                        <option key={h.id} value={h.id}>#{h.post_position} - {h.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-emerald-400 mb-1">🥉 3rd Place</label>
                    <select
                      value={thirdPlace}
                      onChange={e => setThirdPlace(e.target.value)}
                      className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-lg text-white text-xs"
                      required
                    >
                      <option value="">Select 3rd Place Runner...</option>
                      {settlingRace.horses?.map(h => (
                        <option key={h.id} value={h.id}>#{h.post_position} - {h.name}</option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="submit"
                    disabled={loading || !firstPlace || !secondPlace || !thirdPlace}
                    className="w-full py-3 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-xl text-xs transition-colors shadow-lg shadow-purple-950 disabled:opacity-50 cursor-pointer"
                  >
                    Calculate All 7 Pool Payouts & Credit Winners
                  </button>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="p-4 bg-emerald-950/60 border border-emerald-500/40 rounded-xl text-center space-y-1">
                    <Sparkles className="w-6 h-6 text-emerald-400 mx-auto" />
                    <h4 className="font-bold text-white text-sm">Payouts Successfully Distributed!</h4>
                    <p className="text-xs text-zinc-400">
                      Win, Place, Quinella, Wide, Exacta, Trio, and Trifecta winning tickets credited!
                    </p>
                  </div>

                  <button
                    onClick={() => setSettlingRace(null)}
                    className="w-full py-2 bg-zinc-800 hover:bg-zinc-700 text-white font-bold rounded-xl text-xs cursor-pointer"
                  >
                    Close Window
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= NETKEIBA BATCH DAY IMPORT MODAL ================= */}
        {showBatchModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-3xl p-6 shadow-2xl space-y-5 max-h-[90vh] flex flex-col">
              {/* Header */}
              <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                <div className="flex items-center space-x-2">
                  <div className="p-2 rounded-xl bg-amber-500/10 text-amber-400">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-white text-base">Netkeiba Day Card Batch Importer</h3>
                    <p className="text-xs text-zinc-400">
                      Import all races (R1 to R12) for a racetrack day meeting with full fields & jockeys
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowBatchModal(false)}
                  className="text-zinc-400 hover:text-white p-1 text-lg"
                >
                  ✕
                </button>
              </div>

              {/* URL Input Form */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-zinc-300">
                  Netkeiba Day List URL (race_list.html)
                </label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={batchDayUrl}
                    onChange={e => setBatchDayUrl(e.target.value)}
                    placeholder="https://en.netkeiba.com/race/race_list.html?kaisai_id=2026050506&kaisai_date=20261123&jyo_cd=05"
                    className="flex-1 px-3 py-2 bg-zinc-950 border border-zinc-700 rounded-xl text-white text-xs placeholder:text-zinc-600 focus:outline-none focus:border-amber-500 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => handleScanBatch()}
                    disabled={scanningBatch || !batchDayUrl.trim()}
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold rounded-xl text-xs flex items-center space-x-1.5 disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
                  >
                    {scanningBatch ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Scanning...</span>
                      </>
                    ) : (
                      <>
                        <Layers className="w-3.5 h-3.5" />
                        <span>Scan Day Card</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
                  <span>Works with any JRA Netkeiba day list link</span>
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() => {
                        const fukuUrl = 'https://en.netkeiba.com/race/race_list.html?kaisai_id=2026030306&kaisai_date=20261123&jyo_cd=03';
                        setBatchDayUrl(fukuUrl);
                        handleScanBatch(fukuUrl);
                      }}
                      className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-amber-300 font-semibold cursor-pointer"
                    >
                      🏇 Fukushima Card (2026-11-23)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const tokyoUrl = 'https://en.netkeiba.com/race/race_list.html?kaisai_id=2026050506&kaisai_date=20261123&jyo_cd=05';
                        setBatchDayUrl(tokyoUrl);
                        handleScanBatch(tokyoUrl);
                      }}
                      className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-amber-300 font-semibold cursor-pointer"
                    >
                      🏇 Tokyo Card (2026-11-23)
                    </button>
                  </div>
                </div>
              </div>

              {/* Scanned Races List */}
              {scannedRaces.length > 0 && (
                <div className="space-y-3 flex-1 overflow-hidden flex flex-col border-t border-zinc-800/80 pt-3">
                  {/* Multi-Track Switcher Tabs */}
                  {scannedVenues.length > 1 && (
                    <div className="flex items-center space-x-1.5 p-1.5 bg-zinc-950 border border-zinc-800 rounded-xl overflow-x-auto">
                      <span className="text-[11px] font-bold text-zinc-400 px-2 shrink-0">Switch Track:</span>
                      {scannedVenues.map(v => (
                        <button
                          key={v.code}
                          type="button"
                          onClick={() => switchVenueTab(v.code)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center space-x-1.5 shrink-0 ${
                            activeVenueCode === v.code
                              ? 'bg-amber-500 text-zinc-950 shadow-md shadow-amber-500/20'
                              : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
                          }`}
                        >
                          <span>🏟️ {v.name} ({v.races.length} Races)</span>
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => switchVenueTab('ALL')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center space-x-1.5 shrink-0 ${
                          activeVenueCode === 'ALL'
                            ? 'bg-amber-500 text-zinc-950 shadow-md shadow-amber-500/20'
                            : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
                        }`}
                      >
                        <span>🌟 All Tracks ({scannedVenues.reduce((acc, v) => acc + v.races.length, 0)})</span>
                      </button>
                    </div>
                  )}

                  {/* Venue Banner & Selection Controls */}
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-950 p-3 rounded-xl border border-zinc-800">
                    <div className="flex items-center space-x-3">
                      <span className="px-2.5 py-1 bg-amber-500/20 text-amber-300 font-bold text-xs rounded-lg border border-amber-500/30">
                        🏟️ {batchVenue}
                      </span>
                      {batchDate && (
                        <span className="text-xs text-zinc-400 font-mono">
                          📅 {batchDate.slice(0, 4)}-{batchDate.slice(4, 6)}-{batchDate.slice(6, 8)}
                        </span>
                      )}
                      <span className="text-xs text-zinc-300 font-medium">
                        {scannedRaces.length} Races Found ({selectedRaceIds.length} Selected)
                      </span>
                    </div>

                    <div className="flex items-center space-x-2 text-xs">
                      <button
                        type="button"
                        onClick={selectAllRaces}
                        className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg text-[11px] font-semibold"
                      >
                        Select All
                      </button>
                      <button
                        type="button"
                        onClick={deselectAllRaces}
                        className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg text-[11px] font-semibold"
                      >
                        Deselect All
                      </button>
                    </div>
                  </div>

                  {/* Stream Settings for imported races */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-zinc-950 p-3 rounded-xl border border-zinc-800 text-xs">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1 font-semibold">Live Video Feed</label>
                      <select
                        value={batchStreamType}
                        onChange={e => setBatchStreamType(e.target.value as 'kick' | 'youtube' | 'none')}
                        className="w-full px-2.5 py-1.5 bg-zinc-900 border border-zinc-700 rounded-lg text-white text-xs"
                      >
                        <option value="kick">Kick Livestream</option>
                        <option value="youtube">YouTube Embed</option>
                        <option value="none">No Video (Card Only)</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] text-zinc-400 mb-1 font-semibold">Stream / Channel URL</label>
                      <input
                        type="text"
                        value={batchStreamUrl}
                        onChange={e => setBatchStreamUrl(e.target.value)}
                        placeholder="https://player.kick.com/b01doghos"
                        className="w-full px-2.5 py-1.5 bg-zinc-900 border border-zinc-700 rounded-lg text-white text-xs font-mono"
                      />
                    </div>
                  </div>

                  {/* Races Checklist */}
                  <div className="flex-1 overflow-y-auto space-y-1.5 max-h-[320px] pr-1">
                    {scannedRaces.map(r => {
                      const isSelected = selectedRaceIds.includes(r.race_id);
                      return (
                        <div
                          key={r.race_id}
                          onClick={() => toggleRaceSelection(r.race_id)}
                          className={`p-2.5 rounded-xl border flex items-center justify-between text-xs cursor-pointer transition-all ${
                            isSelected
                              ? 'bg-amber-950/20 border-amber-500/40 text-white'
                              : 'bg-zinc-950/60 border-zinc-800/80 text-zinc-400 opacity-60 hover:opacity-90'
                          }`}
                        >
                          <div className="flex items-center space-x-3">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => {}}
                              className="rounded border-zinc-700 text-amber-500 focus:ring-amber-500 cursor-pointer"
                            />
                            <span className="font-mono font-bold px-2 py-0.5 rounded bg-zinc-800 text-amber-400 text-xs shrink-0">
                              {batchVenue} R{r.race_number}
                            </span>
                            <span className="font-semibold text-white truncate max-w-[200px] sm:max-w-xs">
                              {r.name}
                            </span>
                          </div>

                          <div className="flex items-center space-x-3 text-zinc-400 font-mono text-[11px]">
                            {r.post_time && <span className="text-amber-300">⏰ {r.post_time}</span>}
                            {r.distance && <span className="bg-zinc-800 px-1.5 py-0.5 rounded text-zinc-300">{r.distance}</span>}
                            {r.runners_count > 0 && <span className="text-zinc-400">🏇 {r.runners_count} Rnrs</span>}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Batch Action Buttons */}
                  <div className="pt-2 border-t border-zinc-800 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setShowBatchModal(false)}
                      className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-semibold rounded-xl text-xs cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      onClick={handleExecuteBatchImport}
                      disabled={executingBatch || selectedRaceIds.length === 0}
                      className="flex-1 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold rounded-xl text-xs flex items-center justify-center space-x-2 shadow-lg shadow-emerald-950/50 disabled:opacity-50 cursor-pointer"
                    >
                      {executingBatch ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Importing {selectedRaceIds.length} Races & Runners...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4 text-emerald-200" />
                          <span>Import {selectedRaceIds.length} Selected Races for {batchVenue}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Success Notification */}
              {batchSuccessMsg && (
                <div className="p-3 bg-emerald-950/60 border border-emerald-500/40 rounded-xl flex items-center justify-between text-xs text-emerald-300">
                  <div className="flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    <span>{batchSuccessMsg}</span>
                  </div>
                  <button
                    onClick={() => setShowBatchModal(false)}
                    className="font-bold underline text-white hover:text-emerald-200"
                  >
                    View in Paddock
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
