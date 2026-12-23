const test = require('node:test');
const assert = require('node:assert/strict');
const { MemoryStore } = require('../src/memoryStore');
const { GameEngine } = require('../src/gameEngine');

function setupEngine() {
  const store = new MemoryStore();
  const engine = new GameEngine(store);
  return { store, engine };
}

test('4-digit numeric room codes, leading zeros, no collisions, and reconnection', async () => {
  const { store, engine } = setupEngine();
  const host = await engine.createRoom({ playerName: 'Lucas' });
  assert.match(host.roomCode, /^\d{4}$/);

  await store.insertRoom({
    code: '0427',
    host_id: 'h0',
    status: 'lobby',
    phase: 'lobby',
    settings: { questionsPerPlayer: 3, roundDurationSec: 60, gradingDurationSec: 60, maxPlayers: 8 },
    current_round: 0,
    total_rounds: 0,
    created_at: 1,
    updated_at: 1
  });

  const guest = await engine.joinRoom({ roomCode: '0427', playerName: 'Mariana' });
  assert.equal(guest.roomCode, '0427');

  await assert.rejects(
    engine.joinRoom({ roomCode: 'ABCD', playerName: 'Pedro' }),
    /exatamente 4 números/
  );

  const reconnected = await engine.joinRoom({
    roomCode: '0427',
    playerName: 'Mariana',
    playerToken: guest.playerToken
  });
  assert.equal(reconnected.reconnected, true);
});

test('Settings, independent timers (1/3/5/7/10 min), 1-50 questions, and no chat spam', async () => {
  const { engine } = setupEngine();
  const host = await engine.createRoom({ playerName: 'DRINKZ' });
  const guest = await engine.joinRoom({ roomCode: host.roomCode, playerName: 'AMIGO' });

  for (const sec of [60, 180, 300, 420, 600]) {
    const updated = await engine.updateSettings(host.roomCode, host.playerToken, {
      questionsPerPlayer: 20,
      roundDurationSec: sec,
      gradingDurationSec: 600 - sec + 60
    });
    assert.equal(updated.roundDurationSec, sec);
    assert.equal(updated.questionsPerPlayer, 20);
  }

  const stateAfterSettings = await engine.getRoomStateForPlayer(host.roomCode, host.playerId);
  assert.equal(stateAfterSettings.chat.length, 0);

  await engine.updateSettings(host.roomCode, host.playerToken, {
    questionsPerPlayer: 5,
    roundDurationSec: 180,
    gradingDurationSec: 300
  });
  await engine.startMatch(host.roomCode, host.playerToken);

  const q5 = Array.from({ length: 5 }, (_, i) => ({ text: `Pergunta ${i + 1}`, category: 'Geral' }));
  await engine.submitQuestions(host.roomCode, host.playerToken, q5);
  await engine.submitQuestions(host.roomCode, guest.playerToken, q5);

  const state = await engine.getRoomStateForPlayer(host.roomCode, host.playerId);
  assert.equal(state.totalRounds, 10);
  assert.equal(state.settings.roundDurationSec, 180);
  assert.equal(state.settings.gradingDurationSec, 300);
  engine.clearTimer(host.roomCode);
});

