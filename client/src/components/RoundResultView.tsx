import React, { useState } from 'react';
import { ArrowRight, Trophy } from 'lucide-react';
import type { RoomState } from '../types';
import { emitAck } from '../lib/socket';
import { resolveImageUrl } from '../lib/api';

interface RoundResultViewProps {
  room: RoomState;
  currentPlayerId: string;
  onError: (msg: string) => void;
}

export const RoundResultView: React.FC<RoundResultViewProps> = ({
  room,
  currentPlayerId,
  onError
}) => {
  const isHost = room.hostId === currentPlayerId;
  const [advancing, setAdvancing] = useState(false);

  const playerStats = room.players.map((p) => {
    const sub = room.submissions.find((s) => s.playerId === p.playerId);
    const received = room.grades.filter((g) => g.targetPlayerId === p.playerId);
    const avg = received.length > 0
      ? Math.round((received.reduce((acc, g) => acc + g.score, 0) / received.length) * 100) / 100
      : 0;
    return {
      player: p,
      sub,
      received,
      avg
    };
  });

  const maxAvg = Math.max(0, ...playerStats.map((s) => s.avg));
  const rankedRound = [...playerStats].sort((a, b) => b.avg - a.avg);
  const sortedTotal = [...room.players].sort((a, b) => b.score - a.score);

  const handleNext = async () => {
    setAdvancing(true);
    try {
      await emitAck('game:advance_round');
    } catch (err: any) {
      onError(err.message);
    } finally {
      setAdvancing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="p-6 rounded-2xl bg-[#0a0a0a] border border-white/15 text-center space-y-2">
        <span className="text-[11px] font-mono uppercase tracking-widest text-neutral-400">
          Resultado da Rodada {room.currentRound} de {room.totalRounds}
        </span>
        <h2 className="text-xl sm:text-2xl font-extrabold text-white">
          “{room.currentQuestion?.text}”
        </h2>
      </div>

      {/* Round Ranking & Received Grades */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {rankedRound.map(({ player, sub, received, avg }, idx) => {
          const isRoundWinner = maxAvg > 0 && avg === maxAvg;

          return (
            <div
              key={player.playerId}
              className={`p-4 rounded-2xl bg-[#0a0a0a] border space-y-3 ${
                isRoundWinner ? 'border-white' : 'border-white/10'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-neutral-400">#{idx + 1}</span>
                  <span className="text-sm font-bold text-white">{player.name}</span>
                  {isRoundWinner && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white text-black text-[10px] font-bold">
                      <Trophy className="w-3 h-3" /> Vencedor da Rodada
                    </span>
                  )}
                </div>
                <span className="font-mono text-base font-extrabold text-white">
                  Média: {avg.toFixed(2).replace('.', ',')}
                </span>
              </div>

              {sub?.imageUrl ? (
                <div className="rounded-xl overflow-hidden bg-black border border-white/10 aspect-video flex items-center justify-center">
                  <img src={resolveImageUrl(sub.imageUrl)} alt={player.name} className="max-h-full max-w-full object-contain" />
                </div>
              ) : (
                <div className="rounded-xl bg-neutral-950 border border-white/10 aspect-video flex items-center justify-center text-xs text-neutral-500">
                  Não enviou imagem (W.O.)
                </div>
              )}

              <div className="p-3 rounded-xl bg-neutral-950 border border-white/10 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] text-neutral-400">
                  <span>Notas recebidas</span>
                  <span>
                    {received.length} avaliaç{received.length === 1 ? 'ão' : 'ões'}
                  </span>
                </div>
                {received.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {received.map((g) => (
                      <span
                        key={g.graderId}
                        className="px-2 py-0.5 rounded-md bg-black border border-white/10 text-xs font-mono text-neutral-200"
                      >
                        {g.graderName}: <strong>{g.score.toFixed(1).replace('.', ',')}</strong>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-neutral-500">Nenhuma avaliação recebida.</p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Live Match Scoreboard */}
      <div className="p-6 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
          Placar Geral (Soma das Médias)
        </h3>
        <div className="space-y-2">
          {sortedTotal.map((p, idx) => (
            <div
              key={p.playerId}
              className="flex items-center justify-between p-3 rounded-xl bg-neutral-950 border border-white/10"
            >
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs font-bold text-neutral-400">#{idx + 1}</span>
                <span className="text-sm font-semibold text-white">{p.name}</span>
              </div>
              <div className="flex items-center gap-4">
                <span className="text-xs text-neutral-500">{p.roundWins} rodadas</span>
                <span className="font-mono text-sm font-bold text-white">
                  {p.score.toFixed(2).replace('.', ',')} pts
                </span>
              </div>
            </div>
          ))}
        </div>

        {isHost && (
          <button
            onClick={handleNext}
            disabled={advancing}
            className="w-full py-3.5 rounded-xl bg-white text-black font-bold text-sm hover:bg-neutral-200 transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>
              {room.currentRound >= room.totalRounds ? 'Ver Resultado Final' : 'Próxima Pergunta'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};
