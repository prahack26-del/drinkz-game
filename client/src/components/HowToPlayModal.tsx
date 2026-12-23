import React from 'react';
import { HelpCircle, Lock, MessageSquare, ThumbsUp, Trophy, Upload, X } from 'lucide-react';

interface HowToPlayModalProps {
  open: boolean;
  onClose: () => void;
}

const STEPS = [
  {
    icon: MessageSquare,
    title: '1. Crie a sala e escreva perguntas secretas',
    desc: 'Cada jogador cria suas próprias perguntas no lobby. Quando todos terminarem, o sistema mistura tudo em ordem aleatória.'
  },
  {
    icon: Upload,
    title: '2. Busque uma imagem para responder',
    desc: 'Em cada rodada, todos recebem a mesma pergunta. Procure uma imagem na internet (cole o link, envie um arquivo ou use Ctrl+V).'
  },
  {
    icon: Lock,
    title: '3. Privacidade total antes da revelação',
    desc: 'Ninguém vê a imagem do adversário enquanto o cronômetro corre. As respostas só aparecem quando todos confirmam ou o tempo acaba.'
  },
  {
    icon: ThumbsUp,
    title: '4. Revelação simultânea e notas de 0,0 a 10,0',
    desc: 'As imagens dos adversários são reveladas ao mesmo tempo. Dê uma nota individual de 0,0 a 10,0 para cada adversário (suas notas ficam secretas até todos confirmarem).'
  },
  {
    icon: Trophy,
    title: '5. Média automática e campeão da partida',
    desc: 'O sistema soma as notas recebidas, calcula a média da rodada e consagra o jogador com a maior soma de médias ao final da partida.'
  }
];

export const HowToPlayModal: React.FC<HowToPlayModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl bg-[#0a0a0a] border border-white/15 rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh]">
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <HelpCircle className="w-5 h-5 text-white" />
            <h2 className="text-base font-bold tracking-tight">Como Jogar — DRINKZ GAME</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-3.5">
          {STEPS.map((step) => {
            const Icon = step.icon;
            return (
              <div
                key={step.title}
                className="p-4 rounded-xl bg-neutral-950 border border-white/10 flex gap-3.5 items-start"
              >
                <div className="w-9 h-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0 text-white">
                  <Icon className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">{step.title}</h3>
                  <p className="text-xs text-neutral-400 mt-1 leading-relaxed">{step.desc}</p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-6 py-4 border-t border-white/10 bg-[#070707]">
          <button
            onClick={onClose}
            className="w-full py-3 rounded-xl bg-white text-black font-bold text-sm hover:bg-neutral-200 transition-colors cursor-pointer"
          >
            Entendi, vamos jogar!
          </button>
        </div>
      </div>
    </div>
  );
};