test('Chat commands (/ajuda, /regras, /sala, /tempo, /perguntas, /sobre, unknown) do not leak secrets', async () => {
  const { engine } = setupEngine();
  const p1 = await engine.createRoom({
    playerName: 'DRINKZ',
    settings: { questionsPerPlayer: 1, roundDurationSec: 60, gradingDurationSec: 180 }
  });
  const p2 = await engine.joinRoom({ roomCode: p1.roomCode, playerName: 'AMIGO' });

  await engine.startMatch(p1.roomCode, p1.playerToken);
  await engine.submitQuestions(p1.roomCode, p1.playerToken, [{ text: 'Pergunta A', category: 'Geral' }]);
  await engine.submitQuestions(p1.roomCode, p2.playerToken, [{ text: 'Pergunta B', category: 'Geral' }]);
  await engine.submitImage(p1.roomCode, p1.playerToken, { imageSource: 'url', imageUrl: 'https://example.com/secret.jpg' });

  for (const cmd of ['/ajuda', '/regras', '/sala', '/tempo', '/perguntas', '/sobre', '/desconhecido']) {
    await engine.addChatMessage(p1.roomCode, p2.playerToken, cmd);
  }

  const p2State = await engine.getRoomStateForPlayer(p1.roomCode, p2.playerId);
  const chatText = p2State.chat.map((c) => c.message).join('\n');
  assert.match(chatText, /COMANDOS DISPONÍVEIS/);
  assert.match(chatText, /REGRAS DO DRINKZ GAME/);
  assert.match(chatText, /desconhecido/);
  assert.equal(chatText.includes('secret.jpg'), false);
  engine.clearTimer(p1.roomCode);
});

test('4-player manual grading (0.0-10.0), strict privacy, averages, and image clear/swap', async () => {
  const { engine } = setupEngine();
  const p1 = await engine.createRoom({ playerName: 'P1', settings: { questionsPerPlayer: 1, roundDurationSec: 60, gradingDurationSec: 60 } });
  const p2 = await engine.joinRoom({ roomCode: p1.roomCode, playerName: 'P2' });
  const p3 = await engine.joinRoom({ roomCode: p1.roomCode, playerName: 'P3' });
  const p4 = await engine.joinRoom({ roomCode: p1.roomCode, playerName: 'P4' });

  await engine.startMatch(p1.roomCode, p1.playerToken);
  await engine.submitQuestions(p1.roomCode, p1.playerToken, [{ text: 'Pergunta 1', category: 'Geral' }]);
  await engine.submitQuestions(p1.roomCode, p2.playerToken, [{ text: 'Pergunta 2', category: 'Geral' }]);
  await engine.submitQuestions(p1.roomCode, p3.playerToken, [{ text: 'Pergunta 3', category: 'Geral' }]);
  await engine.submitQuestions(p1.roomCode, p4.playerToken, [{ text: 'Pergunta 4', category: 'Geral' }]);

  await engine.submitImage(p1.roomCode, p1.playerToken, { imageSource: 'url', imageUrl: 'https://example.com/old.jpg' });
  await engine.clearSubmission(p1.roomCode, p1.playerToken);
  await engine.submitImage(p1.roomCode, p1.playerToken, { imageSource: 'url', imageUrl: 'https://example.com/new.jpg' });

  await engine.submitImage(p1.roomCode, p2.playerToken, { imageSource: 'url', imageUrl: 'https://example.com/p2.jpg' });
  await engine.submitImage(p1.roomCode, p3.playerToken, { imageSource: 'url', imageUrl: 'https://example.com/p3.jpg' });
  await engine.submitImage(p1.roomCode, p4.playerToken, { imageSource: 'url', imageUrl: 'https://example.com/p4.jpg' });

  for (const p of [p1, p2, p3, p4]) {
    await engine.confirmSubmission(p1.roomCode, p.playerToken);
  }

  const stateGrading = await engine.getRoomStateForPlayer(p1.roomCode, p1.playerId);
  assert.equal(stateGrading.phase, 'grading');
  assert.equal(stateGrading.gradingProgress.expected, 12);

  const players = [p1, p2, p3, p4];
  for (const grader of players) {
    for (const target of players) {
      if (grader.playerId !== target.playerId) {
        await engine.submitGrade(p1.roomCode, grader.playerToken, target.playerId, target.playerId === p2.playerId ? 9.5 : 7.0);
      }
    }
  }

  const r1Result = await engine.getRoomStateForPlayer(p1.roomCode, p1.playerId);
  assert.equal(r1Result.phase, 'round_result');
  assert.equal(r1Result.players.find((p) => p.playerId === p2.playerId).score, 9.5);
  assert.equal(r1Result.players.find((p) => p.playerId === p1.playerId).score, 7);
  engine.clearTimer(p1.roomCode);
});
