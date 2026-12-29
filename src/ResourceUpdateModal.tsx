import React, { useState } from 'react';
import {
  Download,
  RefreshCw,
  CheckCircle2,
  X,
  HardDriveDownload,
  Map,
  Shield,
  PackagePlus,
} from 'lucide-react';
import {
  DownloadProgress,
  downloadResourceDeltas,
  formatMB,
  UpdateCheckResult,
} from './resourceUpdater';
import { applySwUpdate } from './offlineCache';

interface ResourceUpdateModalProps {
  checkResult: UpdateCheckResult;
  onDismiss: () => void;
  onComplete: () => void;
}

export const ResourceUpdateModal: React.FC<ResourceUpdateModalProps> = ({
  checkResult,
  onDismiss,
  onComplete,
}) => {
  const [isDownloading, setIsDownloading] = useState(false);
  const [isDone, setIsDone] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [progress, setProgress] = useState<DownloadProgress | null>(null);

  const isFirstInstall = checkResult.mode === 'first-install';
  const totalBytes = checkResult.totalDeltaBytes;
  const totalMbLabel = formatMB(totalBytes);

  const handleStartDownload = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    setErrorMsg(null);

    try {
      if (checkResult.pendingDeltas.length > 0 && checkResult.manifest) {
        await downloadResourceDeltas(
          checkResult.pendingDeltas,
          checkResult.manifest.gameVersion,
          (p) => setProgress(p)
        );
      }

      if (checkResult.hasCodeUpdate) {
        await applySwUpdate();
        return;
      }

      setIsDone(true);
      setTimeout(() => {
        onComplete();
      }, 900);
    } catch {
      setErrorMsg('Download interrupted. Check your connection and try again.');
    } finally {
      setIsDownloading(false);
    }
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'maps':
        return <Map className="w-3.5 h-3.5 text-cyan-400 shrink-0" />;
      case 'units':
        return <PackagePlus className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
      default:
        return <Shield className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
    }
  };

  return (
    <div
      id="resource-update-modal-backdrop"
      className="fixed inset-0 z-[180] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm select-none"
    >
      <div
        id="resource-update-modal"
        className="w-full max-w-md rounded-2xl bg-zinc-950 border border-zinc-700/90 shadow-2xl overflow-hidden font-mono text-zinc-100"
      >
        {/* Header */}
        <div
          className={`px-5 py-4 border-b border-zinc-800 flex items-start justify-between gap-3 ${
            isFirstInstall
              ? 'bg-gradient-to-r from-cyan-950/70 to-zinc-950'
              : 'bg-gradient-to-r from-amber-950/70 to-zinc-950'
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`p-2 rounded-xl border shrink-0 ${
                isFirstInstall
                  ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
                  : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
              }`}
            >
              {isDone ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
              ) : (
                <HardDriveDownload className="w-5 h-5" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                {isDone
                  ? 'Resources Saved Offline'
                  : isFirstInstall
                  ? 'Download Game Resources'
                  : 'Update Available'}
              </h2>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                {isFirstInstall
                  ? 'Save maps, flags, units, and assets to your device for smooth offline play.'
                  : `Version ${checkResult.latestVersion || 'latest'} — Only new & updated files will download.`}
              </p>
            </div>
          </div>

          {!isDownloading && !isDone && (
            <button
              type="button"
              onClick={onDismiss}
              aria-label="Close"
              className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Update size badge */}
          <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800">
            <span className="text-[11px] text-zinc-400 uppercase">
              {isFirstInstall ? 'Total Download Size' : 'Update Size (Delta Only)'}
            </span>
            <span
              id="update-size-mb"
              className={`text-sm font-bold tabular-nums ${
                isFirstInstall ? 'text-cyan-300' : 'text-amber-300'
              }`}
            >
              {totalBytes > 0 ? totalMbLabel : checkResult.hasCodeUpdate ? 'App Patch' : '0.00 MB'}
            </span>
          </div>

          {/* Pending packs list */}
          {checkResult.pendingDeltas.length > 0 && (
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {checkResult.pendingDeltas.map((delta) => (
                <div
                  key={delta.pack.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-zinc-900/70 border border-zinc-800/90 text-[11px]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {getCategoryIcon(delta.pack.category)}
                    <div className="min-w-0">
                      <span className="text-zinc-100 font-semibold block truncate">
                        {delta.pack.name}
                      </span>
                      <span className="text-[10px] text-zinc-500 block truncate">
                        {delta.reason === 'new'
                          ? 'New resource pack'
                          : delta.changedItemIds.length > 0
                          ? `${delta.changedItemIds.length} new/updated item${
                              delta.changedItemIds.length > 1 ? 's' : ''
                            }`
                          : `Updated to v${delta.pack.version}`}
                      </span>
                    </div>
                  </div>
                  <span className="text-zinc-300 font-bold tabular-nums shrink-0">
                    {formatMB(delta.deltaBytes)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {checkResult.hasCodeUpdate && (
            <div className="px-3 py-2 rounded-lg bg-cyan-950/40 border border-cyan-500/40 text-[11px] text-cyan-200">
              Includes latest gameplay and performance patch.
            </div>
          )}

          {/* Download progress */}
          {isDownloading && progress && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-zinc-300 truncate pr-2">{progress.currentPackName}</span>
                <span className="text-cyan-300 font-bold tabular-nums shrink-0">
                  {progress.percent}%
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-zinc-800 overflow-hidden">
                <div
                  className={`h-full transition-all duration-150 ${
                    isFirstInstall ? 'bg-cyan-400' : 'bg-amber-400'
                  }`}
                  style={{ width: `${progress.percent}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] text-zinc-400 tabular-nums">
                <span>
                  {formatMB(progress.downloadedBytes)} / {formatMB(progress.totalBytes)}
                </span>
                <span>
                  {progress.completedFiles}/{progress.totalFiles} files
                  {progress.speedBytesPerSec > 0
                    ? ` • ${(progress.speedBytesPerSec / (1024 * 1024)).toFixed(2)} MB/s`
                    : ''}
                </span>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="px-3 py-2 rounded-lg bg-red-950/50 border border-red-500/50 text-[11px] text-red-300">
              {errorMsg}
            </div>
          )}

          {/* Actions */}
          {!isDone && (
            <div className="flex items-center gap-2 pt-1">
              <button
                id="start-resource-download-btn"
                type="button"
                disabled={isDownloading}
                onClick={handleStartDownload}
                className={`flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-70 disabled:cursor-wait ${
                  isFirstInstall
                    ? 'bg-cyan-500 hover:bg-cyan-400 text-zinc-950'
                    : 'bg-amber-500 hover:bg-amber-400 text-zinc-950'
                }`}
              >
                {isDownloading ? (
                  <RefreshCw className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                <span>
                  {isDownloading
                    ? 'Downloading...'
                    : isFirstInstall
                    ? `Download (${totalMbLabel})`
                    : totalBytes > 0
                    ? `Update (${totalMbLabel})`
                    : 'Apply Update'}
                </span>
              </button>

              {!isDownloading && (
                <button
                  type="button"
                  onClick={onDismiss}
                  className="px-3.5 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-300 text-xs font-bold uppercase cursor-pointer"
                >
                  Later
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
