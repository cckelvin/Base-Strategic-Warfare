import React, { useEffect, useState, useCallback } from 'react';
import {
  HardDriveDownload,
  Trash2,
  ShieldCheck,
  Wifi,
  WifiOff,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import {
  clearMapTileCache,
  getOfflineCacheStats,
  OfflineCacheStats,
} from './offlineCache';
import {
  checkForResourceUpdates,
  clearInstalledLedgerForMaps,
  downloadResourceDeltas,
  DownloadProgress,
  formatMB,
  getInstalledGameVersion,
} from './resourceUpdater';
import { useOnlineStatus } from './useOnlineStatus';
import { PWAInstallButton } from './PWAInstallButton';

export const OfflineManagerPanel: React.FC = () => {
  const isOnline = useOnlineStatus();
  const [stats, setStats] = useState<OfflineCacheStats | null>(null);
  const [installedVersion, setInstalledVersion] = useState<string | null>(() =>
    getInstalledGameVersion()
  );
  const [isWorking, setIsWorking] = useState(false);
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const refreshStats = useCallback(async () => {
    const next = await getOfflineCacheStats();
    setStats(next);
    setInstalledVersion(getInstalledGameVersion());
  }, []);

  useEffect(() => {
    refreshStats();
  }, [refreshStats]);

  const handleCheckAndUpdate = async () => {
    if (!isOnline || isWorking) return;
    setIsWorking(true);
    setStatusMessage(null);
    setProgress(null);

    try {
      const result = await checkForResourceUpdates(false);
      if (result.mode === 'up-to-date') {
        setStatusMessage(`All game resources are up to date (v${result.latestVersion || '1.0.0'}).`);
      } else if (result.mode === 'offline') {
        setStatusMessage('Cannot check for updates while offline.');
      } else if (result.manifest && result.pendingDeltas.length > 0) {
        const deltaMb = formatMB(result.totalDeltaBytes);
        await downloadResourceDeltas(
          result.pendingDeltas,
          result.manifest.gameVersion,
          (p) => setProgress(p)
        );
        await refreshStats();
        setStatusMessage(
          `Downloaded ${result.pendingDeltas.length} updated pack${
            result.pendingDeltas.length > 1 ? 's' : ''
          } (${deltaMb}) — v${result.manifest.gameVersion}.`
        );
      }
    } catch {
      setStatusMessage('Could not check or download updates right now. Try again when online.');
    } finally {
      setIsWorking(false);
      setProgress(null);
    }
  };

  const handleFlushTiles = async () => {
    if (isWorking) return;
    await clearMapTileCache();
    clearInstalledLedgerForMaps();
    await refreshStats();
    setStatusMessage('Cached map tiles cleared. Your saved game progress and units were kept.');
  };

  const formatLastCached = (iso: string | null) => {
    if (!iso) return 'Not yet synced';
    try {
      return new Date(iso).toLocaleString();
    } catch {
      return 'Recently';
    }
  };

  return (
    <div className="p-4 sm:p-5 rounded-2xl bg-zinc-900/90 border border-zinc-800 space-y-4 font-mono">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-zinc-800">
        <div>
          <h3 className="text-sm font-bold text-zinc-100 uppercase tracking-wide flex items-center gap-2">
            <HardDriveDownload className="w-4 h-4 text-cyan-400" />
            <span>Web App &amp; Delta Resource Cache</span>
          </h3>
          <p className="text-[11px] text-zinc-400 mt-0.5">
            Download game assets &amp; maps once. Future updates (like new jets) only download the changed MBs.
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase border shrink-0 self-start sm:self-center ${
            isOnline
              ? 'bg-emerald-950/60 text-emerald-300 border-emerald-500/50'
              : 'bg-amber-950/60 text-amber-300 border-amber-500/50'
          }`}
        >
          {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
          <span>{isOnline ? 'Online' : 'Offline Mode'}</span>
        </span>
      </div>

      {/* Live device storage stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800">
          <span className="text-[10px] text-zinc-500 uppercase block">Map Tiles</span>
          <span className="text-sm font-bold text-cyan-300 tabular-nums">
            {stats ? stats.satelliteTiles + stats.referenceTiles : '—'}
          </span>
          <span className="text-[10px] text-zinc-500 block">
            {stats && stats.cachedMaxZoom > 0 ? `World z0–z${stats.cachedMaxZoom}` : 'Not cached'}
          </span>
        </div>

        <div className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800">
          <span className="text-[10px] text-zinc-500 uppercase block">App &amp; Assets</span>
          <span className="text-sm font-bold text-emerald-300 tabular-nums">
            {stats ? stats.appAssets + stats.flags + stats.unitImages : '—'}
          </span>
          <span className="text-[10px] text-zinc-500 block">
            {stats ? `${stats.flags} flags cached` : 'Checking...'}
          </span>
        </div>

        <div className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800">
          <span className="text-[10px] text-zinc-500 uppercase block">Pack Version</span>
          <span className="text-sm font-bold text-amber-300 tabular-nums">
            {installedVersion ? `v${installedVersion}` : 'Pending'}
          </span>
          <span className="text-[10px] text-zinc-500 block">Delta updates on</span>
        </div>

        <div className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800">
          <span className="text-[10px] text-zinc-500 uppercase block">Device Storage</span>
          <span className="text-sm font-bold text-zinc-100 tabular-nums">
            {stats ? `${stats.storageUsedMb} MB` : '—'}
          </span>
          <span className="text-[10px] text-zinc-500 flex items-center gap-1">
            {stats?.isPersisted ? (
              <>
                <ShieldCheck className="w-3 h-3 text-emerald-400" />
                <span className="text-emerald-400">Locked</span>
              </>
            ) : (
              <span>Standard</span>
            )}
          </span>
        </div>
      </div>

      {/* Sync timestamp & SW status */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400 bg-zinc-950/70 border border-zinc-800/80 rounded-lg px-3 py-2">
        <span className="flex items-center gap-1.5">
          <CheckCircle2
            className={`w-3.5 h-3.5 ${
              stats?.hasServiceWorker ? 'text-emerald-400' : 'text-zinc-500'
            }`}
          />
          <span>
            Offline Engine:{' '}
            <strong className={stats?.hasServiceWorker ? 'text-emerald-300' : 'text-zinc-300'}>
              {stats?.hasServiceWorker ? 'Active' : 'Initializing'}
            </strong>
          </span>
        </span>
        <span>Last sync: {formatLastCached(stats?.lastCachedAt || null)}</span>
      </div>

      {/* Progress bar during delta download */}
      {isWorking && progress && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-cyan-300">
            <span className="truncate pr-2">{progress.currentPackName}</span>
            <span className="tabular-nums font-bold shrink-0">
              {progress.percent}% ({formatMB(progress.downloadedBytes)} / {formatMB(progress.totalBytes)})
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-cyan-400 transition-all duration-150"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
        </div>
      )}

      {statusMessage && (
        <div className="text-[11px] text-emerald-300 bg-emerald-950/40 border border-emerald-500/40 rounded-lg px-3 py-2">
          {statusMessage}
        </div>
      )}

      {/* Action buttons */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          id="cache-entire-game-btn"
          type="button"
          disabled={!isOnline || isWorking}
          onClick={handleCheckAndUpdate}
          className="flex-1 min-w-[200px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer disabled:cursor-not-allowed"
        >
          {isWorking ? (
            <RefreshCw className="w-4 h-4 animate-spin" />
          ) : (
            <HardDriveDownload className="w-4 h-4" />
          )}
          <span>{isWorking ? 'Updating...' : 'Check & Download Updates'}</span>
        </button>

        <button
          id="flush-tile-cache-btn"
          type="button"
          disabled={isWorking}
          onClick={handleFlushTiles}
          className="flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-zinc-200 border border-zinc-700 text-xs font-bold uppercase cursor-pointer transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>Clear Map Cache</span>
        </button>
      </div>

      <PWAInstallButton variant="full" />
    </div>
  );
};
