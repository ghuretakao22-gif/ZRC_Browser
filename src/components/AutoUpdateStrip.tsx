import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  CheckCircle2,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AutoSyncStatus,
  BrowserCoreProgress,
  UpdaterState,
} from '../../electron/shared/types';

interface AutoUpdateStripProps {
  autoSyncStatus: AutoSyncStatus | null;
  browserCoreProgress: BrowserCoreProgress | null;
  updaterState: UpdaterState | null;
  manualCheckSeq?: number;
  onInstallNow: () => void;
  onRetryCheck: () => void;
}

interface IntelCompletionToast {
  text: string;
}

export function AutoUpdateStrip({
  autoSyncStatus,
  browserCoreProgress,
  updaterState,
  manualCheckSeq = 0,
  onInstallNow,
  onRetryCheck,
}: AutoUpdateStripProps) {
  const [dismissedReadyVer, setDismissedReadyVer] = useState<string | null>(null);
  const [dismissedErrorKey, setDismissedErrorKey] = useState<string | null>(null);
  const [completionBanner, setCompletionBanner] = useState<IntelCompletionToast | null>(null);

  const prevBuildRef = useRef<string | null>(null);
  const prevSyncStageRef = useRef<string | null>(null);
  const lastShownSeqRef = useRef<number>(0);
  const completionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (completionTimerRef.current) clearTimeout(completionTimerRef.current);
    };
  }, []);

  // Show a 5-second visible completion banner when daily-intel advances or a manual check completes cleanly
  useEffect(() => {
    if (!autoSyncStatus) return;
    const prevStage = prevSyncStageRef.current;
    const prevBuild = prevBuildRef.current;
    prevSyncStageRef.current = autoSyncStatus.stage;

    if (autoSyncStatus.dailyBuildId) {
      const upgraded =
        Boolean(autoSyncStatus.updatedFromBuildId) ||
        Boolean(prevBuild && prevBuild !== autoSyncStatus.dailyBuildId);
      const finishedManualSync =
        manualCheckSeq > lastShownSeqRef.current &&
        prevStage === 'syncing_intel' &&
        autoSyncStatus.stage === 'up_to_date';

      if (upgraded && autoSyncStatus.stage === 'up_to_date') {
        const tplSuffix = autoSyncStatus.templateCount ? ` · ${autoSyncStatus.templateCount} templates` : '';
        setCompletionBanner({
          text: `Daily Fingerprint Updated → ${autoSyncStatus.dailyBuildId}${tplSuffix}`,
        });
        lastShownSeqRef.current = manualCheckSeq;
        if (completionTimerRef.current) clearTimeout(completionTimerRef.current);
        completionTimerRef.current = setTimeout(() => setCompletionBanner(null), 5000);
      } else if (finishedManualSync) {
        const tplSuffix = autoSyncStatus.templateCount ? ` · ${autoSyncStatus.templateCount} templates` : '';
        const appVer = updaterState?.currentVersion ? ` · ZRC Browser v${updaterState.currentVersion}` : '';
        setCompletionBanner({
          text: `Daily Fingerprint Verified → ${autoSyncStatus.dailyBuildId}${tplSuffix}${appVer}`,
        });
        lastShownSeqRef.current = manualCheckSeq;
        if (completionTimerRef.current) clearTimeout(completionTimerRef.current);
        completionTimerRef.current = setTimeout(() => setCompletionBanner(null), 5000);
      }

      prevBuildRef.current = autoSyncStatus.dailyBuildId;
    }
  }, [autoSyncStatus, manualCheckSeq, updaterState?.currentVersion]);

  const readyVer = updaterState?.availableVersion ?? updaterState?.version ?? '';
  const isAppReady = updaterState?.stage === 'downloaded' && dismissedReadyVer !== readyVer;
  const isAppDownloading = updaterState?.stage === 'downloading';
  const isCoreActive =
    autoSyncStatus?.stage === 'updating_core' ||
    browserCoreProgress?.stage === 'downloading' ||
    browserCoreProgress?.stage === 'extracting';
  const isCorePendingSwap = autoSyncStatus?.stage === 'core_pending_swap';
  const isCheckingOrSyncing =
    autoSyncStatus?.stage === 'syncing_intel' || updaterState?.stage === 'checking';

  const appHasError = updaterState?.stage === 'error';
  const intelHasError = autoSyncStatus?.stage === 'error' || autoSyncStatus?.stage === 'offline';
  const errorText = appHasError
    ? updaterState?.message || 'App update check failed'
    : intelHasError
      ? autoSyncStatus?.message || autoSyncStatus?.offlineReason || 'Daily intelligence feed unreachable'
      : null;
  const errorKey = errorText
    ? `${errorText}|${updaterState?.lastCheckedAt ?? ''}|${autoSyncStatus?.lastSyncedAt ?? ''}`
    : null;
  const showError = Boolean(errorText && errorKey !== dismissedErrorKey);

  // 1. App Update Downloaded & Ready (persistent green/gold banner with Restart & Install Now + Install on exit)
  if (isAppReady) {
    return (
      <div className="px-4 py-2 border-b border-emerald-300/80 dark:border-emerald-500/35 bg-gradient-to-r from-emerald-50 via-[#F4FBF7] to-emerald-50 dark:from-[#13251D] dark:via-[#162B22] dark:to-[#13251D] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <ArrowDownToLine className="w-3.5 h-3.5 text-[#15803D] dark:text-[#4ADE80] shrink-0" />
          <span className="font-semibold text-[#0F172A] dark:text-[#F5F6F8] truncate">
            {updaterState?.message || `ZRC Browser v${readyVer} ready to install`}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onInstallNow}
            className="px-3 py-1 rounded-md bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold shadow-xs transition-colors"
          >
            Restart &amp; Install Now
          </button>
          <button
            type="button"
            onClick={() => setDismissedReadyVer(readyVer)}
            className="px-2 py-1 rounded-md text-[11px] font-medium text-[#475569] hover:text-[#0F172A] dark:text-[#9CA3AF] dark:hover:text-white transition-colors"
            title="Update will still install automatically when you close ZRC Browser"
          >
            Install on exit
          </button>
        </div>
      </div>
    );
  }

  // 2. Live App Update Download Progress (GoLogin-style exact MB / % / MB/s bar)
  if (isAppDownloading && updaterState) {
    const pct = Math.max(0, Math.min(100, Math.round(updaterState.percent ?? updaterState.progressPercent ?? 0)));
    const transferredMb =
      updaterState.transferredBytes !== undefined && updaterState.transferredBytes > 0
        ? (updaterState.transferredBytes / (1024 * 1024)).toFixed(1)
        : updaterState.downloadedMb.toFixed(1);
    const totalMb =
      updaterState.totalBytes !== undefined && updaterState.totalBytes > 0
        ? (updaterState.totalBytes / (1024 * 1024)).toFixed(1)
        : updaterState.totalMb.toFixed(1);
    const speedMb =
      updaterState.bytesPerSecond && updaterState.bytesPerSecond > 0
        ? ` · ${(updaterState.bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s`
        : '';
    const targetVer = updaterState.availableVersion || updaterState.version || '';
    const detailLine =
      Number(totalMb) > 0
        ? `Updating ZRC Browser${targetVer ? ` v${targetVer}` : ''} — ${transferredMb} MB / ${totalMb} MB (${pct}%)${speedMb}`
        : updaterState.message || `Updating ZRC Browser${targetVer ? ` v${targetVer}` : ''}...`;

    return (
      <div className="px-4 py-2 border-b border-[#E9D8A6] dark:border-[#D4AF37]/30 bg-gradient-to-r from-[#FBF7EC] via-[#FFFDF7] to-[#FBF7EC] dark:from-[#221F18] dark:via-[#262219] dark:to-[#221F18] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <RefreshCw className="w-3.5 h-3.5 text-[#B4821E] dark:text-[#E5C158] animate-spin shrink-0" />
          <span className="font-semibold text-[#0F172A] dark:text-[#F5F6F8] truncate tabular-nums">
            {detailLine}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-44 h-1.5 rounded-full bg-[#E6E8EE] dark:bg-white/10 overflow-hidden">
            <div
              className="h-full bg-[#C5932C] transition-all duration-200"
              style={{ width: `${Math.max(4, pct)}%` }}
            />
          </div>
          <span className="font-mono text-[11px] font-semibold text-[#92620A] dark:text-[#F6DF92] tabular-nums w-9 text-right">
            {pct}%
          </span>
        </div>
      </div>
    );
  }

  // 3. Browser Core Active Download/Extraction or Pending Swap
  if (isCoreActive || isCorePendingSwap) {
    const coreMessage = isCoreActive
      ? browserCoreProgress?.message || autoSyncStatus?.message || 'Auto-updating Browser Core...'
      : autoSyncStatus?.message || 'New Browser Core staged — activates on next clean launch';
    const pct = Math.max(
      0,
      Math.min(100, Math.round(browserCoreProgress?.percent ?? autoSyncStatus?.percent ?? 20))
    );
    return (
      <div className="px-4 py-2 border-b border-[#E9D8A6] dark:border-[#D4AF37]/30 bg-gradient-to-r from-[#FBF7EC] via-[#FFFDF7] to-[#FBF7EC] dark:from-[#221F18] dark:via-[#262219] dark:to-[#221F18] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          {isCorePendingSwap ? (
            <Sparkles className="w-3.5 h-3.5 text-[#B4821E] dark:text-[#E5C158] shrink-0" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5 text-[#B4821E] dark:text-[#E5C158] animate-spin shrink-0" />
          )}
          <span className="font-semibold text-[#0F172A] dark:text-[#F5F6F8] truncate">
            {coreMessage}
          </span>
        </div>
        {!isCorePendingSwap && (
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-44 h-1.5 rounded-full bg-[#E6E8EE] dark:bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#C5932C] transition-all duration-200"
                style={{ width: `${Math.max(8, pct)}%` }}
              />
            </div>
            <span className="font-mono text-[11px] font-semibold text-[#92620A] dark:text-[#F6DF92] tabular-nums w-9 text-right">
              {pct}%
            </span>
          </div>
        )}
      </div>
    );
  }

  // 4. Actively Checking App Updates or Syncing Daily Fingerprint Intel
  if (isCheckingOrSyncing) {
    const syncMsg =
      autoSyncStatus?.stage === 'syncing_intel'
        ? autoSyncStatus.message || 'Updating Daily Fingerprint Engine...'
        : updaterState?.message || 'Checking for ZRC Browser updates...';
    return (
      <div className="px-4 py-1.5 border-b border-[#E9D8A6] dark:border-[#D4AF37]/30 bg-gradient-to-r from-[#FBF7EC] via-[#FFFDF7] to-[#FBF7EC] dark:from-[#221F18] dark:via-[#262219] dark:to-[#221F18] flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <RefreshCw className="w-3.5 h-3.5 text-[#B4821E] dark:text-[#E5C158] animate-spin shrink-0" />
          <span className="font-medium text-[#0F172A] dark:text-[#F5F6F8] truncate">{syncMsg}</span>
        </div>
        <span className="text-[11px] font-medium text-[#92620A] dark:text-[#F6DF92] shrink-0">
          Syncing...
        </span>
      </div>
    );
  }

  // 5. 5-Second Visible Completion Banner when Daily Fingerprint Intel Updates / Verifies
  if (completionBanner) {
    return (
      <div className="px-4 py-1.5 border-b border-emerald-300/75 dark:border-emerald-500/30 bg-emerald-50/90 dark:bg-[#13251D] flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <CheckCircle2 className="w-3.5 h-3.5 text-[#15803D] dark:text-[#4ADE80] shrink-0" />
          <span className="font-semibold text-[#14532D] dark:text-emerald-200 truncate">
            {completionBanner.text}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setCompletionBanner(null)}
          aria-label="Dismiss update confirmation"
          className="p-0.5 rounded text-[#15803D] dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  // 6. Dismissible Amber Error / Offline Banner with Retry (never silently swallowed)
  if (showError && errorText) {
    return (
      <div className="px-4 py-1.5 border-b border-amber-300/80 dark:border-amber-500/35 bg-amber-50 dark:bg-[#261E12] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" />
          <span className="font-medium text-amber-950 dark:text-amber-200 truncate">
            {errorText}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setDismissedErrorKey(null);
              onRetryCheck();
            }}
            className="px-2.5 py-0.5 rounded-md border border-amber-400/70 bg-white dark:bg-amber-500/15 hover:bg-amber-100 dark:hover:bg-amber-500/25 text-amber-900 dark:text-amber-200 text-[11px] font-semibold transition-colors"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={() => setDismissedErrorKey(errorKey)}
            aria-label="Dismiss error banner"
            className="p-0.5 rounded text-amber-800 dark:text-amber-300 hover:bg-amber-200/60 dark:hover:bg-amber-500/20"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return null;
}
