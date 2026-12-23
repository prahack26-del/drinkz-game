import React, { useEffect, useState } from 'react';
import { Clock, Pause } from 'lucide-react';

interface TimerBadgeProps {
  phaseEndsAt: number | null;
  serverTime: number;
  pausedRemainingMs: number | null;
  isPaused: boolean;
}

export const TimerBadge: React.FC<TimerBadgeProps> = ({
  phaseEndsAt,
  serverTime,
  pausedRemainingMs,
  isPaused
}) => {
  const [remainingSec, setRemainingSec] = useState<number>(0);

  useEffect(() => {
    if (isPaused && pausedRemainingMs !== null) {
      setRemainingSec(Math.max(0, Math.ceil(pausedRemainingMs / 1000)));
      return;
    }
    if (!phaseEndsAt) {
      setRemainingSec(0);
      return;
    }

    const offset = serverTime - Date.now();
    const update = () => {
      const estimatedServerNow = Date.now() + offset;
      const diff = Math.max(0, phaseEndsAt - estimatedServerNow);
      setRemainingSec(Math.ceil(diff / 1000));
    };
    update();
    const interval = setInterval(update, 250);
    return () => clearInterval(interval);
  }, [phaseEndsAt, serverTime, pausedRemainingMs, isPaused]);

  if (!phaseEndsAt && !isPaused) return null;

  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const isUrgent = !isPaused && remainingSec > 0 && remainingSec <= 15;

  return (
    <div
      className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border font-mono text-sm font-semibold transition-colors ${
        isPaused
          ? 'bg-neutral-900 border-neutral-700 text-neutral-400'
          : isUrgent
            ? 'bg-white text-black border-white animate-pulse'
            : 'bg-neutral-950 border-neutral-800 text-white'
      }`}
    >
      {isPaused ? <Pause className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
      <span>{isPaused ? `PAUSADO (${formatted})` : formatted}</span>
    </div>
  );
};
