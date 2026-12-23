require('dotenv').config({ path: require('node:path').resolve(__dirname, '../../.env') });

const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const { Server } = require('socket.io');

const { SupabaseStore } = require('./supabaseStore');
const { GameEngine } = require('./gameEngine');
const { getSuggestedQuestions, getCategories } = require('./questionsBank');

const PORT = Number(process.env.PORT) || 3001;
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SUPABASE_BUCKET = process.env.SUPABASE_STORAGE_BUCKET || 'drinkz-uploads';
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB) || 8;
const CLIENT_ORIGIN = (process.env.CLIENT_ORIGIN || (process.env.NODE_ENV === 'production' ? '' : 'http://localhost:5173')).trim();

const allowedOrigins = CLIENT_ORIGIN === '*'
  ? '*'
  : CLIENT_ORIGIN.split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean);

function corsOriginValidator(origin, callback) {
  if (!origin) return callback(null, true);
  if (allowedOrigins === '*') return callback(null, true);
  const cleanOrigin = origin.replace(/\/+$/, '');
  if (allowedOrigins.includes(cleanOrigin)) {
    return callback(null, true);
  }
  return callback(new Error(`Origem não permitida pelo CORS: ${origin}`));
}

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  throw new Error('SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são obrigatórios. Configure-os no arquivo .env ou nas variáveis de ambiente.');
}

const app = express();
const server = http.createServer(app);

app.use(cors({
  origin: corsOriginValidator,
  credentials: true
}));
app.use(express.json({ limit: '2mb' }));

const io = new Server(server, {
  transports: ['websocket', 'polling'],
  cors: {
    origin: corsOriginValidator,
    methods: ['GET', 'POST'],
    credentials: true
  }
});

const store = new SupabaseStore(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_BUCKET);
console.log('Database & Storage: Supabase PostgreSQL + Private Storage');

async function broadcastRoomState(roomCode) {
  const roomSockets = io.sockets.adapter.rooms.get(`room:${roomCode}`);
  if (!roomSockets) return;
  for (const socketId of roomSockets) {
    const sock = io.sockets.sockets.get(socketId);
    if (sock && sock.data && sock.data.playerId) {
      try {
        const state = await engine.getRoomStateForPlayer(roomCode, sock.data.playerId);
        if (state) {
          sock.emit('room:state', state);
        }
      } catch (err) {
        console.error('broadcastRoomState error:', err.message);
      }
    }
  }
}

const engine = new GameEngine(store, broadcastRoomState);

// Multer memory storage -> uploaded to private Supabase Storage bucket
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_MB * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Formato de imagem inválido. Use PNG, JPG, GIF ou WEBP.'));
    }
  }
});

// --- REST API ---

app.get('/api/health', (_req, res) => {
  res.status(200).json({
    ok: true,
    status: 'up',
    database: 'supabase',
    time: Date.now()
  });
});

app.get('/api/health/db', async (_req, res) => {
  try {
    await store.testConnection(2500);
    res.status(200).json({
      ok: true,
      database: 'supabase',
      time: Date.now()
    });
  } catch (err) {
    res.status(503).json({
      ok: false,
      database: 'supabase',
      error: err.message,
      time: Date.now()
    });
  }
});

app.get('/api/questions/categories', (_req, res) => {
  res.json({ categories: getCategories() });
});

app.get('/api/questions/suggestions', (req, res) => {
  const category = req.query.category || 'Todas';
  const count = Math.min(10, Math.max(1, Number(req.query.count) || 3));
  res.json({ questions: getSuggestedQuestions(category, count) });
});

