require('dotenv').config({ path: require('node:path').resolve(__dirname, '../../.env') });

const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SQLITE_PATH = process.env.DB_PATH || path.resolve(__dirname, '../data/drinkz.db');

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Erro: defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no .env antes de migrar.');
  process.exit(1);
}

if (!fs.existsSync(SQLITE_PATH)) {
  console.error(`Arquivo SQLite não encontrado em: ${SQLITE_PATH}`);
  process.exit(1);
}

const sqlite = new DatabaseSync(SQLITE_PATH, { readOnly: true });
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false }
});

async function migrateTable(tableName, rows, onConflict) {
  if (rows.length === 0) {
    console.log(`- ${tableName}: 0 registros (ignorado)`);
    return;
  }

  const chunkSize = 200;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await supabase.from(tableName).upsert(chunk, { onConflict });
    if (error) {
      throw new Error(`Falha ao migrar ${tableName}: ${error.message}`);
    }
  }
  console.log(`✔ ${tableName}: ${rows.length} registro(s) migrado(s)`);
}

async function run() {
  console.log(`Lendo dados de ${SQLITE_PATH} (somente leitura)...`);

  const profiles = sqlite.prepare('SELECT * FROM players_profile').all().map((r) => ({
    ...r,
    achievements: typeof r.achievements === 'string' ? JSON.parse(r.achievements || '[]') : r.achievements
  }));

  const rooms = sqlite.prepare('SELECT * FROM rooms').all().map((r) => ({
    ...r,
    settings: typeof r.settings === 'string' ? JSON.parse(r.settings) : r.settings
  }));

  const roomPlayers = sqlite.prepare('SELECT * FROM room_players').all().map((r) => ({
    ...r,
    is_host: Boolean(r.is_host),
    questions_ready: Boolean(r.questions_ready),
    connected: Boolean(r.connected),
    avatar: r.avatar || 'user'
  }));

  const questions = sqlite.prepare('SELECT * FROM questions').all();

  const submissions = sqlite.prepare('SELECT * FROM submissions').all().map((r) => ({
    ...r,
    confirmed: Boolean(r.confirmed)
  }));

  const grades = sqlite.prepare('SELECT * FROM grades').all();
  const reactions = sqlite.prepare('SELECT * FROM reactions').all();

  const chatMessages = sqlite.prepare('SELECT * FROM chat_messages').all().map((r) => ({
    ...r,
    is_system: Boolean(r.is_system)
  }));

  const matchHistory = sqlite.prepare('SELECT * FROM match_history').all().map((r) => ({
    ...r,
    is_draw: Boolean(r.is_draw),
    players_summary: typeof r.players_summary === 'string' ? JSON.parse(r.players_summary) : r.players_summary
  }));

  await migrateTable('players_profile', profiles, 'player_id');
  await migrateTable('rooms', rooms, 'code');
  await migrateTable('room_players', roomPlayers, 'id');
  await migrateTable('questions', questions, 'id');
  await migrateTable('submissions', submissions, 'id');
  await migrateTable('grades', grades, 'id');
  await migrateTable('reactions', reactions, 'id');
  await migrateTable('chat_messages', chatMessages, 'id');
  await migrateTable('match_history', matchHistory, 'id');

  console.log('\nMigração concluída com sucesso! Os arquivos originais do SQLite foram preservados.');
}

run().catch((err) => {
  console.error('\nErro na migração:', err.message);
  process.exit(1);
});
