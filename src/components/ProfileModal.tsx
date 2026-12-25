import { useEffect, useId, useRef, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import {
  BrowserEngineMode,
  CreateProfileInput,
  DevicePresetId,
  ExtensionView,
  FingerprintConfig,
  GpuMode,
  ProfileView,
  ProxyView,
  UpdateProfileInput,
  WebRTCMode,
} from '../../electron/shared/types';

interface ProfileModalProps {
  open: boolean;
  editingProfile: ProfileView | null;
  proxies: ProxyView[];
  extensions: ExtensionView[];
  defaultStartupUrl: string;
  defaultWidth: number;
  defaultHeight: number;
  onSave: (data: CreateProfileInput | UpdateProfileInput, isEdit: boolean) => Promise<void>;
  onClose: () => void;
}

export function ProfileModal({
  open,
  editingProfile,
  proxies,
  extensions,
  defaultStartupUrl,
  defaultWidth,
  defaultHeight,
  onSave,
  onClose,
}: ProfileModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const [name, setName] = useState('');
  const [groupName, setGroupName] = useState('Default');
  const [notes, setNotes] = useState('');
  const [proxyId, setProxyId] = useState<string>('');
  const [startupUrl, setStartupUrl] = useState(defaultStartupUrl);
  const [webrtcMode, setWebrtcMode] = useState<WebRTCMode>('proxy_only');
  const [windowWidth, setWindowWidth] = useState(defaultWidth);
  const [windowHeight, setWindowHeight] = useState(defaultHeight);
  const [extensionIds, setExtensionIds] = useState<string[]>([]);
  const [autoClearHistory, setAutoClearHistory] = useState(false);
  const [browserEngine, setBrowserEngine] = useState<BrowserEngineMode>('auto');
  const [gpuMode, setGpuMode] = useState<GpuMode>('real_hardware');
  const [devicePreset, setDevicePreset] = useState<DevicePresetId>('windows_desktop');
  const [fingerprint, setFingerprint] = useState<FingerprintConfig | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const dlg = ref.current;
    if (!dlg) return;
    if (open && !dlg.open) dlg.showModal();
    else if (!open && dlg.open) dlg.close();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    if (editingProfile) {
      setName(editingProfile.name);
      setGroupName(editingProfile.groupName);
      setNotes(editingProfile.notes);
      setProxyId(editingProfile.proxyId ?? '');
      setStartupUrl(editingProfile.startupUrl);
      setWebrtcMode(editingProfile.webrtcMode);
      setWindowWidth(editingProfile.windowWidth);
      setWindowHeight(editingProfile.windowHeight);
      setExtensionIds(editingProfile.extensionIds);
      setAutoClearHistory(Boolean(editingProfile.autoClearHistory));
      setBrowserEngine(editingProfile.fingerprint.browserEngine ?? 'auto');
      setGpuMode(editingProfile.fingerprint.gpuMode ?? 'real_hardware');
      setDevicePreset(editingProfile.fingerprint.devicePreset ?? 'windows_desktop');
      setFingerprint(editingProfile.fingerprint);
    } else {
      setName(`Profile ${Math.floor(100 + Math.random() * 900)}`);
      setGroupName('Default');
      setNotes('');
      setProxyId('');
      setStartupUrl(defaultStartupUrl);
      setWebrtcMode('proxy_only');
      setWindowWidth(defaultWidth);
      setWindowHeight(defaultHeight);
      setExtensionIds([]);
      setAutoClearHistory(false);
      setBrowserEngine('auto');
      setGpuMode('real_hardware');
      setDevicePreset('windows_desktop');
      void window.api.regenerateFingerprint(undefined, 'real_hardware', 'windows_desktop').then(setFingerprint);
    }
  }, [open, editingProfile, defaultStartupUrl, defaultWidth, defaultHeight]);

  const handleRegenerateFp = async () => {
    const fp = await window.api.regenerateFingerprint(undefined, gpuMode, devicePreset);
    setFingerprint({
      ...fp,
      devicePreset,
      browserEngine: browserEngine === 'auto' ? undefined : browserEngine,
      gpuMode,
    });
  };

  const toggleExt = (id: string) => {
    setExtensionIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: name.trim() || 'Unnamed Profile',
        groupName: groupName.trim() || 'Default',
        notes,
        proxyId: proxyId || null,
        startupUrl: startupUrl.trim() || defaultStartupUrl,
        webrtcMode,
        windowWidth,
        windowHeight,
        autoClearHistory,
        extensionIds,
        fingerprint: fingerprint
          ? {
              ...fingerprint,
              devicePreset,
              gpuMode,
              browserEngine: browserEngine === 'auto' ? undefined : browserEngine,
            }
          : undefined,
      };
      if (editingProfile) {
        await onSave({ id: editingProfile.id, ...payload }, true);
      } else {
        await onSave(payload, false);
      }
      onClose();
    } finally {
      setSaving(false);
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
      className="w-full max-w-2xl rounded-xl border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.22)] bg-white dark:bg-[#161920]/82 dark:backdrop-blur-xl luxury-surface text-[#111318] dark:text-[#F5F6F8] p-0 shadow-xl"
    >
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)]">
        <h1 id={titleId} className="text-sm font-semibold">
          {editingProfile ? `Edit Profile — ${editingProfile.name}` : 'Create Browser Profile'}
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

      <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[75vh] overflow-y-auto text-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="prof-name" className="block font-medium mb-1">
              Profile Name
            </label>
            <input
              id="prof-name"
              autoFocus
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="prof-group" className="block font-medium mb-1">
              Group / Tag
            </label>
            <input
              id="prof-group"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              className="w-full rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-3 py-1.5 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="prof-proxy" className="block font-medium mb-1">
              Assigned Proxy
            </label>
            <select
              id="prof-proxy"
              value={proxyId}
              onChange={(e) => setProxyId(e.target.value)}
              className="w-full rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-3 py-1.5 text-sm"
            >
              <option value="">Direct (No Proxy)</option>
              {proxies.map((px) => (
                <option key={px.id} value={px.id}>
                  [{px.protocol.toUpperCase()}] {px.host}:{px.port}
                  {px.countryCode ? ` (${px.countryCode})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="prof-webrtc" className="block font-medium mb-1">
              WebRTC Mode
            </label>
            <select
              id="prof-webrtc"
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

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label htmlFor="prof-url" className="block font-medium mb-1">
              Startup URL
            </label>
            <input
              id="prof-url"
              value={startupUrl}
              onChange={(e) => setStartupUrl(e.target.value)}
              className="w-full rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-3 py-1.5 text-sm font-mono"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="prof-w" className="block font-medium mb-1">
                Width
              </label>
              <input
                id="prof-w"
                type="number"
                min={640}
                value={windowWidth}
                onChange={(e) => setWindowWidth(Number(e.target.value) || 1280)}
                className="w-full rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-2.5 py-1.5 text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="prof-h" className="block font-medium mb-1">
                Height
              </label>
              <input
                id="prof-h"
                type="number"
                min={480}
                value={windowHeight}
                onChange={(e) => setWindowHeight(Number(e.target.value) || 820)}
                className="w-full rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-2.5 py-1.5 text-sm font-mono"
              />
            </div>
          </div>
        </div>

        <div>
          <label htmlFor="prof-notes" className="block font-medium mb-1">
            Notes
          </label>
          <input
            id="prof-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Account notes or purpose..."
            className="w-full rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-3 py-1.5 text-sm"
          />
        </div>

        <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={autoClearHistory}
            onChange={(e) => setAutoClearHistory(e.target.checked)}
            className="accent-[#C5932C]"
          />
          <span>Auto-clear browsing history &amp; cookies when this profile closes</span>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="prof-preset" className="block font-medium mb-1">
              Device Preset
            </label>
            <select
              id="prof-preset"
              value={devicePreset}
              onChange={(e) => {
                const nextPreset = e.target.value as DevicePresetId;
                setDevicePreset(nextPreset);
                void window.api.regenerateFingerprint(undefined, gpuMode, nextPreset).then((fp) =>
                  setFingerprint({
                    ...fp,
                    devicePreset: nextPreset,
                    gpuMode,
                    browserEngine: browserEngine === 'auto' ? undefined : browserEngine,
                  })
                );
              }}
              className="w-full rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-3 py-1.5 text-xs"
            >
              <option value="windows_desktop">Desktop Windows (Real Match)</option>
              <option value="macos_desktop">Desktop macOS (MacIntel)</option>
              <option value="android_mobile">Mobile Android (Pixel 8)</option>
              <option value="iphone_ios">Mobile iPhone (iOS 17)</option>
              <option value="ipad_tablet">Tablet iPad (iPadOS 17)</option>
            </select>
          </div>
          <div>
            <label htmlFor="prof-engine" className="block font-medium mb-1">
              Browser Engine
            </label>
            <select
              id="prof-engine"
              value={browserEngine}
              onChange={(e) => setBrowserEngine(e.target.value as BrowserEngineMode)}
              className="w-full rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-3 py-1.5 text-xs"
            >
              <option value="auto">Use Global Setting</option>
              <option value="core">ZRC Browser Core (Zero-CDP)</option>
              <option value="system_chrome">System Google Chrome (Native Ultra-Trust — Widevine DRM)</option>
            </select>
          </div>
          <div>
            <label htmlFor="prof-gpumode" className="block font-medium mb-1" title="Real Hardware Match prevents WebGL shader-limit contradictions on strict enterprise fraud filters.">
              GPU / WebGL Mode
            </label>
            <select
              id="prof-gpumode"
              value={gpuMode}
              onChange={(e) => {
                const next = e.target.value as GpuMode;
                setGpuMode(next);
                void window.api.regenerateFingerprint(undefined, next, devicePreset).then((fp) =>
                  setFingerprint({
                    ...fp,
                    devicePreset,
                    gpuMode: next,
                    browserEngine: browserEngine === 'auto' ? undefined : browserEngine,
                  })
                );
              }}
              className="w-full rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-3 py-1.5 text-xs"
            >
              <option value="real_hardware">Real Hardware Match (Recommended)</option>
              <option value="custom_spoof">Custom GPU Spoof</option>
            </select>
          </div>
        </div>

        {fingerprint && (
          <div className="rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] p-3">
            <div className="flex items-center justify-between mb-2">
              <span className="font-semibold">Persistent Anti-Detect Fingerprint</span>
              <button
                type="button"
                onClick={() => void handleRegenerateFp()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] hover:bg-[#E4E7EC]/60 dark:hover:bg-white/8"
              >
                <RefreshCw className="w-3 h-3" />
                Regenerate
              </button>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] font-mono text-[#4B5563] dark:text-[#9CA3AF]">
              <div>Seed: {fingerprint.seed}</div>
              <div>
                Screen: {fingerprint.screenWidth}x{fingerprint.screenHeight} @ {fingerprint.devicePixelRatio}x
              </div>
              <div>
                CPU/RAM: {fingerprint.hardwareConcurrency} cores / {fingerprint.deviceMemory} GB
              </div>
              <div>Chrome Major: v{fingerprint.chromeMajor} (Win {fingerprint.osVersion})</div>
              <div className="col-span-2 truncate">WebGL: {fingerprint.webglRenderer}</div>
            </div>
          </div>
        )}

        {extensions.length > 0 && (
          <div>
            <div className="font-medium mb-1.5">Assigned Extensions</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {extensions.map((ext) => (
                <label
                  key={ext.id}
                  className="flex items-center gap-2 p-2 rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={extensionIds.includes(ext.id)}
                    onChange={() => toggleExt(ext.id)}
                    className="accent-[#C5932C]"
                  />
                  <span className="truncate font-medium">{ext.name}</span>
                  <span className="text-[#6B7280] ml-auto">v{ext.version}</span>
                </label>
              ))}
            </div>
          </div>
        )}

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
            disabled={saving}
            className="px-4 py-1.5 font-semibold rounded-md bg-[#111318] hover:bg-[#1E232D] text-[#F6DF92] border border-[#D4AF37]/45 dark:bg-[#C5932C] dark:hover:bg-[#B08020] dark:text-[#0E1014] disabled:opacity-45 disabled:opacity-50"
          >
            {saving ? 'Saving...' : editingProfile ? 'Save Changes' : 'Create Profile'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
