import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  HelpCircle,
  History,
  LogOut,
  Pause,
  Play,
  Plus,
  Square,
  Volume2,
  VolumeX,
  Zap
} from 'lucide-react';
import type { RoomState, SessionData } from './types';
import {
  clearSession,
  emitAck,
  getOrCreatePersistentPlayerId,
  getSocket,
  loadSession,
  saveSession
} from './lib/socket';
import { TimerBadge } from './components/TimerBadge';
import { ChatPanel } from './components/ChatPanel';
import { LobbyView } from './components/LobbyView';
import { QuestionsView } from './components/QuestionsView';
import { AnsweringView } from './components/AnsweringView';
import { GradingView } from './components/GradingView';
import { RoundResultView } from './components/RoundResultView';
import { MatchResultView } from './components/MatchResultView';
import { StatsModal } from './components/StatsModal';
import { HowToPlayModal } from './components/HowToPlayModal';
import { AVATAR_OPTIONS, AvatarBadge } from './components/AvatarBadge';
import { isSoundMuted, setSoundMuted } from './lib/sound';
import { apiUrl } from './lib/api';

export function App() {
  const [session, setSession] = useState<SessionData | null>(() => loadSession());
  const [room, setRoom] = useState<RoomState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statsOpen, setStatsOpen] = useState(false);
  const [howToOpen, setHowToOpen] = useState(false);
  const [muted, setMuted] = useState(() => isSoundMuted());
  const [avatar, setAvatar] = useState('user');

  // Home form state
  const [playerName, setPlayerName] = useState(() => loadSession()?.playerName || '');
  const [joinCode, setJoinCode] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').replace(/\D/g, '').slice(0, 4);
  });
  const [submitting, setSubmitting] = useState(false);

  const showError = (msg: string) => {
    setError(msg);
    setTimeout(() => setError((prev) => (prev === msg ? null : prev)), 5000);
  };

  // Connect Socket.IO & handle automatic reconnection
  useEffect(() => {
    if (!session) {
      setRoom(null);
      return;
    }

    const socket = getSocket();

    const joinSocketRoom = () => {
      socket.emit(
        'room:join_socket',
        { roomCode: session.roomCode, playerToken: session.playerToken },
        (res: { ok: boolean; error?: string }) => {
          if (res && !res.ok) {
            clearSession();
            setSession(null);
            setRoom(null);
            showError(res.error || 'Sessão expirada.');
          }
        }
      );
    };

    const onRoomState = (nextState: RoomState) => {
      setRoom(nextState);
    };

    const onRoomError = (payload: { error: string }) => {
      if (payload?.error) showError(payload.error);
    };

    socket.on('connect', joinSocketRoom);
    socket.on('room:state', onRoomState);
    socket.on('room:error', onRoomError);

    if (socket.connected) {
      joinSocketRoom();
    }

    return () => {
      socket.off('connect', joinSocketRoom);
      socket.off('room:state', onRoomState);
      socket.off('room:error', onRoomError);
    };
  }, [session?.roomCode, session?.playerToken]);

  const toggleSound = () => {
    const next = !muted;
    setMuted(next);
    setSoundMuted(next);
  };

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playerName.trim()) return showError('Digite seu nome.');
    setSubmitting(true);
    try {
      const playerId = getOrCreatePersistentPlayerId();
      const res = await fetch(apiUrl('/api/rooms'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerName: playerName.trim(), playerId, avatar })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao criar sala.');

      const nextSession: SessionData = {
        roomCode: data.roomCode,
        playerId: data.playerId,
        playerToken: data.playerToken,
        playerName: playerName.trim()
      };
      saveSession(nextSession);
      setSession(nextSession);
      setRoom(data.state);
      window.history.replaceState({}, '', `/?room=${data.roomCode}`);
    } catch (err: any) {
      showError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!playerName.trim()) return showError('Digite seu nome.');
    const cleanCode = joinCode.replace(/\D/g, '');
    if (!/^\d{4}$/.test(cleanCode)) {
      return showError('O código da sala deve ter exatamente 4 números (ex: 0937).');
    }
    setSubmitting(true);
    try {
      const playerId = getOrCreatePersistentPlayerId();
      const res = await fetch(apiUrl('/api/rooms/join'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomCode: cleanCode,
          playerName: playerName.trim(),
          playerId,
          avatar
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao entrar na sala.');

      const nextSession: SessionData = {
        roomCode: data.roomCode,
        playerId: data.playerId,
        playerToken: data.playerToken,
        playerName: playerName.trim()
      };
      saveSession(nextSession);
      setSession(nextSession);
      setRoom(data.state);
      window.history.replaceState({}, '', `/?room=${data.roomCode}`);
    } catch (err: any) {
      showError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleLeaveRoom = () => {
    clearSession();
    setSession(null);
    setRoom(null);
    window.history.replaceState({}, '', '/');
  };

  const isHost = Boolean(room && session && room.hostId === session.playerId);

  return (
    <div className="min-h-screen bg-[#050505] text-neutral-100 flex flex-col">
      {/* Error Toast */}
      {error && (
        <div className="fixed top-4 right-4 z-50 max-w-sm bg-white text-black px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2.5 text-xs font-semibold animate-reveal">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Header */}
      <header className="border-b border-white/10 bg-[#050505]/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-white text-black flex items-center justify-center font-black text-sm">
              D
            </div>
            <div>
              <span className="font-extrabold tracking-tight text-sm sm:text-base text-white">
                DRINKZ GAME
              </span>
              {room && (
                <span className="ml-2.5 font-mono text-xs px-2 py-0.5 rounded bg-white/10 text-neutral-300">
                  {room.code}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {room && (
              <TimerBadge
                phaseEndsAt={room.phaseEndsAt}
                serverTime={room.serverTime}
                pausedRemainingMs={room.pausedRemainingMs}
                isPaused={room.status === 'paused'}
              />
            )}

            {room && isHost && room.phase !== 'lobby' && room.phase !== 'match_result' && (
              <div className="hidden sm:flex items-center gap-1.5">
                {room.status === 'paused' ? (
                  <button
                    onClick={() => emitAck('game:resume').catch((e) => showError(e.message))}
                    className="px-3 py-1.5 rounded-lg bg-white text-black text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" /> Retomar
                  </button>
                ) : (
                  <button
                    onClick={() => emitAck('game:pause').catch((e) => showError(e.message))}
                    className="px-3 py-1.5 rounded-lg bg-neutral-900 border border-white/10 hover:border-white/30 text-xs font-semibold text-neutral-200 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Pause className="w-3.5 h-3.5" /> Pausar
                  </button>
                )}
                <button
                  onClick={() => emitAck('game:end_early').catch((e) => showError(e.message))}
                  className="px-3 py-1.5 rounded-lg bg-neutral-900 border border-white/10 hover:border-white/30 text-xs font-semibold text-neutral-400 hover:text-white flex items-center gap-1.5 cursor-pointer"
                >
                  <Square className="w-3 h-3 fill-current" /> Encerrar
                </button>
              </div>
            )}

            <button
              onClick={toggleSound}
              className="p-2 rounded-lg bg-neutral-900 border border-white/10 hover:border-white/30 text-neutral-300 hover:text-white cursor-pointer"
              title={muted ? 'Ativar sons' : 'Silenciar sons'}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              onClick={() => setHowToOpen(true)}
              className="p-2 sm:px-3 sm:py-1.5 rounded-lg bg-neutral-900 border border-white/10 hover:border-white/30 text-xs font-semibold text-neutral-200 flex items-center gap-1.5 cursor-pointer"
              title="Como Jogar"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Como Jogar</span>
            </button>

            <button
              onClick={() => setStatsOpen(true)}
              className="p-2 sm:px-3 sm:py-1.5 rounded-lg bg-neutral-900 border border-white/10 hover:border-white/30 text-xs font-semibold text-neutral-200 flex items-center gap-1.5 cursor-pointer"
              title="Histórico de Partidas"
            >
              <History className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Histórico</span>
            </button>

            {room && (
              <button
                onClick={handleLeaveRoom}
                className="p-2 rounded-lg bg-neutral-900 border border-white/10 hover:border-white/30 text-neutral-400 hover:text-white cursor-pointer"
                title="Sair da sala"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {!room || !session ? (
          /* Home / Landing */
          <div className="max-w-4xl mx-auto py-6 sm:py-12 space-y-10">
            <div className="text-center space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] font-mono uppercase tracking-widest text-neutral-300">
                <Zap className="w-3.5 h-3.5" /> Multiplayer em Tempo Real
              </div>
              <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-white">
                Perguntas secretas.
                <br />
                <span className="text-neutral-500">Respostas em imagens.</span>
              </h1>
              <p className="text-sm sm:text-base text-neutral-400 max-w-xl mx-auto">
                Crie uma sala privada, elabore desafios criativos, busque imagens sem que ninguém veja e revele tudo ao mesmo tempo para votar no vencedor.
              </p>
              <div className="pt-1 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setHowToOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-neutral-900 border border-white/15 hover:border-white/35 text-xs font-semibold text-neutral-200 transition-colors cursor-pointer"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  Como Jogar
                </button>
              </div>
            </div>

            {/* Avatar Selector */}
            <div className="p-4 rounded-2xl bg-[#0a0a0a] border border-white/10 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                Escolha seu Avatar
              </span>
              <div className="flex items-center gap-2 flex-wrap">
                {AVATAR_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAvatar(opt.id)}
                    title={opt.label}
                    className="cursor-pointer rounded-full transition-transform hover:scale-105"
                  >
                    <AvatarBadge avatar={opt.id} size="md" active={avatar === opt.id} />
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Create Room Card */}
              <form
                onSubmit={handleCreateRoom}
                className="p-6 sm:p-8 rounded-2xl bg-[#0a0a0a] border border-white/15 space-y-5 flex flex-col justify-between"
              >
                <div className="space-y-4">
                  <div>
                    <h2 className="text-lg font-bold text-white">Criar Nova Sala</h2>
                    <p className="text-xs text-neutral-400 mt-0.5">
                      Gere um código exclusivo e convide seus amigos.
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-300 mb-1.5">
                      Seu Nome
                    </label>
                    <input
                      type="text"
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      placeholder="Ex: Lucas"
                      maxLength={24}
                      className="w-full bg-neutral-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder-neutral-600 focus:outline-none focus:border-white/30"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 rounded-xl bg-white text-black font-bold text-sm hover:bg-neutral-200 disabled:opacity-40 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Criar Sala Privada
                </button>
              </form>

              {/* Join Room Card */}
              <form
                onSubmit={handleJoinRoom}
                className="p-6 sm:p-8 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-5 flex flex-col justify-between"
              >
                <div className="space-y-4">
                  <div>
                    <h2 className="text-lg font-bold text-white">Entrar em uma Sala</h2>
                    <p className="text-xs text-neutral-400 mt-0.5">
                      Insira seu nome e o código compartilhado com você.
                    </p>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-300 mb-1.5">
                      Seu Nome
                    </label>
                    <input
                      type="text"
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      placeholder="Ex: Mariana"
                      maxLength={24}
                      className="w-full bg-neutral-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder-neutral-600 focus:outline-none focus:border-white/30"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-300 mb-1.5">
                      Código da Sala
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="\d{4}"
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.replace(/\D/g, '').slice(0, 4))}
                      placeholder="EX: 0937"
                      maxLength={4}
                      className="w-full bg-neutral-950 border border-white/10 rounded-xl px-4 py-3 font-mono text-sm tracking-[0.25em] text-white placeholder-neutral-600 focus:outline-none focus:border-white/30"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 rounded-xl bg-neutral-900 border border-white/20 text-white font-bold text-sm hover:bg-white hover:text-black disabled:opacity-40 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Entrar na Sala</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        ) : (
          /* Active Room Layout */
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <div className="xl:col-span-9 space-y-6">
              {room.status === 'paused' && (
                <div className="p-4 rounded-xl bg-white text-black flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider">
                    Partida Pausada pelo Anfitrião
                  </span>
                  {isHost && (
                    <button
                      onClick={() => emitAck('game:resume').catch((e) => showError(e.message))}
                      className="px-3 py-1.5 rounded-lg bg-black text-white text-xs font-semibold cursor-pointer"
                    >
                      Retomar Agora
                    </button>
                  )}
                </div>
              )}

              {room.phase === 'lobby' && (
                <LobbyView room={room} currentPlayerId={session.playerId} onError={showError} />
              )}
              {room.phase === 'questions' && (
                <QuestionsView room={room} currentPlayerId={session.playerId} onError={showError} />
              )}
              {room.phase === 'answering' && (
                <AnsweringView
                  room={room}
                  currentPlayerId={session.playerId}
                  playerToken={session.playerToken}
                  onError={showError}
                />
              )}
              {room.phase === 'grading' && (
                <GradingView room={room} currentPlayerId={session.playerId} onError={showError} />
              )}
              {room.phase === 'round_result' && (
                <RoundResultView room={room} currentPlayerId={session.playerId} onError={showError} />
              )}
              {room.phase === 'match_result' && (
                <MatchResultView room={room} currentPlayerId={session.playerId} onError={showError} />
              )}
            </div>

            {/* Sidebar: Live Scoreboard & Chat */}
            <div className="xl:col-span-3 space-y-4 flex flex-col">
              {room.phase !== 'lobby' && (
                <div className="p-4 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-2.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                    Placar em Tempo Real
                  </span>
                  <div className="space-y-1.5">
                    {[...room.players]
                      .sort((a, b) => b.score - a.score)
                      .map((p, idx) => (
                        <div
                          key={p.playerId}
                          className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-lg bg-neutral-950 border border-white/5"
                        >
                          <span className="truncate font-medium text-neutral-200">
                            {idx + 1}. {p.name}
                          </span>
                          <span className="font-mono font-bold text-white">{p.score}</span>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              <div className="flex-1 min-h-[320px]">
                <ChatPanel messages={room.chat} currentPlayerId={session.playerId} />
              </div>
            </div>
          </div>
        )}
      </main>

      <StatsModal open={statsOpen} onClose={() => setStatsOpen(false)} />
      <HowToPlayModal open={howToOpen} onClose={() => setHowToOpen(false)} />
    </div>
  );
}

export default App;
