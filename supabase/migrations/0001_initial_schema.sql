-- DRINKZ GAME — Initial PostgreSQL Schema for Supabase
-- Run this in Supabase SQL Editor or via `supabase db push`

CREATE TABLE IF NOT EXISTS players_profile (
  player_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  matches_played INTEGER NOT NULL DEFAULT 0,
  total_points DOUBLE PRECISION NOT NULL DEFAULT 0,
  rounds_won INTEGER NOT NULL DEFAULT 0,
  reactions_received INTEGER NOT NULL DEFAULT 0,
  fastest_submit_ms BIGINT,
  achievements JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS rooms (
  code TEXT PRIMARY KEY,
  host_id TEXT NOT NULL,
  status TEXT NOT NULL,
  phase TEXT NOT NULL,
  settings JSONB NOT NULL,
  current_round INTEGER NOT NULL DEFAULT 0,
  total_rounds INTEGER NOT NULL DEFAULT 0,
  phase_started_at BIGINT,
  phase_ends_at BIGINT,
  paused_remaining_ms BIGINT,
  paused_from_phase TEXT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS room_players (
  id TEXT PRIMARY KEY,
  room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
  player_id TEXT NOT NULL,
  player_token TEXT NOT NULL,
  name TEXT NOT NULL,
  is_host BOOLEAN NOT NULL DEFAULT FALSE,
  score DOUBLE PRECISION NOT NULL DEFAULT 0,
  round_wins INTEGER NOT NULL DEFAULT 0,
  total_submit_ms BIGINT NOT NULL DEFAULT 0,
  submit_count INTEGER NOT NULL DEFAULT 0,
  questions_ready BOOLEAN NOT NULL DEFAULT FALSE,
  connected BOOLEAN NOT NULL DEFAULT TRUE,
  avatar TEXT NOT NULL DEFAULT 'user',
  joined_at BIGINT NOT NULL,
  UNIQUE(room_code, player_id)
);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
  author_id TEXT NOT NULL,
  text TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Personalizada',
  order_index INTEGER
);

CREATE TABLE IF NOT EXISTS submissions (
  id TEXT PRIMARY KEY,
  room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
  round_number INTEGER NOT NULL,
  player_id TEXT NOT NULL,
  image_source TEXT NOT NULL,
  image_url TEXT NOT NULL,
  confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  submitted_at BIGINT NOT NULL,
  submit_duration_ms BIGINT NOT NULL,
  UNIQUE(room_code, round_number, player_id)
);

CREATE TABLE IF NOT EXISTS grades (
  id TEXT PRIMARY KEY,
  room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
  round_number INTEGER NOT NULL,
  grader_id TEXT NOT NULL,
  target_player_id TEXT NOT NULL,
  score DOUBLE PRECISION NOT NULL,
  created_at BIGINT NOT NULL,
  UNIQUE(room_code, round_number, grader_id, target_player_id)
);

CREATE TABLE IF NOT EXISTS reactions (
  id TEXT PRIMARY KEY,
  room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
  round_number INTEGER NOT NULL,
  target_player_id TEXT NOT NULL,
  reactor_id TEXT NOT NULL,
  emoji TEXT NOT NULL,
  UNIQUE(room_code, round_number, target_player_id, reactor_id)
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  room_code TEXT NOT NULL REFERENCES rooms(code) ON DELETE CASCADE,
  player_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  message TEXT NOT NULL,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS match_history (
  id TEXT PRIMARY KEY,
  room_code TEXT NOT NULL,
  winner_id TEXT,
  winner_name TEXT,
  is_draw BOOLEAN NOT NULL DEFAULT FALSE,
  total_rounds INTEGER NOT NULL,
  players_summary JSONB NOT NULL,
  finished_at BIGINT NOT NULL
);

-- Indexes for real-time queries
CREATE INDEX IF NOT EXISTS idx_room_players_room ON room_players(room_code);
CREATE INDEX IF NOT EXISTS idx_room_players_token ON room_players(room_code, player_token);
CREATE INDEX IF NOT EXISTS idx_questions_room ON questions(room_code, order_index);
CREATE INDEX IF NOT EXISTS idx_submissions_room_round ON submissions(room_code, round_number);
CREATE INDEX IF NOT EXISTS idx_grades_room_round ON grades(room_code, round_number);
CREATE INDEX IF NOT EXISTS idx_reactions_room_round ON reactions(room_code, round_number);
CREATE INDEX IF NOT EXISTS idx_chat_messages_room_time ON chat_messages(room_code, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_match_history_finished ON match_history(finished_at DESC);

-- Enable Row Level Security (RLS) on all tables.
-- No public/anon policies are created: all access goes through the Node.js backend
-- using SUPABASE_SERVICE_ROLE_KEY, protecting private tokens, images, and grades.
ALTER TABLE players_profile ENABLE ROW LEVEL SECURITY;
ALTER TABLE rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE room_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE grades ENABLE ROW LEVEL SECURITY;
ALTER TABLE reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_history ENABLE ROW LEVEL SECURITY;
