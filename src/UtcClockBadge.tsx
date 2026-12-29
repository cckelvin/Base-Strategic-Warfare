import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';

const MONTH_NAMES = [
  'JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
  'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC',
];

export const UtcClockBadge: React.FC = React.memo(() => {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) {
        setNow(new Date());
      }
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  const hours = String(now.getUTCHours()).padStart(2, '0');
  const minutes = String(now.getUTCMinutes()).padStart(2, '0');
  const seconds = String(now.getUTCSeconds()).padStart(2, '0');
  const day = String(now.getUTCDate()).padStart(2, '0');
  const month = MONTH_NAMES[now.getUTCMonth()];
  const year = now.getUTCFullYear();

  return (
    <header
      id="game-time-floating-tab"
      className="fixed top-2 right-2 sm:top-3.5 sm:left-1/2 sm:-translate-x-1/2 sm:right-auto z-50 flex items-center gap-1.5 sm:gap-2.5 px-2 py-1 sm:px-3.5 sm:py-1.5 bg-zinc-950/92 border border-zinc-700/80 rounded-md sm:rounded-lg shadow-xl hover:border-cyan-500/40 transition-colors"
    >
      <div
        id="time-icon-container"
        className="flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 rounded sm:rounded-md bg-cyan-500/15 text-cyan-400 shrink-0"
      >
        <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
        <span
          id="utc-clock-time"
          className="text-xs sm:text-sm font-bold font-mono tracking-wider text-zinc-100 tabular-nums"
        >
          {hours}:{minutes}:{seconds}
        </span>
        <span className="hidden sm:inline text-zinc-600 text-xs font-mono">|</span>
        <span
          id="utc-clock-date"
          className="hidden sm:inline text-[11px] font-mono text-cyan-300/80 tracking-wide tabular-nums uppercase"
        >
          {day} {month} {year} UTC
        </span>
        <span className="sm:hidden text-[9px] font-mono text-cyan-400/80 font-bold uppercase">
          UTC
        </span>
      </div>
    </header>
  );
});

UtcClockBadge.displayName = 'UtcClockBadge';
