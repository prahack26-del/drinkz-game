import React, { useState } from 'react';
import { Check, Copy, Crown, Play, Settings2, Users, Wifi, WifiOff } from 'lucide-react';
import type { RoomSettings, RoomState } from '../types';
import { emitAck } from '../lib/socket';
import { AvatarBadge } from './AvatarBadge';

interface LobbyViewProps {
  room: RoomState;
  currentPlayerId: string;
  onError: (msg: string) => void;
}

const QUESTION_PRESETS = [1, 5, 7, 10, 20, 25, 30, 50];
const DURATION_OPTIONS = [
  { sec: 60, label: '1 min' },
  { sec: 180, label: '3 min' },
  { sec: 300, label: '5 min' },
  { sec: 420, label: '7 min' },
  { sec: 600, label: '10 min' }
];

export const LobbyView: React.FC<LobbyViewProps> = ({ room, currentPlayerId, onError }) => {
  const isHost = room.hostId === currentPlayerId;
  const [copiedCode, setCopiedCode] = useState(false);
  const [starting, setStarting] = useState(false);

  const copyCode = () => {
    navigator.clipboard.writeText(room.code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const updateSetting = async (patch: Partial<RoomSettings>) => {
    if (!isHost) return;
    try {
      await emitAck('room:update_settings', { settings: patch });
    } catch (err: any) {
      onError(err.message);
    }
  };

  const handleStart = async () => {
    setStarting(true);
    try {
      await emitAck('game:start');
    } catch (err: any) {
      onError(err.message);
    } finally {
      setStarting(false);
    }
  };

  const totalQuestions = room.settings.questionsPerPlayer * Math.max(2, room.players.length);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Room Code & Players */}
      <div className="lg:col-span-7 space-y-6">
        <div className="p-6 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-widest text-neutral-500 font-semibold">
                Código da Sala (4 Números)
              </p>
              <div className="flex items-center gap-3 mt-1">
                <span className="font-mono text-4xl sm:text-5xl font-bold tracking-[0.25em] text-white">
                  {room.code}
                </span>
                <button
                  type="button"
                  onClick={copyCode}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-neutral-900 border border-white/10 hover:border-white/30 text-xs font-semibold text-neutral-200 transition-colors cursor-pointer"
                  title="Copiar código"
                >
                  {copiedCode ? <Check className="w-4 h-4 text-white" /> : <Copy className="w-4 h-4" />}
                  {copiedCode ? 'Copiado' : 'Copiar código'}
                </button>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-white/10">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-neutral-400" />
                <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-300">
                  Participantes ({room.players.length}/{room.settings.maxPlayers})
                </h3>
              </div>
              <span className="text-[11px] text-neutral-500">Mínimo 2 jogadores</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {room.players.map((p) => (
                <div
                  key={p.playerId}
                  className={`p-3 rounded-xl border flex items-center justify-between ${
                    p.playerId === currentPlayerId
                      ? 'bg-white/[0.04] border-white/25'
                      : 'bg-neutral-950 border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AvatarBadge avatar={p.avatar} size="md" active={p.playerId === currentPlayerId} />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate flex items-center gap-1.5">
                        {p.name}
                        {p.playerId === currentPlayerId && (
                          <span className="text-[10px] text-neutral-400 font-normal">(Você)</span>
                        )}
                      </p>
                      <p className="text-[11px] text-neutral-500 flex items-center gap-1">
                        {p.isHost ? (
                          <>
                            <Crown className="w-3 h-3 text-neutral-300" /> Anfitrião
                          </>
                        ) : (
                          'Jogador'
                        )}
                      </p>
                    </div>
                  </div>
                  <span title={p.connected ? 'Online' : 'Reconectando'}>
                    {p.connected ? (
                      <Wifi className="w-4 h-4 text-neutral-400" />
                    ) : (
                      <WifiOff className="w-4 h-4 text-neutral-700" />
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Right: Game Settings */}
      <div className="lg:col-span-5 space-y-6">
        <div className="p-6 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Settings2 className="w-4 h-4 text-neutral-400" />
              <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-300">
                Configurações da Partida
              </h3>
            </div>
            {!isHost && (
              <span className="text-[11px] text-neutral-500">Somente anfitrião edita</span>
            )}
          </div>

          <div className="space-y-4">
            {/* Questions per player */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-neutral-300">
                  Perguntas por jogador
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={50}
                    disabled={!isHost}
                    value={room.settings.questionsPerPlayer}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      if (!Number.isNaN(val)) {
                        updateSetting({ questionsPerPlayer: Math.min(50, Math.max(1, val)) });
                      }
                    }}
                    className="w-16 bg-neutral-950 border border-white/20 rounded-lg px-2 py-1 font-mono text-xs font-bold text-white text-center focus:outline-none focus:border-white disabled:opacity-50"
                  />
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {QUESTION_PRESETS.map((qCount) => (
                  <button
                    key={qCount}
                    type="button"
                    disabled={!isHost}
                    onClick={() => updateSetting({ questionsPerPlayer: qCount })}
                    className={`py-1.5 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer disabled:cursor-not-allowed ${
                      room.settings.questionsPerPlayer === qCount
                        ? 'bg-white text-black border-white'
                        : 'bg-neutral-950 text-neutral-400 border-white/10 hover:border-white/30'
                    }`}
                  >
                    {qCount}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-neutral-400 font-mono">
                Configurado: {room.settings.questionsPerPlayer} pergunta(s)/jogador · Total: {totalQuestions} rodadas
              </p>
            </div>

            {/* TEMPO DA RODADA */}
            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5 uppercase tracking-wider">
                TEMPO DA RODADA
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {DURATION_OPTIONS.map((opt) => (
                  <button
                    key={opt.sec}
                    type="button"
                    disabled={!isHost}
                    onClick={() => updateSetting({ roundDurationSec: opt.sec })}
                    className={`py-2 rounded-xl text-xs font-mono font-semibold border transition-colors cursor-pointer disabled:cursor-not-allowed ${
                      room.settings.roundDurationSec === opt.sec
                        ? 'bg-white text-black border-white'
                        : 'bg-neutral-950 text-neutral-400 border-white/10 hover:border-white/30'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* TEMPO POR AVALIAÇÃO */}
            <div>
              <label className="block text-xs font-medium text-neutral-300 mb-1.5 uppercase tracking-wider">
                TEMPO POR AVALIAÇÃO
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {DURATION_OPTIONS.map((opt) => (
                  <button
                    key={opt.sec}
                    type="button"
                    disabled={!isHost}
                    onClick={() => updateSetting({ gradingDurationSec: opt.sec })}
                    className={`py-2 rounded-xl text-xs font-mono font-semibold border transition-colors cursor-pointer disabled:cursor-not-allowed ${
                      room.settings.gradingDurationSec === opt.sec
                        ? 'bg-white text-black border-white'
                        : 'bg-neutral-950 text-neutral-400 border-white/10 hover:border-white/30'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-neutral-300 mb-1.5">Máx. jogadores</label>
                <select
                  disabled={!isHost}
                  value={room.settings.maxPlayers}
                  onChange={(e) => updateSetting({ maxPlayers: Number(e.target.value) })}
                  className="w-full bg-neutral-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none disabled:opacity-50"
                >
                  {[2, 3, 4, 6, 8, 10, 12].map((n) => (
                    <option key={n} value={n}>
                      {n} jogadores
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-neutral-300 mb-1.5">Desempate</label>
                <select
                  disabled={!isHost}
                  value={room.settings.tieBreakerMode}
                  onChange={(e) => updateSetting({ tieBreakerMode: e.target.value as 'stats' | 'share' })}
                  className="w-full bg-neutral-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none disabled:opacity-50"
                >
                  <option value="stats">Vitórias + Velocidade</option>
                  <option value="share">Empate compartilhado</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-neutral-300 mb-1.5">Ausência na avaliação</label>
              <select
                disabled={!isHost}
                value={room.settings.gradingAbsenceRule}
                onChange={(e) =>
                  updateSetting({ gradingAbsenceRule: e.target.value as 'ignore' | 'penalty' })
                }
                className="w-full bg-neutral-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none disabled:opacity-50"
              >
                <option value="ignore">Calcular média das notas recebidas</option>
                <option value="penalty">Penalizar (-2,0 pts) quem não avaliar</option>
              </select>
            </div>

            <label className="flex items-center justify-between p-3 rounded-xl bg-neutral-950 border border-white/10 cursor-pointer">
              <div>
                <p className="text-xs font-medium text-neutral-200">Sugestões de perguntas</p>
                <p className="text-[11px] text-neutral-500">Botão para gerar perguntas aleatórias</p>
              </div>
              <input
                type="checkbox"
                disabled={!isHost}
                checked={room.settings.allowSuggestedQuestions}
                onChange={(e) => updateSetting({ allowSuggestedQuestions: e.target.checked })}
                className="w-4 h-4 accent-white"
              />
            </label>
          </div>

          {isHost ? (
            <button
              type="button"
              onClick={handleStart}
              disabled={room.players.length < 2 || starting}
              className="w-full py-3.5 rounded-xl bg-white text-black font-bold text-sm hover:bg-neutral-200 disabled:opacity-30 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-4 h-4 fill-current" />
              {room.players.length < 2
                ? 'Aguardando mais jogadores...'
                : starting
                  ? 'Iniciando...'
                  : 'Iniciar Partida'}
            </button>
          ) : (
            <div className="p-3.5 rounded-xl bg-neutral-950 border border-white/10 text-center text-xs text-neutral-400">
              Aguardando o anfitrião iniciar a partida...
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
