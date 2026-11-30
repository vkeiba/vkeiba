import {
  createClient,
  type Client,
  type InArgs,
  type ResultSet,
  type Transaction,
} from '@libsql/client';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

export type DbExecutor = Pick<Client, 'execute' | 'batch'>;

const DB_DIR = path.join(process.cwd(), 'data');

let _client: Client | null = null;
let _clientKey: string | null = null;
let _initPromise: Promise<void> | null = null;

function resolveDbConfig(): { url: string; authToken?: string; key: string } {
  const tursoUrl = process.env.TURSO_DATABASE_URL?.trim();
  if (tursoUrl) {
    const authToken = process.env.TURSO_AUTH_TOKEN?.trim() || undefined;
    return { url: tursoUrl, authToken, key: `remote:${tursoUrl}` };
  }

  const customPath = process.env.VKEIBA_DB_PATH?.trim();
  let filePath: string;
  if (customPath) {
    const dir = path.dirname(customPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    filePath = path.resolve(customPath);
  } else {
    if (!fs.existsSync(DB_DIR)) {
      fs.mkdirSync(DB_DIR, { recursive: true });
    }
    filePath = path.join(DB_DIR, 'vkeiba.db');
  }

  const fileUrl = pathToFileURL(filePath).href;
  return { url: fileUrl, key: `file:${filePath}` };
}

export async function getDb(): Promise<Client> {
  const cfg = resolveDbConfig();

  if (_client && _clientKey !== cfg.key) {
    try {
      _client.close();
    } catch { }
    _client = null;
    _clientKey = null;
    _initPromise = null;
  }

  if (!_client) {
    _client = createClient({
      url: cfg.url,
      authToken: cfg.authToken,
      timeout: 5000,
    });
    _clientKey = cfg.key;
    _initPromise = initSchema(_client);
  }

  if (_initPromise) {
    try {
      await _initPromise;
    } catch (err) {
      _initPromise = null;
      throw err;
    }
  }

  return _client;
}

/** Closes the cached database client (used by isolated test suites). */
export function resetDbForTesting(): void {
  if (_client) {
    try {
      _client.close();
    } catch { }
  }
  _client = null;
  _clientKey = null;
  _initPromise = null;
}

export async function queryOne<T = Record<string, unknown>>(
  db: DbExecutor,
  sql: string,
  args: InArgs = []
): Promise<T | undefined> {
  const res = await db.execute({ sql, args });
  return res.rows[0] as unknown as T | undefined;
}

export async function queryAll<T = Record<string, unknown>>(
  db: DbExecutor,
  sql: string,
  args: InArgs = []
): Promise<T[]> {
  const res = await db.execute({ sql, args });
  return res.rows as unknown as T[];
}

export async function executeSql(
  db: DbExecutor,
  sql: string,
  args: InArgs = []
): Promise<ResultSet> {
  return db.execute({ sql, args });
}

/** Executes a callback inside an interactive libSQL write transaction. */
export async function runInTransaction<T>(
  db: Client,
  fn: (tx: Transaction) => Promise<T>
): Promise<T> {
  const tx = await db.transaction('write');
  try {
    const result = await fn(tx);
    await tx.commit();
    return result;
  } catch (error) {
    try {
      await tx.rollback();
    } catch { }
    throw error;
  } finally {
    tx.close();
  }
}

async function initSchema(db: Client): Promise<void> {
  await db.executeMultiple(`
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

    CREATE TABLE IF NOT EXISTS rate_limits (
      key TEXT PRIMARY KEY,
      count INTEGER NOT NULL,
      reset_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_bets_race_status ON bets(race_id, status);
    CREATE INDEX IF NOT EXISTS idx_bets_race_type_stake ON bets(race_id, bet_type, stake);
    CREATE INDEX IF NOT EXISTS idx_bets_user_created ON bets(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_sync_codes_expires ON sync_codes(expires_at);
    CREATE INDEX IF NOT EXISTS idx_chat_created ON chat_messages(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_users_balance ON users(balance DESC);
  `);

  // Check for legacy DBs missing post_time or closes_at before issuing ALTER TABLE
  const raceCols = await queryAll<{ name: string }>(db, 'PRAGMA table_info(races)');
  const colNames = new Set(raceCols.map(c => c.name));
  if (!colNames.has('post_time')) {
    try {
      await db.execute('ALTER TABLE races ADD COLUMN post_time TEXT DEFAULT ""');
    } catch { }
  }
  if (!colNames.has('closes_at')) {
    try {
      await db.execute('ALTER TABLE races ADD COLUMN closes_at TEXT DEFAULT ""');
    } catch { }
  }

  // Seed default clubs, demo race, and welcome message only on a brand-new empty database
  const clubRow = await queryOne<{ count: number }>(db, 'SELECT COUNT(*) as count FROM clubs');
  const isBrandNewDb = !clubRow || Number(clubRow.count) === 0;
  if (isBrandNewDb) {
    await db.batch(
      [
        {
          sql: 'INSERT OR IGNORE INTO clubs (id, name, badge, color, description) VALUES (?, ?, ?, ?, ?)',
          args: ['club_spica', 'Team Spica', '🌟', '#3b82f6', 'Striving for the apex with determination'],
        },
        {
          sql: 'INSERT OR IGNORE INTO clubs (id, name, badge, color, description) VALUES (?, ?, ?, ?, ?)',
          args: ['club_rigil', 'Team Rigil', '👑', '#eab308', 'The undisputed elite royal stables'],
        },
        {
          sql: 'INSERT OR IGNORE INTO clubs (id, name, badge, color, description) VALUES (?, ?, ?, ?, ?)',
          args: ['club_canopus', 'Team Canopus', '🍀', '#22c55e', 'Beloved underdogs with immense heart'],
        },
        {
          sql: 'INSERT OR IGNORE INTO clubs (id, name, badge, color, description) VALUES (?, ?, ?, ?, ?)',
          args: ['club_capella', 'Team Capella', '🔥', '#ef4444', 'Aggressive front-runners and fiery speed'],
        },
        {
          sql: 'INSERT OR IGNORE INTO clubs (id, name, badge, color, description) VALUES (?, ?, ?, ?, ?)',
          args: ['club_independent', 'Independent Bettors', '🐎', '#a855f7', 'Solo turf enthusiasts and free agents'],
        },
      ],
      'write'
    );

    const raceRow = await queryOne<{ count: number }>(db, 'SELECT COUNT(*) as count FROM races');
    if (!raceRow || Number(raceRow.count) === 0) {
      const raceId = 'race_autumn_cup_1';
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

      await db.batch(
        [
          {
            sql: 'INSERT OR IGNORE INTO races (id, race_number, name, track_name, stream_type, stream_url, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
            args: [
              raceId,
              11,
              'The Autumn Championship Cup (2400m Turf G1)',
              'Tokyo Racecourse — Clear / Firm Turf',
              'youtube',
              'https://www.youtube-nocookie.com/embed/jfKfPfyJRdk',
              'OPEN',
            ],
          },
          ...runners.map(r => ({
            sql: 'INSERT OR IGNORE INTO horses (id, race_id, post_position, name, jockey, silk_color, morning_line_odds) VALUES (?, ?, ?, ?, ?, ?, ?)',
            args: [r.id, raceId, r.pos, r.name, r.jockey, r.color, r.odds],
          })),
        ],
        'write'
      );
    }

    const chatRow = await queryOne<{ count: number }>(db, 'SELECT COUNT(*) as count FROM chat_messages');
    if (!chatRow || Number(chatRow.count) === 0) {
      await db.execute({
        sql: 'INSERT OR IGNORE INTO chat_messages (id, user_id, message, is_system) VALUES (?, null, ?, 1)',
        args: [
          'msg_welcome',
          'Welcome to the vKeiba Paddock! Pick your club in your profile and chat with rival trainers.',
        ],
      });
    }
  }
}
