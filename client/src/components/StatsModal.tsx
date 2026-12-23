import React, { useEffect, useState } from 'react';
import { History, X } from 'lucide-react';
import type { MatchHistoryEntry } from '../types';
import { apiUrl } from '../lib/api';

interface StatsModalProps {
  open: boolean;
  onClose: () => void;
}

export const StatsModal: React.FC<StatsModalProps> = ({ open, onClose }) => {
  const [history, setHistory] = useState<MatchHistoryEntry[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLoading(true);
    fetch(apiUrl('/api/history'))
      .then((r) => r.json())
      .then((histData) => {
        setHistory(histData.history || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl bg-[#0a0a0a] border border-white/15 rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh]">
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <History className="w-5 h-5 text-white" />
            <h2 className="text-base font-bold tracking-tight">Histórico de Partidas</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1 space-y-3">
          {loading ? (
            <p className="text-sm text-neutral-500 text-center py-8">Carregando histórico...</p>
          ) : history.length === 0 ? (
            <p className="text-sm text-neutral-500 text-center py-8">
              Nenhuma partida registrada no histórico ainda.
            </p>
          ) : (
            history.map((item) => (
              <div
                key={item.id}
                className="p-4 rounded-xl bg-neutral-950 border border-white/10 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs px-2 py-0.5 rounded bg-white/10 text-neutral-300">
                      Sala {item.room_code}
                    </span>
                    <span className="text-xs text-neutral-400">{item.total_rounds} rodadas</span>
                  </div>
                  <span className="text-[11px] text-neutral-500">
                    {new Date(item.finished_at).toLocaleString('pt-BR')}
                  </span>
                </div>
                <p className="text-sm font-semibold text-white">
                  {item.isDraw ? 'Empate Oficial' : `Campeão: ${item.winner_name}`}
                </p>
                <div className="flex flex-wrap gap-2">
                  {item.playersSummary.map((p) => (
                    <span
                      key={p.playerId}
                      className="text-xs px-2.5 py-1 rounded-lg bg-black border border-white/10 text-neutral-300"
                    >
                      #{p.rank} {p.name}:{' '}
                      <strong className="text-white">
                        {Number(p.score).toFixed(2).replace('.', ',')} pts
                      </strong>
                    </span>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