app.get('/api/history', async (_req, res) => {
  try {
    res.json({ history: await engine.getMatchHistory(25) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/images/resolve', async (req, res) => {
  const rawUrl = String(req.body?.url || '').trim();
  if (!/^https?:\/\/.+/i.test(rawUrl)) {
    return res.status(400).json({
      error: 'Informe um endereço válido começando com http:// ou https://'
    });
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return res.status(400).json({ error: 'Endereço de link inválido.' });
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host.startsWith('192.168.') ||
    host.startsWith('10.') ||
    host.endsWith('.local')
  ) {
    return res.status(400).json({ error: 'Endereço não permitido.' });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(rawUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': 'DrinkzGameImageCheck/1.0',
        Accept: 'image/*,text/html;q=0.9,*/*;q=0.8'
      }
    });

    if (!response.ok) {
      return res.status(422).json({
        error: 'Não foi possível acessar este link. Copie o endereço direto da imagem ou envie um arquivo.'
      });
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (contentType.startsWith('image/')) {
      return res.json({ ok: true, imageUrl: response.url || rawUrl });
    }

    if (contentType.includes('text/html')) {
      const text = (await response.text()).slice(0, 150000);
      const ogMatch =
        text.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
        text.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ||
        text.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i) ||
        text.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image["']/i);

      if (ogMatch && ogMatch[1]) {
        const resolved = new URL(ogMatch[1], response.url || rawUrl).toString();
        if (/^https?:\/\/.+/i.test(resolved)) {
          return res.json({ ok: true, imageUrl: resolved });
        }
      }
    }

    return res.status(422).json({
      error: 'Este link não aponta para uma imagem direta. Copie o endereço direto da imagem ou envie o arquivo pelo dispositivo.'
    });
  } catch {
    return res.status(422).json({
      error: 'Não foi possível carregar a imagem deste link. Copie o endereço direto da imagem ou envie o arquivo pelo dispositivo.'
    });
  } finally {
    clearTimeout(timeout);
  }
});

app.post('/api/rooms', async (req, res) => {
  try {
    const { playerName, playerId, avatar, settings } = req.body || {};
    const result = await engine.createRoom({ playerName, playerId, avatar, settings });
    const state = await engine.getRoomStateForPlayer(result.roomCode, result.playerId);
    res.status(201).json({ ...result, state });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/rooms/join', async (req, res) => {
  try {
    const { roomCode, playerName, playerId, playerToken, avatar } = req.body || {};
    const result = await engine.joinRoom({ roomCode, playerName, playerId, playerToken, avatar });
    const state = await engine.getRoomStateForPlayer(result.roomCode, result.playerId);
    res.json({ ...result, state });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/rooms/:code/upload', (req, res) => {
  upload.single('image')(req, res, async (err) => {
    if (err) {
      return res.status(400).json({ error: err.message });
    }
    try {
      const roomCode = String(req.params.code || '').trim();
      const token = req.headers['x-player-token'] || req.body?.playerToken;
      if (!req.file) {
        return res.status(400).json({ error: 'Nenhum arquivo enviado.' });
      }
      const player = await engine.authenticatePlayer(roomCode, token);
      if (!player) {
        return res.status(403).json({ error: 'Jogador não autenticado.' });
      }
      const ext = path.extname(req.file.originalname || '').toLowerCase() || '.png';
      const safeExt = ['.png', '.jpg', '.jpeg', '.gif', '.webp'].includes(ext) ? ext : '.png';
      const objectPath = `${roomCode}/${crypto.randomUUID()}${safeExt}`;

      await store.uploadPrivateImage(objectPath, req.file.buffer, req.file.mimetype);
      await engine.submitImage(roomCode, token, {
        imageSource: 'upload',
        imageUrl: objectPath
      });
      res.json({ ok: true });
    } catch (e) {
      res.status(403).json({ error: e.message });
    }
  });
});

// Privacy-enforced image serving endpoint (streams from private Supabase Storage bucket)
app.get('/api/submissions/:id/image', async (req, res) => {
  try {
    const submissionId = req.params.id;
    const roomCode = String(req.query.roomCode || '').trim();
    const token = String(req.query.token || req.headers['x-player-token'] || '');

    const check = await engine.canAccessSubmissionImage(roomCode, submissionId, token);
    if (!check.allowed) {
      return res.status(403).json({ error: check.reason });
    }

    const sub = check.submission;
    if (sub.image_source !== 'upload') {
      return res.redirect(sub.image_url);
    }

    const { buffer, contentType } = await store.downloadPrivateImage(sub.image_url);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.send(buffer);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// --- Socket.IO ---

io.on('connection', (socket) => {
  const handleAction = async (fn, ack) => {
    try {
      const data = await fn();
      if (typeof ack === 'function') ack({ ok: true, data });
    } catch (err) {
      if (typeof ack === 'function') ack({ ok: false, error: err.message });
      else socket.emit('room:error', { error: err.message });
    }
  };

  socket.on('room:join_socket', ({ roomCode, playerToken }, ack) => {
    handleAction(async () => {
      const code = String(roomCode || '').trim();
      const player = await engine.authenticatePlayer(code, playerToken);
      if (!player) throw new Error('Sessão inválida ou expirada.');

      socket.data.roomCode = code;
      socket.data.playerId = player.player_id;
      socket.data.playerToken = playerToken;

      socket.join(`room:${code}`);
      await engine.setPlayerConnection(code, player.player_id, true);

      const state = await engine.getRoomStateForPlayer(code, player.player_id);
      socket.emit('room:state', state);
      return { joined: true };
    }, ack);
  });

  socket.on('room:update_settings', ({ settings }, ack) => {
    handleAction(async () => {
      const { roomCode, playerToken } = socket.data;
      return engine.updateSettings(roomCode, playerToken, settings);
    }, ack);
  });

  socket.on('game:start', (_payload, ack) => {
    handleAction(async () => {
      const { roomCode, playerToken } = socket.data;
      await engine.startMatch(roomCode, playerToken);
    }, ack);
  });

  socket.on('game:submit_questions', ({ questions }, ack) => {
    handleAction(async () => {
      const { roomCode, playerToken } = socket.data;
      await engine.submitQuestions(roomCode, playerToken, questions);
    }, ack);
  });

  socket.on('game:submit_image_url', ({ imageUrl }, ack) => {
    handleAction(async () => {
      const { roomCode, playerToken } = socket.data;
      return engine.submitImage(roomCode, playerToken, {
        imageSource: 'url',
        imageUrl
      });
    }, ack);
  });

  socket.on('game:clear_submission', (_payload, ack) => {
    handleAction(async () => {
      const { roomCode, playerToken } = socket.data;
      return engine.clearSubmission(roomCode, playerToken);
    }, ack);
  });

  socket.on('game:confirm_submission', (_payload, ack) => {
    handleAction(async () => {
      const { roomCode, playerToken } = socket.data;
      await engine.confirmSubmission(roomCode, playerToken);
    }, ack);
  });

  socket.on('game:submit_grade', ({ targetPlayerId, score }, ack) => {
    handleAction(async () => {
      const { roomCode, playerToken } = socket.data;
      await engine.submitGrade(roomCode, playerToken, targetPlayerId, score);
    }, ack);
  });

  socket.on('game:add_reaction', ({ targetPlayerId, emoji }, ack) => {
    handleAction(async () => {
      const { roomCode, playerToken } = socket.data;
      await engine.addReaction(roomCode, playerToken, targetPlayerId, emoji);
    }, ack);
  });

  socket.on('game:advance_round', (_payload, ack) => {
    handleAction(async () => {
      const { roomCode, playerToken } = socket.data;
      await engine.advanceFromRoundResult(roomCode, playerToken);
    }, ack);
  });

  socket.on('game:pause', (_payload, ack) => {
    handleAction(async () => {
      const { roomCode, playerToken } = socket.data;
      await engine.pauseGame(roomCode, playerToken);
    }, ack);
  });

  socket.on('game:resume', (_payload, ack) => {
    handleAction(async () => {
      const { roomCode, playerToken } = socket.data;
      await engine.resumeGame(roomCode, playerToken);
    }, ack);
  });

  socket.on('game:end_early', (_payload, ack) => {
    handleAction(async () => {
      const { roomCode, playerToken } = socket.data;
      await engine.endGameEarly(roomCode, playerToken);
    }, ack);
  });

  socket.on('game:play_again', (payload, ack) => {
    handleAction(async () => {
      const { roomCode, playerToken } = socket.data;
      const mode = payload && payload.mode === 'rematch' ? 'rematch' : 'lobby';
      await engine.playAgain(roomCode, playerToken, mode);
    }, ack);
  });

  socket.on('chat:send', ({ message }, ack) => {
    handleAction(async () => {
      const { roomCode, playerToken } = socket.data;
      await engine.addChatMessage(roomCode, playerToken, message);
    }, ack);
  });

  socket.on('disconnect', async () => {
    const { roomCode, playerId } = socket.data || {};
    if (roomCode && playerId) {
      try {
        await engine.setPlayerConnection(roomCode, playerId, false);
      } catch {
        // ignore disconnect cleanup error
      }
    }
  });
});

// Serve production frontend if built
const clientDist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/socket.io/')) {
      return next();
    }
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Drinkz Game Server running on http://0.0.0.0:${PORT}`);
});
