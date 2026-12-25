import { useState } from 'react';
import { AlertTriangle, ExternalLink, Grid, Link2, Play, RotateCw, Square, XCircle } from 'lucide-react';
import { BatchProgressEvent, ProfileView, SyncState } from '../../electron/shared/types';

interface BulkLauncherPageProps {
  profiles: ProfileView[];
  batchProgress: BatchProgressEvent | null;
  syncState: SyncState | null;
  onLaunchBatch: (ids: string[], overrideUrls?: string[]) => Promise<void>;
  onStopAll: () => Promise<void>;
  onRestartBatch: (ids: string[]) => Promise<void>;
  onTileWindows: (ids?: string[]) => Promise<void>;
  onOpenUrls: (ids: string[], urls: string[]) => Promise<void>;
  onStartSync: (ids: string[]) => Promise<void>;
  onStopSync: () => Promise<void>;
  onCancelBatch: () => Promise<void>;
  onResumeBatch: () => Promise<void>;
}

export function BulkLauncherPage({
  profiles,
  batchProgress,
  syncState,
  onLaunchBatch,
  onStopAll,
  onRestartBatch,
  onTileWindows,
  onOpenUrls,
  onStartSync,
  onStopSync,
  onCancelBatch,
  onResumeBatch,
}: BulkLauncherPageProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [urlsText, setUrlsText] = useState('https://iphey.com/');

  const targetIds = selectedIds.size > 0 ? Array.from(selectedIds) : profiles.map((p) => p.id);
  const runningIds = profiles.filter((p) => p.runtime.status === 'running').map((p) => p.id);
  const isBatchRunning =
    batchProgress?.status === 'running' || batchProgress?.status === 'paused_low_ram';

  const parsedUrls = urlsText
    .split(/\r?\n/)
    .map((u) => u.trim())
    .filter(Boolean);

  const toggle = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.22)] bg-white dark:bg-[#161920]/82 dark:backdrop-blur-xl luxury-surface p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Bulk Launcher & URL Controller</h2>
            <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
              Sequential ready-paced queue with Smart RAM Guard and optional window tiling
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={profiles.length === 0 || isBatchRunning}
              onClick={() => void onLaunchBatch(profiles.map((p) => p.id), parsedUrls.length ? parsedUrls : undefined)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#15803D] hover:bg-[#166534] disabled:opacity-40 text-white text-xs font-semibold"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Launch All ({profiles.length})
            </button>
            <button
              type="button"
              disabled={selectedIds.size === 0 || isBatchRunning}
              onClick={() =>
                void onLaunchBatch(Array.from(selectedIds), parsedUrls.length ? parsedUrls : undefined)
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#111318] hover:bg-[#1E232D] text-[#F6DF92] border border-[#D4AF37]/45 dark:bg-[#C5932C] dark:hover:bg-[#B08020] dark:text-[#0E1014] disabled:opacity-45 text-xs font-semibold"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Launch Selected ({selectedIds.size})
            </button>
            <button
              type="button"
              disabled={targetIds.length === 0 || isBatchRunning}
              onClick={() => void onRestartBatch(targetIds)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] hover:bg-[#F7F8FA] dark:hover:bg-white/8 disabled:opacity-40 text-xs font-medium"
            >
              <RotateCw className="w-3.5 h-3.5" />
              Restart {selectedIds.size > 0 ? 'Selected' : 'All'}
            </button>
            <button
              type="button"
              disabled={runningIds.length === 0}
              onClick={() => void onTileWindows(selectedIds.size > 0 ? Array.from(selectedIds) : undefined)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] hover:bg-[#F7F8FA] dark:hover:bg-white/8 disabled:opacity-40 text-xs font-medium"
            >
              <Grid className="w-3.5 h-3.5" />
              Tile Windows in Grid
            </button>
            <button
              type="button"
              disabled={!syncState?.active && runningIds.length < 2}
              onClick={() => {
                if (syncState?.active) {
                  void onStopSync();
                } else {
                  const chosenRunning = selectedIds.size >= 2
                    ? runningIds.filter((id) => selectedIds.has(id))
                    : runningIds;
                  void onStartSync(chosenRunning.length >= 2 ? chosenRunning : runningIds);
                }
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold disabled:opacity-40 ${
                syncState?.active
                  ? 'bg-amber-600 hover:bg-amber-700 text-white'
                  : 'bg-[#0F172A] hover:bg-[#1E293B] text-[#F6DF92] border border-[#D4AF37]/45 dark:bg-[#C5932C] dark:text-[#0E1014]'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" />
              {syncState?.active ? 'Stop Synchronizer' : `Start Synchronizer (${runningIds.length})`}
            </button>
            <button
              type="button"
              disabled={runningIds.length === 0}
              onClick={() => void onStopAll()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-40 text-white text-xs font-semibold"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              Close All ({runningIds.length})
            </button>
          </div>
        </div>

        {batchProgress && batchProgress.status === 'paused_low_ram' && (
          <div className="p-3 rounded-md border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-medium">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{batchProgress.message}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void onResumeBatch()}
                className="px-3 py-1 rounded-md bg-amber-600 hover:bg-amber-500 text-white font-semibold"
              >
                Continue Anyway
              </button>
              <button
                type="button"
                onClick={() => void onCancelBatch()}
                className="px-3 py-1 rounded-md border border-amber-400/50 text-amber-800 dark:text-amber-300"
              >
                Stop Remaining
              </button>
            </div>
          </div>
        )}

        {batchProgress && batchProgress.status !== 'paused_low_ram' && (
          <div className="p-3 rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014]">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-medium text-[#9A6E14] dark:text-[#E5C158]">{batchProgress.message}</span>
              <div className="flex items-center gap-3">
                <span className="font-mono">
                  {batchProgress.completed}/{batchProgress.total} ({batchProgress.failed} failed)
                </span>
                {batchProgress.status === 'running' && (
                  <button
                    type="button"
                    onClick={() => void onCancelBatch()}
                    className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 hover:underline"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Cancel
                  </button>
                )}
              </div>
            </div>
            <div className="h-1.5 rounded-full bg-[#E4E7EC] dark:bg-white/6 overflow-hidden">
              <div
                className="h-full bg-[#C5932C] transition-all"
                style={{
                  width: `${Math.round((batchProgress.completed / Math.max(1, batchProgress.total)) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)]">
          <label htmlFor="bulk-urls-box" className="block text-xs font-medium mb-1.5">
            Open Same URL or Different URLs (1 URL for all targets, or 1 per line mapped sequentially)
          </label>
          <div className="flex flex-col sm:flex-row gap-2">
            <textarea
              id="bulk-urls-box"
              rows={3}
              value={urlsText}
              onChange={(e) => setUrlsText(e.target.value)}
              className="flex-1 rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-3 py-2 text-xs font-mono"
            />
            <button
              type="button"
              disabled={targetIds.length === 0 || parsedUrls.length === 0}
              onClick={() => void onOpenUrls(targetIds, parsedUrls)}
              className="px-4 py-2 rounded-md bg-[#111318] hover:bg-[#1E232D] text-[#F6DF92] border border-[#D4AF37]/45 dark:bg-[#C5932C] dark:hover:bg-[#B08020] dark:text-[#0E1014] disabled:opacity-45 text-xs font-semibold inline-flex items-center justify-center gap-1.5 self-start sm:self-stretch"
            >
              <ExternalLink className="w-4 h-4" />
              Open URL(s) in {selectedIds.size > 0 ? `${selectedIds.size} Selected` : 'All'}
            </button>
          </div>
        </div>
      </section>

      <section className="rounded-xl border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.22)] bg-white dark:bg-[#161920]/82 dark:backdrop-blur-xl luxury-surface p-4">
        <div className="flex items-center justify-between mb-3">
          <span className="text-xs font-semibold">Profile Queue Selection ({selectedIds.size}/{profiles.length})</span>
          <div className="flex gap-3 text-xs">
            <button
              type="button"
              onClick={() => setSelectedIds(new Set(profiles.map((p) => p.id)))}
              className="text-[#9A6E14] dark:text-[#E5C158] hover:underline font-medium"
            >
              Select All
            </button>
            <button type="button" onClick={() => setSelectedIds(new Set())} className="text-[#6B7280] hover:underline">
              Clear
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {profiles.map((p) => (
            <label
              key={p.id}
              className={`flex items-center justify-between gap-2 p-2.5 rounded-md border text-xs cursor-pointer ${
                selectedIds.has(p.id)
                  ? 'border-[#C5932C] bg-[#FBF7EC] dark:bg-[#C5932C]/15'
                  : 'border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)]'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <input
                  type="checkbox"
                  checked={selectedIds.has(p.id)}
                  onChange={() => toggle(p.id)}
                  className="accent-[#C5932C]"
                />
                <span className="font-medium truncate">{p.name}</span>
              </span>
              <span
                className={`text-[10px] px-1.5 py-0.5 rounded uppercase font-semibold ${
                  p.runtime.status === 'running'
                    ? 'bg-emerald-50 dark:bg-emerald-500/15 text-[#15803D] dark:text-[#4ADE80]'
                    : 'bg-[#F7F8FA] dark:bg-white/6 text-[#6B7280] dark:text-[#9CA3AF]'
                }`}
              >
                {p.runtime.stage ?? p.runtime.status}
              </span>
            </label>
          ))}
        </div>
      </section>
    </div>
  );
}
