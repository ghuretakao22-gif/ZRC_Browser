import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ProxyView, WebRTCMode } from '../../electron/shared/types';

interface BulkCreateModalProps {
  open: boolean;
  proxies: ProxyView[];
  defaultStartupUrl: string;
  onCreate: (input: {
    count: number;
    namePattern: string;
    groupName: string;
    startupUrl: string;
    proxyIds: string[];
    webrtcMode: WebRTCMode;
  }) => Promise<void>;
  onClose: () => void;
}

export function BulkCreateModal({
  open,
  proxies,
  defaultStartupUrl,
  onCreate,
  onClose,
}: BulkCreateModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const [count, setCount] = useState(5);
  const [namePattern, setNamePattern] = useState('Profile {n}');
  const [groupName, setGroupName] = useState('Batch');
  const [startupUrl, setStartupUrl] = useState(defaultStartupUrl);
  const [webrtcMode, setWebrtcMode] = useState<WebRTCMode>('proxy_only');
  const [mapAvailableProxies, setMapAvailableProxies] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    else if (!open && dlg.open) dlg.close();
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const proxyIds = mapAvailableProxies ? proxies.map((p) => p.id) : [];
      await onCreate({
        count,
        namePattern,
        groupName,
        startupUrl,
        proxyIds,
        webrtcMode,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="w-full max-w-lg rounded-xl border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.22)] bg-white dark:bg-[#161920]/82 dark:backdrop-blur-xl luxury-surface text-[#111318] dark:text-[#F5F6F8] p-0 shadow-xl"
    >
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)]">
        <h1 id={titleId} className="text-sm font-semibold">
          Bulk Create Profiles
        </h1>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="p-1 rounded-md hover:bg-[#F7F8FA] dark:hover:bg-white/8"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="bulk-count" className="block font-medium mb-1">
              Number of Profiles
            </label>
            <input
              id="bulk-count"
              autoFocus
              type="number"
              min={1}
              max={200}
              value={count}
              onChange={(e) => setCount(Math.max(1, Number(e.target.value) || 1))}
              className="w-full rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-3 py-1.5 text-sm font-mono"
            />
          </div>
          <div>
            <label htmlFor="bulk-pattern" className="block font-medium mb-1">
              Name Pattern ({'{n}'})
            </label>
            <input
              id="bulk-pattern"
              value={namePattern}
              onChange={(e) => setNamePattern(e.target.value)}
              className="w-full rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-3 py-1.5 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="bulk-group" className="block font-medium mb-1">
              Group
            </label>
            <input
              id="bulk-group"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              className="w-full rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="bulk-webrtc" className="block font-medium mb-1">
              WebRTC Mode
            </label>
            <select
              id="bulk-webrtc"
              value={webrtcMode}
              onChange={(e) => setWebrtcMode(e.target.value as WebRTCMode)}
              className="w-full rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-3 py-1.5 text-sm"
            >
              <option value="proxy_only">Proxy-Only (Zero Leak)</option>
              <option value="altered">Altered</option>
              <option value="real">Real</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="bulk-url" className="block font-medium mb-1">
            Startup URL
          </label>
          <input
            id="bulk-url"
            value={startupUrl}
            onChange={(e) => setStartupUrl(e.target.value)}
            className="w-full rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-3 py-1.5 text-sm font-mono"
          />
        </div>

        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={mapAvailableProxies}
            onChange={(e) => setMapAvailableProxies(e.target.checked)}
            className="accent-[#C5932C]"
          />
          <span>Map saved proxies sequentially ({proxies.length} proxies available)</span>
        </label>

        <div className="flex justify-end gap-2 pt-3 border-t border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 font-medium rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] hover:bg-[#F7F8FA] dark:hover:bg-white/8"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-1.5 font-semibold rounded-md bg-[#111318] hover:bg-[#1E232D] text-[#F6DF92] border border-[#D4AF37]/45 dark:bg-[#C5932C] dark:hover:bg-[#B08020] dark:text-[#0E1014] disabled:opacity-45 disabled:opacity-50"
          >
            {submitting ? 'Creating...' : `Create ${count} Profiles`}
          </button>
        </div>
      </form>
    </dialog>
  );
}
