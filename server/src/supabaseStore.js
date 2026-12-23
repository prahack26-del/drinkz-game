const { createClient } = require('@supabase/supabase-js');

function assertNoError(error, context) {
  if (error) {
    throw new Error(`Supabase error (${context}): ${error.message}`);
  }
}

function createTimeoutFetch(defaultTimeoutMs = 8000) {
  return async (url, options = {}) => {
    if (options.signal) {
      return fetch(url, options);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), defaultTimeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };
}

class SupabaseStore {
  constructor(url, serviceRoleKey, bucketName = 'drinkz-uploads') {
    if (!url || !serviceRoleKey) {
      throw new Error('SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY são obrigatórios.');
    }
    this.bucketName = bucketName;
    this.bucketEnsured = false;
    this.client = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: createTimeoutFetch(8000) }
    });
  }

  async ensureUploadBucket() {
    if (this.bucketEnsured) return;
    const { data: buckets, error: listErr } = await this.client.storage.listBuckets();
    assertNoError(listErr, 'listBuckets');
    const exists = (buckets || []).some((b) => b.name === this.bucketName);
    if (!exists) {
      const { error: createErr } = await this.client.storage.createBucket(this.bucketName, {
        public: false,
        fileSizeLimit: 10 * 1024 * 1024
      });
      if (createErr && !/already exists/i.test(createErr.message)) {
        assertNoError(createErr, 'createBucket');
      }
    }
    this.bucketEnsured = true;
  }

  async uploadPrivateImage(fileName, buffer, contentType) {
    await this.ensureUploadBucket();
    const { error } = await this.client.storage
      .from(this.bucketName)
      .upload(fileName, buffer, { contentType, upsert: false });
    assertNoError(error, 'uploadPrivateImage');
  }

  async downloadPrivateImage(fileName) {
    const { data, error } = await this.client.storage
      .from(this.bucketName)
      .download(fileName);
    assertNoError(error, 'downloadPrivateImage');
    const arrayBuffer = await data.arrayBuffer();
    return {
      buffer: Buffer.from(arrayBuffer),
      contentType: data.type || 'image/png'
    };
  }

  async testConnection(timeoutMs = 2500) {
    let timer;
    try {
      const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Timeout ao conectar ao Supabase (${timeoutMs}ms).`));
        }, timeoutMs);
      });
      const queryPromise = this.client
        .from('rooms')
        .select('code')
        .limit(1)
        .then(({ error }) => {
          assertNoError(error, 'testConnection');
          return true;
        });
      return await Promise.race([queryPromise, timeoutPromise]);
    } finally {
      clearTimeout(timer);
    }
  }

  // --- Players Profile ---
  async getProfile(playerId) {
    const { data, error } = await this.client
      .from('players_profile')
      .select('*')
      .eq('player_id', playerId)
      .maybeSingle();
    assertNoError(error, 'getProfile');
    return data;
  }

  async upsertProfile(profile) {
    const { error } = await this.client
      .from('players_profile')
      .upsert(profile, { onConflict: 'player_id' });
    assertNoError(error, 'upsertProfile');
  }

  async updateProfile(playerId, patch) {
    const { error } = await this.client
      .from('players_profile')
      .update(patch)
      .eq('player_id', playerId);
    assertNoError(error, 'updateProfile');
  }

  // --- Rooms ---
  async getRoom(code) {
    const { data, error } = await this.client
      .from('rooms')
      .select('*')
      .eq('code', code)
      .maybeSingle();
    assertNoError(error, 'getRoom');
    return data;
  }

  async insertRoom(room) {
    const { error } = await this.client.from('rooms').insert(room);
    assertNoError(error, 'insertRoom');
  }

  async updateRoom(code, patch) {
    const { error } = await this.client
      .from('rooms')
      .update(patch)
      .eq('code', code);
    assertNoError(error, 'updateRoom');
  }

  // --- Room Players ---
  async getRoomPlayers(roomCode) {
    const { data, error } = await this.client
      .from('room_players')
      .select('*')
      .eq('room_code', roomCode)
      .order('joined_at', { ascending: true });
    assertNoError(error, 'getRoomPlayers');
    return data || [];
  }

  async getRoomPlayerByToken(roomCode, playerToken) {
    const { data, error } = await this.client
      .from('room_players')
      .select('*')
      .eq('room_code', roomCode)
      .eq('player_token', playerToken)
      .maybeSingle();
    assertNoError(error, 'getRoomPlayerByToken');
    return data;
  }

  async insertRoomPlayer(player) {
    const { error } = await this.client.from('room_players').insert(player);
    assertNoError(error, 'insertRoomPlayer');
  }

  async updateRoomPlayer(id, patch) {
    const { error } = await this.client
      .from('room_players')
      .update(patch)
      .eq('id', id);
    assertNoError(error, 'updateRoomPlayer');
  }

  async updateRoomPlayerByIds(roomCode, playerId, patch) {
    const { error } = await this.client
      .from('room_players')
      .update(patch)
      .eq('room_code', roomCode)
      .eq('player_id', playerId);
    assertNoError(error, 'updateRoomPlayerByIds');
  }

  async resetRoomPlayers(roomCode) {
    const { error } = await this.client
      .from('room_players')
      .update({
        score: 0,
        round_wins: 0,
        total_submit_ms: 0,
        submit_count: 0,
        questions_ready: false
      })
      .eq('room_code', roomCode);
    assertNoError(error, 'resetRoomPlayers');
  }

  // --- Questions ---
  async getQuestions(roomCode) {
    const { data, error } = await this.client
      .from('questions')
      .select('*')
      .eq('room_code', roomCode)
      .order('order_index', { ascending: true });
    assertNoError(error, 'getQuestions');
    return data || [];
  }

  async replacePlayerQuestions(roomCode, authorId, questions) {
    const { error: delErr } = await this.client
      .from('questions')
      .delete()
      .eq('room_code', roomCode)
      .eq('author_id', authorId);
    assertNoError(delErr, 'deletePlayerQuestions');

    if (questions.length > 0) {
      const { error: insErr } = await this.client.from('questions').insert(questions);
      assertNoError(insErr, 'insertPlayerQuestions');
    }
  }

  async updateQuestionOrder(id, orderIndex) {
    const { error } = await this.client
      .from('questions')
      .update({ order_index: orderIndex })
      .eq('id', id);
    assertNoError(error, 'updateQuestionOrder');
  }

  async deleteQuestions(roomCode) {
    const { error } = await this.client
      .from('questions')
      .delete()
      .eq('room_code', roomCode);
    assertNoError(error, 'deleteQuestions');
  }

  // --- Submissions ---
  async getSubmissionById(id, roomCode) {
    const { data, error } = await this.client
      .from('submissions')
      .select('*')
      .eq('id', id)
      .eq('room_code', roomCode)
      .maybeSingle();
    assertNoError(error, 'getSubmissionById');
    return data;
  }

  async getSubmissions(roomCode, roundNumber = null) {
    let q = this.client.from('submissions').select('*').eq('room_code', roomCode);
    if (roundNumber !== null) q = q.eq('round_number', roundNumber);
    const { data, error } = await q;
    assertNoError(error, 'getSubmissions');
    return data || [];
  }

  async getPlayerSubmission(roomCode, roundNumber, playerId) {
    const { data, error } = await this.client
      .from('submissions')
      .select('*')
      .eq('room_code', roomCode)
      .eq('round_number', roundNumber)
      .eq('player_id', playerId)
      .maybeSingle();
    assertNoError(error, 'getPlayerSubmission');
    return data;
  }

  async upsertSubmission(submission) {
    const { error } = await this.client
      .from('submissions')
      .upsert(submission, { onConflict: 'room_code,round_number,player_id' });
    assertNoError(error, 'upsertSubmission');
  }

  async updateSubmission(id, patch) {
    const { error } = await this.client
      .from('submissions')
      .update(patch)
      .eq('id', id);
    assertNoError(error, 'updateSubmission');
  }

  async deleteSubmission(id) {
    const { error } = await this.client
      .from('submissions')
      .delete()
      .eq('id', id);
    assertNoError(error, 'deleteSubmission');
  }

  async deleteSubmissions(roomCode) {
    const { error } = await this.client
      .from('submissions')
      .delete()
      .eq('room_code', roomCode);
    assertNoError(error, 'deleteSubmissions');
  }

  // --- Grades ---
  async getGrades(roomCode, roundNumber = null) {
    let q = this.client.from('grades').select('*').eq('room_code', roomCode);
    if (roundNumber !== null) q = q.eq('round_number', roundNumber);
    const { data, error } = await q;
    assertNoError(error, 'getGrades');
    return data || [];
  }

  async getGrade(roomCode, roundNumber, graderId, targetPlayerId) {
    const { data, error } = await this.client
      .from('grades')
      .select('*')
      .eq('room_code', roomCode)
      .eq('round_number', roundNumber)
      .eq('grader_id', graderId)
      .eq('target_player_id', targetPlayerId)
      .maybeSingle();
    assertNoError(error, 'getGrade');
    return data;
  }

  async insertGrade(grade) {
    const { error } = await this.client.from('grades').insert(grade);
    assertNoError(error, 'insertGrade');
  }

  async deleteGrades(roomCode) {
    const { error } = await this.client
      .from('grades')
      .delete()
      .eq('room_code', roomCode);
    assertNoError(error, 'deleteGrades');
  }

  // --- Reactions ---
  async getReactions(roomCode, roundNumber) {
    const { data, error } = await this.client
      .from('reactions')
      .select('*')
      .eq('room_code', roomCode)
      .eq('round_number', roundNumber);
    assertNoError(error, 'getReactions');
    return data || [];
  }

  async getReaction(roomCode, roundNumber, targetPlayerId, reactorId) {
    const { data, error } = await this.client
      .from('reactions')
      .select('*')
      .eq('room_code', roomCode)
      .eq('round_number', roundNumber)
      .eq('target_player_id', targetPlayerId)
      .eq('reactor_id', reactorId)
      .maybeSingle();
    assertNoError(error, 'getReaction');
    return data;
  }

  async insertReaction(reaction) {
    const { error } = await this.client.from('reactions').insert(reaction);
    assertNoError(error, 'insertReaction');
  }

  async updateReaction(id, emoji) {
    const { error } = await this.client
      .from('reactions')
      .update({ emoji })
      .eq('id', id);
    assertNoError(error, 'updateReaction');
  }

  async deleteReaction(id) {
    const { error } = await this.client.from('reactions').delete().eq('id', id);
    assertNoError(error, 'deleteReaction');
  }

  async deleteReactions(roomCode) {
    const { error } = await this.client
      .from('reactions')
      .delete()
      .eq('room_code', roomCode);
    assertNoError(error, 'deleteReactions');
  }

  // --- Chat ---
  async getChatMessages(roomCode, limit = 50) {
    const { data, error } = await this.client
      .from('chat_messages')
      .select('*')
      .eq('room_code', roomCode)
      .order('created_at', { ascending: false })
      .limit(limit);
    assertNoError(error, 'getChatMessages');
    return (data || []).reverse();
  }

  async insertChatMessage(msg) {
    const { error } = await this.client.from('chat_messages').insert(msg);
    assertNoError(error, 'insertChatMessage');
  }

  // --- Match History & Leaderboard ---
  async insertMatchHistory(entry) {
    const { error } = await this.client.from('match_history').insert(entry);
    assertNoError(error, 'insertMatchHistory');
  }

  async getLatestMatchHistory(roomCode) {
    const { data, error } = await this.client
      .from('match_history')
      .select('*')
      .eq('room_code', roomCode)
      .order('finished_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    assertNoError(error, 'getLatestMatchHistory');
    return data;
  }

  async getMatchHistory(limit = 20) {
    const { data, error } = await this.client
      .from('match_history')
      .select('*')
      .order('finished_at', { ascending: false })
      .limit(limit);
    assertNoError(error, 'getMatchHistory');
    return data || [];
  }

  async getLeaderboard(limit = 20) {
    const { data, error } = await this.client
      .from('players_profile')
      .select('*')
      .gt('matches_played', 0)
      .order('wins', { ascending: false })
      .order('total_points', { ascending: false })
      .limit(limit);
    assertNoError(error, 'getLeaderboard');
    return data || [];
  }
}

module.exports = { SupabaseStore };
