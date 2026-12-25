import { ArrowDownToLine, RefreshCw, Sparkles } from 'lucide-react';
import {
  AutoSyncStatus,
  BrowserCoreProgress,
  UpdaterState,
} from '../../electron/shared/types';

interface AutoUpdateStripProps {
  autoSyncStatus: AutoSyncStatus | null;
  browserCoreProgress: BrowserCoreProgress | null;
  updaterState: UpdaterState | null;
  onInstallNow: () => void;
}

export function AutoUpdateStrip({
  autoSyncStatus,
  browserCoreProgress,
  updaterState,
  onInstallNow,
}: AutoUpdateStripProps) {
  const isAppReady = updaterState?.stage === 'downloaded';
  const isAppDownloading = updaterState?.stage === 'downloading';
  const isCoreActive =
    autoSyncStatus?.stage === 'updating_core' ||
    browserCoreProgress?.stage === 'downloading' ||
    browserCoreProgress?.stage === 'extracting';
  const isIntelSyncing = autoSyncStatus?.stage === 'syncing_intel';
  const isCorePendingSwap = autoSyncStatus?.stage === 'core_pending_swap';

  if (!isAppReady && !isAppDownloading && !isCoreActive && !isIntelSyncing && !isCorePendingSwap) {
    return null;
  }

  let message = updaterState?.message ?? 'Updating...';
  let percent = updaterState?.progressPercent ?? 0;

  if (isAppReady) {
    message = updaterState?.message || `ZRC Browser v${updaterState?.availableVersion ?? ''} ready to install`;
    percent = 100;
  } else if (isCoreActive) {
    message =
      browserCoreProgress?.message ||
      autoSyncStatus?.message ||
      'Auto-updating Browser Core...';
    percent = browserCoreProgress?.percent ?? autoSyncStatus?.percent ?? 20;
  } else if (isIntelSyncing) {
    message = autoSyncStatus?.message || 'Updating Fingerprint Engine...';
    percent = autoSyncStatus?.percent ?? 25;
  } else if (isCorePendingSwap) {
    message = autoSyncStatus?.message || 'New Browser Core staged — activates on next clean launch';
    percent = 100;
  }

  return (
    <div className="px-4 py-2 border-b border-[#E9D8A6] dark:border-[#D4AF37]/30 bg-gradient-to-r from-[#FBF7EC] via-[#FFFDF7] to-[#FBF7EC] dark:from-[#221F18] dark:via-[#262219] dark:to-[#221F18] flex flex-wrap items-center justify-between gap-3 text-xs">
      <div className="flex items-center gap-2.5 min-w-0">
        {isAppReady ? (
          <ArrowDownToLine className="w-3.5 h-3.5 text-[#15803D] dark:text-[#4ADE80] shrink-0" />
        ) : isCorePendingSwap ? (
          <Sparkles className="w-3.5 h-3.5 text-[#B4821E] dark:text-[#E5C158] shrink-0" />
        ) : (
          <RefreshCw className="w-3.5 h-3.5 text-[#B4821E] dark:text-[#E5C158] animate-spin shrink-0" />
        )}
        <span className="font-semibold text-[#0F172A] dark:text-[#F5F6F8] truncate">
          {message}
        </span>
      </div>

      {isAppReady ? (
        <button
          type="button"
          onClick={onInstallNow}
          className="px-3 py-1 rounded-md bg-[#0F172A] hover:bg-[#1E293B] text-[#F6DF92] border border-[#D4AF37]/50 dark:bg-[#C5932C] dark:hover:bg-[#B08020] dark:text-[#0E1014] text-xs font-semibold shrink-0"
        >
          Restart &amp; Apply
        </button>
      ) : !isCorePendingSwap ? (
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-44 h-1.5 rounded-full bg-[#E6E8EE] dark:bg-white/10 overflow-hidden">
            <div
              className="h-full bg-[#C5932C] transition-all duration-200"
              style={{ width: `${Math.max(8, Math.min(100, percent))}%` }}
            />
          </div>
          <span className="font-mono text-[11px] font-semibold text-[#92620A] dark:text-[#F6DF92] tabular-nums w-9 text-right">
            {Math.round(percent)}%
          </span>
        </div>
      ) : null}
    </div>
  );
}
