class MemoryStore {
  constructor() {
    this.profiles = new Map();
    this.rooms = new Map();
    this.roomPlayers = [];
    this.questions = [];
    this.submissions = [];
    this.grades = [];
    this.reactions = [];
    this.chatMessages = [];
    this.matchHistory = [];
  }

  async testConnection() {
    return true;
  }

  async getProfile(playerId) {
    return this.profiles.get(playerId) || null;
  }

  async upsertProfile(profile) {
    this.profiles.set(profile.player_id, { ...profile });
  }

  async updateProfile(playerId, patch) {
    const cur = this.profiles.get(playerId);
    if (cur) this.profiles.set(playerId, { ...cur, ...patch });
  }

  async getRoom(code) {
    return this.rooms.get(code) || null;
  }

  async insertRoom(room) {
    this.rooms.set(room.code, { ...room });
  }

  async updateRoom(code, patch) {
    const cur = this.rooms.get(code);
    if (cur) this.rooms.set(code, { ...cur, ...patch });
  }

  async getRoomPlayers(roomCode) {
    return this.roomPlayers
      .filter((p) => p.room_code === roomCode)
      .sort((a, b) => a.joined_at - b.joined_at)
      .map((p) => ({ ...p }));
  }

  async getRoomPlayerByToken(roomCode, playerToken) {
    return (
      this.roomPlayers.find((p) => p.room_code === roomCode && p.player_token === playerToken) || null
    );
  }

  async insertRoomPlayer(p) {
    this.roomPlayers.push({ ...p });
  }

  async updateRoomPlayer(id, patch) {
    const idx = this.roomPlayers.findIndex((p) => p.id === id);
    if (idx !== -1) this.roomPlayers[idx] = { ...this.roomPlayers[idx], ...patch };
  }

  async updateRoomPlayerByIds(roomCode, playerId, patch) {
    const idx = this.roomPlayers.findIndex(
      (p) => p.room_code === roomCode && p.player_id === playerId
    );
    if (idx !== -1) this.roomPlayers[idx] = { ...this.roomPlayers[idx], ...patch };
  }

  async resetRoomPlayers(roomCode) {
    for (let i = 0; i < this.roomPlayers.length; i++) {
      if (this.roomPlayers[i].room_code === roomCode) {
        this.roomPlayers[i] = {
          ...this.roomPlayers[i],
          score: 0,
          round_wins: 0,
          total_submit_ms: 0,
          submit_count: 0,
          questions_ready: false
        };
      }
    }
  }

  async getQuestions(roomCode) {
    return this.questions
      .filter((q) => q.room_code === roomCode)
      .sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));
  }

  async replacePlayerQuestions(roomCode, authorId, questions) {
    this.questions = this.questions.filter(
      (q) => !(q.room_code === roomCode && q.author_id === authorId)
    );
    this.questions.push(...questions.map((q) => ({ ...q })));
  }

  async updateQuestionOrder(id, orderIndex) {
    const q = this.questions.find((x) => x.id === id);
    if (q) q.order_index = orderIndex;
  }

  async deleteQuestions(roomCode) {
    this.questions = this.questions.filter((q) => q.room_code !== roomCode);
  }

  async getSubmissionById(id, roomCode) {
    return this.submissions.find((s) => s.id === id && s.room_code === roomCode) || null;
  }

  async getSubmissions(roomCode, roundNumber = null) {
    return this.submissions.filter(
      (s) => s.room_code === roomCode && (roundNumber === null || s.round_number === roundNumber)
    );
  }

  async getPlayerSubmission(roomCode, roundNumber, playerId) {
    return (
      this.submissions.find(
        (s) =>
          s.room_code === roomCode &&
          s.round_number === roundNumber &&
          s.player_id === playerId
      ) || null
    );
  }

  async upsertSubmission(sub) {
    const idx = this.submissions.findIndex(
      (s) =>
        s.room_code === sub.room_code &&
        s.round_number === sub.round_number &&
        s.player_id === sub.player_id
    );
    if (idx !== -1) {
      this.submissions[idx] = { ...this.submissions[idx], ...sub };
    } else {
      this.submissions.push({ ...sub });
    }
  }

  async updateSubmission(id, patch) {
    const idx = this.submissions.findIndex((s) => s.id === id);
    if (idx !== -1) this.submissions[idx] = { ...this.submissions[idx], ...patch };
  }

  async deleteSubmission(id) {
    this.submissions = this.submissions.filter((s) => s.id !== id);
  }

  async deleteSubmissions(roomCode) {
    this.submissions = this.submissions.filter((s) => s.room_code !== roomCode);
  }

  async getGrades(roomCode, roundNumber = null) {
    return this.grades.filter(
      (g) => g.room_code === roomCode && (roundNumber === null || g.round_number === roundNumber)
    );
  }

  async getGrade(roomCode, roundNumber, graderId, targetPlayerId) {
    return (
      this.grades.find(
        (g) =>
          g.room_code === roomCode &&
          g.round_number === roundNumber &&
          g.grader_id === graderId &&
          g.target_player_id === targetPlayerId
      ) || null
    );
  }

  async insertGrade(grade) {
    this.grades.push({ ...grade });
  }

  async deleteGrades(roomCode) {
    this.grades = this.grades.filter((g) => g.room_code !== roomCode);
  }

  async getReactions(roomCode, roundNumber) {
    return this.reactions.filter(
      (r) => r.room_code === roomCode && r.round_number === roundNumber
    );
  }

  async getReaction(roomCode, roundNumber, targetPlayerId, reactorId) {
    return (
      this.reactions.find(
        (r) =>
          r.room_code === roomCode &&
          r.round_number === roundNumber &&
          r.target_player_id === targetPlayerId &&
          r.reactor_id === reactorId
      ) || null
    );
  }

  async insertReaction(r) {
    this.reactions.push({ ...r });
  }

  async updateReaction(id, emoji) {
    const r = this.reactions.find((x) => x.id === id);
    if (r) r.emoji = emoji;
  }

  async deleteReaction(id) {
    this.reactions = this.reactions.filter((r) => r.id !== id);
  }

  async deleteReactions(roomCode) {
    this.reactions = this.reactions.filter((r) => r.room_code !== roomCode);
  }

  async getChatMessages(roomCode, limit = 50) {
    return this.chatMessages
      .filter((m) => m.room_code === roomCode)
      .sort((a, b) => a.created_at - b.created_at)
      .slice(-limit);
  }

  async insertChatMessage(msg) {
    this.chatMessages.push({ ...msg });
  }

  async insertMatchHistory(entry) {
    this.matchHistory.push({ ...entry });
  }

  async getLatestMatchHistory(roomCode) {
    const list = this.matchHistory
      .filter((h) => h.room_code === roomCode)
      .sort((a, b) => b.finished_at - a.finished_at);
    return list[0] || null;
  }

  async getMatchHistory(limit = 20) {
    return [...this.matchHistory]
      .sort((a, b) => b.finished_at - a.finished_at)
      .slice(0, limit);
  }

  async getLeaderboard(limit = 20) {
    return Array.from(this.profiles.values())
      .filter((p) => p.matches_played > 0)
      .sort((a, b) => b.wins - a.wins || b.total_points - a.total_points)
      .slice(0, limit);
  }
}

module.exports = { MemoryStore };
