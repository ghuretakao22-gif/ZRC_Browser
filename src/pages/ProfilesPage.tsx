import { useEffect, useMemo, useState } from 'react';
import {
  ClipboardPaste,
  Copy,
  Edit3,
  Eraser,
  Flame,
  FolderOpen,
  Globe,
  History,
  Layers,
  Link2,
  Play,
  Plus,
  Puzzle,
  RefreshCw,
  RotateCcw,
  Search,
  Square,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { ExtensionView, MAX_PROFILES, ProfileView, ProxyView } from '../../electron/shared/types';

interface ProfilesPageProps {
  profiles: ProfileView[];
  proxies: ProxyView[];
  extensions: ExtensionView[];
  onQuickAdd: () => Promise<void>;
  onOpenCreate: () => void;
  onOpenBulkCreate: () => void;
  onOpenEdit: (profile: ProfileView) => void;
  onLaunch: (id: string) => Promise<void>;
  onStop: (id: string) => Promise<void>;
  onDuplicate: (id: string) => Promise<void>;
  onOpenFolder: (id: string) => Promise<void>;
  onClearCache: (id: string) => Promise<void>;
  onClearSiteData: (ids: string[]) => Promise<void>;
  onRotateIdentity: (ids: string[]) => Promise<void>;
  onWarmUp: (ids: string[]) => Promise<void>;
  onDeleteProfiles: (ids: string[]) => void;
  onBulkLaunch: (ids: string[]) => Promise<void>;
  onBulkStop: (ids: string[]) => Promise<void>;
  onBulkOpenUrl: (ids: string[], url: string) => Promise<void>;
  onAssignProxiesSequentially: (profileIds: string[], proxyIds: string[]) => Promise<void>;
  onAssignExtension: (extId: string, profileIds: string[]) => Promise<void>;
  onPasteProxyForProfile: (profileId: string, proxyText: string) => Promise<void>;
  onRecheckProxy: (proxyId: string) => Promise<void>;
  onRemoveProfileProxy: (profileId: string) => Promise<void>;
  onUpdateProfileUrl: (profileId: string, startupUrl: string) => Promise<void>;
  onStartSyncSelected: (ids: string[]) => Promise<void>;
}

function countryFlag(code: string | null | undefined): string {
  if (!code || code.length !== 2) return '';
  try {
    return String.fromCodePoint(
      ...code
        .toUpperCase()
        .split('')
        .map((c) => 127397 + c.charCodeAt(0))
    );
  } catch {
    return '';
  }
}

export function ProfilesPage({
  profiles,
  proxies,
  extensions,
  onQuickAdd,
  onOpenCreate,
  onOpenBulkCreate,
  onOpenEdit,
  onLaunch,
  onStop,
  onDuplicate,
  onOpenFolder,
  onClearCache,
  onClearSiteData,
  onRotateIdentity,
  onWarmUp,
  onDeleteProfiles,
  onBulkLaunch,
  onBulkStop,
  onBulkOpenUrl,
  onAssignProxiesSequentially,
  onAssignExtension,
  onPasteProxyForProfile,
  onRecheckProxy,
  onRemoveProfileProxy,
  onUpdateProfileUrl,
  onStartSyncSelected,
}: ProfilesPageProps) {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 150);
    return () => clearTimeout(t);
  }, [search]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkUrlInput, setBulkUrlInput] = useState('');
  const [bulkExtId, setBulkExtId] = useState('');

  const [editingProxyRow, setEditingProxyRow] = useState<string | null>(null);
  const [inlineProxyText, setInlineProxyText] = useState('');
  const [checkingProxyRow, setCheckingProxyRow] = useState<Set<string>>(new Set());
  const [editingUrlRow, setEditingUrlRow] = useState<string | null>(null);
  const [inlineUrlText, setInlineUrlText] = useState('');

  const groups = useMemo(() => {
    const set = new Set<string>(['Default']);
    for (const p of profiles) set.add(p.groupName);
    return Array.from(set);
  }, [profiles]);

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return profiles.filter((p) => {
      if (groupFilter !== 'ALL' && p.groupName !== groupFilter) return false;
      if (statusFilter !== 'ALL' && p.runtime.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.startupUrl.toLowerCase().includes(q) ||
        (p.proxy
          ? `${p.proxy.host}:${p.proxy.port} ${p.proxy.exitIp ?? ''} ${p.proxy.country ?? ''}`
              .toLowerCase()
              .includes(q)
          : false)
      );
    });
  }, [profiles, debouncedSearch, groupFilter, statusFilter]);

  const selectedArray = useMemo(
    () => filtered.map((p) => p.id).filter((id) => selectedIds.has(id)),
    [filtered, selectedIds]
  );

  const toggleAll = () => {
    if (selectedArray.length === filtered.length && filtered.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map((p) => p.id)));
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const submitInlineProxy = async (profileId: string, rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    setEditingProxyRow(null);
    setInlineProxyText('');
    setCheckingProxyRow((prev) => new Set(prev).add(profileId));
    try {
      await onPasteProxyForProfile(profileId, trimmed);
    } finally {
      setCheckingProxyRow((prev) => {
        const next = new Set(prev);
        next.delete(profileId);
        return next;
      });
    }
  };

  const handleClipboardPasteProxy = async (profileId: string) => {
    try {
      const clip = (await navigator.clipboard.readText()).trim();
      if (clip) {
        await submitInlineProxy(profileId, clip);
        return;
      }
    } catch {
      // Fallback to inline input
    }
    setEditingProxyRow(profileId);
    setInlineProxyText('');
  };

  const handleRecheckRowProxy = async (profileId: string, proxyId: string) => {
    setCheckingProxyRow((prev) => new Set(prev).add(profileId));
    try {
      await onRecheckProxy(proxyId);
    } finally {
      setCheckingProxyRow((prev) => {
        const next = new Set(prev);
        next.delete(profileId);
        return next;
      });
    }
  };

  const commitInlineUrl = async (profileId: string) => {
    const val = inlineUrlText.trim();
    setEditingUrlRow(null);
    if (val) {
      await onUpdateProfileUrl(profileId, val);
    }
  };

  const statusBadge = (status: ProfileView['runtime']['status']) => {
    switch (status) {
      case 'running':
        return 'bg-emerald-50 dark:bg-emerald-500/15 text-[#15803D] dark:text-[#4ADE80] border-emerald-200 dark:border-emerald-500/30';
      case 'launching':
      case 'queued':
        return 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30';
      case 'error':
        return 'bg-red-50 dark:bg-red-500/15 text-[#B91C1C] dark:text-red-400 border-red-200 dark:border-red-500/30';
      default:
        return 'bg-[#F7F8FA] dark:bg-white/6 text-[#4B5563] dark:text-[#9CA3AF] border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)]';
    }
  };

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6B7280] absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, country, proxy, URL..."
              className="pl-8 pr-3 py-1.5 w-64 rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-white dark:bg-[#161920] text-xs focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
            />
          </div>
          <select
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            aria-label="Filter by group"
            className="px-2.5 py-1.5 rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-white dark:bg-[#161920] text-xs"
          >
            <option value="ALL">All Groups</option>
            {groups.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="px-2.5 py-1.5 rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-white dark:bg-[#161920] text-xs"
          >
            <option value="ALL">All Statuses</option>
            <option value="running">Running</option>
            <option value="stopped">Stopped</option>
            <option value="launching">Launching</option>
            <option value="error">Error</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold tabular-nums ${
              profiles.length >= MAX_PROFILES
                ? 'bg-red-50 dark:bg-red-500/15 border-red-200 dark:border-red-500/30 text-[#B91C1C] dark:text-red-300'
                : 'bg-[#F7F8FA] dark:bg-[#161920] border-[#E6E8EE] dark:border-[#2E3440] text-[#475569] dark:text-[#9CA3AF]'
            }`}
          >
            {profiles.length} / {MAX_PROFILES}
          </span>
          <button
            type="button"
            onClick={() => void onQuickAdd()}
            title="Create 1 ready-to-run profile instantly"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold"
          >
            <Zap className="w-3.5 h-3.5" />
            + Quick Add
          </button>
          <button
            type="button"
            onClick={onOpenCreate}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#111318] hover:bg-[#1E232D] text-[#F6DF92] border border-[#D4AF37]/45 dark:bg-[#C5932C] dark:hover:bg-[#B08020] dark:text-[#0E1014] disabled:opacity-45 text-xs font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            Custom Profile
          </button>
          <button
            type="button"
            onClick={onOpenBulkCreate}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-white dark:bg-[#161920] hover:bg-[#F7F8FA] dark:hover:bg-white/8 text-xs font-medium"
          >
            <Layers className="w-3.5 h-3.5" />
            Bulk Create
          </button>
        </div>
      </div>

      {selectedArray.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-lg border border-[#E9D8A6] dark:border-[#C5932C]/40 bg-[#FBF7EC] dark:bg-[#C5932C]/15 text-xs">
          <span className="font-semibold text-[#9A6E14] dark:text-[#E5C158] mr-1">
            {selectedArray.length} selected
          </span>
          <button
            type="button"
            onClick={() => void onBulkLaunch(selectedArray)}
            className="px-2.5 py-1 rounded bg-[#15803D] hover:bg-[#166534] text-white font-medium inline-flex items-center gap-1"
          >
            <Play className="w-3 h-3 fill-current" />
            Run Selected
          </button>
          <button
            type="button"
            onClick={() => void onBulkStop(selectedArray)}
            className="px-2.5 py-1 rounded bg-[#374151] hover:bg-[#1F2937] text-white font-medium inline-flex items-center gap-1"
          >
            <Square className="w-3 h-3 fill-current" />
            Stop Selected
          </button>
          <div className="flex items-center gap-1">
            <input
              type="text"
              value={bulkUrlInput}
              onChange={(e) => setBulkUrlInput(e.target.value)}
              placeholder="https://url-for-selected.com"
              className="px-2 py-1 rounded border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-white dark:bg-[#0E1014] font-mono w-48"
            />
            <button
              type="button"
              onClick={() => {
                if (bulkUrlInput.trim()) void onBulkOpenUrl(selectedArray, bulkUrlInput.trim());
              }}
              className="px-2.5 py-1 rounded bg-[#111318] hover:bg-[#1E232D] text-[#F6DF92] border border-[#D4AF37]/45 dark:bg-[#C5932C] dark:hover:bg-[#B08020] dark:text-[#0E1014] disabled:opacity-45 font-medium"
            >
              Open URL
            </button>
          </div>
          <button
            type="button"
            disabled={proxies.length === 0}
            onClick={() =>
              void onAssignProxiesSequentially(
                selectedArray,
                proxies.map((px) => px.id)
              )
            }
            className="px-2.5 py-1 rounded border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-white dark:bg-[#161920] hover:bg-[#F7F8FA] dark:hover:bg-white/8 disabled:opacity-40 inline-flex items-center gap-1"
          >
            <Globe className="w-3 h-3" />
            Assign Proxies Seq
          </button>
          {extensions.length > 0 && (
            <div className="flex items-center gap-1">
              <select
                value={bulkExtId}
                onChange={(e) => setBulkExtId(e.target.value)}
                className="px-2 py-1 rounded border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-white dark:bg-[#161920]"
              >
                <option value="">Select Extension...</option>
                {extensions.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!bulkExtId}
                onClick={() => {
                  if (bulkExtId) void onAssignExtension(bulkExtId, selectedArray);
                }}
                className="px-2.5 py-1 rounded border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-white dark:bg-[#161920] hover:bg-[#F7F8FA] dark:hover:bg-white/8 disabled:opacity-40 inline-flex items-center gap-1"
              >
                <Puzzle className="w-3 h-3" />
                Assign Ext
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={() => void onWarmUp(selectedArray)}
            className="px-2.5 py-1 rounded border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-white dark:bg-[#161920] hover:bg-[#F7F8FA] dark:hover:bg-white/8 inline-flex items-center gap-1"
          >
            <Flame className="w-3 h-3 text-[#C5932C]" />
            Warm Up Selected
          </button>
          <button
            type="button"
            onClick={() => void onClearSiteData(selectedArray)}
            className="px-2.5 py-1 rounded border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-white dark:bg-[#161920] hover:bg-[#F7F8FA] dark:hover:bg-white/8 inline-flex items-center gap-1"
          >
            <History className="w-3 h-3" />
            Clear History &amp; Cookies
          </button>
          <button
            type="button"
            onClick={() => void onRotateIdentity(selectedArray)}
            className="px-2.5 py-1 rounded border border-[#E9D8A6] dark:border-[#D4AF37]/30 bg-[#FBF7EC] dark:bg-[#D4AF37]/15 text-[#92620A] dark:text-[#F6DF92] hover:opacity-90 font-medium inline-flex items-center gap-1"
          >
            <RotateCcw className="w-3 h-3" />
            Fresh Identity
          </button>
          {selectedArray.filter((id) => profiles.find((p) => p.id === id)?.runtime.status === 'running').length >= 2 && (
            <button
              type="button"
              onClick={() => {
                const runningSelected = selectedArray.filter(
                  (id) => profiles.find((p) => p.id === id)?.runtime.status === 'running'
                );
                void onStartSyncSelected(runningSelected);
              }}
              className="px-2.5 py-1 rounded bg-[#0F172A] hover:bg-[#1E293B] text-[#F6DF92] border border-[#D4AF37]/45 dark:bg-[#C5932C] dark:text-[#0E1014] font-semibold inline-flex items-center gap-1"
            >
              <Link2 className="w-3 h-3" />
              Synchronize Selected
            </button>
          )}
          <button
            type="button"
            onClick={() => onDeleteProfiles(selectedArray)}
            className="ml-auto px-2.5 py-1 rounded bg-[#B91C1C] hover:bg-[#991B1B] text-white font-medium inline-flex items-center gap-1"
          >
            <Trash2 className="w-3 h-3" />
            Delete Selected
          </button>
        </div>
      )}

      <div
        tabIndex={0}
        role="region"
        aria-label="Browser profiles table"
        className="rounded-xl border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.22)] bg-white dark:bg-[#161920]/82 dark:backdrop-blur-xl luxury-surface overflow-auto max-h-[calc(100vh-195px)]"
      >
        <table className="w-full text-left border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-[#FAFAFB] dark:bg-[#16171A] border-b border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] text-[11px] uppercase tracking-wider text-[#6B7280] dark:text-[#9CA3AF]">
            <tr>
              <th className="py-2.5 px-3 w-9">
                <input
                  type="checkbox"
                  aria-label="Select all profiles"
                  checked={filtered.length > 0 && selectedArray.length === filtered.length}
                  onChange={toggleAll}
                  className="accent-[#C5932C]"
                />
              </th>
              <th className="py-2.5 px-3">Profile</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3 min-w-[230px]">Proxy (Paste / Auto-Detect)</th>
              <th className="py-2.5 px-3 min-w-[180px]">Target URL</th>
              <th className="py-2.5 px-3">Fingerprint</th>
              <th className="py-2.5 px-3">Exts</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E7EC] dark:divide-[#2C2E33]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-10 text-center text-[#6B7280] dark:text-[#9CA3AF]">
                  No profiles yet. Click <strong>+ Quick Add</strong> for instant profile creation or use the Quick Batch Launcher.
                </td>
              </tr>
            ) : (
              filtered.map((prof) => {
                const isRunning = prof.runtime.status === 'running';
                const isStarting = prof.runtime.status === 'launching' || prof.runtime.status === 'queued';
                const isCheckingPx = checkingProxyRow.has(prof.id);
                const isEditingPx = editingProxyRow === prof.id;
                const isEditingUrl = editingUrlRow === prof.id;

                return (
                  <tr
                    key={prof.id}
                    className="group hover:bg-[#F7F8FA] dark:hover:bg-white/6 transition-colors"
                  >
                    <td className="py-2 px-3">
                      <input
                        type="checkbox"
                        aria-label={`Select ${prof.name}`}
                        checked={selectedIds.has(prof.id)}
                        onChange={() => toggleOne(prof.id)}
                        className="accent-[#C5932C]"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <div className="font-semibold text-[13px] text-[#111318] dark:text-[#F5F6F8]">
                        {prof.name}
                      </div>
                      <div className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] flex items-center gap-1.5 mt-0.5">
                        <span className="px-1.5 py-0.2 rounded bg-[#F7F8FA] dark:bg-white/6 border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] text-[10px]">
                          {prof.groupName}
                        </span>
                        {prof.isEphemeral && (
                          <span className="px-1.5 py-0.2 rounded bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px]">
                            Quick Session
                          </span>
                        )}
                        {prof.runtime.memoryMb > 0 && (
                          <span className="font-mono text-[#9A6E14] dark:text-[#E5C158] font-medium">
                            {prof.runtime.memoryMb} MB
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2 px-3">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-medium capitalize ${statusBadge(
                          prof.runtime.status
                        )}`}
                      >
                        {isStarting ? prof.runtime.stage ?? 'Starting...' : prof.runtime.status}
                      </span>
                      {prof.runtime.error && (
                        <div className="text-[10px] text-[#B91C1C] mt-0.5 max-w-[140px] truncate" title={prof.runtime.error}>
                          {prof.runtime.error}
                        </div>
                      )}
                    </td>

                    <td className="py-2 px-3">
                      {isCheckingPx ? (
                        <div className="inline-flex items-center gap-1.5 text-[#9A6E14] dark:text-[#E5C158] font-medium">
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          Checking & detecting proxy...
                        </div>
                      ) : isEditingPx ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void submitInlineProxy(prof.id, inlineProxyText);
                          }}
                          className="flex items-center gap-1"
                        >
                          <input
                            autoFocus
                            value={inlineProxyText}
                            onChange={(e) => setInlineProxyText(e.target.value)}
                            onPaste={(e) => {
                              const text = e.clipboardData.getData('text');
                              if (text.trim()) {
                                e.preventDefault();
                                void submitInlineProxy(prof.id, text);
                              }
                            }}
                            placeholder="socks5://user:pass@host:port or host:port:user:pass"
                            className="w-48 px-2 py-1 rounded border border-[#C5932C] bg-white dark:bg-[#0E1014] font-mono text-[11px]"
                          />
                          <button
                            type="submit"
                            className="px-2 py-1 rounded bg-[#111318] text-[#F6DF92] border border-[#D4AF37]/45 dark:bg-[#C5932C] dark:text-[#0E1014] text-[11px] font-medium"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingProxyRow(null)}
                            className="p-1 text-[#6B7280] hover:text-[#111318] dark:hover:text-white"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      ) : prof.proxy ? (
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            {prof.proxy.countryCode && (
                              <span title={prof.proxy.country ?? ''}>{countryFlag(prof.proxy.countryCode)}</span>
                            )}
                            <span className="font-mono text-[#111318] dark:text-[#F5F6F8] font-medium">
                              {prof.proxy.exitIp ?? `${prof.proxy.host}:${prof.proxy.port}`}
                            </span>
                            <span className="text-[10px] px-1 py-0.2 rounded bg-[#F7F8FA] dark:bg-white/6 border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] uppercase font-mono">
                              {prof.proxy.protocol}
                            </span>
                            {prof.proxy.latencyMs !== null && (
                              <span className="text-[10px] text-[#15803D] dark:text-[#4ADE80] font-mono font-semibold">
                                {prof.proxy.latencyMs}ms
                              </span>
                            )}
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[10px] text-[#6B7280] dark:text-[#9CA3AF]">
                            <span className="truncate max-w-[165px]">
                              {prof.proxy.status === 'connected'
                                ? `${prof.proxy.city ? `${prof.proxy.city}, ` : ''}${prof.proxy.country ?? 'Connected'}`
                                : prof.proxy.status === 'untested'
                                  ? `${prof.proxy.host}:${prof.proxy.port} (untested)`
                                  : `${prof.proxy.status}: ${prof.proxy.errorMessage ?? 'failed'}`}
                            </span>
                            <span className="opacity-0 group-hover:opacity-100 transition-opacity inline-flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => void handleClipboardPasteProxy(prof.id)}
                                title="Paste New Proxy"
                                className="px-1.5 py-0.5 rounded bg-[#E4E7EC] dark:bg-white/6 hover:bg-[#C5932C] hover:text-white"
                              >
                                Paste
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleRecheckRowProxy(prof.id, prof.proxy!.id)}
                                title="Re-Check Proxy"
                                className="p-0.5 rounded hover:bg-[#E4E7EC] dark:hover:bg-white/8"
                              >
                                <RefreshCw className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void onRemoveProfileProxy(prof.id)}
                                title="Remove Proxy"
                                className="p-0.5 rounded hover:bg-red-100 dark:hover:bg-red-500/20 text-[#B91C1C]"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleClipboardPasteProxy(prof.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-dashed border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] hover:border-[#C5932C] hover:text-[#9A6E14] dark:hover:text-[#E5C158] text-[11px]"
                          >
                            <ClipboardPaste className="w-3 h-3" />
                            Paste Proxy
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingProxyRow(prof.id);
                              setInlineProxyText('');
                            }}
                            className="text-[11px] text-[#6B7280] hover:text-[#111318] dark:hover:text-white px-1.5 py-1"
                            title="Type or paste manually"
                          >
                            Edit
                          </button>
                        </div>
                      )}
                    </td>

                    <td className="py-2 px-3 max-w-[200px]">
                      {isEditingUrl ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void commitInlineUrl(prof.id);
                          }}
                        >
                          <input
                            autoFocus
                            value={inlineUrlText}
                            onChange={(e) => setInlineUrlText(e.target.value)}
                            onBlur={() => void commitInlineUrl(prof.id)}
                            className="w-full px-2 py-1 rounded border border-[#C5932C] bg-white dark:bg-[#0E1014] font-mono text-[11px]"
                          />
                        </form>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingUrlRow(prof.id);
                            setInlineUrlText(prof.startupUrl);
                          }}
                          title="Click to edit target URL"
                          className="w-full text-left truncate font-mono text-[#374151] dark:text-[#D1D5DB] hover:text-[#9A6E14] dark:hover:text-[#E5C158]"
                        >
                          {prof.startupUrl}
                        </button>
                      )}
                    </td>

                    <td className="py-2 px-3 max-w-[190px]">
                      <div className="truncate text-[#374151] dark:text-[#D1D5DB]">
                        Win {prof.fingerprint.osVersion} · {prof.fingerprint.screenWidth}x{prof.fingerprint.screenHeight} ·{' '}
                        {prof.fingerprint.hardwareConcurrency}c/{prof.fingerprint.deviceMemory}G
                      </div>
                      <div className="truncate text-[10px] text-[#6B7280] dark:text-[#9CA3AF]" title={prof.fingerprint.webglRenderer}>
                        {prof.proxy?.timezone ?? prof.fingerprint.timezone ?? 'Auto TZ'} · {prof.webrtcMode}
                      </div>
                    </td>
                    <td className="py-2 px-3 font-mono">{prof.extensionIds.length}</td>
                    <td className="py-2 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {isRunning ? (
                          <button
                            type="button"
                            onClick={() => void onStop(prof.id)}
                            className="px-3 py-1 rounded bg-[#B91C1C] hover:bg-[#991B1B] text-white font-semibold inline-flex items-center gap-1"
                          >
                            <Square className="w-3 h-3 fill-current" />
                            Stop
                          </button>
                        ) : isStarting ? (
                          <button
                            type="button"
                            onClick={() => void onStop(prof.id)}
                            className="px-3 py-1 rounded bg-amber-500 text-white font-semibold inline-flex items-center gap-1"
                          >
                            <RefreshCw className="w-3 h-3 animate-spin" />
                            Starting...
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void onLaunch(prof.id)}
                            className="px-3 py-1 rounded bg-[#15803D] hover:bg-[#166534] text-white font-semibold inline-flex items-center gap-1"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            Run
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void onWarmUp([prof.id])}
                          title="Warm Up Cookies & History"
                          className="p-1.5 rounded hover:bg-[#FBF3DB] dark:hover:bg-[#C5932C]/20 text-[#92620A] dark:text-[#E5C158]"
                        >
                          <Flame className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenEdit(prof)}
                          title="Edit Profile"
                          className="p-1.5 rounded hover:bg-[#E4E7EC]/60 dark:hover:bg-white/8"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDuplicate(prof.id)}
                          title="Duplicate Profile"
                          className="p-1.5 rounded hover:bg-[#E4E7EC]/60 dark:hover:bg-white/8"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onOpenFolder(prof.id)}
                          title="Open Profile Folder"
                          className="p-1.5 rounded hover:bg-[#E4E7EC]/60 dark:hover:bg-white/8"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onRotateIdentity([prof.id])}
                          title="Fresh Identity (Rotate Fingerprint + Wipe Site Data)"
                          className="p-1.5 rounded hover:bg-[#FBF3DB] dark:hover:bg-[#C5932C]/20 text-[#92620A] dark:text-[#E5C158]"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onClearSiteData([prof.id])}
                          title="Clear History & Cookies"
                          className="p-1.5 rounded hover:bg-[#E4E7EC]/60 dark:hover:bg-white/8"
                        >
                          <History className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onClearCache(prof.id)}
                          title="Clear Cache"
                          className="p-1.5 rounded hover:bg-[#E4E7EC]/60 dark:hover:bg-white/8"
                        >
                          <Eraser className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteProfiles([prof.id])}
                          title="Delete Profile"
                          className="p-1.5 rounded hover:bg-red-100 dark:hover:bg-red-500/20 text-[#B91C1C]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
