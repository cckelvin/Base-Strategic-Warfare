import React, { useEffect, useState } from 'react';
import { WifiOff, RefreshCw } from 'lucide-react';
import { useOnlineStatus } from './useOnlineStatus';
import { applySwUpdate, subscribeSwStatus, SwStatusState } from './offlineCache';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const [swStatus, setSwStatus] = useState<SwStatusState>({
    offlineReady: false,
    needRefresh: false,
  });

  useEffect(() => {
    return subscribeSwStatus(setSwStatus);
  }, []);

  if (isOnline && !swStatus.needRefresh) {
    return null;
  }

  return (
    <div className="fixed bottom-16 left-2.5 sm:bottom-18 sm:left-4 z-[90] flex flex-col gap-2 pointer-events-auto">
      {!isOnline && (
        <div
          id="offline-mode-indicator"
          className="flex items-center gap-2 rounded-lg bg-amber-500 text-zinc-950 px-3 py-1.5 text-[11px] font-mono font-bold shadow-xl border border-amber-300"
        >
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span>Offline Mode — Playing from device cache</span>
        </div>
      )}

      {swStatus.needRefresh && isOnline && (
        <button
          id="pwa-update-btn"
          type="button"
          onClick={() => applySwUpdate()}
          className="flex items-center gap-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-zinc-950 px-3 py-1.5 text-[11px] font-mono font-bold shadow-xl border border-cyan-200 cursor-pointer transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5 shrink-0" />
          <span>App Patch Ready — Tap to apply</span>
        </button>
      )}
    </div>
  );
};
