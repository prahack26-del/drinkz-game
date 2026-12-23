import React, { useEffect, useState } from 'react';
import { CheckCircle2, Lock, Sparkles, Send } from 'lucide-react';
import type { RoomState } from '../types';
import { emitAck } from '../lib/socket';
import { apiUrl } from '../lib/api';

interface QuestionsViewProps {
  room: RoomState;
  currentPlayerId: string;
  onError: (msg: string) => void;
}

export const QuestionsView: React.FC<QuestionsViewProps> = ({ room, currentPlayerId, onError }) => {
  const count = room.settings.questionsPerPlayer;
  const me = room.players.find((p) => p.playerId === currentPlayerId);
  const alreadyReady = Boolean(me?.questionsReady);

  const [questions, setQuestions] = useState<Array<{ text: string; category: string }>>(() =>
    Array.from({ length: count }, () => ({ text: '', category: 'Personalizada' }))
  );

  useEffect(() => {
    setQuestions(Array.from({ length: count }, () => ({ text: '', category: 'Personalizada' })));
  }, [count]);
  const [categories, setCategories] = useState<string[]>(['Todas']);
  const [selectedCategory, setSelectedCategory] = useState('Todas');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch(apiUrl('/api/questions/categories'))
      .then((r) => r.json())
      .then((d) => setCategories(d.categories || ['Todas']))
      .catch(() => {});
  }, []);

  const handleSuggestOne = async (index: number) => {
    try {
      const res = await fetch(
        apiUrl(`/api/questions/suggestions?category=${encodeURIComponent(selectedCategory)}&count=1`)
      );
      const data = await res.json();
      if (data.questions?.[0]) {
        const next = [...questions];
        next[index] = {
          text: data.questions[0].text,
          category: data.questions[0].category
        };
        setQuestions(next);
      }
    } catch {
      onError('Não foi possível buscar sugestão.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (questions.some((q) => q.text.trim().length < 4)) {
      onError('Preencha todas as perguntas com pelo menos 4 caracteres.');
      return;
    }
    setSubmitting(true);
    try {
      await emitAck('game:submit_questions', { questions });
    } catch (err: any) {
      onError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="p-6 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
              <Lock className="w-3.5 h-3.5" /> Perguntas Secretas
            </span>
            <h2 className="text-xl font-bold text-white mt-1">
              Crie suas {count} pergunta{count > 1 ? 's' : ''} para o desafio
            </h2>
            <p className="text-xs text-neutral-400 mt-0.5">
              Suas perguntas serão misturadas aleatoriamente com as dos outros participantes.
            </p>
          </div>

          {room.settings.allowSuggestedQuestions && !alreadyReady && (
            <div className="flex items-center gap-2">
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="bg-neutral-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Players status */}
        <div className="flex flex-wrap gap-2 pt-2">
          {room.players.map((p) => (
            <div
              key={p.playerId}
              className={`px-3 py-1.5 rounded-full border text-xs flex items-center gap-1.5 ${
                p.questionsReady
                  ? 'bg-white text-black border-white font-semibold'
                  : 'bg-neutral-950 text-neutral-400 border-white/10'
              }`}
            >
              {p.questionsReady && <CheckCircle2 className="w-3.5 h-3.5" />}
              <span>{p.name}</span>
              <span className="opacity-70">{p.questionsReady ? 'Pronto' : 'Escrevendo...'}</span>
            </div>
          ))}
        </div>
      </div>

      {alreadyReady ? (
        <div className="p-8 rounded-2xl bg-[#0a0a0a] border border-white/10 text-center space-y-3">
          <CheckCircle2 className="w-10 h-10 text-white mx-auto" />
          <h3 className="text-lg font-bold text-white">Perguntas enviadas com sucesso!</h3>
          <p className="text-xs text-neutral-400">
            Aguardando os demais jogadores finalizarem para sortear e iniciar a 1ª rodada...
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          {questions.map((q, idx) => (
            <div
              key={idx}
              className="p-4 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-semibold text-neutral-400">
                  PERGUNTA #{idx + 1}
                </span>
                {room.settings.allowSuggestedQuestions && (
                  <button
                    type="button"
                    onClick={() => handleSuggestOne(idx)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-white/10 text-[11px] font-medium text-neutral-200 transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3" />
                    Sugerir pergunta
                  </button>
                )}
              </div>
              <input
                type="text"
                value={q.text}
                onChange={(e) => {
                  const next = [...questions];
                  next[idx] = { ...next[idx], text: e.target.value };
                  setQuestions(next);
                }}
                placeholder="Ex: Qual corpo você teria por um dia?"
                maxLength={180}
                className="w-full bg-neutral-950 border border-white/10 rounded-xl px-4 py-3 text-sm text-white placeholder-neutral-600 focus:outline-none focus:border-white/30"
              />
            </div>
          ))}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 rounded-xl bg-white text-black font-bold text-sm hover:bg-neutral-200 disabled:opacity-40 transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {submitting ? 'Enviando...' : 'Confirmar Minhas Perguntas'}
          </button>
        </form>
      )}
    </div>
  );
};
