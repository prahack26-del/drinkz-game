const crypto = require('node:crypto');
const { ACHIEVEMENTS } = require('./questionsBank');

const DEFAULT_SETTINGS = {
  questionsPerPlayer: 3,
  roundDurationSec: 120,
  gradingDurationSec: 90,
  maxPlayers: 8,
  tieBreakerMode: 'stats', // 'stats' (round_wins + speed) | 'share'
  gradingAbsenceRule: 'ignore', // 'ignore' (average of received grades) | 'penalty' (-2.0 pts if missed grading)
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
  constructor(db, onRoomUpdated = () => {}) {
    this.db = db;
    this.onRoomUpdated = onRoomUpdated;
    this.timers = new Map(); // roomCode -> Timeout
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
    const timer = setTimeout(() => {
      this.timers.delete(roomCode);
      const room = this.getRoomRaw(roomCode);
      if (!room || room.status === 'paused' || room.status === 'finished') return;
      if (room.phase !== expectedPhase || room.current_round !== expectedRound) return;

      if (expectedPhase === 'answering') {
        this.transitionToGrading(roomCode, 'Tempo da rodada esgotado! Imagens reveladas para avaliação.');
      } else if (expectedPhase === 'grading') {
        this.finalizeRoundGrading(roomCode, 'Tempo de avaliação encerrado!');
      } else if (expectedPhase === 'round_result') {
        this.advanceFromRoundResult(roomCode);
      }
    }, safeDelay);
    this.timers.set(roomCode, timer);
  }

  ensurePlayerProfile(playerId, name) {
    const now = Date.now();
    const existing = this.db.prepare('SELECT * FROM players_profile WHERE player_id = ?').get(playerId);
    if (!existing) {
      this.db.prepare(`
        INSERT INTO players_profile (player_id, name, created_at, updated_at)
        VALUES (?, ?, ?, ?)
      `).run(playerId, name, now, now);
    } else if (existing.name !== name) {
      this.db.prepare('UPDATE players_profile SET name = ?, updated_at = ? WHERE player_id = ?')
        .run(name, now, playerId);
    }
  }

  createRoom({ playerName, playerId = null, avatar = 'user', settings = {} }) {
    const cleanName = String(playerName || '').trim().slice(0, 24);
    if (!cleanName) throw new Error('Nome do jogador é obrigatório.');

    let code = generateRoomCode();
    while (this.getRoomRaw(code)) {
      code = generateRoomCode();
    }

    const pid = playerId || generateId();
    const token = generateToken();
    const now = Date.now();
    const mergedSettings = this.sanitizeSettings({ ...DEFAULT_SETTINGS, ...settings });

    this.ensurePlayerProfile(pid, cleanName);

    this.db.prepare(`
      INSERT INTO rooms (code, host_id, status, phase, settings, current_round, total_rounds, created_at, updated_at)
      VALUES (?, ?, 'lobby', 'lobby', ?, 0, 0, ?, ?)
    `).run(code, pid, JSON.stringify(mergedSettings), now, now);

    this.db.prepare(`
      INSERT INTO room_players (id, room_code, player_id, player_token, name, is_host, avatar, joined_at)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    `).run(generateId(), code, pid, token, cleanName, String(avatar || 'user').slice(0, 16), now);

    return {
      roomCode: code,
      playerId: pid,
      playerToken: token
    };
  }

  joinRoom({ roomCode, playerName, playerId = null, playerToken = null, avatar = 'user' }) {
    const code = String(roomCode || '').trim();
    if (!/^\d{4}$/.test(code)) {
      throw new Error('O código da sala deve conter exatamente 4 números (ex: 0937).');
    }
    const room = this.getRoomRaw(code);
    if (!room) throw new Error('Sala não encontrada. Verifique o código.');

    // Reconnection via playerToken
    if (playerToken) {
      const byToken = this.db.prepare(
        'SELECT * FROM room_players WHERE room_code = ? AND player_token = ?'
      ).get(code, playerToken);
      if (byToken) {
        this.db.prepare('UPDATE room_players SET connected = 1 WHERE id = ?').run(byToken.id);
        this.onRoomUpdated(code);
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

    const settings = JSON.parse(room.settings);
    const players = this.db.prepare('SELECT * FROM room_players WHERE room_code = ?').all(code);
    if (players.length >= settings.maxPlayers) {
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

    this.ensurePlayerProfile(pid, cleanName);

    this.db.prepare(`
      INSERT INTO room_players (id, room_code, player_id, player_token, name, is_host, avatar, joined_at)
      VALUES (?, ?, ?, ?, ?, 0, ?, ?)
    `).run(generateId(), code, pid, token, cleanName, String(avatar || 'user').slice(0, 16), now);

    this.onRoomUpdated(code);

    return {
      roomCode: code,
      playerId: pid,
      playerToken: token,
      reconnected: false
    };
  }

  authenticatePlayer(roomCode, playerToken) {
    if (!roomCode || !playerToken) return null;
    const code = String(roomCode).trim().toUpperCase();
    return this.db.prepare(
      'SELECT * FROM room_players WHERE room_code = ? AND player_token = ?'
    ).get(code, playerToken) || null;
  }

  setPlayerConnection(roomCode, playerId, connected) {
    this.db.prepare(
      'UPDATE room_players SET connected = ? WHERE room_code = ? AND player_id = ?'
    ).run(connected ? 1 : 0, roomCode, playerId);
    this.onRoomUpdated(roomCode);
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

  updateSettings(roomCode, playerToken, newSettings) {
    const player = this.authenticatePlayer(roomCode, playerToken);
    if (!player || !player.is_host) throw new Error('Apenas o anfitrião pode alterar as regras.');
    const room = this.getRoomRaw(roomCode);
    if (!room || room.phase !== 'lobby') throw new Error('Configurações só podem ser alteradas no lobby.');

    const current = JSON.parse(room.settings);
    const merged = this.sanitizeSettings({ ...current, ...newSettings });
    this.db.prepare('UPDATE rooms SET settings = ?, updated_at = ? WHERE code = ?')
      .run(JSON.stringify(merged), Date.now(), roomCode);

    this.onRoomUpdated(roomCode);
    return merged;
  }

  startMatch(roomCode, playerToken) {
    const player = this.authenticatePlayer(roomCode, playerToken);
    if (!player || !player.is_host) throw new Error('Apenas o anfitrião pode iniciar a partida.');
    const room = this.getRoomRaw(roomCode);
    if (!room || room.phase !== 'lobby') throw new Error('A partida já foi iniciada.');

    const players = this.db.prepare('SELECT * FROM room_players WHERE room_code = ?').all(roomCode);
    if (players.length < 2) throw new Error('São necessários pelo menos 2 jogadores para iniciar.');

    this.db.prepare(`
      UPDATE rooms SET status = 'creating_questions', phase = 'questions', updated_at = ? WHERE code = ?
    `).run(Date.now(), roomCode);

    this.addSystemChat(roomCode, 'Partida iniciada! Hora de criar as perguntas secretas.');
    this.onRoomUpdated(roomCode);
  }

  submitQuestions(roomCode, playerToken, questionsList) {
    const player = this.authenticatePlayer(roomCode, playerToken);
    if (!player) throw new Error('Jogador não autenticado.');
    const room = this.getRoomRaw(roomCode);
    if (!room || room.phase !== 'questions') throw new Error('Não está na fase de criação de perguntas.');

    const settings = JSON.parse(room.settings);
    if (!Array.isArray(questionsList) || questionsList.length !== settings.questionsPerPlayer) {
      throw new Error(`Envie exatamente ${settings.questionsPerPlayer} pergunta(s).`);
    }

    const cleaned = questionsList.map((q) => ({
      text: String(q.text || '').trim().slice(0, 180),
      category: String(q.category || 'Personalizada').trim().slice(0, 40)
    }));

    if (cleaned.some((q) => q.text.length < 4)) {
      throw new Error('Cada pergunta deve ter pelo menos 4 caracteres.');
    }

    this.db.prepare('DELETE FROM questions WHERE room_code = ? AND author_id = ?')
      .run(roomCode, player.player_id);

    const insertStmt = this.db.prepare(`
      INSERT INTO questions (id, room_code, author_id, text, category, order_index)
      VALUES (?, ?, ?, ?, ?, NULL)
    `);

    for (const q of cleaned) {
      insertStmt.run(generateId(), roomCode, player.player_id, q.text, q.category);
    }

    this.db.prepare('UPDATE room_players SET questions_ready = 1 WHERE id = ?').run(player.id);

    // Check if all players are ready
    const players = this.db.prepare('SELECT * FROM room_players WHERE room_code = ?').all(roomCode);
    const allReady = players.every((p) => p.questions_ready === 1);
    if (allReady) {
      this.startRounds(roomCode);
    } else {
      this.onRoomUpdated(roomCode);
    }
  }

  startRounds(roomCode) {
    const allQuestions = this.db.prepare('SELECT * FROM questions WHERE room_code = ?').all(roomCode);
    if (allQuestions.length === 0) throw new Error('Nenhuma pergunta cadastrada.');

    const shuffled = shuffleArray(allQuestions);
    const updateOrder = this.db.prepare('UPDATE questions SET order_index = ? WHERE id = ?');
    shuffled.forEach((q, idx) => {
      updateOrder.run(idx + 1, q.id);
    });

    this.db.prepare(`
      UPDATE rooms
      SET status = 'playing', total_rounds = ?, current_round = 0, updated_at = ?
      WHERE code = ?
    `).run(shuffled.length, Date.now(), roomCode);

    this.startNextRound(roomCode);
  }

  startNextRound(roomCode) {
    const room = this.getRoomRaw(roomCode);
    if (!room) return;

    const nextRound = room.current_round + 1;
    if (nextRound > room.total_rounds) {
      this.finishMatch(roomCode);
      return;
    }

    const settings = JSON.parse(room.settings);
    const now = Date.now();
    const endsAt = now + settings.roundDurationSec * 1000;

    this.db.prepare(`
      UPDATE rooms
      SET status = 'playing', phase = 'answering', current_round = ?,
          phase_started_at = ?, phase_ends_at = ?, paused_remaining_ms = NULL, paused_from_phase = NULL, updated_at = ?
      WHERE code = ?
    `).run(nextRound, now, endsAt, now, roomCode);

    this.addSystemChat(roomCode, `Rodada ${nextRound} de ${room.total_rounds} iniciada! Busque sua imagem.`);
    this.schedulePhaseTimeout(roomCode, settings.roundDurationSec * 1000, 'answering', nextRound);
    this.onRoomUpdated(roomCode);
  }

  submitImage(roomCode, playerToken, { imageSource, imageUrl }) {
    const player = this.authenticatePlayer(roomCode, playerToken);
    if (!player) throw new Error('Jogador não autenticado.');
    const room = this.getRoomRaw(roomCode);
    if (!room || room.phase !== 'answering' || room.status === 'paused') {
      throw new Error('Não é possível enviar imagem agora.');
    }

    const cleanUrl = String(imageUrl || '').trim();
    if (!cleanUrl) throw new Error('URL ou arquivo de imagem inválido.');
    if (imageSource === 'url' && !/^https?:\/\/.+/i.test(cleanUrl)) {
      throw new Error('Informe uma URL válida começando com http:// ou https://');
    }

    const existing = this.db.prepare(
      'SELECT * FROM submissions WHERE room_code = ? AND round_number = ? AND player_id = ?'
    ).get(roomCode, room.current_round, player.player_id);

    if (existing && existing.confirmed === 1) {
      throw new Error('Você já confirmou sua resposta nesta rodada.');
    }

    const now = Date.now();
    const durationMs = Math.max(0, now - (room.phase_started_at || now));

    if (existing) {
      this.db.prepare(`
        UPDATE submissions
        SET image_source = ?, image_url = ?, submitted_at = ?, submit_duration_ms = ?
        WHERE id = ?
      `).run(imageSource, cleanUrl, now, durationMs, existing.id);
    } else {
      this.db.prepare(`
        INSERT INTO submissions (id, room_code, round_number, player_id, image_source, image_url, confirmed, submitted_at, submit_duration_ms)
        VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)
      `).run(generateId(), roomCode, room.current_round, player.player_id, imageSource, cleanUrl, now, durationMs);
    }

    this.onRoomUpdated(roomCode);
    return { ok: true };
  }

  clearSubmission(roomCode, playerToken) {
    const player = this.authenticatePlayer(roomCode, playerToken);
    if (!player) throw new Error('Jogador não autenticado.');
    const room = this.getRoomRaw(roomCode);
    if (!room || room.phase !== 'answering' || room.status === 'paused') {
      throw new Error('Não é possível remover a imagem agora.');
    }

    const existing = this.db.prepare(
      'SELECT * FROM submissions WHERE room_code = ? AND round_number = ? AND player_id = ?'
    ).get(roomCode, room.current_round, player.player_id);

    if (existing && existing.confirmed === 1) {
      throw new Error('Você já confirmou sua resposta nesta rodada.');
    }

    if (existing) {
      this.db.prepare('DELETE FROM submissions WHERE id = ?').run(existing.id);
      this.onRoomUpdated(roomCode);
    }
    return { ok: true };
  }

  confirmSubmission(roomCode, playerToken) {
    const player = this.authenticatePlayer(roomCode, playerToken);
    if (!player) throw new Error('Jogador não autenticado.');
    const room = this.getRoomRaw(roomCode);
    if (!room || room.phase !== 'answering' || room.status === 'paused') {
      throw new Error('Não é possível confirmar agora.');
    }

    const sub = this.db.prepare(
      'SELECT * FROM submissions WHERE room_code = ? AND round_number = ? AND player_id = ?'
    ).get(roomCode, room.current_round, player.player_id);

    if (!sub) {
      throw new Error('Envie uma imagem antes de confirmar.');
    }

    this.db.prepare('UPDATE submissions SET confirmed = 1 WHERE id = ?').run(sub.id);

    // Check if all players in the room confirmed
    const players = this.db.prepare('SELECT * FROM room_players WHERE room_code = ?').all(roomCode);
    const confirmedSubs = this.db.prepare(
      'SELECT * FROM submissions WHERE room_code = ? AND round_number = ? AND confirmed = 1'
    ).all(roomCode, room.current_round);

    if (confirmedSubs.length >= players.length) {
      this.transitionToGrading(roomCode, 'Todos confirmaram! Imagens reveladas para avaliação.');
    } else {
      this.onRoomUpdated(roomCode);
    }
  }

  transitionToGrading(roomCode, reasonText = 'Imagens reveladas para avaliação!') {
    this.clearTimer(roomCode);
    const room = this.getRoomRaw(roomCode);
    if (!room || room.phase !== 'answering') return;

    const subs = this.db.prepare(
      'SELECT * FROM submissions WHERE room_code = ? AND round_number = ?'
    ).all(roomCode, room.current_round);

    // Update submit timing stats for players who submitted
    for (const s of subs) {
      this.db.prepare(`
        UPDATE room_players
        SET total_submit_ms = total_submit_ms + ?, submit_count = submit_count + 1
        WHERE room_code = ? AND player_id = ?
      `).run(s.submit_duration_ms, roomCode, s.player_id);

      if (s.submit_duration_ms <= 10000) {
        this.unlockAchievement(s.player_id, 'SPEED_DEMON');
      }
      const profile = this.db.prepare('SELECT fastest_submit_ms FROM players_profile WHERE player_id = ?').get(s.player_id);
      if (profile && (profile.fastest_submit_ms === null || s.submit_duration_ms < profile.fastest_submit_ms)) {
        this.db.prepare('UPDATE players_profile SET fastest_submit_ms = ? WHERE player_id = ?')
          .run(s.submit_duration_ms, s.player_id);
      }
    }

    // If 0 submissions, skip grading directly to round_result
    if (subs.length === 0) {
      this.db.prepare(`
        UPDATE rooms SET phase = 'grading', updated_at = ? WHERE code = ?
      `).run(Date.now(), roomCode);
      this.finalizeRoundGrading(roomCode, 'Ninguém enviou imagem nesta rodada.');
      return;
    }

    const settings = JSON.parse(room.settings);
    const now = Date.now();
    const gradingDurationMs = (settings.gradingDurationSec || 90) * 1000;
    this.db.prepare(`
      UPDATE rooms
      SET phase = 'grading', phase_started_at = ?, phase_ends_at = ?, updated_at = ?
      WHERE code = ?
    `).run(now, now + gradingDurationMs, now, roomCode);

    this.addSystemChat(roomCode, reasonText);
    this.schedulePhaseTimeout(roomCode, gradingDurationMs, 'grading', room.current_round);
    this.onRoomUpdated(roomCode);
  }

  getExpectedGradesCount(roomCode, roundNumber) {
    const players = this.db.prepare('SELECT player_id FROM room_players WHERE room_code = ?').all(roomCode);
    const subs = this.db.prepare('SELECT player_id FROM submissions WHERE room_code = ? AND round_number = ?')
      .all(roomCode, roundNumber);
    let expected = 0;
    for (const p of players) {
      for (const s of subs) {
        if (s.player_id !== p.player_id) {
          expected += 1;
        }
      }
    }
    return expected;
  }

  submitGrade(roomCode, playerToken, targetPlayerId, rawScore) {
    const player = this.authenticatePlayer(roomCode, playerToken);
    if (!player) throw new Error('Jogador não autenticado.');
    const room = this.getRoomRaw(roomCode);
    if (!room || room.phase !== 'grading' || room.status === 'paused') {
      throw new Error('A avaliação não está aberta no momento.');
    }

    if (targetPlayerId === player.player_id) {
      throw new Error('Você não pode avaliar a própria imagem.');
    }

    const targetSub = this.db.prepare(
      'SELECT * FROM submissions WHERE room_code = ? AND round_number = ? AND player_id = ?'
    ).get(roomCode, room.current_round, targetPlayerId);
    if (!targetSub) {
      throw new Error('Este jogador não enviou imagem nesta rodada.');
    }

    const numScore = Number(rawScore);
    if (!Number.isFinite(numScore) || numScore < 0 || numScore > 10) {
      throw new Error('A nota deve estar entre 0,0 e 10,0.');
    }
    const cleanScore = Math.round(numScore * 10) / 10;

    const existing = this.db.prepare(
      'SELECT * FROM grades WHERE room_code = ? AND round_number = ? AND grader_id = ? AND target_player_id = ?'
    ).get(roomCode, room.current_round, player.player_id, targetPlayerId);

    if (existing) {
      throw new Error('Você já confirmou sua nota para esta imagem. Não é possível alterar.');
    }

    this.db.prepare(`
      INSERT INTO grades (id, room_code, round_number, grader_id, target_player_id, score, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(generateId(), roomCode, room.current_round, player.player_id, targetPlayerId, cleanScore, Date.now());

    const expectedTotal = this.getExpectedGradesCount(roomCode, room.current_round);
    const currentGrades = this.db.prepare(
      'SELECT * FROM grades WHERE room_code = ? AND round_number = ?'
    ).all(roomCode, room.current_round);

    if (currentGrades.length >= expectedTotal) {
      this.finalizeRoundGrading(roomCode, 'Todas as avaliações foram confirmadas!');
    } else {
      this.onRoomUpdated(roomCode);
    }
  }

  addReaction(roomCode, playerToken, targetPlayerId, emoji) {
    const player = this.authenticatePlayer(roomCode, playerToken);
    if (!player) throw new Error('Jogador não autenticado.');
    const room = this.getRoomRaw(roomCode);
    if (!room || (room.phase !== 'grading' && room.phase !== 'round_result')) {
      throw new Error('Reações só estão disponíveis após a revelação.');
    }
    if (!VALID_EMOJIS.includes(emoji)) throw new Error('Emoji inválido.');

    const existing = this.db.prepare(
      'SELECT * FROM reactions WHERE room_code = ? AND round_number = ? AND target_player_id = ? AND reactor_id = ?'
    ).get(roomCode, room.current_round, targetPlayerId, player.player_id);

    if (existing) {
      if (existing.emoji === emoji) {
        this.db.prepare('DELETE FROM reactions WHERE id = ?').run(existing.id);
      } else {
        this.db.prepare('UPDATE reactions SET emoji = ? WHERE id = ?').run(emoji, existing.id);
      }
    } else {
      this.db.prepare(`
        INSERT INTO reactions (id, room_code, round_number, target_player_id, reactor_id, emoji)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(generateId(), roomCode, room.current_round, targetPlayerId, player.player_id, emoji);

      if (targetPlayerId !== player.player_id) {
        this.db.prepare('UPDATE players_profile SET reactions_received = reactions_received + 1 WHERE player_id = ?')
          .run(targetPlayerId);
        const prof = this.db.prepare('SELECT reactions_received FROM players_profile WHERE player_id = ?').get(targetPlayerId);
        if (prof && prof.reactions_received >= 5) {
          this.unlockAchievement(targetPlayerId, 'CROWD_FAVORITE');
        }
      }
    }

    this.onRoomUpdated(roomCode);
  }

  finalizeRoundGrading(roomCode, reasonText = 'Rodada encerrada!') {
    this.clearTimer(roomCode);
    const room = this.getRoomRaw(roomCode);
    if (!room || room.phase !== 'grading') return;

    const settings = JSON.parse(room.settings);
    const players = this.db.prepare('SELECT * FROM room_players WHERE room_code = ?').all(roomCode);
    const subs = this.db.prepare(
      'SELECT * FROM submissions WHERE room_code = ? AND round_number = ?'
    ).all(roomCode, room.current_round);
    const grades = this.db.prepare(
      'SELECT * FROM grades WHERE room_code = ? AND round_number = ?'
    ).all(roomCode, room.current_round);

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

      // Absence rule: if player missed grading an opponent who submitted
      if (settings.gradingAbsenceRule === 'penalty') {
        const expectedForPlayer = subs.filter((s) => s.player_id !== p.player_id).length;
        const givenByPlayer = grades.filter((g) => g.grader_id === p.player_id).length;
        if (givenByPlayer < expectedForPlayer) {
          earned = Math.max(0, Math.round((earned - 2.0) * 100) / 100);
        }
      }

      if (roundWinners.includes(p.player_id)) {
        this.db.prepare('UPDATE room_players SET round_wins = round_wins + 1 WHERE id = ?').run(p.id);
      }

      if (earned > 0) {
        this.db.prepare('UPDATE room_players SET score = ROUND(score + ?, 2) WHERE id = ?').run(earned, p.id);
      }
    }

    const now = Date.now();
    const resultDurationMs = 20 * 1000;
    this.db.prepare(`
      UPDATE rooms
      SET phase = 'round_result', phase_started_at = ?, phase_ends_at = ?, updated_at = ?
      WHERE code = ?
    `).run(now, now + resultDurationMs, now, roomCode);

    this.addSystemChat(roomCode, reasonText);
    this.schedulePhaseTimeout(roomCode, resultDurationMs, 'round_result', room.current_round);
    this.onRoomUpdated(roomCode);
  }

  advanceFromRoundResult(roomCode, playerToken = null) {
    if (playerToken) {
      const player = this.authenticatePlayer(roomCode, playerToken);
      if (!player || !player.is_host) throw new Error('Apenas o anfitrião pode avançar manualmente.');
    }
    this.clearTimer(roomCode);
    const room = this.getRoomRaw(roomCode);
    if (!room || room.phase !== 'round_result') return;

    if (room.current_round >= room.total_rounds) {
      this.finishMatch(roomCode);
    } else {
      this.startNextRound(roomCode);
    }
  }

  finishMatch(roomCode) {
    this.clearTimer(roomCode);
    const room = this.getRoomRaw(roomCode);
    if (!room || room.phase === 'match_result') return;

    const settings = JSON.parse(room.settings);
    const players = this.db.prepare('SELECT * FROM room_players WHERE room_code = ?').all(roomCode);

    const ranked = [...players].sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (settings.tieBreakerMode === 'stats') {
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
      if (settings.tieBreakerMode === 'share') {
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
    this.db.prepare(`
      UPDATE rooms
      SET status = 'finished', phase = 'match_result', phase_started_at = ?, phase_ends_at = NULL, updated_at = ?
      WHERE code = ?
    `).run(now, now, roomCode);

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

    this.db.prepare(`
      INSERT INTO match_history (id, room_code, winner_id, winner_name, is_draw, total_rounds, players_summary, finished_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      generateId(),
      roomCode,
      isDraw ? null : (top ? top.player_id : null),
      isDraw ? 'Empate' : (top ? top.name : null),
      isDraw ? 1 : 0,
      room.total_rounds,
      JSON.stringify(summary),
      now
    );

    // Update profiles & achievements
    for (const p of ranked) {
      const won = !isDraw && top && p.player_id === top.player_id;
      const drew = isDraw && top && p.score === top.score;
      const lost = !won && !drew;

      this.db.prepare(`
        UPDATE players_profile
        SET matches_played = matches_played + 1,
            wins = wins + ?,
            losses = losses + ?,
            draws = draws + ?,
            total_points = total_points + ?,
            rounds_won = rounds_won + ?,
            updated_at = ?
        WHERE player_id = ?
      `).run(won ? 1 : 0, lost ? 1 : 0, drew ? 1 : 0, p.score, p.round_wins, now, p.player_id);

      if (won) {
        this.unlockAchievement(p.player_id, 'FIRST_WIN');
        if (room.total_rounds > 0 && p.round_wins === room.total_rounds) {
          this.unlockAchievement(p.player_id, 'UNDEFEATED');
        }
      }
      const prof = this.db.prepare('SELECT matches_played FROM players_profile WHERE player_id = ?').get(p.player_id);
      if (prof && prof.matches_played >= 5) {
        this.unlockAchievement(p.player_id, 'VETERAN');
      }
    }

    this.addSystemChat(
      roomCode,
      isDraw ? 'Partida encerrada em EMPATE!' : `Partida encerrada! ${top ? top.name : ''} venceu!`
    );
    this.onRoomUpdated(roomCode);
  }

  unlockAchievement(playerId, achievementId) {
    if (!ACHIEVEMENTS[achievementId]) return;
    const prof = this.db.prepare('SELECT achievements FROM players_profile WHERE player_id = ?').get(playerId);
    if (!prof) return;
    const current = JSON.parse(prof.achievements || '[]');
    if (!current.includes(achievementId)) {
      current.push(achievementId);
      this.db.prepare('UPDATE players_profile SET achievements = ?, updated_at = ? WHERE player_id = ?')
        .run(JSON.stringify(current), Date.now(), playerId);
    }
  }

  pauseGame(roomCode, playerToken) {
    const player = this.authenticatePlayer(roomCode, playerToken);
    if (!player || !player.is_host) throw new Error('Apenas o anfitrião pode pausar.');
    const room = this.getRoomRaw(roomCode);
    if (!room || room.status === 'paused' || room.status === 'finished' || room.phase === 'lobby') {
      throw new Error('Não é possível pausar nesta fase.');
    }

    this.clearTimer(roomCode);
    const remaining = room.phase_ends_at ? Math.max(1000, room.phase_ends_at - Date.now()) : null;

    this.db.prepare(`
      UPDATE rooms
      SET status = 'paused', paused_remaining_ms = ?, paused_from_phase = ?, phase_ends_at = NULL, updated_at = ?
      WHERE code = ?
    `).run(remaining, room.phase, Date.now(), roomCode);

    this.addSystemChat(roomCode, 'Partida pausada pelo anfitrião.');
    this.onRoomUpdated(roomCode);
  }

  resumeGame(roomCode, playerToken) {
    const player = this.authenticatePlayer(roomCode, playerToken);
    if (!player || !player.is_host) throw new Error('Apenas o anfitrião pode retomar.');
    const room = this.getRoomRaw(roomCode);
    if (!room || room.status !== 'paused') throw new Error('A partida não está pausada.');

    const now = Date.now();
    const remaining = room.paused_remaining_ms;
    const endsAt = remaining ? now + remaining : null;

    this.db.prepare(`
      UPDATE rooms
      SET status = 'playing', phase_ends_at = ?, paused_remaining_ms = NULL, paused_from_phase = NULL, updated_at = ?
      WHERE code = ?
    `).run(endsAt, now, roomCode);

    if (remaining) {
      this.schedulePhaseTimeout(roomCode, remaining, room.phase, room.current_round);
    }

    this.addSystemChat(roomCode, 'Partida retomada!');
    this.onRoomUpdated(roomCode);
  }

  endGameEarly(roomCode, playerToken) {
    const player = this.authenticatePlayer(roomCode, playerToken);
    if (!player || !player.is_host) throw new Error('Apenas o anfitrião pode encerrar a partida.');
    this.finishMatch(roomCode);
  }

  playAgain(roomCode, playerToken, mode = 'lobby') {
    const player = this.authenticatePlayer(roomCode, playerToken);
    if (!player || !player.is_host) throw new Error('Apenas o anfitrião pode reiniciar a sala.');

    this.clearTimer(roomCode);
    this.db.prepare('DELETE FROM questions WHERE room_code = ?').run(roomCode);
    this.db.prepare('DELETE FROM submissions WHERE room_code = ?').run(roomCode);
    this.db.prepare('DELETE FROM grades WHERE room_code = ?').run(roomCode);
    this.db.prepare('DELETE FROM reactions WHERE room_code = ?').run(roomCode);
    this.db.prepare(`
      UPDATE room_players
      SET score = 0, round_wins = 0, total_submit_ms = 0, submit_count = 0, questions_ready = 0
      WHERE room_code = ?
    `).run(roomCode);

    const nextStatus = mode === 'rematch' ? 'creating_questions' : 'lobby';
    const nextPhase = mode === 'rematch' ? 'questions' : 'lobby';

    this.db.prepare(`
      UPDATE rooms
      SET status = ?, phase = ?, current_round = 0, total_rounds = 0,
          phase_started_at = NULL, phase_ends_at = NULL, paused_remaining_ms = NULL, paused_from_phase = NULL, updated_at = ?
      WHERE code = ?
    `).run(nextStatus, nextPhase, Date.now(), roomCode);

    this.addSystemChat(
      roomCode,
      mode === 'rematch'
        ? 'Revanche iniciada! Criem novas perguntas secretas.'
        : 'Sala reiniciada! Todos podem ajustar as regras no lobby.'
    );
    this.onRoomUpdated(roomCode);
  }

  addChatMessage(roomCode, playerToken, message) {
    const player = this.authenticatePlayer(roomCode, playerToken);
    if (!player) throw new Error('Jogador não autenticado.');
    const clean = String(message || '').trim().slice(0, 300);
    if (!clean) return;

    if (clean.startsWith('/')) {
      const reply = this.buildCommandReply(roomCode, clean);
      this.addSystemChat(roomCode, reply);
      this.onRoomUpdated(roomCode);
      return;
    }

    this.db.prepare(`
      INSERT INTO chat_messages (id, room_code, player_id, player_name, message, is_system, created_at)
      VALUES (?, ?, ?, ?, ?, 0, ?)
    `).run(generateId(), roomCode, player.player_id, player.name, clean, Date.now());

    this.onRoomUpdated(roomCode);
  }

  buildCommandReply(roomCode, rawCommand) {
    const cmd = rawCommand.split(/\s+/)[0].toLowerCase();
    const room = this.getRoomRaw(roomCode);
    const settings = room ? JSON.parse(room.settings) : DEFAULT_SETTINGS;
    const players = this.db.prepare('SELECT player_id FROM room_players WHERE room_code = ?').all(roomCode);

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

  addSystemChat(roomCode, message) {
    this.db.prepare(`
      INSERT INTO chat_messages (id, room_code, player_id, player_name, message, is_system, created_at)
      VALUES (?, ?, 'SYSTEM', 'Sistema', ?, 1, ?)
    `).run(generateId(), roomCode, message, Date.now());
  }

  canAccessSubmissionImage(roomCode, submissionId, playerToken) {
    const player = this.authenticatePlayer(roomCode, playerToken);
    if (!player) return { allowed: false, reason: 'Não autenticado.' };
    const room = this.getRoomRaw(roomCode);
    if (!room) return { allowed: false, reason: 'Sala não encontrada.' };

    const sub = this.db.prepare('SELECT * FROM submissions WHERE id = ? AND room_code = ?')
      .get(submissionId, roomCode);
    if (!sub) return { allowed: false, reason: 'Imagem não encontrada.' };

    // Strict privacy check:
    // Allowed ONLY if requester is the author OR the round is past the answering phase!
    const isAuthor = sub.player_id === player.player_id;
    const isRevealed = sub.round_number < room.current_round || room.phase !== 'answering';

    if (!isAuthor && !isRevealed) {
      return { allowed: false, reason: 'Imagem protegida até a revelação da rodada.' };
    }

    return { allowed: true, submission: sub };
  }

  getRoomRaw(roomCode) {
    return this.db.prepare('SELECT * FROM rooms WHERE code = ?').get(roomCode);
  }

  getRoomStateForPlayer(roomCode, requesterPlayerId) {
    const room = this.getRoomRaw(roomCode);
    if (!room) return null;

    const settings = JSON.parse(room.settings);
    const players = this.db.prepare(
      'SELECT id, player_id, name, is_host, score, round_wins, total_submit_ms, submit_count, questions_ready, connected, avatar FROM room_players WHERE room_code = ? ORDER BY joined_at ASC'
    ).all(roomCode);

    const requesterRow = this.db.prepare(
      'SELECT player_token FROM room_players WHERE room_code = ? AND player_id = ?'
    ).get(roomCode, requesterPlayerId);
    const requesterToken = requesterRow ? requesterRow.player_token : '';

    const currentQuestion = room.current_round > 0
      ? this.db.prepare(
          'SELECT id, text, category, order_index FROM questions WHERE room_code = ? AND order_index = ?'
        ).get(roomCode, room.current_round)
      : null;

    const myQuestions = this.db.prepare(
      'SELECT id, text, category FROM questions WHERE room_code = ? AND author_id = ?'
    ).all(roomCode, requesterPlayerId);

    const rawSubs = room.current_round > 0
      ? this.db.prepare(
          'SELECT * FROM submissions WHERE room_code = ? AND round_number = ?'
        ).all(roomCode, room.current_round)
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
      ? this.db.prepare('SELECT grader_id, target_player_id, score FROM grades WHERE room_code = ? AND round_number = ?')
          .all(roomCode, room.current_round)
      : [];

    const gradesRevealed = room.phase === 'round_result' || room.phase === 'match_result';
    const expectedGradesTotal = (room.phase === 'grading' && room.current_round > 0)
      ? this.getExpectedGradesCount(roomCode, room.current_round)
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
      ? this.db.prepare('SELECT target_player_id, reactor_id, emoji FROM reactions WHERE room_code = ? AND round_number = ?')
          .all(roomCode, room.current_round)
      : [];

    const chat = this.db.prepare(
      'SELECT id, player_id, player_name, message, is_system, created_at FROM chat_messages WHERE room_code = ? ORDER BY created_at DESC LIMIT 50'
    ).all(roomCode).reverse();

    let matchResult = null;
    let roundsRecap = [];
    if (room.phase === 'match_result') {
      const history = this.db.prepare(
        'SELECT * FROM match_history WHERE room_code = ? ORDER BY finished_at DESC LIMIT 1'
      ).get(roomCode);
      if (history) {
        matchResult = {
          winnerId: history.winner_id,
          winnerName: history.winner_name,
          isDraw: Boolean(history.is_draw),
          playersSummary: JSON.parse(history.players_summary)
        };
      }

      const allQuestions = this.db.prepare(
        'SELECT id, text, category, order_index FROM questions WHERE room_code = ? ORDER BY order_index ASC'
      ).all(roomCode);
      const allSubs = this.db.prepare(
        'SELECT * FROM submissions WHERE room_code = ?'
      ).all(roomCode);
      const allGrades = this.db.prepare(
        'SELECT * FROM grades WHERE room_code = ?'
      ).all(roomCode);

      roundsRecap = allQuestions.map((q) => {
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
      settings,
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
      currentQuestion,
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

  getLeaderboard(limit = 20) {
    const rows = this.db.prepare(`
      SELECT player_id, name, wins, losses, draws, matches_played, total_points, rounds_won, reactions_received, fastest_submit_ms, achievements
      FROM players_profile
      WHERE matches_played > 0
      ORDER BY wins DESC, total_points DESC
      LIMIT ?
    `).all(limit);

    return rows.map((r) => ({
      ...r,
      achievements: JSON.parse(r.achievements || '[]').map((id) => ACHIEVEMENTS[id]).filter(Boolean)
    }));
  }

  getMatchHistory(limit = 20) {
    const rows = this.db.prepare(`
      SELECT * FROM match_history ORDER BY finished_at DESC LIMIT ?
    `).all(limit);

    return rows.map((r) => ({
      ...r,
      isDraw: Boolean(r.is_draw),
      playersSummary: JSON.parse(r.players_summary)
    }));
  }
}

module.exports = { GameEngine, DEFAULT_SETTINGS, VALID_EMOJIS };
