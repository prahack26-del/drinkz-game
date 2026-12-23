import React, { useEffect, useState } from 'react';
import confetti from 'canvas-confetti';
import { ArrowLeft, Crown, Image as ImageIcon, MessageSquare, RotateCcw, Scale, Trophy } from 'lucide-react';
import type { RoomState } from '../types';
import { emitAck } from '../lib/socket';
import { resolveImageUrl } from '../lib/api';
import { playVictorySound } from '../lib/sound';

interface MatchResultViewProps {
  room: RoomState;
  currentPlayerId: string;
  onError: (msg: string) => void;
}

export const MatchResultView: React.FC<MatchResultViewProps> = ({
  room,
  currentPlayerId,
  onError
}) => {
  const isHost = room.hostId === currentPlayerId;
  const [actionLoading, setActionLoading] = useState<'rematch' | 'lobby' | null>(null);
  const result = room.matchResult;
  const roundsRecap = room.roundsRecap || [];

  useEffect(() => {
    playVictorySound();
    confetti({
      particleCount: 90,
      spread: 75,
      origin: { y: 0.6 },
      colors: ['#ffffff', '#d4d4d4', '#737373', '#404040']
    });
  }, []);

  const handleRestart = async (mode: 'rematch' | 'lobby') => {
    setActionLoading(mode);
    try {
      await emitAck('game:play_again', { mode });
    } catch (err: any) {
      onError(err.message);
    } finally {
      setActionLoading(null);
    }
  };

  const summary = result?.playersSummary || [...room.players]
    .sort((a, b) => b.score - a.score)
    .map((p, idx) => ({
      playerId: p.playerId,
      name: p.name,
      score: p.score,
      overallAverage: room.totalRounds > 0 ? Math.round((p.score / room.totalRounds) * 100) / 100 : 0,
      roundWins: p.roundWins,
      rank: idx + 1
    }));

  // Best winning images across all rounds
  const bestImages = roundsRecap.flatMap((r) =>
    r.submissions
      .filter((s) => s.isWinner && s.imageUrl)
      .map((s) => ({
        roundNumber: r.roundNumber,
        questionText: r.questionText,
        playerName: s.playerName,
        avgScore: s.avgScore,
        imageUrl: s.imageUrl
      }))
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Champion Banner */}
      <div className="animate-reveal p-8 rounded-2xl bg-[#0a0a0a] border border-white/20 text-center space-y-4">
        <div className="w-16 h-16 rounded-2xl bg-white text-black flex items-center justify-center mx-auto shadow-lg">
          {result?.isDraw ? <Scale className="w-8 h-8" /> : <Crown className="w-8 h-8" />}
        </div>

        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-neutral-400">
            Fim de Partida · {room.totalRounds} Rodadas
          </p>
          <h2 className="text-3xl sm:text-4xl font-extrabold text-white mt-1">
            {result?.isDraw
              ? 'Empate Oficial!'
              : `${result?.winnerName || summary[0]?.name} venceu!`}
          </h2>
          <p className="text-xs text-neutral-400 mt-1">
            {result?.isDraw
              ? 'Os participantes terminaram rigorosamente empatados.'
              : 'Parabéns pela vitória na disputa de imagens!'}
          </p>
        </div>
      </div>

      {/* Final Standings */}
      <div className="p-6 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-3">
        <div className="flex items-center gap-2 mb-2">
          <Trophy className="w-4 h-4 text-neutral-400" />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-300">
            Classificação Final
          </h3>
        </div>

        {summary.map((p) => (
          <div
            key={p.playerId}
            className={`p-4 rounded-xl border flex items-center justify-between ${
              p.rank === 1 && !result?.isDraw
                ? 'bg-white text-black border-white'
                : 'bg-neutral-950 text-white border-white/10'
            }`}
          >
            <div className="flex items-center gap-3">
              <span className="font-mono text-sm font-bold">#{p.rank}</span>
              <div>
                <p className="text-sm font-bold">
                  {p.name} {p.playerId === currentPlayerId && '(Você)'}
                </p>
                <p
                  className={`text-[11px] ${
                    p.rank === 1 && !result?.isDraw ? 'text-neutral-700' : 'text-neutral-500'
                  }`}
                >
                  Média geral: {(p.overallAverage ?? 0).toFixed(2).replace('.', ',')} · {p.roundWins} vitória{p.roundWins !== 1 ? 's' : ''} em rodadas
                </p>
              </div>
            </div>
            <span className="font-mono text-lg font-extrabold">{p.score.toFixed(2).replace('.', ',')} pts</span>
          </div>
        ))}
      </div>

      {/* Best Images of the Match */}
      {bestImages.length > 0 && (
        <div className="p-6 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-4">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-neutral-400" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-300">
              Melhores Imagens da Partida
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {bestImages.map((img, idx) => (
              <div
                key={`${img.roundNumber}-${idx}`}
                className="rounded-xl bg-neutral-950 border border-white/10 overflow-hidden flex flex-col"
              >
                <div className="aspect-video bg-black flex items-center justify-center">
                  <img
                    src={resolveImageUrl(img.imageUrl)}
                    alt={img.questionText}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <div className="p-3 space-y-1">
                  <p className="text-[11px] text-neutral-400 line-clamp-1">
                    R{img.roundNumber}: {img.questionText}
                  </p>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white">{img.playerName}</span>
                    <span className="font-mono text-neutral-400">
                      Média {img.avgScore.toFixed(2).replace('.', ',')}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Question History */}
      {roundsRecap.length > 0 && (
        <div className="p-6 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-3">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-neutral-400" />
            <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-300">
              Histórico das Perguntas
            </h3>
          </div>
          <div className="space-y-2.5">
            {roundsRecap.map((r) => {
              const winners = r.submissions.filter((s) => s.isWinner);
              return (
                <div
                  key={r.roundNumber}
                  className="p-3.5 rounded-xl bg-neutral-950 border border-white/10 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-mono text-[10px] text-neutral-500 uppercase">
                      Rodada {r.roundNumber} · {r.category}
                    </span>
                    <p className="text-sm font-semibold text-white">“{r.questionText}”</p>
                  </div>
                  <div className="text-xs text-neutral-300">
                    {winners.length > 0
                      ? `Vencedor: ${winners.map((w) => w.playerName).join(', ')}`
                      : 'Sem vencedor'}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Action Buttons */}
      {isHost ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            onClick={() => handleRestart('rematch')}
            disabled={actionLoading !== null}
            className="py-4 rounded-xl bg-white text-black font-bold text-sm hover:bg-neutral-200 disabled:opacity-40 transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            {actionLoading === 'rematch' ? 'Iniciando Revanche...' : 'JOGAR NOVAMENTE'}
          </button>
          <button
            onClick={() => handleRestart('lobby')}
            disabled={actionLoading !== null}
            className="py-4 rounded-xl bg-neutral-900 border border-white/20 text-white font-bold text-sm hover:bg-neutral-800 disabled:opacity-40 transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            {actionLoading === 'lobby' ? 'Voltando...' : 'VOLTAR AO LOBBY'}
          </button>
        </div>
      ) : (
        <div className="p-4 rounded-xl bg-[#0a0a0a] border border-white/10 text-center text-xs text-neutral-400">
          Aguardando o anfitrião escolher entre Jogar Novamente ou Voltar ao Lobby...
        </div>
      )}
    </div>
  );
};
