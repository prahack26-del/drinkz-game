const crypto = require('node:crypto');
const { ACHIEVEMENTS } = require('./questionsBank');

const DEFAULT_SETTINGS = {
  questionsPerPlayer: 3,
  roundDurationSec: 120,
  gradingDurationSec: 90,
  maxPlayers: 8,
  tieBreakerMode: 'stats', // 'stats' (round_wins + speed) | 'share'
  gradingAbsenceRule: 'ignore', // 'ignore' | 'penalty'
  allowSuggestedQuestions: true
};

const VALID_EMOJIS = ['🔥', '😂', '💀', '🤯', '👑'];

function generateRoomCode() {
  return String(crypto.randomInt(0, 10000)).padStart(4, '0');
}

function generateId() {
  return crypto.randomUUID();
}

function generateToken() {
  return crypto.randomBytes(24).toString('hex');
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

class GameEngine {
  constructor(store, onRoomUpdated = () => {}) {
    this.store = store;
    this.onRoomUpdated = onRoomUpdated;
    this.timers = new Map();
  }

  clearTimer(roomCode) {
    const existing = this.timers.get(roomCode);
    if (existing) {
      clearTimeout(existing);
      this.timers.delete(roomCode);
    }
  }

  schedulePhaseTimeout(roomCode, delayMs, expectedPhase, expectedRound) {
    this.clearTimer(roomCode);
    const safeDelay = Math.max(250, delayMs);
    const timer = setTimeout(async () => {
      this.timers.delete(roomCode);
      try {
        const room = await this.store.getRoom(roomCode);
        if (!room || room.status === 'paused' || room.status === 'finished') return;
        if (room.phase !== expectedPhase || room.current_round !== expectedRound) return;

        if (expectedPhase === 'answering') {
          await this.transitionToGrading(roomCode, 'Tempo da rodada esgotado! Imagens reveladas para avaliação.');
        } else if (expectedPhase === 'grading') {
          await this.finalizeRoundGrading(roomCode, 'Tempo de avaliação encerrado!');
        } else if (expectedPhase === 'round_result') {
          await this.advanceFromRoundResult(roomCode);
        }
      } catch (err) {
        console.error('Timer error:', err);
      }
    }, safeDelay);
    this.timers.set(roomCode, timer);
  }

  async ensurePlayerProfile(playerId, name) {
    const now = Date.now();
    const existing = await this.store.getProfile(playerId);
    if (!existing) {
      await this.store.upsertProfile({
        player_id: playerId,
        name,
        wins: 0,
        losses: 0,
        draws: 0,
        matches_played: 0,
        total_points: 0,
        rounds_won: 0,
        reactions_received: 0,
        fastest_submit_ms: null,
        achievements: [],
        created_at: now,
        updated_at: now
      });
    } else if (existing.name !== name) {
      await this.store.updateProfile(playerId, { name, updated_at: now });
    }
  }

  async createRoom({ playerName, playerId = null, avatar = 'user', settings = {} }) {
    const cleanName = String(playerName || '').trim().slice(0, 24);
    if (!cleanName) throw new Error('Nome do jogador é obrigatório.');

    let code = generateRoomCode();
    while (await this.store.getRoom(code)) {
      code = generateRoomCode();
    }

    const pid = playerId || generateId();
    const token = generateToken();
    const now = Date.now();
    const mergedSettings = this.sanitizeSettings({ ...DEFAULT_SETTINGS, ...settings });

    await this.ensurePlayerProfile(pid, cleanName);

    await this.store.insertRoom({
      code,
      host_id: pid,
      status: 'lobby',
      phase: 'lobby',
      settings: mergedSettings,
      current_round: 0,
      total_rounds: 0,
      phase_started_at: null,
      phase_ends_at: null,
      paused_remaining_ms: null,
      paused_from_phase: null,
      created_at: now,
      updated_at: now
    });

    await this.store.insertRoomPlayer({
      id: generateId(),
      room_code: code,
      player_id: pid,
      player_token: token,
      name: cleanName,
      is_host: true,
      score: 0,
      round_wins: 0,
      total_submit_ms: 0,
      submit_count: 0,
      questions_ready: false,
      connected: true,
      avatar: String(avatar || 'user').slice(0, 16),
      joined_at: now
    });

    return {
      roomCode: code,
      playerId: pid,
      playerToken: token
    };
  }

  async joinRoom({ roomCode, playerName, playerId = null, playerToken = null, avatar = 'user' }) {
    const code = String(roomCode || '').trim();
    if (!/^\d{4}$/.test(code)) {
      throw new Error('O código da sala deve conter exatamente 4 números (ex: 0937).');
    }
    const room = await this.store.getRoom(code);
    if (!room) throw new Error('Sala não encontrada. Verifique o código.');

    if (playerToken) {
      const byToken = await this.store.getRoomPlayerByToken(code, playerToken);
      if (byToken) {
        await this.store.updateRoomPlayer(byToken.id, { connected: true });
        await this.onRoomUpdated(code);
        return {
          roomCode: code,
          playerId: byToken.player_id,
          playerToken: byToken.player_token,
          reconnected: true
        };
      }
    }

    const cleanName = String(playerName || '').trim().slice(0, 24);
    if (!cleanName) throw new Error('Nome do jogador é obrigatório.');

    const players = await this.store.getRoomPlayers(code);
    if (players.length >= room.settings.maxPlayers) {
      throw new Error('A sala já atingiu o limite máximo de jogadores.');
    }

    if (room.status !== 'lobby') {
      throw new Error('A partida já começou. Não é possível entrar agora.');
    }

    const nameTaken = players.some((p) => p.name.toLowerCase() === cleanName.toLowerCase());
    if (nameTaken) {
      throw new Error('Já existe um jogador com esse nome nesta sala.');
    }

    const pid = playerId || generateId();
    const token = generateToken();
    const now = Date.now();

    await this.ensurePlayerProfile(pid, cleanName);

    await this.store.insertRoomPlayer({
      id: generateId(),
      room_code: code,
      player_id: pid,
      player_token: token,
      name: cleanName,
      is_host: false,
      score: 0,
      round_wins: 0,
      total_submit_ms: 0,
      submit_count: 0,
      questions_ready: false,
      connected: true,
      avatar: String(avatar || 'user').slice(0, 16),
      joined_at: now
    });

    await this.onRoomUpdated(code);

    return {
      roomCode: code,
      playerId: pid,
      playerToken: token,
      reconnected: false
    };
  }

  async authenticatePlayer(roomCode, playerToken) {
    if (!roomCode || !playerToken) return null;
    const code = String(roomCode).trim();
    return this.store.getRoomPlayerByToken(code, playerToken);
  }

  async setPlayerConnection(roomCode, playerId, connected) {
    await this.store.updateRoomPlayerByIds(roomCode, playerId, { connected: Boolean(connected) });
    await this.onRoomUpdated(roomCode);
  }

  sanitizeSettings(raw) {
    const qpp = Math.min(50, Math.max(1, Math.floor(Number(raw.questionsPerPlayer) || 3)));
    const dur = Math.min(600, Math.max(30, Number(raw.roundDurationSec) || 120));
    const gDur = Math.min(600, Math.max(30, Number(raw.gradingDurationSec) || 90));
    const maxP = Math.min(12, Math.max(2, Number(raw.maxPlayers) || 8));
    return {
      questionsPerPlayer: qpp,
      roundDurationSec: dur,
      gradingDurationSec: gDur,
      maxPlayers: maxP,
      tieBreakerMode: raw.tieBreakerMode === 'share' ? 'share' : 'stats',
      gradingAbsenceRule: raw.gradingAbsenceRule === 'penalty' ? 'penalty' : 'ignore',
      allowSuggestedQuestions: raw.allowSuggestedQuestions !== false
    };
  }

  async updateSettings(roomCode, playerToken, newSettings) {
    const player = await this.authenticatePlayer(roomCode, playerToken);
    if (!player || !player.is_host) throw new Error('Apenas o anfitrião pode alterar as regras.');
    const room = await this.store.getRoom(roomCode);
    if (!room || room.phase !== 'lobby') throw new Error('Configurações só podem ser alteradas no lobby.');

    const merged = this.sanitizeSettings({ ...room.settings, ...newSettings });
    await this.store.updateRoom(roomCode, { settings: merged, updated_at: Date.now() });

    await this.onRoomUpdated(roomCode);
    return merged;
  }

  async startMatch(roomCode, playerToken) {
    const player = await this.authenticatePlayer(roomCode, playerToken);
    if (!player || !player.is_host) throw new Error('Apenas o anfitrião pode iniciar a partida.');
    const room = await this.store.getRoom(roomCode);
    if (!room || room.phase !== 'lobby') throw new Error('A partida já foi iniciada.');

    const players = await this.store.getRoomPlayers(roomCode);
    if (players.length < 2) throw new Error('São necessários pelo menos 2 jogadores para iniciar.');

    await this.store.updateRoom(roomCode, {
      status: 'creating_questions',
      phase: 'questions',
      updated_at: Date.now()
    });

    await this.onRoomUpdated(roomCode);
  }

  async submitQuestions(roomCode, playerToken, questionsList) {
    const player = await this.authenticatePlayer(roomCode, playerToken);
    if (!player) throw new Error('Jogador não autenticado.');
    const room = await this.store.getRoom(roomCode);
    if (!room || room.phase !== 'questions') throw new Error('Não está na fase de criação de perguntas.');

    if (!Array.isArray(questionsList) || questionsList.length !== room.settings.questionsPerPlayer) {
      throw new Error(`Envie exatamente ${room.settings.questionsPerPlayer} pergunta(s).`);
    }

    const cleaned = questionsList.map((q) => ({
      id: generateId(),
      room_code: roomCode,
      author_id: player.player_id,
      text: String(q.text || '').trim().slice(0, 180),
      category: String(q.category || 'Personalizada').trim().slice(0, 40),
      order_index: null
    }));

    if (cleaned.some((q) => q.text.length < 4)) {
      throw new Error('Cada pergunta deve ter pelo menos 4 caracteres.');
    }

    await this.store.replacePlayerQuestions(roomCode, player.player_id, cleaned);
    await this.store.updateRoomPlayer(player.id, { questions_ready: true });

    const players = await this.store.getRoomPlayers(roomCode);
    if (players.every((p) => p.questions_ready)) {
      await this.startRounds(roomCode);
    } else {
      await this.onRoomUpdated(roomCode);
    }
  }

  async startRounds(roomCode) {
    const allQuestions = await this.store.getQuestions(roomCode);
    if (allQuestions.length === 0) throw new Error('Nenhuma pergunta cadastrada.');

    const shuffled = shuffleArray(allQuestions);
    for (let idx = 0; idx < shuffled.length; idx++) {
      await this.store.updateQuestionOrder(shuffled[idx].id, idx + 1);
    }

    await this.store.updateRoom(roomCode, {
      status: 'playing',
      total_rounds: shuffled.length,
      current_round: 0,
      updated_at: Date.now()
    });

    await this.startNextRound(roomCode);
  }

  async startNextRound(roomCode) {
    const room = await this.store.getRoom(roomCode);
    if (!room) return;

    const nextRound = room.current_round + 1;
    if (nextRound > room.total_rounds) {
      await this.finishMatch(roomCode);
      return;
    }

    const now = Date.now();
    const durationMs = room.settings.roundDurationSec * 1000;
    const endsAt = now + durationMs;

    await this.store.updateRoom(roomCode, {
      status: 'playing',
      phase: 'answering',
      current_round: nextRound,
      phase_started_at: now,
      phase_ends_at: endsAt,
      paused_remaining_ms: null,
      paused_from_phase: null,
      updated_at: now
    });

    this.schedulePhaseTimeout(roomCode, durationMs, 'answering', nextRound);
    await this.onRoomUpdated(roomCode);
  }

  async submitImage(roomCode, playerToken, { imageSource, imageUrl }) {
    const player = await this.authenticatePlayer(roomCode, playerToken);
    if (!player) throw new Error('Jogador não autenticado.');
    const room = await this.store.getRoom(roomCode);
    if (!room || room.phase !== 'answering' || room.status === 'paused') {
      throw new Error('Não é possível enviar imagem agora.');
    }

    const cleanUrl = String(imageUrl || '').trim();
    if (!cleanUrl) throw new Error('URL ou arquivo de imagem inválido.');
    if (imageSource === 'url' && !/^https?:\/\/.+/i.test(cleanUrl)) {
      throw new Error('Informe uma URL válida começando com http:// ou https://');
    }

    const existing = await this.store.getPlayerSubmission(roomCode, room.current_round, player.player_id);
    if (existing && existing.confirmed) {
      throw new Error('Você já confirmou sua resposta nesta rodada.');
    }

    const now = Date.now();
    const durationMs = Math.max(0, now - (room.phase_started_at || now));

    await this.store.upsertSubmission({
      id: existing ? existing.id : generateId(),
      room_code: roomCode,
      round_number: room.current_round,
      player_id: player.player_id,
      image_source: imageSource,
      image_url: cleanUrl,
      confirmed: false,
      submitted_at: now,
      submit_duration_ms: durationMs
    });

    await this.onRoomUpdated(roomCode);
    return { ok: true };
  }

  async clearSubmission(roomCode, playerToken) {
    const player = await this.authenticatePlayer(roomCode, playerToken);
    if (!player) throw new Error('Jogador não autenticado.');
    const room = await this.store.getRoom(roomCode);
    if (!room || room.phase !== 'answering' || room.status === 'paused') {
      throw new Error('Não é possível remover a imagem agora.');
    }

    const existing = await this.store.getPlayerSubmission(roomCode, room.current_round, player.player_id);
    if (existing && existing.confirmed) {
      throw new Error('Você já confirmou sua resposta nesta rodada.');
    }

    if (existing) {
      await this.store.deleteSubmission(existing.id);
      await this.onRoomUpdated(roomCode);
    }
    return { ok: true };
  }

  async confirmSubmission(roomCode, playerToken) {
    const player = await this.authenticatePlayer(roomCode, playerToken);
    if (!player) throw new Error('Jogador não autenticado.');
    const room = await this.store.getRoom(roomCode);
    if (!room || room.phase !== 'answering' || room.status === 'paused') {
      throw new Error('Não é possível confirmar agora.');
    }

    const sub = await this.store.getPlayerSubmission(roomCode, room.current_round, player.player_id);
    if (!sub) {
      throw new Error('Envie uma imagem antes de confirmar.');
    }

    await this.store.updateSubmission(sub.id, { confirmed: true });

    const players = await this.store.getRoomPlayers(roomCode);
    const subs = await this.store.getSubmissions(roomCode, room.current_round);
    const confirmedCount = subs.filter((s) => s.confirmed).length;

    if (confirmedCount >= players.length) {
      await this.transitionToGrading(roomCode, 'Todos confirmaram! Imagens reveladas para avaliação.');
    } else {
      await this.onRoomUpdated(roomCode);
    }
  }

  async transitionToGrading(roomCode, reasonText = 'Imagens reveladas para avaliação!') {
    this.clearTimer(roomCode);
    const room = await this.store.getRoom(roomCode);
    if (!room || room.phase !== 'answering') return;

    const subs = await this.store.getSubmissions(roomCode, room.current_round);
    const players = await this.store.getRoomPlayers(roomCode);

    for (const s of subs) {
      const pRow = players.find((p) => p.player_id === s.player_id);
      if (pRow) {
        await this.store.updateRoomPlayer(pRow.id, {
          total_submit_ms: pRow.total_submit_ms + s.submit_duration_ms,
          submit_count: pRow.submit_count + 1
        });
      }

      if (s.submit_duration_ms <= 10000) {
        await this.unlockAchievement(s.player_id, 'SPEED_DEMON');
      }
      const profile = await this.store.getProfile(s.player_id);
      if (profile && (profile.fastest_submit_ms === null || s.submit_duration_ms < profile.fastest_submit_ms)) {
        await this.store.updateProfile(s.player_id, { fastest_submit_ms: s.submit_duration_ms });
      }
    }

    if (subs.length === 0) {
      await this.store.updateRoom(roomCode, { phase: 'grading', updated_at: Date.now() });
      await this.finalizeRoundGrading(roomCode, 'Ninguém enviou imagem nesta rodada.');
      return;
    }

    const now = Date.now();
    const gradingDurationMs = (room.settings.gradingDurationSec || 90) * 1000;
    await this.store.updateRoom(roomCode, {
      phase: 'grading',
      phase_started_at: now,
      phase_ends_at: now + gradingDurationMs,
      updated_at: now
    });

    await this.addSystemChat(roomCode, reasonText);
    this.schedulePhaseTimeout(roomCode, gradingDurationMs, 'grading', room.current_round);
    await this.onRoomUpdated(roomCode);
  }

  computeExpectedGradesCount(players, subs) {
    let expected = 0;
    for (const p of players) {
      for (const s of subs) {
        if (s.player_id !== p.player_id) expected += 1;
      }
    }
    return expected;
  }

  async submitGrade(roomCode, playerToken, targetPlayerId, rawScore) {
    const player = await this.authenticatePlayer(roomCode, playerToken);
    if (!player) throw new Error('Jogador não autenticado.');
    const room = await this.store.getRoom(roomCode);
    if (!room || room.phase !== 'grading' || room.status === 'paused') {
      throw new Error('A avaliação não está aberta no momento.');
    }

    if (targetPlayerId === player.player_id) {
      throw new Error('Você não pode avaliar a própria imagem.');
    }

    const targetSub = await this.store.getPlayerSubmission(roomCode, room.current_round, targetPlayerId);
    if (!targetSub) {
      throw new Error('Este jogador não enviou imagem nesta rodada.');
    }

    const numScore = Number(rawScore);
    if (!Number.isFinite(numScore) || numScore < 0 || numScore > 10) {
      throw new Error('A nota deve estar entre 0,0 e 10,0.');
    }
    const cleanScore = Math.round(numScore * 10) / 10;

    const existing = await this.store.getGrade(roomCode, room.current_round, player.player_id, targetPlayerId);
    if (existing) {
      throw new Error('Você já confirmou sua nota para esta imagem. Não é possível alterar.');
    }

    await this.store.insertGrade({
      id: generateId(),
      room_code: roomCode,
      round_number: room.current_round,
      grader_id: player.player_id,
      target_player_id: targetPlayerId,
      score: cleanScore,
      created_at: Date.now()
    });

    const players = await this.store.getRoomPlayers(roomCode);
    const subs = await this.store.getSubmissions(roomCode, room.current_round);
    const expectedTotal = this.computeExpectedGradesCount(players, subs);
    const currentGrades = await this.store.getGrades(roomCode, room.current_round);

    if (currentGrades.length >= expectedTotal) {
      await this.finalizeRoundGrading(roomCode, 'Todas as avaliações foram confirmadas!');
    } else {
      await this.onRoomUpdated(roomCode);
    }
  }

  async addReaction(roomCode, playerToken, targetPlayerId, emoji) {
    const player = await this.authenticatePlayer(roomCode, playerToken);
    if (!player) throw new Error('Jogador não autenticado.');
    const room = await this.store.getRoom(roomCode);
    if (!room || (room.phase !== 'grading' && room.phase !== 'round_result')) {
      throw new Error('Reações só estão disponíveis após a revelação.');
    }
    if (!VALID_EMOJIS.includes(emoji)) throw new Error('Emoji inválido.');

    const existing = await this.store.getReaction(roomCode, room.current_round, targetPlayerId, player.player_id);
    if (existing) {
      if (existing.emoji === emoji) {
        await this.store.deleteReaction(existing.id);
      } else {
        await this.store.updateReaction(existing.id, emoji);
      }
    } else {
      await this.store.insertReaction({
        id: generateId(),
        room_code: roomCode,
        round_number: room.current_round,
        target_player_id: targetPlayerId,
        reactor_id: player.player_id,
        emoji
      });

      if (targetPlayerId !== player.player_id) {
        const prof = await this.store.getProfile(targetPlayerId);
        if (prof) {
          const nextReactions = (prof.reactions_received || 0) + 1;
          await this.store.updateProfile(targetPlayerId, { reactions_received: nextReactions });
          if (nextReactions >= 5) {
            await this.unlockAchievement(targetPlayerId, 'CROWD_FAVORITE');
          }
        }
      }
    }

    await this.onRoomUpdated(roomCode);
  }

  async finalizeRoundGrading(roomCode, reasonText = 'Rodada encerrada!') {
    this.clearTimer(roomCode);
    const room = await this.store.getRoom(roomCode);
    if (!room || room.phase !== 'grading') return;

    const players = await this.store.getRoomPlayers(roomCode);
    const subs = await this.store.getSubmissions(roomCode, room.current_round);
    const grades = await this.store.getGrades(roomCode, room.current_round);

    const submittedIds = new Set(subs.map((s) => s.player_id));
    const roundAverages = {};

    for (const s of subs) {
      const received = grades.filter((g) => g.target_player_id === s.player_id);
      const sum = received.reduce((acc, g) => acc + g.score, 0);
      roundAverages[s.player_id] = received.length > 0
        ? Math.round((sum / received.length) * 100) / 100
        : 0;
    }

    let maxAvg = 0;
    for (const pid of Object.keys(roundAverages)) {
      if (roundAverages[pid] > maxAvg) maxAvg = roundAverages[pid];
    }

    const roundWinners = maxAvg > 0
      ? Object.keys(roundAverages).filter((pid) => roundAverages[pid] === maxAvg)
      : [];

    for (const p of players) {
      let earned = submittedIds.has(p.player_id) ? (roundAverages[p.player_id] || 0) : 0;

      if (room.settings.gradingAbsenceRule === 'penalty') {
        const expectedForPlayer = subs.filter((s) => s.player_id !== p.player_id).length;
        const givenByPlayer = grades.filter((g) => g.grader_id === p.player_id).length;
        if (givenByPlayer < expectedForPlayer) {
          earned = Math.max(0, Math.round((earned - 2.0) * 100) / 100);
        }
      }

      const patch = {};
      if (roundWinners.includes(p.player_id)) {
        patch.round_wins = p.round_wins + 1;
      }
      if (earned > 0) {
        patch.score = Math.round((p.score + earned) * 100) / 100;
      }
      if (Object.keys(patch).length > 0) {
        await this.store.updateRoomPlayer(p.id, patch);
      }
    }

    const now = Date.now();
    const resultDurationMs = 20 * 1000;
    await this.store.updateRoom(roomCode, {
      phase: 'round_result',
      phase_started_at: now,
      phase_ends_at: now + resultDurationMs,
      updated_at: now
    });

    await this.addSystemChat(roomCode, reasonText);
    this.schedulePhaseTimeout(roomCode, resultDurationMs, 'round_result', room.current_round);
    await this.onRoomUpdated(roomCode);
  }

  async advanceFromRoundResult(roomCode, playerToken = null) {
    if (playerToken) {
      const player = await this.authenticatePlayer(roomCode, playerToken);
      if (!player || !player.is_host) throw new Error('Apenas o anfitrião pode avançar manualmente.');
    }
    this.clearTimer(roomCode);
    const room = await this.store.getRoom(roomCode);
    if (!room || room.phase !== 'round_result') return;

    if (room.current_round >= room.total_rounds) {
      await this.finishMatch(roomCode);
    } else {
      await this.startNextRound(roomCode);
    }
  }

  async finishMatch(roomCode) {
    this.clearTimer(roomCode);
    const room = await this.store.getRoom(roomCode);
    if (!room || room.phase === 'match_result') return;

    const players = await this.store.getRoomPlayers(roomCode);

    const ranked = [...players].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (room.settings.tieBreakerMode === 'stats') {
        if (b.round_wins !== a.round_wins) return b.round_wins - a.round_wins;
        const avgA = a.submit_count > 0 ? a.total_submit_ms / a.submit_count : Number.MAX_SAFE_INTEGER;
        const avgB = b.submit_count > 0 ? b.total_submit_ms / b.submit_count : Number.MAX_SAFE_INTEGER;
        return avgA - avgB;
      }
      return 0;
    });

    const top = ranked[0];
    const second = ranked[1];
    let isDraw = false;

    if (top && second && top.score === second.score) {
      if (room.settings.tieBreakerMode === 'share') {
        isDraw = true;
      } else {
        const avgTop = top.submit_count > 0 ? top.total_submit_ms / top.submit_count : Number.MAX_SAFE_INTEGER;
        const avgSec = second.submit_count > 0 ? second.total_submit_ms / second.submit_count : Number.MAX_SAFE_INTEGER;
        if (top.round_wins === second.round_wins && Math.abs(avgTop - avgSec) < 50) {
          isDraw = true;
        }
      }
    }

    const now = Date.now();
    await this.store.updateRoom(roomCode, {
      status: 'finished',
      phase: 'match_result',
      phase_started_at: now,
      phase_ends_at: null,
      updated_at: now
    });

    const summary = ranked.map((p, idx) => ({
      playerId: p.player_id,
      name: p.name,
      score: Math.round(p.score * 100) / 100,
      overallAverage: room.total_rounds > 0
        ? Math.round((p.score / room.total_rounds) * 100) / 100
        : 0,
      roundWins: p.round_wins,
      rank: idx + 1
    }));

    await this.store.insertMatchHistory({
      id: generateId(),
      room_code: roomCode,
      winner_id: isDraw ? null : (top ? top.player_id : null),
      winner_name: isDraw ? 'Empate' : (top ? top.name : null),
      is_draw: isDraw,
      total_rounds: room.total_rounds,
      players_summary: summary,
      finished_at: now
    });

    for (const p of ranked) {
      const won = !isDraw && top && p.player_id === top.player_id;
      const drew = isDraw && top && p.score === top.score;
      const lost = !won && !drew;

      const prof = await this.store.getProfile(p.player_id);
      if (prof) {
        const matchesPlayed = (prof.matches_played || 0) + 1;
        await this.store.updateProfile(p.player_id, {
          matches_played: matchesPlayed,
          wins: (prof.wins || 0) + (won ? 1 : 0),
          losses: (prof.losses || 0) + (lost ? 1 : 0),
          draws: (prof.draws || 0) + (drew ? 1 : 0),
          total_points: Math.round(((prof.total_points || 0) + p.score) * 100) / 100,
          rounds_won: (prof.rounds_won || 0) + p.round_wins,
          updated_at: now
        });

        if (won) {
          await this.unlockAchievement(p.player_id, 'FIRST_WIN');
          if (room.total_rounds > 0 && p.round_wins === room.total_rounds) {
            await this.unlockAchievement(p.player_id, 'UNDEFEATED');
          }
        }
        if (matchesPlayed >= 5) {
          await this.unlockAchievement(p.player_id, 'VETERAN');
        }
      }
    }

    await this.addSystemChat(
      roomCode,
      isDraw ? 'Partida encerrada em EMPATE!' : `Partida encerrada! ${top ? top.name : ''} venceu!`
    );
    await this.onRoomUpdated(roomCode);
  }

  async unlockAchievement(playerId, achievementId) {
    if (!ACHIEVEMENTS[achievementId]) return;
    const prof = await this.store.getProfile(playerId);
    if (!prof) return;
    const current = Array.isArray(prof.achievements) ? [...prof.achievements] : [];
    if (!current.includes(achievementId)) {
      current.push(achievementId);
      await this.store.updateProfile(playerId, { achievements: current, updated_at: Date.now() });
    }
  }

  async pauseGame(roomCode, playerToken) {
    const player = await this.authenticatePlayer(roomCode, playerToken);
    if (!player || !player.is_host) throw new Error('Apenas o anfitrião pode pausar.');
    const room = await this.store.getRoom(roomCode);
    if (!room || room.status === 'paused' || room.status === 'finished' || room.phase === 'lobby') {
      throw new Error('Não é possível pausar nesta fase.');
    }

    this.clearTimer(roomCode);
    const remaining = room.phase_ends_at ? Math.max(1000, room.phase_ends_at - Date.now()) : null;

    await this.store.updateRoom(roomCode, {
      status: 'paused',
      paused_remaining_ms: remaining,
      paused_from_phase: room.phase,
      phase_ends_at: null,
      updated_at: Date.now()
    });

    await this.addSystemChat(roomCode, 'Partida pausada pelo anfitrião.');
    await this.onRoomUpdated(roomCode);
  }

  async resumeGame(roomCode, playerToken) {
    const player = await this.authenticatePlayer(roomCode, playerToken);
    if (!player || !player.is_host) throw new Error('Apenas o anfitrião pode retomar.');
    const room = await this.store.getRoom(roomCode);
    if (!room || room.status !== 'paused') throw new Error('A partida não está pausada.');

    const now = Date.now();
    const remaining = room.paused_remaining_ms;
    const endsAt = remaining ? now + remaining : null;

    await this.store.updateRoom(roomCode, {
      status: 'playing',
      phase_ends_at: endsAt,
      paused_remaining_ms: null,
      paused_from_phase: null,
      updated_at: now
    });

    if (remaining) {
      this.schedulePhaseTimeout(roomCode, remaining, room.phase, room.current_round);
    }

    await this.addSystemChat(roomCode, 'Partida retomada!');
    await this.onRoomUpdated(roomCode);
  }

  async endGameEarly(roomCode, playerToken) {
    const player = await this.authenticatePlayer(roomCode, playerToken);
    if (!player || !player.is_host) throw new Error('Apenas o anfitrião pode encerrar a partida.');
    await this.finishMatch(roomCode);
  }

  async playAgain(roomCode, playerToken, mode = 'lobby') {
    const player = await this.authenticatePlayer(roomCode, playerToken);
    if (!player || !player.is_host) throw new Error('Apenas o anfitrião pode reiniciar a sala.');

    this.clearTimer(roomCode);
    await this.store.deleteQuestions(roomCode);
    await this.store.deleteSubmissions(roomCode);
    await this.store.deleteGrades(roomCode);
    await this.store.deleteReactions(roomCode);
    await this.store.resetRoomPlayers(roomCode);

    const nextStatus = mode === 'rematch' ? 'creating_questions' : 'lobby';
    const nextPhase = mode === 'rematch' ? 'questions' : 'lobby';

    await this.store.updateRoom(roomCode, {
      status: nextStatus,
      phase: nextPhase,
      current_round: 0,
      total_rounds: 0,
      phase_started_at: null,
      phase_ends_at: null,
      paused_remaining_ms: null,
      paused_from_phase: null,
      updated_at: Date.now()
    });

    await this.addSystemChat(
      roomCode,
      mode === 'rematch'
        ? 'Revanche iniciada! Criem novas perguntas secretas.'
        : 'Sala reiniciada! Todos podem ajustar as regras no lobby.'
    );
    await this.onRoomUpdated(roomCode);
  }

  async addChatMessage(roomCode, playerToken, message) {
    const player = await this.authenticatePlayer(roomCode, playerToken);
    if (!player) throw new Error('Jogador não autenticado.');
    const clean = String(message || '').trim().slice(0, 300);
    if (!clean) return;

    if (clean.startsWith('/')) {
      const reply = await this.buildCommandReply(roomCode, clean);
      await this.addSystemChat(roomCode, reply);
      await this.onRoomUpdated(roomCode);
      return;
    }

    await this.store.insertChatMessage({
      id: generateId(),
      room_code: roomCode,
      player_id: player.player_id,
      player_name: player.name,
      message: clean,
      is_system: false,
      created_at: Date.now()
    });

    await this.onRoomUpdated(roomCode);
  }

  async buildCommandReply(roomCode, rawCommand) {
    const cmd = rawCommand.split(/\s+/)[0].toLowerCase();
    const room = await this.store.getRoom(roomCode);
    const settings = room ? room.settings : DEFAULT_SETTINGS;
    const players = await this.store.getRoomPlayers(roomCode);

    const phaseNames = {
      lobby: 'Lobby',
      questions: 'Criação de Perguntas',
      answering: 'Envio de Imagens',
      grading: 'Avaliação (0,0 a 10,0)',
      round_result: 'Resultado da Rodada',
      match_result: 'Resultado Final'
    };

    switch (cmd) {
      case '/ajuda':
        return [
          'COMANDOS DISPONÍVEIS',
          '/ajuda — Mostra todos os comandos disponíveis e suas explicações.',
          '/regras — Mostra as regras principais do DRINKZ GAME.',
          '/sala — Mostra código, fase atual e quantidade de jogadores.',
          '/tempo — Mostra quanto tempo falta para terminar a fase atual.',
          '/perguntas — Mostra a quantidade de perguntas configurada.',
          '/sobre — Mostra informações sobre o DRINKZ GAME.'
        ].join('\n');

      case '/regras':
        return [
          'REGRAS DO DRINKZ GAME',
          '1. Cada jogador cria suas próprias perguntas secretas.',
          '2. Todas as perguntas são embaralhadas e exibidas igualmente.',
          '3. Cada jogador envia uma imagem secreta sem ver a do adversário.',
          '4. Após a revelação simultânea, todos avaliam os adversários de 0,0 a 10,0.',
          '5. Não é permitido avaliar a própria imagem ou alterar notas confirmadas.',
          '6. Vence quem somar a maior média ao final da partida.'
        ].join('\n');

      case '/sala':
        return `SALA ${roomCode} · Jogadores: ${players.length}/${settings.maxPlayers} · Fase: ${phaseNames[room?.phase] || room?.phase}`;

      case '/tempo': {
        if (!room) return 'Sala não encontrada.';
        if (room.status === 'paused' && room.paused_remaining_ms !== null) {
          const sec = Math.ceil(room.paused_remaining_ms / 1000);
          return `Cronômetro pausado: restam ${Math.floor(sec / 60)}m ${sec % 60}s.`;
        }
        if (!room.phase_ends_at) {
          return `Não há cronômetro ativo na fase atual (${phaseNames[room.phase] || room.phase}).`;
        }
        const remSec = Math.max(0, Math.ceil((room.phase_ends_at - Date.now()) / 1000));
        return `Tempo restante (${phaseNames[room.phase] || room.phase}): ${Math.floor(remSec / 60)}m ${remSec % 60}s.`;
      }

      case '/perguntas':
        return `Configurado: ${settings.questionsPerPlayer} pergunta(s) por jogador.${room?.total_rounds ? ` Total na partida: ${room.total_rounds} rodadas.` : ''}`;

      case '/sobre':
        return 'DRINKZ GAME — Jogo multiplayer em tempo real de desafios criativos com imagens secretas e avaliação manual de 0,0 a 10,0.';

      default:
        return `Comando "${cmd}" desconhecido. Digite /ajuda para ver os comandos disponíveis.`;
    }
  }

  async addSystemChat(roomCode, message) {
    await this.store.insertChatMessage({
      id: generateId(),
      room_code: roomCode,
      player_id: 'SYSTEM',
      player_name: 'Sistema',
      message,
      is_system: true,
      created_at: Date.now()
    });
  }

  async canAccessSubmissionImage(roomCode, submissionId, playerToken) {
    const player = await this.authenticatePlayer(roomCode, playerToken);
    if (!player) return { allowed: false, reason: 'Não autenticado.' };
    const room = await this.store.getRoom(roomCode);
    if (!room) return { allowed: false, reason: 'Sala não encontrada.' };

    const sub = await this.store.getSubmissionById(submissionId, roomCode);
    if (!sub) return { allowed: false, reason: 'Imagem não encontrada.' };

    const isAuthor = sub.player_id === player.player_id;
    const isRevealed = sub.round_number < room.current_round || room.phase !== 'answering';

    if (!isAuthor && !isRevealed) {
      return { allowed: false, reason: 'Imagem protegida até a revelação da rodada.' };
    }

    return { allowed: true, submission: sub };
  }

  async getRoomStateForPlayer(roomCode, requesterPlayerId) {
    const room = await this.store.getRoom(roomCode);
    if (!room) return null;

    const players = await this.store.getRoomPlayers(roomCode);
    const requesterRow = players.find((p) => p.player_id === requesterPlayerId);
    const requesterToken = requesterRow ? requesterRow.player_token : '';

    const allQuestions = await this.store.getQuestions(roomCode);
    const currentQuestion = room.current_round > 0
      ? allQuestions.find((q) => q.order_index === room.current_round) || null
      : null;

    const myQuestions = allQuestions
      .filter((q) => q.author_id === requesterPlayerId)
      .map((q) => ({ id: q.id, text: q.text, category: q.category }));

    const rawSubs = room.current_round > 0
      ? await this.store.getSubmissions(roomCode, room.current_round)
      : [];

    const isRevealed = room.phase !== 'answering' && room.phase !== 'lobby' && room.phase !== 'questions';

    // PRIVACY FILTERING: Never leak opponent's imageUrl or submission ID before reveal!
    const submissions = rawSubs.map((s) => {
      const isMine = s.player_id === requesterPlayerId;
      if (!isRevealed && !isMine) {
        return {
          playerId: s.player_id,
          hasSubmitted: true,
          confirmed: Boolean(s.confirmed),
          imageSource: null,
          imageUrl: null
        };
      }
      const resolvedUrl = s.image_source === 'upload'
        ? `/api/submissions/${s.id}/image?roomCode=${encodeURIComponent(roomCode)}&token=${encodeURIComponent(requesterToken)}`
        : s.image_url;

      return {
        id: s.id,
        playerId: s.player_id,
        hasSubmitted: true,
        confirmed: Boolean(s.confirmed),
        imageSource: s.image_source,
        imageUrl: resolvedUrl,
        submitDurationMs: s.submit_duration_ms
      };
    });

    const allRoundGrades = (isRevealed && room.current_round > 0)
      ? await this.store.getGrades(roomCode, room.current_round)
      : [];

    const gradesRevealed = room.phase === 'round_result' || room.phase === 'match_result';
    const expectedGradesTotal = (room.phase === 'grading' && room.current_round > 0)
      ? this.computeExpectedGradesCount(players, rawSubs)
      : 0;

    // PRIVACY: During 'grading', ONLY return grades authored by requesterPlayerId!
    const myGrades = allRoundGrades
      .filter((g) => g.grader_id === requesterPlayerId)
      .map((g) => ({ targetPlayerId: g.target_player_id, score: g.score }));

    const playerMap = Object.fromEntries(players.map((p) => [p.player_id, p.name]));

    const grades = gradesRevealed
      ? allRoundGrades.map((g) => ({
          graderId: g.grader_id,
          graderName: playerMap[g.grader_id] || 'Jogador',
          targetPlayerId: g.target_player_id,
          score: g.score
        }))
      : [];

    const reactions = (isRevealed && room.current_round > 0)
      ? await this.store.getReactions(roomCode, room.current_round)
      : [];

    const chat = await this.store.getChatMessages(roomCode, 50);

    let matchResult = null;
    let roundsRecap = [];
    if (room.phase === 'match_result') {
      const history = await this.store.getLatestMatchHistory(roomCode);
      if (history) {
        matchResult = {
          winnerId: history.winner_id,
          winnerName: history.winner_name,
          isDraw: Boolean(history.is_draw),
          playersSummary: history.players_summary
        };
      }

      const allSubs = await this.store.getSubmissions(roomCode);
      const allGrades = await this.store.getGrades(roomCode);

      roundsRecap = allQuestions
        .filter((q) => q.order_index !== null)
        .sort((a, b) => a.order_index - b.order_index)
        .map((q) => {
          const rNum = q.order_index;
          const rSubs = allSubs.filter((s) => s.round_number === rNum);
          const rGrades = allGrades.filter((g) => g.round_number === rNum);
          const avgs = {};
          const evalCounts = {};
          for (const s of rSubs) {
            const rec = rGrades.filter((g) => g.target_player_id === s.player_id);
            evalCounts[s.player_id] = rec.length;
            avgs[s.player_id] = rec.length > 0
              ? Math.round((rec.reduce((acc, g) => acc + g.score, 0) / rec.length) * 100) / 100
              : 0;
          }
          const maxAvg = Math.max(0, ...rSubs.map((s) => avgs[s.player_id] || 0));
          return {
            roundNumber: rNum,
            questionText: q.text,
            category: q.category,
            submissions: rSubs.map((s) => ({
              playerId: s.player_id,
              playerName: playerMap[s.player_id] || 'Jogador',
              avgScore: avgs[s.player_id] || 0,
              evalCount: evalCounts[s.player_id] || 0,
              isWinner: maxAvg > 0 && (avgs[s.player_id] || 0) === maxAvg,
              imageUrl: s.image_source === 'upload'
                ? `/api/submissions/${s.id}/image?roomCode=${encodeURIComponent(roomCode)}&token=${encodeURIComponent(requesterToken)}`
                : s.image_url
            }))
          };
        });
    }

    return {
      code: room.code,
      hostId: room.host_id,
      status: room.status,
      phase: room.phase,
      settings: room.settings,
      currentRound: room.current_round,
      totalRounds: room.total_rounds,
      phaseEndsAt: room.phase_ends_at,
      pausedRemainingMs: room.paused_remaining_ms,
      serverTime: Date.now(),
      players: players.map((p) => ({
        playerId: p.player_id,
        name: p.name,
        isHost: Boolean(p.is_host),
        score: Math.round(p.score * 100) / 100,
        roundWins: p.round_wins,
        questionsReady: Boolean(p.questions_ready),
        connected: Boolean(p.connected),
        avatar: p.avatar || 'user',
        avgSubmitMs: p.submit_count > 0 ? Math.round(p.total_submit_ms / p.submit_count) : null
      })),
      currentQuestion: currentQuestion
        ? { id: currentQuestion.id, text: currentQuestion.text, category: currentQuestion.category, order_index: currentQuestion.order_index }
        : null,
      myQuestions,
      submissions,
      myGrades,
      grades,
      gradesRevealed,
      gradingProgress: {
        completed: allRoundGrades.length,
        expected: expectedGradesTotal
      },
      reactions,
      chat,
      matchResult,
      roundsRecap
    };
  }

  async getLeaderboard(limit = 20) {
    const rows = await this.store.getLeaderboard(limit);
    return rows.map((r) => ({
      ...r,
      achievements: (r.achievements || []).map((id) => ACHIEVEMENTS[id]).filter(Boolean)
    }));
  }

  async getMatchHistory(limit = 20) {
    const rows = await this.store.getMatchHistory(limit);
    return rows.map((r) => ({
      ...r,
      isDraw: Boolean(r.is_draw),
      playersSummary: r.players_summary
    }));
  }
}

module.exports = { GameEngine, DEFAULT_SETTINGS, VALID_EMOJIS };
