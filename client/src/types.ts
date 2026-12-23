export type RoomPhase =
  | 'lobby'
  | 'questions'
  | 'answering'
  | 'grading'
  | 'round_result'
  | 'match_result';

export type RoomStatus =
  | 'lobby'
  | 'creating_questions'
  | 'playing'
  | 'paused'
  | 'finished';

export interface RoomSettings {
  questionsPerPlayer: number;
  roundDurationSec: number;
  gradingDurationSec: number;
  maxPlayers: number;
  tieBreakerMode: 'stats' | 'share';
  gradingAbsenceRule: 'ignore' | 'penalty';
  allowSuggestedQuestions: boolean;
}

export interface Player {
  playerId: string;
  name: string;
  isHost: boolean;
  score: number;
  roundWins: number;
  questionsReady: boolean;
  connected: boolean;
  avatar: string;
  avgSubmitMs: number | null;
}

export interface Question {
  id: string;
  text: string;
  category: string;
  order_index?: number;
}

export interface Submission {
  id?: string;
  playerId: string;
  hasSubmitted: boolean;
  confirmed: boolean;
  imageSource: 'url' | 'upload' | null;
  imageUrl: string | null;
  submitDurationMs?: number;
}

export interface MyGrade {
  targetPlayerId: string;
  score: number;
}

export interface GradeEntry {
  graderId: string;
  graderName: string;
  targetPlayerId: string;
  score: number;
}

export interface Reaction {
  target_player_id: string;
  reactor_id: string;
  emoji: string;
}

export interface ChatMessage {
  id: string;
  player_id: string;
  player_name: string;
  message: string;
  is_system: boolean | number;
  created_at: number;
}

export interface MatchResult {
  winnerId: string | null;
  winnerName: string | null;
  isDraw: boolean;
  playersSummary: Array<{
    playerId: string;
    name: string;
    score: number;
    overallAverage?: number;
    roundWins: number;
    rank: number;
  }>;
}

export interface RoundRecap {
  roundNumber: number;
  questionText: string;
  category: string;
  submissions: Array<{
    playerId: string;
    playerName: string;
    avgScore: number;
    evalCount: number;
    isWinner: boolean;
    imageUrl: string;
  }>;
}

export interface RoomState {
  code: string;
  hostId: string;
  status: RoomStatus;
  phase: RoomPhase;
  settings: RoomSettings;
  currentRound: number;
  totalRounds: number;
  phaseEndsAt: number | null;
  pausedRemainingMs: number | null;
  serverTime: number;
  players: Player[];
  currentQuestion: Question | null;
  myQuestions: Question[];
  submissions: Submission[];
  myGrades: MyGrade[];
  grades: GradeEntry[];
  gradesRevealed: boolean;
  gradingProgress: { completed: number; expected: number };
  reactions: Reaction[];
  chat: ChatMessage[];
  matchResult: MatchResult | null;
  roundsRecap?: RoundRecap[];
}

export interface SessionData {
  roomCode: string;
  playerId: string;
  playerToken: string;
  playerName: string;
}

export interface LeaderboardEntry {
  player_id: string;
  name: string;
  wins: number;
  losses: number;
  draws: number;
  matches_played: number;
  total_points: number;
  rounds_won: number;
  reactions_received: number;
  fastest_submit_ms: number | null;
  achievements: Array<{ id: string; name: string; description: string }>;
}

export interface MatchHistoryEntry {
  id: string;
  room_code: string;
  winner_id: string | null;
  winner_name: string | null;
  isDraw: boolean;
  total_rounds: number;
  playersSummary: Array<{
    playerId: string;
    name: string;
    score: number;
    overallAverage?: number;
    roundWins: number;
    rank: number;
  }>;
  finished_at: number;
}
