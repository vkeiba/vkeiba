import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';

const DB_DIR = path.join(process.cwd(), 'data');
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const DB_PATH = path.join(DB_DIR, 'vkeiba.db');

let _db: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (!_db) {
    _db = new DatabaseSync(DB_PATH);
    // Enable WAL mode and foreign keys for high performance and reliability
    _db.exec('PRAGMA journal_mode = WAL;');
    _db.exec('PRAGMA foreign_keys = ON;');
    initSchema(_db);
  }
  return _db;
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS clubs (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      badge TEXT NOT NULL,
      color TEXT NOT NULL,
      description TEXT
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      token TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      club_id TEXT NOT NULL REFERENCES clubs(id),
      balance REAL NOT NULL DEFAULT 1000.0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sync_codes (
      code TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      expires_at INTEGER NOT NULL,
      used INTEGER DEFAULT 0,
      attempts INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS races (
      id TEXT PRIMARY KEY,
      race_number INTEGER NOT NULL,
      name TEXT NOT NULL,
      track_name TEXT NOT NULL,
      stream_type TEXT NOT NULL DEFAULT 'youtube',
      stream_url TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'OPEN',
      post_time TEXT DEFAULT '',
      closes_at TEXT DEFAULT '',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS horses (
      id TEXT PRIMARY KEY,
      race_id TEXT NOT NULL REFERENCES races(id) ON DELETE CASCADE,
      post_position INTEGER NOT NULL,
      name TEXT NOT NULL,
      jockey TEXT NOT NULL,
      silk_color TEXT NOT NULL DEFAULT '#ef4444',
      morning_line_odds REAL NOT NULL DEFAULT 3.0
    );

    CREATE TABLE IF NOT EXISTS bets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      race_id TEXT NOT NULL REFERENCES races(id),
      bet_type TEXT NOT NULL,
      selection TEXT NOT NULL,
      stake REAL NOT NULL,
      payout REAL DEFAULT 0.0,
      status TEXT NOT NULL DEFAULT 'PENDING',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS race_results (
      race_id TEXT PRIMARY KEY REFERENCES races(id),
      first_horse_id TEXT NOT NULL,
      second_horse_id TEXT NOT NULL,
      third_horse_id TEXT NOT NULL,
      settled_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      message TEXT NOT NULL,
      is_system INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // Migrations for existing databases
  try {
    db.exec('ALTER TABLE races ADD COLUMN post_time TEXT DEFAULT "";');
  } catch {}
  try {
    db.exec('ALTER TABLE races ADD COLUMN closes_at TEXT DEFAULT "";');
  } catch {}

  // Seed default clubs if empty
  const countStmt = db.prepare('SELECT COUNT(*) as count FROM clubs');
  const result = countStmt.get() as { count: number };
  if (result.count === 0) {
    const insertClub = db.prepare('INSERT INTO clubs (id, name, badge, color, description) VALUES (?, ?, ?, ?, ?)');
    insertClub.run('club_spica', 'Team Spica', '🌟', '#3b82f6', 'Striving for the apex with determination');
    insertClub.run('club_rigil', 'Team Rigil', '👑', '#eab308', 'The undisputed elite royal stables');
    insertClub.run('club_canopus', 'Team Canopus', '🍀', '#22c55e', 'Beloved underdogs with immense heart');
    insertClub.run('club_capella', 'Team Capella', '🔥', '#ef4444', 'Aggressive front-runners and fiery speed');
    insertClub.run('club_independent', 'Independent Bettors', '🐎', '#a855f7', 'Solo turf enthusiasts and free agents');
  }

  // Seed demo race if no races exist
  const raceCountStmt = db.prepare('SELECT COUNT(*) as count FROM races');
  const raceCount = (raceCountStmt.get() as { count: number }).count;
  if (raceCount === 0) {
    const raceId = 'race_autumn_cup_1';
    const insertRace = db.prepare(
      'INSERT INTO races (id, race_number, name, track_name, stream_type, stream_url, status) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    // Default video: popular live ambient track or placeholder
    insertRace.run(
      raceId,
      11,
      'The Autumn Championship Cup (2400m Turf G1)',
      'Tokyo Racecourse — Clear / Firm Turf',
      'youtube',
      'https://www.youtube-nocookie.com/embed/jfKfPfyJRdk', // Lofi / live stream placeholder or customizable
      'OPEN'
    );

    const insertHorse = db.prepare(
      'INSERT INTO horses (id, race_id, post_position, name, jockey, silk_color, morning_line_odds) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );

    const runners = [
      { id: 'h_1', pos: 1, name: 'Special Week', jockey: 'Y. Take', color: '#dc2626', odds: 2.8 },
      { id: 'h_2', pos: 2, name: 'Silence Suzuka', jockey: 'H. Uemura', color: '#2563eb', odds: 3.4 },
      { id: 'h_3', pos: 3, name: 'Tokai Teio', jockey: 'T. Yasuda', color: '#16a34a', odds: 4.5 },
      { id: 'h_4', pos: 4, name: 'Mejiro McQueen', jockey: 'N. Sugai', color: '#ca8a04', odds: 5.2 },
      { id: 'h_5', pos: 5, name: 'Oguri Cap', jockey: 'K. Ando', color: '#9333ea', odds: 7.0 },
      { id: 'h_6', pos: 6, name: 'Gold Ship', jockey: 'H. Uchida', color: '#0891b2', odds: 9.5 },
      { id: 'h_7', pos: 7, name: 'Daiwa Scarlet', jockey: 'K. Ando', color: '#ea580c', odds: 12.0 },
      { id: 'h_8', pos: 8, name: 'Vodka', jockey: 'H. Shii', color: '#e11d48', odds: 14.0 },
    ];

    for (const r of runners) {
      insertHorse.run(r.id, raceId, r.pos, r.name, r.jockey, r.color, r.odds);
    }
  }

  // Seed default chat welcome announcement if table is empty
  const chatCount = (db.prepare('SELECT COUNT(*) as count FROM chat_messages').get() as { count: number }).count;
  if (chatCount === 0) {
    db.prepare('INSERT INTO chat_messages (id, user_id, message, is_system) VALUES (?, null, ?, 1)').run(
      'msg_welcome',
      'Welcome to the vKeiba Paddock! Pick your club in your profile and chat with rival trainers.'
    );
  }
}
