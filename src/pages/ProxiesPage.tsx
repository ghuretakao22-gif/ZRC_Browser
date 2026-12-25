import { useEffect, useState } from 'react';
import {
  Activity,
  Download,
  Lock,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CreateProxyInput,
  MAX_PROXIES,
  ParsedProxyInput,
  ProxyProtocol,
  ProxyView,
} from '../../electron/shared/types';

interface ProxiesPageProps {
  proxies: ProxyView[];
  onImportProxies: (text: string) => Promise<void>;
  onCreateProxy: (input: CreateProxyInput) => Promise<void>;
  onTestProxy: (id: string) => Promise<void>;
  onTestAllProxies: (ids?: string[]) => Promise<void>;
  onDeleteProxies: (ids: string[]) => void;
  onExportProxies: (ids?: string[]) => Promise<void>;
}

export function ProxiesPage({
  proxies,
  onImportProxies,
  onCreateProxy,
  onTestProxy,
  onTestAllProxies,
  onDeleteProxies,
  onExportProxies,
}: ProxiesPageProps) {
  const [bulkText, setBulkText] = useState('');
  const [preview, setPreview] = useState<ParsedProxyInput[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [testingIds, setTestingIds] = useState<Set<string>>(new Set());
  const [testingAll, setTestingAll] = useState(false);

  const [protocol, setProtocol] = useState<ProxyProtocol>('socks5');
  const [host, setHost] = useState('');
  const [port, setPort] = useState('1080');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    if (!bulkText.trim()) {
      setPreview([]);
      return;
    }
    let active = true;
    void window.api.parseProxiesPreview(bulkText).then((res) => {
      if (active) setPreview(res);
    });
    return () => {
      active = false;
    };
  }, [bulkText]);

  const validPreview = preview.filter((p) => p.valid);
  const invalidPreview = preview.filter((p) => !p.valid);

  const handleBulkSave = async () => {
    if (validPreview.length === 0) return;
    await onImportProxies(bulkText);
    setBulkText('');
    setPreview([]);
  };

  const handleAddSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!host.trim()) return;
    await onCreateProxy({
      protocol,
      host: host.trim(),
      port: Number(port) || 1080,
      username: username.trim() || null,
      password: password || null,
    });
    setHost('');
    setUsername('');
    setPassword('');
  };

  const handleTestOne = async (id: string) => {
    setTestingIds((prev) => new Set(prev).add(id));
    try {
      await onTestProxy(id);
    } finally {
      setTestingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const handleTestAll = async () => {
    setTestingAll(true);
    try {
      await onTestAllProxies(selectedIds.size > 0 ? Array.from(selectedIds) : undefined);
    } finally {
      setTestingAll(false);
    }
  };

  const statusBadge = (status: ProxyView['status']) => {
    switch (status) {
      case 'connected':
        return 'bg-emerald-50 dark:bg-emerald-500/15 text-[#15803D] dark:text-[#4ADE80] border-emerald-200 dark:border-emerald-500/30';
      case 'auth_failed':
        return 'bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-500/30';
      case 'timeout':
      case 'unreachable':
        return 'bg-red-50 dark:bg-red-500/15 text-[#B91C1C] dark:text-red-400 border-red-200 dark:border-red-500/30';
      default:
        return 'bg-[#F7F8FA] dark:bg-white/6 text-[#4B5563] dark:text-[#9CA3AF] border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)]';
    }
  };

  const toggleAll = () => {
    if (selectedIds.size === proxies.length && proxies.length > 0) setSelectedIds(new Set());
    else setSelectedIds(new Set(proxies.map((p) => p.id)));
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <section className="xl:col-span-7 rounded-xl border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.22)] bg-white dark:bg-[#161920]/82 dark:backdrop-blur-xl luxury-surface p-4">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-sm font-semibold">Bulk Proxy Importer</h2>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-[#15803D] dark:text-[#4ADE80] font-semibold">{validPreview.length} valid</span>
              {invalidPreview.length > 0 && (
                <span className="text-[#B91C1C] font-semibold">{invalidPreview.length} malformed</span>
              )}
            </div>
          </div>
          <textarea
            rows={4}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={`socks5://user:pass@host:port\nhttp://user:pass@host:port\nhost:port:user:pass\nuser:pass@host:port\nhost:port`}
            className="w-full rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-3 py-2 text-xs font-mono"
          />

          {preview.length > 0 && (
            <div className="mt-2 max-h-28 overflow-y-auto rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] divide-y divide-[#E4E7EC] dark:divide-[#2C2E33] text-[11px] font-mono">
              {preview.slice(0, 50).map((item, idx) => (
                <div key={idx} className="px-2.5 py-1 flex items-center justify-between gap-2">
                  <span className={item.valid ? 'text-[#111318] dark:text-[#F5F6F8]' : 'text-[#B91C1C]'}>
                    {item.valid
                      ? `${item.hasExplicitScheme ? item.protocol.toUpperCase() : 'AUTO'} ${item.host}:${item.port}${
                          item.username ? ` (${item.username}:••••)` : ''
                        }`
                      : `${item.raw} — ${item.error}`}
                  </span>
                  <span className={item.valid ? 'text-[#15803D] dark:text-[#4ADE80]' : 'text-[#B91C1C]'}>
                    {item.valid ? 'OK' : 'INVALID'}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="mt-3 flex justify-end">
            <button
              type="button"
              disabled={validPreview.length === 0}
              onClick={() => void handleBulkSave()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#111318] hover:bg-[#1E232D] text-[#F6DF92] border border-[#D4AF37]/45 dark:bg-[#C5932C] dark:hover:bg-[#B08020] dark:text-[#0E1014] disabled:opacity-45 text-xs font-semibold"
            >
              <Upload className="w-3.5 h-3.5" />
              Import Valid Proxies ({validPreview.length})
            </button>
          </div>
        </section>

        <section className="xl:col-span-5 rounded-xl border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.22)] bg-white dark:bg-[#161920]/82 dark:backdrop-blur-xl luxury-surface p-4">
          <h2 className="text-sm font-semibold mb-3">Add Single Proxy</h2>
          <form onSubmit={handleAddSingle} className="grid grid-cols-2 gap-2.5 text-xs">
            <div>
              <label htmlFor="px-proto" className="block mb-1 font-medium">
                Protocol
              </label>
              <select
                id="px-proto"
                value={protocol}
                onChange={(e) => setProtocol(e.target.value as ProxyProtocol)}
                className="w-full rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-2.5 py-1.5"
              >
                <option value="socks5">SOCKS5</option>
                <option value="http">HTTP</option>
                <option value="https">HTTPS</option>
              </select>
            </div>
            <div>
              <label htmlFor="px-port" className="block mb-1 font-medium">
                Port
              </label>
              <input
                id="px-port"
                type="number"
                required
                value={port}
                onChange={(e) => setPort(e.target.value)}
                className="w-full rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-2.5 py-1.5 font-mono"
              />
            </div>
            <div className="col-span-2">
              <label htmlFor="px-host" className="block mb-1 font-medium">
                Host / IP
              </label>
              <input
                id="px-host"
                required
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder="198.51.100.20"
                className="w-full rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label htmlFor="px-user" className="block mb-1 font-medium">
                Username
              </label>
              <input
                id="px-user"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-2.5 py-1.5"
              />
            </div>
            <div>
              <label htmlFor="px-pass" className="block mb-1 font-medium">
                Password
              </label>
              <input
                id="px-pass"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-2.5 py-1.5"
              />
            </div>
            <div className="col-span-2 flex justify-end pt-1">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#111318] hover:bg-[#1E232D] text-[#F6DF92] border border-[#D4AF37]/45 dark:bg-[#C5932C] dark:hover:bg-[#B08020] dark:text-[#0E1014] disabled:opacity-45 font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                Save Proxy
              </button>
            </div>
          </form>
        </section>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-[#64748B] dark:text-[#9CA3AF]">
          <span
            className={`px-2 py-0.5 rounded-md border font-semibold tabular-nums ${
              proxies.length >= MAX_PROXIES
                ? 'bg-red-50 dark:bg-red-500/15 border-red-200 dark:border-red-500/30 text-[#B91C1C] dark:text-red-300'
                : 'bg-[#F7F8FA] dark:bg-[#161920] border-[#E6E8EE] dark:border-[#2E3440] text-[#0F172A] dark:text-[#E5E7EB]'
            }`}
          >
            {proxies.length} / {MAX_PROXIES}
          </span>
          <span>saved proxies (encrypted locally via Windows DPAPI)</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={proxies.length === 0 || testingAll}
            onClick={() => void handleTestAll()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#15803D] hover:bg-[#166534] disabled:opacity-40 text-white text-xs font-semibold"
          >
            <Activity className={`w-3.5 h-3.5 ${testingAll ? 'animate-pulse' : ''}`} />
            {testingAll
              ? 'Checking...'
              : selectedIds.size > 0
                ? `Check Selected (${selectedIds.size})`
                : 'Check All Proxies'}
          </button>
          <button
            type="button"
            disabled={proxies.length === 0}
            onClick={() => void onExportProxies(selectedIds.size > 0 ? Array.from(selectedIds) : undefined)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-white dark:bg-[#161920] hover:bg-[#F7F8FA] dark:hover:bg-white/8 text-xs font-medium disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" />
            Export
          </button>
          {selectedIds.size > 0 && (
            <button
              type="button"
              onClick={() => onDeleteProxies(Array.from(selectedIds))}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-medium"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete ({selectedIds.size})
            </button>
          )}
        </div>
      </div>

      <div
        tabIndex={0}
        role="region"
        aria-label="Proxies table"
        className="rounded-xl border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.22)] bg-white dark:bg-[#161920]/82 dark:backdrop-blur-xl luxury-surface overflow-auto max-h-[calc(100vh-370px)]"
      >
        <table className="w-full text-left border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-[#FAFAFB] dark:bg-[#16171A] border-b border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] text-[11px] uppercase tracking-wider text-[#6B7280] dark:text-[#9CA3AF]">
            <tr>
              <th className="py-2.5 px-3 w-9">
                <input
                  type="checkbox"
                  aria-label="Select all proxies"
                  checked={proxies.length > 0 && selectedIds.size === proxies.length}
                  onChange={toggleAll}
                  className="accent-[#C5932C]"
                />
              </th>
              <th className="py-2.5 px-3">Protocol</th>
              <th className="py-2.5 px-3">Host : Port</th>
              <th className="py-2.5 px-3">Auth</th>
              <th className="py-2.5 px-3">Exit IP / Geo</th>
              <th className="py-2.5 px-3">Latency</th>
              <th className="py-2.5 px-3">Assigned To</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E7EC] dark:divide-[#2C2E33]">
            {proxies.length === 0 ? (
              <tr>
                <td colSpan={9} className="p-10 text-center text-[#6B7280]">
                  No proxies imported yet. Paste proxies above or add one manually.
                </td>
              </tr>
            ) : (
              proxies.map((px) => (
                <tr key={px.id} className="hover:bg-[#F7F8FA] dark:hover:bg-white/6">
                  <td className="py-2 px-3">
                    <input
                      type="checkbox"
                      aria-label={`Select ${px.host}:${px.port}`}
                      checked={selectedIds.has(px.id)}
                      onChange={() =>
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (next.has(px.id)) next.delete(px.id);
                          else next.add(px.id);
                          return next;
                        })
                      }
                      className="accent-[#C5932C]"
                    />
                  </td>
                  <td className="py-2 px-3 uppercase font-mono font-semibold">{px.protocol}</td>
                  <td className="py-2 px-3 font-mono">
                    {px.host}:{px.port}
                  </td>
                  <td className="py-2 px-3">
                    {px.username || px.hasPassword ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F7F8FA] dark:bg-white/6 font-mono text-[11px]">
                        <Lock className="w-3 h-3 text-[#15803D] dark:text-[#4ADE80]" />
                        {px.username ?? 'user'}:{px.maskedPassword}
                      </span>
                    ) : (
                      <span className="text-[#6B7280]">No Auth</span>
                    )}
                  </td>
                  <td className="py-2 px-3">
                    {px.exitIp ? (
                      <div>
                        <div className="font-mono font-medium">{px.exitIp}</div>
                        <div className="text-[10px] text-[#6B7280] dark:text-[#9CA3AF]">
                          {px.countryCode ? `${px.countryCode} · ` : ''}
                          {px.city ?? px.country ?? ''} {px.timezone ? `(${px.timezone})` : ''}
                        </div>
                      </div>
                    ) : (
                      <span className="text-[#6B7280]">—</span>
                    )}
                  </td>
                  <td className="py-2 px-3 font-mono">{px.latencyMs !== null ? `${px.latencyMs} ms` : '—'}</td>
                  <td className="py-2 px-3">
                    {px.assignedProfileNames.length > 0 ? (
                      <span>{px.assignedProfileNames.join(', ')}</span>
                    ) : (
                      <span className="text-[#6B7280]">Unassigned</span>
                    )}
                  </td>
                  <td className="py-2 px-3">
                    <span
                      className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-medium ${statusBadge(
                        px.status
                      )}`}
                      title={px.errorMessage ?? undefined}
                    >
                      {px.status.replace('_', ' ')}
                    </span>
                    {px.errorMessage && (
                      <div className="text-[10px] text-[#B91C1C] max-w-[160px] truncate mt-0.5" title={px.errorMessage}>
                        {px.errorMessage}
                      </div>
                    )}
                  </td>
                  <td className="py-2 px-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      disabled={testingIds.has(px.id)}
                      onClick={() => void handleTestOne(px.id)}
                      title="Check Proxy Connection"
                      className="px-2.5 py-1 rounded border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] hover:bg-[#F7F8FA] dark:hover:bg-white/8 inline-flex items-center gap-1 mr-1"
                    >
                      <RefreshCw className={`w-3 h-3 ${testingIds.has(px.id) ? 'animate-spin' : ''}`} />
                      Check
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteProxies([px.id])}
                      title="Delete Proxy"
                      className="p-1.5 rounded hover:bg-red-100 dark:hover:bg-red-500/20 text-[#B91C1C]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
