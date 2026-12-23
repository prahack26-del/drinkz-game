import React, { useEffect, useRef, useState } from 'react';
import { Check, EyeOff, Image as ImageIcon, Link2, Lock, Trash2, Upload } from 'lucide-react';
import type { RoomState } from '../types';
import { emitAck } from '../lib/socket';
import { apiUrl, resolveImageUrl } from '../lib/api';
import { playConfirmSound } from '../lib/sound';

interface AnsweringViewProps {
  room: RoomState;
  currentPlayerId: string;
  playerToken: string;
  onError: (msg: string) => void;
}

export const AnsweringView: React.FC<AnsweringViewProps> = ({
  room,
  currentPlayerId,
  playerToken,
  onError
}) => {
  const mySub = room.submissions.find((s) => s.playerId === currentPlayerId);
  const isConfirmed = Boolean(mySub?.confirmed);

  const [urlInput, setUrlInput] = useState('');
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setUrlInput('');
    setPendingPreviewUrl(null);
    setPreviewError(null);
  }, [room.currentRound]);

  // Support Ctrl+V image paste from clipboard
  useEffect(() => {
    const onPaste = async (e: ClipboardEvent) => {
      if (isConfirmed || room.status === 'paused') return;
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            await uploadFile(file);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [isConfirmed, room.status, room.code, playerToken]);

  const uploadFile = async (file: File) => {
    setUploading(true);
    setPreviewError(null);
    setPendingPreviewUrl(null);
    try {
      const formData = new FormData();
      formData.append('image', file);
      const res = await fetch(apiUrl(`/api/rooms/${room.code}/upload`), {
        method: 'POST',
        headers: { 'x-player-token': playerToken },
        body: formData
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erro ao enviar imagem.');
    } catch (err: any) {
      onError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = urlInput.trim();
    if (!raw) return;

    setUploading(true);
    setPreviewError(null);
    try {
      const res = await fetch(apiUrl('/api/images/resolve'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: raw })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error ||
            'Não foi possível carregar a imagem deste link. Copie o endereço direto da imagem ou envie o arquivo.'
        );
      }
      setPendingPreviewUrl(data.imageUrl);
    } catch (err: any) {
      setPreviewError(err.message);
      setPendingPreviewUrl(null);
    } finally {
      setUploading(false);
    }
  };

  const handlePendingImageLoaded = async () => {
    if (!pendingPreviewUrl || isConfirmed) return;
    try {
      await emitAck('game:submit_image_url', { imageUrl: pendingPreviewUrl });
      setPendingPreviewUrl(null);
      setPreviewError(null);
    } catch (err: any) {
      setPreviewError(err.message);
    }
  };

  const handlePendingImageError = () => {
    setPendingPreviewUrl(null);
    setPreviewError(
      'Este link não carregou uma imagem válida. Copie o endereço direto da imagem (ex: .jpg, .png, .webp) ou envie o arquivo pelo dispositivo.'
    );
  };

  const handleRemoveImage = async () => {
    setPendingPreviewUrl(null);
    setPreviewError(null);
    setUrlInput('');
    if (mySub) {
      try {
        await emitAck('game:clear_submission');
      } catch (err: any) {
        onError(err.message);
      }
    }
  };

  const handleConfirm = async () => {
    setConfirming(true);
    try {
      await emitAck('game:confirm_submission');
      playConfirmSound();
    } catch (err: any) {
      onError(err.message);
    } finally {
      setConfirming(false);
    }
  };

  const opponents = room.players.filter((p) => p.playerId !== currentPlayerId);
  const displayPreviewUrl = mySub?.imageUrl ? resolveImageUrl(mySub.imageUrl) : pendingPreviewUrl;

  return (
    <div className="space-y-6">
      {/* Question Banner */}
      <div className="p-6 sm:p-8 rounded-2xl bg-[#0a0a0a] border border-white/15 text-center space-y-2">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] font-mono uppercase tracking-wider text-neutral-300">
          Rodada {room.currentRound} de {room.totalRounds} · {room.currentQuestion?.category}
        </div>
        <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight pt-1">
          “{room.currentQuestion?.text}”
        </h2>
        <p className="text-xs text-neutral-400">
          Busque uma imagem na internet, cole o link abaixo ou envie um arquivo. Ninguém verá sua resposta até a revelação!
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* My Submission */}
        <div className="lg:col-span-7 p-6 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-neutral-400" />
              Sua Resposta (Privada)
            </h3>
            <div className="flex items-center gap-2">
              {displayPreviewUrl && !isConfirmed && (
                <button
                  type="button"
                  onClick={handleRemoveImage}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-neutral-900 border border-white/10 hover:border-white/30 text-xs text-neutral-300 hover:text-white cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Trocar imagem
                </button>
              )}
              {isConfirmed && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white text-black text-xs font-bold">
                  <Check className="w-3.5 h-3.5" /> Confirmado
                </span>
              )}
            </div>
          </div>

          {/* Preview */}
          {displayPreviewUrl ? (
            <div className="relative rounded-xl overflow-hidden bg-black border border-white/15 aspect-video flex items-center justify-center">
              <img
                src={displayPreviewUrl}
                alt="Prévia da sua imagem"
                onLoad={pendingPreviewUrl ? handlePendingImageLoaded : undefined}
                onError={
                  pendingPreviewUrl
                    ? handlePendingImageError
                    : () => {
                        setPreviewError('A imagem falhou ao carregar. Tente outro link ou envie um arquivo.');
                      }
                }
                className="max-h-full max-w-full object-contain"
              />
            </div>
          ) : (
            <div
              onClick={() => !isConfirmed && fileInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (isConfirmed) return;
                const file = e.dataTransfer.files?.[0];
                if (file) uploadFile(file);
              }}
              className="rounded-xl border border-dashed border-white/20 bg-neutral-950/60 aspect-video flex flex-col items-center justify-center p-6 text-center cursor-pointer hover:border-white/40 transition-colors"
            >
              <Upload className="w-8 h-8 text-neutral-500 mb-2" />
              <p className="text-sm font-medium text-neutral-200">
                Clique para enviar arquivo, arraste ou pressione Ctrl+V
              </p>
              <p className="text-xs text-neutral-500 mt-1">PNG, JPG, GIF ou WEBP (até 8MB)</p>
            </div>
          )}

          {previewError && (
            <div className="p-3 rounded-xl bg-neutral-900 border border-white/20 text-xs text-neutral-200">
              {previewError}
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) uploadFile(file);
            }}
          />

          {!isConfirmed && (
            <>
              <form onSubmit={handleUrlSubmit} className="space-y-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                  COLAR LINK DA IMAGEM
                </label>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Link2 className="w-4 h-4 text-neutral-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="url"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder="https://... (Google Imagens, Pinterest ou link direto)"
                      className="w-full bg-neutral-950 border border-white/10 rounded-xl pl-10 pr-3 py-2.5 text-xs text-white placeholder-neutral-600 focus:outline-none focus:border-white/30"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={uploading || !urlInput.trim()}
                    className="px-4 py-2.5 rounded-xl bg-neutral-900 border border-white/15 hover:border-white/35 text-xs font-semibold text-white disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    {uploading ? 'Verificando...' : 'Carregar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading}
                    className="px-4 py-2.5 rounded-xl bg-neutral-900 border border-white/15 hover:border-white/35 text-xs font-semibold text-white disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    Arquivo
                  </button>
                </div>
              </form>

              <button
                type="button"
                onClick={handleConfirm}
                disabled={!mySub?.imageUrl || confirming || room.status === 'paused'}
                className="w-full py-3.5 rounded-xl bg-white text-black font-bold text-sm hover:bg-neutral-200 disabled:opacity-30 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                {confirming ? 'Confirmando...' : 'CONFIRMAR RESPOSTA'}
              </button>
            </>
          )}

          {isConfirmed && (
            <p className="text-xs text-neutral-400 text-center py-2">
              Resposta travada. Aguardando os outros jogadores confirmarem ou o tempo acabar...
            </p>
          )}
        </div>

        {/* Opponents Privacy Status */}
        <div className="lg:col-span-5 p-6 rounded-2xl bg-[#0a0a0a] border border-white/10 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-neutral-400" />
              Outros Participantes
            </h3>
            <span className="text-[11px] text-neutral-500">Privacidade ativa</span>
          </div>

          <div className="space-y-3">
            {opponents.map((opp) => {
              const sub = room.submissions.find((s) => s.playerId === opp.playerId);
              return (
                <div
                  key={opp.playerId}
                  className="p-4 rounded-xl bg-neutral-950 border border-white/10 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">{opp.name}</span>
                    {sub?.confirmed ? (
                      <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-white text-black font-bold">
                        Confirmado
                      </span>
                    ) : sub?.hasSubmitted ? (
                      <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-neutral-800 text-neutral-200">
                        Imagem enviada
                      </span>
                    ) : (
                      <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-neutral-900 text-neutral-500 animate-pulse-subtle">
                        Procurando...
                      </span>
                    )}
                  </div>

                  <div className="h-24 rounded-lg bg-black border border-white/5 flex flex-col items-center justify-center gap-1.5 text-neutral-600">
                    <EyeOff className="w-5 h-5" />
                    <span className="text-[11px]">Imagem oculta até a revelação</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
