import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import type { ChatMessage } from '../types';
import { emitAck } from '../lib/socket';

interface ChatPanelProps {
  messages: ChatMessage[];
  currentPlayerId: string;
}

export const ChatPanel: React.FC<ChatPanelProps> = ({ messages, currentPlayerId }) => {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const wasAtBottomRef = useRef(true);
  const prevLenRef = useRef(messages.length);

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    wasAtBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (messages.length > prevLenRef.current && wasAtBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
    prevLenRef.current = messages.length;
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || sending) return;
    setSending(true);
    try {
      wasAtBottomRef.current = true;
      await emitAck('chat:send', { message: clean });
      setText('');
    } catch {
      // ignore transient
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#0a0a0a] border border-white/10 rounded-2xl overflow-hidden">
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-neutral-400" />
          <span className="text-xs font-semibold uppercase tracking-wider text-neutral-300">
            Chat da Sala
          </span>
        </div>
        <span className="font-mono text-[10px] text-neutral-500">/ajuda</span>
      </div>

      <div
        ref={containerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-2.5 min-h-[220px] max-h-[380px]"
      >
        {messages.length === 0 && (
          <p className="text-xs text-neutral-600 text-center py-6">
            Nenhuma mensagem ainda. Digite /ajuda para ver os comandos!
          </p>
        )}
        {messages.map((m) => {
          const isSystem = Boolean(m.is_system);
          const isMe = m.player_id === currentPlayerId;
          if (isSystem) {
            return (
              <div
                key={m.id}
                className="text-[11px] text-neutral-300 text-left py-2 px-3 bg-white/[0.04] border border-white/10 rounded-xl whitespace-pre-line leading-relaxed"
              >
                {m.message}
              </div>
            );
          }
          return (
            <div key={m.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
              <span className="text-[10px] text-neutral-500 mb-0.5 px-1">
                {isMe ? 'Você' : m.player_name}
              </span>
              <div
                className={`px-3 py-1.5 rounded-xl text-xs max-w-[85%] break-words ${
                  isMe
                    ? 'bg-white text-black font-medium'
                    : 'bg-neutral-900 text-neutral-200 border border-white/10'
                }`}
              >
                {m.message}
              </div>
            </div>
          );
        })}
      </div>

      <form onSubmit={handleSend} className="p-2.5 border-t border-white/10 flex gap-2 bg-[#070707]">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Mensagem ou /ajuda..."
          maxLength={300}
          className="flex-1 bg-neutral-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-white/30"
        />
        <button
          type="submit"
          disabled={!text.trim() || sending}
          className="px-3 py-2 rounded-xl bg-white text-black hover:bg-neutral-200 disabled:opacity-30 transition-colors cursor-pointer"
          aria-label="Enviar mensagem"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
};
