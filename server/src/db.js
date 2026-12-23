const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');

function createDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS players_profile (
      player_id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      wins INTEGER DEFAULT 0,
      losses INTEGER DEFAULT 0,
      draws INTEGER DEFAULT 0,
      matches_played INTEGER DEFAULT 0,
      total_points REAL DEFAULT 0,
      rounds_won INTEGER DEFAULT 0,
      reactions_received INTEGER DEFAULT 0,
      fastest_submit_ms INTEGER,
      achievements TEXT DEFAULT '[]',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rooms (
      code TEXT PRIMARY KEY,
      host_id TEXT NOT NULL,
      status TEXT NOT NULL,
      phase TEXT NOT NULL,
      settings TEXT NOT NULL,
      current_round INTEGER DEFAULT 0,
      total_rounds INTEGER DEFAULT 0,
      phase_started_at INTEGER,
      phase_ends_at INTEGER,
      paused_remaining_ms INTEGER,
      paused_from_phase TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS room_players (
      id TEXT PRIMARY KEY,
      room_code TEXT NOT NULL,
      player_id TEXT NOT NULL,
      player_token TEXT NOT NULL,
      name TEXT NOT NULL,
      is_host INTEGER DEFAULT 0,
      score REAL DEFAULT 0,
      round_wins INTEGER DEFAULT 0,
      total_submit_ms INTEGER DEFAULT 0,
      submit_count INTEGER DEFAULT 0,
      questions_ready INTEGER DEFAULT 0,
      connected INTEGER DEFAULT 1,
      avatar TEXT DEFAULT 'user',
      joined_at INTEGER NOT NULL,
      UNIQUE(room_code, player_id)
    );

    CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY,
      room_code TEXT NOT NULL,
      author_id TEXT NOT NULL,
      text TEXT NOT NULL,
      category TEXT DEFAULT 'Personalizada',
      order_index INTEGER
    );

    CREATE TABLE IF NOT EXISTS submissions (
      id TEXT PRIMARY KEY,
      room_code TEXT NOT NULL,
      round_number INTEGER NOT NULL,
      player_id TEXT NOT NULL,
      image_source TEXT NOT NULL,
      image_url TEXT NOT NULL,
      confirmed INTEGER DEFAULT 0,
      submitted_at INTEGER NOT NULL,
      submit_duration_ms INTEGER NOT NULL,
      UNIQUE(room_code, round_number, player_id)
    );

    CREATE TABLE IF NOT EXISTS grades (
      id TEXT PRIMARY KEY,
      room_code TEXT NOT NULL,
      round_number INTEGER NOT NULL,
      grader_id TEXT NOT NULL,
      target_player_id TEXT NOT NULL,
      score REAL NOT NULL,
      created_at INTEGER NOT NULL,
      UNIQUE(room_code, round_number, grader_id, target_player_id)
    );

    CREATE TABLE IF NOT EXISTS reactions (
      id TEXT PRIMARY KEY,
      room_code TEXT NOT NULL,
      round_number INTEGER NOT NULL,
      target_player_id TEXT NOT NULL,
      reactor_id TEXT NOT NULL,
      emoji TEXT NOT NULL,
      UNIQUE(room_code, round_number, target_player_id, reactor_id)
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      room_code TEXT NOT NULL,
      player_id TEXT NOT NULL,
      player_name TEXT NOT NULL,
      message TEXT NOT NULL,
      is_system INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS match_history (
      id TEXT PRIMARY KEY,
      room_code TEXT NOT NULL,
      winner_id TEXT,
      winner_name TEXT,
      is_draw INTEGER DEFAULT 0,
      total_rounds INTEGER NOT NULL,
      players_summary TEXT NOT NULL,
      finished_at INTEGER NOT NULL
    );
  `);

  try {
    db.exec("ALTER TABLE room_players ADD COLUMN avatar TEXT DEFAULT 'user';");
  } catch {
    // Column already exists
  }

  return db;
}

module.exports = { createDatabase };
