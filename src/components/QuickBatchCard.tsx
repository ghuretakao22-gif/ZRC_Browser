import { useEffect, useState } from 'react';
import { AlertTriangle, Eraser, Play, Rocket, Square, XCircle } from 'lucide-react';
import {
  BatchProgressEvent,
  MAX_QUICK_LAUNCH,
  ParsedProxyInput,
  QuickBatchRequest,
  WebRTCMode,
} from '../../electron/shared/types';

interface QuickBatchCardProps {
  runningCount: number;
  closedQuickSessionsCount: number;
  batchProgress: BatchProgressEvent | null;
  onLaunchBatch: (req: QuickBatchRequest) => Promise<void>;
  onStopAll: () => Promise<void>;
  onCancelBatch: () => Promise<void>;
  onResumeBatch: () => Promise<void>;
  onCleanQuickSessions: () => Promise<void>;
}

export function QuickBatchCard({
  runningCount,
  closedQuickSessionsCount,
  batchProgress,
  onLaunchBatch,
  onStopAll,
  onCancelBatch,
  onResumeBatch,
  onCleanQuickSessions,
}: QuickBatchCardProps) {
  const [proxyText, setProxyText] = useState('');
  const [parsed, setParsed] = useState<ParsedProxyInput[]>([]);
  const [profileCountText, setProfileCountText] = useState('');
  const [countManuallyEdited, setCountManuallyEdited] = useState(false);
  const [targetUrlsText, setTargetUrlsText] = useState('');
  const [namePrefix, setNamePrefix] = useState('Profile');
  const [savePersistent, setSavePersistent] = useState(true);
  const [webrtcMode, setWebrtcMode] = useState<WebRTCMode>('proxy_only');
  const [autoTile, setAutoTile] = useState(false);
  const [testProxiesFirst, setTestProxiesFirst] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [limitNotice, setLimitNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const trimmed = proxyText.trim();
    if (!trimmed) {
      setParsed([]);
      if (!countManuallyEdited) setProfileCountText('');
      return;
    }
    void window.api.parseProxiesPreview(proxyText).then((res) => {
      if (!active) return;
      setParsed(res);
      const validCount = res.filter((p) => p.valid).length;
      if (!countManuallyEdited && validCount > 0) {
        const capped = Math.min(MAX_QUICK_LAUNCH, validCount);
        setProfileCountText(String(capped));
        if (validCount > MAX_QUICK_LAUNCH) {
          setLimitNotice(`Maximum ${MAX_QUICK_LAUNCH} profiles can be launched at once in Quick Launch.`);
        } else {
          setLimitNotice(null);
        }
      }
    });
    return () => {
      active = false;
    };
  }, [proxyText, countManuallyEdited]);

  const validProxies = parsed.filter((p) => p.valid);
  const invalidProxies = parsed.filter((p) => !p.valid);
  const urlLines = targetUrlsText
    .split(/\r?\n/)
    .map((u) => u.trim())
    .filter(Boolean);

  const numericCount = Number(profileCountText);
  const effectiveCount =
    profileCountText.trim() !== '' && Number.isFinite(numericCount)
      ? Math.max(1, Math.min(MAX_QUICK_LAUNCH, Math.floor(numericCount)))
      : Math.max(1, Math.min(MAX_QUICK_LAUNCH, validProxies.length || 1));

  const isBatchRunning =
    batchProgress?.status === 'running' || batchProgress?.status === 'paused_low_ram';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (profileCountText.trim() !== '' && Number(profileCountText) > MAX_QUICK_LAUNCH) {
      setLimitNotice(`Maximum ${MAX_QUICK_LAUNCH} profiles can be launched at once in Quick Launch.`);
      return;
    }
    if (validProxies.length > MAX_QUICK_LAUNCH) {
      setLimitNotice(`Maximum ${MAX_QUICK_LAUNCH} profiles can be launched at once in Quick Launch.`);
    } else {
      setLimitNotice(null);
    }

    setSubmitting(true);
    try {
      await onLaunchBatch({
        proxyText,
        profileCount: effectiveCount,
        targetUrlsText,
        namePrefix: namePrefix.trim() || 'Profile',
        savePersistent,
        webrtcMode,
        autoTile,
        testProxiesFirst,
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="rounded-xl border border-[#E6E8EE] dark:border-[#2E3440] bg-white dark:bg-[#1B1F27] p-4 luxury-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#0F172A] border border-[#D4AF37]/45 flex items-center justify-center text-[#F2D680]">
            <Rocket className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold tracking-tight text-[#0F172A] dark:text-[#F5F6F8]">
              Quick Batch Launcher
            </h2>
            <p className="text-[11px] text-[#64748B] dark:text-[#9CA3AF]">
              Paste up to 10 proxies, optionally set target URL(s), and launch isolated sessions
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {closedQuickSessionsCount > 0 && (
            <button
              type="button"
              onClick={() => void onCleanQuickSessions()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-[#E9D8A6] dark:border-amber-500/40 text-[#92620A] dark:text-amber-300 bg-[#FBF7EC] dark:bg-amber-500/10 hover:bg-amber-100/70 dark:hover:bg-amber-500/20"
            >
              <Eraser className="w-3.5 h-3.5" />
              Clean Quick Sessions ({closedQuickSessionsCount})
            </button>
          )}
          {runningCount > 0 && (
            <button
              type="button"
              onClick={() => void onStopAll()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#B91C1C] hover:bg-[#991B1B] text-white"
            >
              <Square className="w-3 h-3 fill-current" />
              Stop All ({runningCount})
            </button>
          )}
        </div>
      </div>

      {limitNotice && (
        <div className="mb-3 px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 text-[#B45309] dark:text-amber-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{limitNotice}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        <div className="lg:col-span-6 flex flex-col">
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="quick-proxies" className="text-xs font-semibold text-[#334155] dark:text-[#D1D5DB]">
              Proxies (socks5://, http://, host:port:user:pass, user:pass@host:port)
            </label>
            <div className="flex items-center gap-1.5 text-[11px]">
              {validProxies.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-[#15803D] dark:text-[#4ADE80] font-semibold">
                  {validProxies.length} valid
                </span>
              )}
              {invalidProxies.length > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-red-50 dark:bg-red-500/15 text-[#B91C1C] dark:text-red-400 font-semibold">
                  {invalidProxies.length} invalid
                </span>
              )}
            </div>
          </div>
          <textarea
            id="quick-proxies"
            rows={5}
            value={proxyText}
            onChange={(e) => {
              setProxyText(e.target.value);
              if (e.target.value.trim() === '') {
                setCountManuallyEdited(false);
                setLimitNotice(null);
              }
            }}
            placeholder={`socks5://user:pass@host:port\nhttp://user:pass@host:port\nhost:port:user:pass`}
            className="w-full rounded-lg border border-[#E6E8EE] dark:border-white/12 bg-[#F7F8FA] dark:bg-[#14171D] px-3 py-2 text-xs font-mono text-[#0F172A] dark:text-[#F5F6F8] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
          />
        </div>

        <div className="lg:col-span-6 flex flex-col justify-between gap-2.5">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="quick-urls" className="text-xs font-semibold text-[#334155] dark:text-[#D1D5DB]">
                Target URL(s) — 1 URL for all profiles, or 1 per line mapped 1-to-1
              </label>
              <span className="text-[11px] text-[#64748B] dark:text-[#9CA3AF]">
                {urlLines.length === 0 ? 'Optional' : urlLines.length === 1 ? 'Shared URL' : `${urlLines.length} mapped URLs`}
              </span>
            </div>
            <textarea
              id="quick-urls"
              rows={2}
              value={targetUrlsText}
              onChange={(e) => setTargetUrlsText(e.target.value)}
              placeholder="Enter website URL (optional, 1 per line or shared)..."
              className="w-full rounded-lg border border-[#E6E8EE] dark:border-white/12 bg-[#F7F8FA] dark:bg-[#14171D] px-3 py-1.5 text-xs font-mono text-[#0F172A] dark:text-[#F5F6F8] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div>
              <label htmlFor="quick-count" className="block text-[11px] font-semibold text-[#475569] dark:text-[#9CA3AF] mb-1">
                Profile Count (Max 10)
              </label>
              <div className="flex items-center gap-1">
                <input
                  id="quick-count"
                  type="number"
                  min={1}
                  max={MAX_QUICK_LAUNCH}
                  value={profileCountText}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCountManuallyEdited(val.trim() !== '');
                    if (val.trim() === '') {
                      setProfileCountText('');
                      setLimitNotice(null);
                      return;
                    }
                    const n = Number(val);
                    if (Number.isFinite(n) && n > MAX_QUICK_LAUNCH) {
                      setProfileCountText(String(MAX_QUICK_LAUNCH));
                      setLimitNotice(`Maximum ${MAX_QUICK_LAUNCH} profiles can be launched at once in Quick Launch.`);
                    } else {
                      setProfileCountText(val);
                      setLimitNotice(null);
                    }
                  }}
                  placeholder="e.g. 5 (Max 10)"
                  className="w-full rounded-lg border border-[#E6E8EE] dark:border-white/12 bg-[#F7F8FA] dark:bg-[#14171D] px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                />
                {countManuallyEdited && validProxies.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setCountManuallyEdited(false);
                      setProfileCountText(String(Math.min(MAX_QUICK_LAUNCH, validProxies.length)));
                    }}
                    title="Sync count to valid proxies"
                    className="px-2 py-1.5 text-[11px] rounded-lg border border-[#E6E8EE] dark:border-white/12 hover:bg-[#F7F8FA] dark:hover:bg-white/6"
                  >
                    Sync
                  </button>
                )}
              </div>
            </div>

            <div>
              <label htmlFor="quick-prefix" className="block text-[11px] font-semibold text-[#475569] dark:text-[#9CA3AF] mb-1">
                Naming Prefix
              </label>
              <input
                id="quick-prefix"
                type="text"
                value={namePrefix}
                onChange={(e) => setNamePrefix(e.target.value)}
                placeholder="Profile"
                className="w-full rounded-lg border border-[#E6E8EE] dark:border-white/12 bg-[#F7F8FA] dark:bg-[#14171D] px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
              />
            </div>

            <div>
              <label htmlFor="quick-webrtc" className="block text-[11px] font-semibold text-[#475569] dark:text-[#9CA3AF] mb-1">
                WebRTC Mode
              </label>
              <select
                id="quick-webrtc"
                value={webrtcMode}
                onChange={(e) => setWebrtcMode(e.target.value as WebRTCMode)}
                className="w-full rounded-lg border border-[#E6E8EE] dark:border-white/12 bg-[#F7F8FA] dark:bg-[#14171D] px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
              >
                <option value="proxy_only">Proxy-Only (Zero Leak)</option>
                <option value="altered">Altered (Public Only)</option>
                <option value="real">Real</option>
              </select>
            </div>
          </div>
        </div>

        <div className="lg:col-span-12 flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#E6E8EE] dark:border-white/10">
          <div className="flex flex-wrap items-center gap-4 text-xs text-[#334155] dark:text-[#D1D5DB]">
            <div className="inline-flex rounded-lg border border-[#E6E8EE] dark:border-[#2E3440] overflow-hidden">
              <button
                type="button"
                onClick={() => setSavePersistent(true)}
                className={`px-3 py-1.5 font-semibold transition-colors ${
                  savePersistent
                    ? 'bg-[#0F172A] text-[#F6DF92] dark:bg-[#C5932C] dark:text-[#0E1014]'
                    : 'bg-transparent hover:bg-[#F7F8FA] dark:hover:bg-white/6'
                }`}
              >
                Save as Persistent Profiles
              </button>
              <button
                type="button"
                onClick={() => setSavePersistent(false)}
                className={`px-3 py-1.5 font-semibold transition-colors ${
                  !savePersistent
                    ? 'bg-[#0F172A] text-[#F6DF92] dark:bg-[#C5932C] dark:text-[#0E1014]'
                    : 'bg-transparent hover:bg-[#F7F8FA] dark:hover:bg-white/6'
                }`}
              >
                Quick Session
              </button>
            </div>

            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={testProxiesFirst}
                onChange={(e) => setTestProxiesFirst(e.target.checked)}
                className="rounded accent-[#C5932C]"
              />
              <span>Sync proxy timezone & geo</span>
            </label>

            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoTile}
                onChange={(e) => setAutoTile(e.target.checked)}
                className="rounded accent-[#C5932C]"
              />
              <span>Tile windows (grid)</span>
            </label>
          </div>

          <div className="flex items-center gap-2">
            {isBatchRunning && (
              <button
                type="button"
                onClick={() => void onCancelBatch()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-500/40 text-[#B45309] dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-500/10 text-xs font-medium"
              >
                <XCircle className="w-4 h-4" />
                Cancel Queue
              </button>
            )}
            <button
              type="submit"
              disabled={submitting || isBatchRunning}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-[#F6DF92] border border-[#D4AF37]/50 dark:bg-gradient-to-r dark:from-[#E5C158] dark:to-[#C5932C] dark:text-[#0E1014] dark:border-[#F2D680] disabled:opacity-50 text-xs font-bold shadow-sm transition-all"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              {submitting || isBatchRunning
                ? 'Launching...'
                : profileCountText.trim() !== '' || validProxies.length > 0
                  ? `Create & Launch (${effectiveCount})`
                  : 'Create & Launch'}
            </button>
          </div>
        </div>
      </form>

      {batchProgress && batchProgress.status === 'paused_low_ram' && (
        <div className="mt-3 p-3 rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-[#B45309] dark:text-amber-300 font-medium">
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
              className="px-3 py-1 rounded-md border border-amber-400/50 text-[#B45309] dark:text-amber-300"
            >
              Stop Remaining
            </button>
          </div>
        </div>
      )}

      {batchProgress && batchProgress.status === 'running' && (
        <div className="mt-3 pt-2.5 border-t border-[#E6E8EE] dark:border-white/10">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="font-semibold text-[#92620A] dark:text-[#E5C158]">{batchProgress.message}</span>
            <span className="font-mono text-[#64748B] dark:text-[#9CA3AF]">
              {batchProgress.completed}/{batchProgress.total} ({batchProgress.failed} failed)
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-[#E6E8EE] dark:bg-white/10 overflow-hidden">
            <div
              className="h-full bg-[#C5932C] transition-all duration-200"
              style={{
                width: `${Math.round((batchProgress.completed / Math.max(1, batchProgress.total)) * 100)}%`,
              }}
            />
          </div>
        </div>
      )}
    </section>
  );
}
