import React, { useState } from 'react';
import { Download, Share, PlusSquare, X } from 'lucide-react';
import { usePWAInstall } from './usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'full';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Hide when already running as an installed standalone web app
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  if (!isInstallable && !isIOS) {
    return null;
  }

  const baseButtonClasses =
    variant === 'full'
      ? 'w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-mono text-xs font-bold uppercase tracking-wider shadow-lg transition-all cursor-pointer active:scale-[0.98]'
      : 'flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/90 hover:bg-amber-400 text-zinc-950 font-mono text-[10px] sm:text-[11px] font-bold uppercase tracking-wider shadow-md border border-amber-300/70 transition-all cursor-pointer active:scale-95 shrink-0';

  return (
    <>
      <button
        id={`pwa-install-btn-${variant}`}
        type="button"
        onClick={handleClick}
        title="Install Base Warfare as an offline-ready web app"
        className={`${baseButtonClasses} ${className}`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{isIOS ? 'Install on iOS' : 'Install App'}</span>
      </button>

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-[200] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-zinc-900 border border-zinc-700 p-5 shadow-2xl font-mono text-zinc-200 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
              <h3 className="text-sm font-bold uppercase tracking-wider text-amber-400">
                Install on iPhone / iPad
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label="Close install instructions"
                className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ol className="space-y-3 text-xs text-zinc-300 leading-relaxed">
              <li className="flex items-start gap-2.5">
                <Share className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                <span>
                  Tap the <strong className="text-white">Share</strong> button in your Safari toolbar.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <PlusSquare className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  Scroll down and select <strong className="text-white">Add to Home Screen</strong>.
                </span>
              </li>
            </ol>

            <p className="text-[11px] text-zinc-400 bg-zinc-950 border border-zinc-800 rounded-lg p-2.5">
              Once added, the game launches full-screen and loads its cached files and saved progress offline.
            </p>

            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 py-2 text-xs font-bold uppercase text-zinc-100 cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
