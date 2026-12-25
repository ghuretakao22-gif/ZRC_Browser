import { useEffect, useState } from 'react';
import {
  CheckSquare,
  Crosshair,
  Grid,
  GripVertical,
  Keyboard,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Target,
  Users,
} from 'lucide-react';
import { SyncState } from '../../electron/shared/types';
import logoSvg from '../assets/logo.svg';

export function FloatingSyncBar() {
  const [state, setState] = useState<SyncState | null>(null);
  const [popover, setPopover] = useState<'none' | 'followers' | 'text'>('none');
  const [broadcastInput, setBroadcastInput] = useState('');

  useEffect(() => {
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    document.body.style.overflow = 'hidden';

    void window.api.getSettings().then((s) => {
      document.documentElement.classList.remove('dark', 'light');
      document.documentElement.classList.add(s.theme);
    }).catch(() => {});

    void window.api.getSyncState().then(setState).catch(() => {});
    const unsub = window.api.onSyncState(setState);
    return () => unsub();
  }, []);

  const hasSkipNotice = Boolean(state?.lastSkippedCount && state?.lastSkipMessage);

  useEffect(() => {
    if (popover === 'followers') {
      void window.api.setSyncBarHeight(285);
    } else if (popover === 'text') {
      void window.api.setSyncBarHeight(112);
    } else {
      void window.api.setSyncBarHeight(hasSkipNotice ? 84 : 54);
    }
  }, [popover, hasSkipNotice]);

  if (!state) {
    return null;
  }

  const nonMasterMembers = state.members.filter((m) => m.profileId !== state.masterProfileId);
  const includedCount = nonMasterMembers.filter((m) => m.isIncluded).length;
  const activeSyncedIds = new Set<string>([
    ...(state.masterProfileId ? [state.masterProfileId] : []),
    ...state.followerProfileIds,
  ]);
  const connectedSet = new Set(state.connectedLocatorIds ?? []);
  const connectedSyncedCount = Array.from(activeSyncedIds).filter((id) => connectedSet.has(id)).length;
  const totalSyncedCount = Math.max(1, activeSyncedIds.size);
  const allConnected = connectedSyncedCount >= totalSyncedCount && connectedSyncedCount > 0;
  const activeMasterName =
    state.members.find((m) => m.profileId === state.masterProfileId)?.profileName ?? 'None';
  const isAutoMaster = state.autoMaster !== false;

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = broadcastInput;
    if (!val) return;
    setBroadcastInput('');
    setPopover('none');
    await window.api.broadcastSyncText(val);
  };

  return (
    <div className="w-full px-1.5 pt-1 select-none bg-transparent">
      <div
        style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
        className="h-[46px] rounded-xl border border-[#CBD5E1] dark:border-[#D4AF37]/40 bg-[#EFF3F7]/95 dark:bg-[#1A1E27]/95 backdrop-blur-xl shadow-lg px-2 flex items-center justify-between gap-1.5 text-[11px] text-[#0F172A] dark:text-[#F5F6F8] cursor-grab active:cursor-grabbing"
      >
        <div
          className="flex items-center gap-1.5 shrink-0"
          title="Drag Floating Sync Bar anywhere"
        >
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-[#475569] dark:text-[#CBD5E1] font-semibold text-[10px]">
            <GripVertical className="w-3.5 h-3.5" />
            Move
          </span>
          <img src={logoSvg} alt="ZRC" className="w-5 h-5 rounded ring-1 ring-[#D4AF37]/50" />
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-bold text-[10px] tracking-wide ${
              state.paused
                ? 'bg-amber-100 text-amber-800 border border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40'
                : 'bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                state.paused ? 'bg-amber-500' : 'bg-emerald-500 animate-pulse'
              }`}
            />
            {state.paused ? 'PAUSED' : 'SYNCING'}
          </span>
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold text-[10px] border whitespace-nowrap ${
              allConnected
                ? 'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/35'
                : connectedSyncedCount > 0
                  ? 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/35'
                  : 'bg-red-50 text-red-700 border-red-300 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/35'
            }`}
            title={`Live Service Worker Smart Lock connections (${connectedSyncedCount}/${totalSyncedCount})`}
          >
            Smart {connectedSyncedCount}/{totalSyncedCount}
          </span>
        </div>

        <div
          className="flex items-center gap-1.5 flex-1 min-w-0 justify-end"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          <button
            type="button"
            onClick={() => void window.api.toggleSyncPause()}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold transition-colors shrink-0 ${
              state.paused
                ? 'bg-[#15803D] hover:bg-[#166534] text-white'
                : 'bg-amber-500 hover:bg-amber-600 text-white'
            }`}
            title="Toggle Pause/Resume (Global Hotkey F8)"
          >
            {state.paused ? <Play className="w-3 h-3 fill-current" /> : <Pause className="w-3 h-3 fill-current" />}
            {state.paused ? 'Resume (F8)' : 'Pause (F8)'}
          </button>

          <select
            aria-label="Master Profile"
            value={isAutoMaster ? '__auto__' : (state.masterProfileId ?? '')}
            onChange={(e) => {
              const val = e.target.value;
              if (val === '__auto__') {
                void window.api.setSyncAutoMaster(true);
              } else {
                void window.api.setSyncAutoMaster(false).then(() => window.api.setSyncMaster(val));
              }
            }}
            title={
              isAutoMaster
                ? `Auto-Master active (current foreground: ${activeMasterName})`
                : `Pinned Master: ${activeMasterName}`
            }
            className="min-w-[165px] max-w-[220px] px-2 py-1 rounded-lg border border-[#CBD5E1] dark:border-white/15 bg-white dark:bg-[#12151C] text-[11px] font-semibold"
          >
            <option value="__auto__">Master: Auto ({activeMasterName})</option>
            {state.members.map((m) => (
              <option key={m.profileId} value={m.profileId}>
                Pin: {m.profileName}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setPopover((p) => (p === 'followers' ? 'none' : 'followers'))}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold shrink-0 transition-colors ${
              popover === 'followers'
                ? 'border-[#C5932C] bg-[#FBF7EC] text-[#92620A] dark:bg-[#D4AF37]/20 dark:text-[#F6DF92]'
                : 'border-[#CBD5E1] dark:border-white/15 bg-white/85 dark:bg-[#232834] hover:bg-white'
            }`}
            title="Toggle individual follower windows mid-session"
          >
            <Users className="w-3 h-3" />
            <span>
              ({includedCount}/{nonMasterMembers.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => setPopover((p) => (p === 'text' ? 'none' : 'text'))}
            className={`p-1.5 rounded-lg border transition-colors shrink-0 ${
              popover === 'text'
                ? 'border-[#C5932C] bg-[#FBF7EC] text-[#92620A] dark:bg-[#D4AF37]/20 dark:text-[#F6DF92]'
                : 'border-[#CBD5E1] dark:border-white/15 bg-white/85 dark:bg-[#232834] hover:bg-white'
            }`}
            title="Broadcast Text to All Windows"
          >
            <Keyboard className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void window.api.arrangeSyncGrid()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[#CBD5E1] dark:border-white/15 bg-white/85 dark:bg-[#232834] hover:bg-white font-semibold shrink-0"
            title="Auto-Arrange Synced Windows in Uniform Grid"
          >
            <Grid className="w-3 h-3" />
            Grid
          </button>

          <select
            aria-label="Zoom Level"
            value={state.zoomPercent ?? 100}
            onChange={(e) => void window.api.setSyncZoom(Number(e.target.value))}
            title="Sync Chrome Zoom Level across Master and Followers"
            className="px-1.5 py-1 rounded-lg border border-[#CBD5E1] dark:border-white/15 bg-white dark:bg-[#12151C] text-[11px] font-semibold"
          >
            <option value={75}>Zoom 75%</option>
            <option value={85}>Zoom 85%</option>
            <option value={100}>Zoom 100%</option>
          </select>

          <button
            type="button"
            onClick={() => void window.api.setSyncSmartTarget(!state.smartTarget)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold shrink-0 transition-colors ${
              state.smartTarget
                ? 'border-emerald-500 bg-emerald-600 text-white hover:bg-emerald-700'
                : 'border-[#CBD5E1] dark:border-white/15 bg-white/80 dark:bg-[#232834] text-[#64748B]'
            }`}
            title="Eyes-Open Smart Lock (Strict element matching, zero blind clicks, 1:1 scroll & typing)"
          >
            <Target className="w-3 h-3" />
            Smart Lock
          </button>

          <button
            type="button"
            onClick={() => void window.api.setSyncHumanize(!state.humanize)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold shrink-0 transition-colors ${
              state.humanize
                ? 'border-[#C5932C]/60 bg-[#FBF7EC] text-[#92620A] dark:bg-[#D4AF37]/20 dark:text-[#F6DF92]'
                : 'border-[#CBD5E1] dark:border-white/15 bg-white/85 dark:bg-[#232834] text-[#0F172A] dark:text-[#E2E8F0]'
            }`}
            title={
              state.humanize
                ? 'Humanize ON (15-45ms click variance, ±1px jitter). Click for Instant 0ms mode.'
                : 'Instant Mode (0ms direct parallel sync). Click to enable Humanize variance.'
            }
          >
            <Sparkles className="w-3 h-3" />
            {state.humanize ? 'Humanize' : 'Instant'}
          </button>

          <button
            type="button"
            onClick={() => void window.api.stopSync()}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-white font-bold shrink-0"
            title="Stop Synchronizer (browsers stay open)"
          >
            <Square className="w-2.5 h-2.5 fill-current" />
            Stop
          </button>
        </div>
      </div>

      {hasSkipNotice && popover === 'none' && (
        <div className="mt-1 flex justify-center pointer-events-none">
          <div className="px-3 py-0.5 rounded-full bg-amber-100/95 dark:bg-amber-900/90 border border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200 text-[10px] font-semibold shadow">
            {state.lastSkipMessage}
          </div>
        </div>
      )}

      {popover === 'followers' && (
        <div className="mt-1.5 rounded-xl border border-[#CBD5E1] dark:border-[#D4AF37]/35 bg-white/95 dark:bg-[#1A1E27]/95 backdrop-blur-xl shadow-xl p-3 text-xs text-[#0F172A] dark:text-[#F5F6F8]">
          <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-[#E6E8EE] dark:border-white/10">
            <span className="font-bold flex items-center gap-1.5">
              <CheckSquare className="w-3.5 h-3.5 text-[#C5932C]" />
              Synced Follower Windows (On-the-Fly Join / Leave)
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void window.api.focusSyncMaster()}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#CBD5E1] dark:border-white/15 hover:bg-[#F7F8FA] dark:hover:bg-white/10 text-[11px] font-medium"
              >
                <Crosshair className="w-3 h-3" />
                Focus Master
              </button>
              <button
                type="button"
                onClick={() => void window.api.cascadeResetSync()}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#CBD5E1] dark:border-white/15 hover:bg-[#F7F8FA] dark:hover:bg-white/10 text-[11px] font-medium"
              >
                <RotateCcw className="w-3 h-3" />
                Cascade Reset
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 max-h-[145px] overflow-y-auto">
            {nonMasterMembers.length === 0 ? (
              <p className="text-[#64748B] col-span-2 py-2">No other running profiles available.</p>
            ) : (
              nonMasterMembers.map((m) => (
                <label
                  key={m.profileId}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-[#E6E8EE] dark:border-white/10 hover:bg-[#F7F8FA] dark:hover:bg-white/5 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={m.isIncluded}
                    onChange={(e) => void window.api.toggleSyncFollower(m.profileId, e.target.checked)}
                    className="accent-[#C5932C]"
                  />
                  <span className="font-medium truncate">{m.profileName}</span>
                  <span className="ml-auto font-mono text-[10px] text-[#64748B]">#{m.pid}</span>
                </label>
              ))
            )}
          </div>
        </div>
      )}

      {popover === 'text' && (
        <form
          onSubmit={handleSendText}
          className="mt-1.5 rounded-xl border border-[#CBD5E1] dark:border-[#D4AF37]/35 bg-white/95 dark:bg-[#1A1E27]/95 backdrop-blur-xl shadow-xl p-2 flex items-center gap-2 text-xs text-[#0F172A] dark:text-[#F5F6F8]"
        >
          <input
            type="text"
            autoFocus
            value={broadcastInput}
            onChange={(e) => setBroadcastInput(e.target.value)}
            placeholder="Type or paste text to broadcast into Master + all active Followers..."
            className="flex-1 px-2.5 py-1.5 rounded-lg border border-[#CBD5E1] dark:border-white/15 bg-[#F7F8FA] dark:bg-[#12151C] text-xs focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
          />
          <button
            type="submit"
            disabled={!broadcastInput}
            className="px-3 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-[#F6DF92] dark:bg-[#C5932C] dark:text-[#0E1014] disabled:opacity-45 font-semibold"
          >
            Broadcast
          </button>
        </form>
      )}
    </div>
  );
}
