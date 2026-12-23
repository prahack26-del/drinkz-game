import React, { useEffect, useState } from 'react';
import { Ban, Check, EyeOff, Lock } from 'lucide-react';
import type { RoomState } from '../types';
import { emitAck } from '../lib/socket';
import { resolveImageUrl } from '../lib/api';
import { playRevealSound, playVoteSound } from '../lib/sound';
import { AvatarBadge } from './AvatarBadge';

interface GradingViewProps {
  room: RoomState;
  currentPlayerId: string;
  onError: (msg: string) => void;
}

const EMOJIS = ['🔥', '😂', '💀', '🤯', '👑'];

function formatScore(val: number): string {
  return val.toFixed(1).replace('.', ',');
}

export const GradingView: React.FC<GradingViewProps> = ({ room, currentPlayerId, onError }) => {
  const [draftScores, setDraftScores] = useState<Record<string, number>>({});
  const [submittingFor, setSubmittingFor] = useState<string | null>(null);

  useEffect(() => {
    playRevealSound();
    setDraftScores({});
  }, [room.currentRound]);

  const opponents = room.players.filter((p) => p.playerId !== currentPlayerId);
  const mySubmission = room.submissions.find((s) => s.playerId === currentPlayerId);

  const getDraft = (targetId: string): number => {
    return draftScores[targetId] ?? 5.0;
  };

  const setDraft = (targetId: string, raw: number) => {
    const clamped = Math.min(10, Math.max(0, Math.round(raw * 10) / 10));
    setDraftScores((prev) => ({ ...prev, [targetId]: clamped }));
  };

  const handleConfirmGrade = async (targetPlayerId: string) => {
    const confirmedAlready = room.myGrades.some((g) => g.targetPlayerId === targetPlayerId);
    if (confirmedAlready || submittingFor) return;

    const score = getDraft(targetPlayerId);
    setSubmittingFor(targetPlayerId);
    try {
      await emitAck('game:submit_grade', { targetPlayerId, score });
      playVoteSound();
    } catch (err: any) {
      onError(err.message);
    } finally {
      setSubmittingFor(null);
    }
  };

  const handleReaction = async (targetPlayerId: string, emoji: string) => {
    try {
      await emitAck('game:add_reaction', { targetPlayerId, emoji });
    } catch (err: any) {
      onError(err.message);
    }
  };

  const myCompletedCount = room.myGrades.length;
  const myExpectedCount = opponents.filter((opp) =>
    room.submissions.some((s) => s.playerId === opp.playerId && s.imageUrl)
  ).length;

  return (
    <div className="space-y-6">
      {/* Question Header */}
      <div className="p-6 rounded-2xl bg-[#0a0a0a] border border-white/15 text-center space-y-2">
        <span className="text-[11px] font-mono uppercase tracking-widest text-neutral-400">
          Revelação & Avaliação · Rodada {room.currentRound}/{room.totalRounds}
        </span>
        <h2 className="text-xl sm:text-2xl font-extrabold text-white uppercase tracking-tight">
          PERGUNTA: {room.currentQuestion?.text}
        </h2>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1 text-xs text-neutral-400">
          <span className="inline-flex items-center gap-1.5">
            <EyeOff className="w-3.5 h-3.5" />
            Notas secretas até todos confirmarem
          </span>
          <span className="font-mono text-neutral-300">
            Suas avaliações: {myCompletedCount}/{myExpectedCount} · Sala:{' '}
            {room.gradingProgress.completed}/{room.gradingProgress.expected}
          </span>
        </div>
      </div>

      {/* Opponents to Grade */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {opponents.map((opp, idx) => {
          const sub = room.submissions.find((s) => s.playerId === opp.playerId);
          const confirmedGrade = room.myGrades.find((g) => g.targetPlayerId === opp.playerId);
          const isConfirmed = Boolean(confirmedGrade);
          const currentScore = confirmedGrade ? confirmedGrade.score : getDraft(opp.playerId);
          const playerReactions = room.reactions.filter((r) => r.target_player_id === opp.playerId);

          return (
            <div
              key={opp.playerId}
              style={{ animationDelay: `${idx * 100}ms` }}
              className={`animate-reveal p-5 rounded-2xl bg-[#0a0a0a] border flex flex-col gap-4 transition-colors ${
                isConfirmed
                  ? 'border-white shadow-[0_0_24px_rgba(255,255,255,0.06)]'
                  : 'border-white/15'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <AvatarBadge avatar={opp.avatar} size="sm" active={isConfirmed} />
                  <div>
                    <p className="text-sm font-bold text-white">{opp.name}</p>
                    {sub?.submitDurationMs !== undefined && (
                      <p className="text-[10px] text-neutral-500">
                        Enviou em {(sub.submitDurationMs / 1000).toFixed(1)}s
                      </p>
                    )}
                  </div>
                </div>
                {isConfirmed && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white text-black text-[11px] font-bold">
                    <Lock className="w-3 h-3" /> Nota Confirmada
                  </span>
                )}
              </div>

              {sub?.imageUrl ? (
                <>
                  <div className="rounded-xl overflow-hidden bg-black border border-white/10 aspect-video flex items-center justify-center">
                    <img
                      src={resolveImageUrl(sub.imageUrl)}
                      alt={`Resposta de ${opp.name}`}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>

                  {/* Reactions */}
                  <div className="flex items-center gap-1 flex-wrap">
                    {EMOJIS.map((emoji) => {
                      const count = playerReactions.filter((r) => r.emoji === emoji).length;
                      const reacted = playerReactions.some(
                        (r) => r.emoji === emoji && r.reactor_id === currentPlayerId
                      );
                      return (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => handleReaction(opp.playerId, emoji)}
                          className={`px-2 py-1 rounded-lg text-xs border transition-colors cursor-pointer flex items-center gap-1 ${
                            reacted
                              ? 'bg-white/15 border-white/40 text-white'
                              : 'bg-neutral-950 border-white/10 text-neutral-400 hover:border-white/25'
                          }`}
                        >
                          <span>{emoji}</span>
                          {count > 0 && <span className="font-mono text-[10px]">{count}</span>}
                        </button>
                      );
                    })}
                  </div>

                  {/* Manual Numerical Grading Controls */}
                  <div className="p-4 rounded-xl bg-neutral-950 border border-white/10 space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
                        NOTA: <strong className="text-white font-mono text-base">{formatScore(currentScore)} / 10</strong>
                      </span>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        step={0.1}
                        disabled={isConfirmed}
                        value={currentScore}
                        onChange={(e) => setDraft(opp.playerId, parseFloat(e.target.value) || 0)}
                        className="w-20 bg-black border border-white/20 rounded-lg px-2.5 py-1.5 font-mono text-sm font-bold text-white text-center focus:outline-none focus:border-white disabled:opacity-60"
                      />
                    </div>

                    <input
                      type="range"
                      min={0}
                      max={10}
                      step={0.1}
                      disabled={isConfirmed}
                      value={currentScore}
                      onChange={(e) => setDraft(opp.playerId, parseFloat(e.target.value))}
                      className="w-full accent-white cursor-pointer disabled:opacity-50"
                    />

                    <div className="flex justify-between font-mono text-[10px] text-neutral-500">
                      <span>0,0</span>
                      <span>5,0</span>
                      <span>10,0</span>
                    </div>

                    {isConfirmed ? (
                      <div className="w-full py-2.5 rounded-xl bg-white/10 text-white text-xs font-bold flex items-center justify-center gap-1.5">
                        <Check className="w-4 h-4" /> Nota {formatScore(currentScore)} Travada
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={submittingFor !== null || room.status === 'paused'}
                        onClick={() => handleConfirmGrade(opp.playerId)}
                        className="w-full py-3 rounded-xl bg-white text-black font-bold text-xs uppercase tracking-wider hover:bg-neutral-200 disabled:opacity-40 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                        {submittingFor === opp.playerId ? 'Confirmando...' : 'CONFIRMAR NOTA'}
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div className="rounded-xl bg-neutral-950 border border-white/10 aspect-video flex flex-col items-center justify-center text-neutral-500 gap-2">
                  <Ban className="w-7 h-7" />
                  <span className="text-xs font-medium">Não enviou imagem (W.O.)</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Player's own submitted image (read-only, cannot grade self) */}
      {mySubmission?.imageUrl && (
        <div className="p-4 rounded-2xl bg-[#0a0a0a] border border-white/10 flex items-center gap-4">
          <img
            src={resolveImageUrl(mySubmission.imageUrl)}
            alt="Sua resposta"
            className="w-24 h-16 object-cover rounded-lg border border-white/10 bg-black shrink-0"
          />
          <div>
            <p className="text-xs font-bold text-white">Sua imagem enviada nesta rodada</p>
            <p className="text-[11px] text-neutral-500">
              Você não pode avaliar sua própria imagem. Os adversários estão avaliando agora.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
