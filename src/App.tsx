import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import {
  AppSettings,
  AutoSyncStatus,
  BatchProgressEvent,
  BrowserCoreProgress,
  BrowserCoreStatus,
  CreateProfileInput,
  CreateProxyInput,
  DetectedBrowser,
  DiagnosticsInfo,
  ExtensionView,
  ProfileRuntimeState,
  ProfileView,
  ProxyView,
  QuickBatchRequest,
  RemoteControlState,
  SyncState,
  SystemMetrics,
  UpdateProfileInput,
  UpdaterState,
  WebRTCMode,
} from '../electron/shared/types';
import { BulkCreateModal } from './components/BulkCreateModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ProfileModal } from './components/ProfileModal';
import { NavTab, Sidebar } from './components/Sidebar';
import { ToastContainer, ToastMessage } from './components/Toast';
import { TopBar } from './components/TopBar';
import { AutoUpdateStrip } from './components/AutoUpdateStrip';
import { DashboardPage } from './pages/DashboardPage';

const ProfilesPage = lazy(() =>
  import('./pages/ProfilesPage').then((m) => ({ default: m.ProfilesPage }))
);
const ProxiesPage = lazy(() =>
  import('./pages/ProxiesPage').then((m) => ({ default: m.ProxiesPage }))
);
const ExtensionsPage = lazy(() =>
  import('./pages/ExtensionsPage').then((m) => ({ default: m.ExtensionsPage }))
);
const BulkLauncherPage = lazy(() =>
  import('./pages/BulkLauncherPage').then((m) => ({ default: m.BulkLauncherPage }))
);
const DiagnosticsPage = lazy(() =>
  import('./pages/DiagnosticsPage').then((m) => ({ default: m.DiagnosticsPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);

const DEFAULT_SETTINGS: AppSettings = {
  browserPath: '',
  browserEngine: 'auto',
  gpuMode: 'real_hardware',
  bypassBridgeForNoAuthProxies: false,
  launchDelayMs: 1500,
  maxConcurrentLaunches: 1,
  defaultWindowWidth: 1280,
  defaultWindowHeight: 820,
  defaultStartupUrl: 'https://iphey.com/',
  autoTileWindows: false,
  windowMode: 'normal',
  preLaunchProxyGuard: true,
  autoSyncProxyGeo: true,
  autoClearHistoryDefault: false,
  autoRotateIdentityOnLaunch: false,
  dailyAutoRefreshIntel: true,
  theme: 'light',
  sidebarCollapsed: false,
};

const TAB_TITLES: Record<NavTab, string> = {
  dashboard: 'Quick Launch',
  profiles: 'Browser Profiles',
  proxies: 'Proxy Manager',
  extensions: 'Extension Manager',
  bulk: 'Bulk Launcher & URL Controller',
  diagnostics: 'Privacy & Leak Diagnostics',
  settings: 'Settings & Backup',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [detectedBrowsers, setDetectedBrowsers] = useState<DetectedBrowser[]>([]);
  const [profiles, setProfiles] = useState<ProfileView[]>([]);
  const [proxies, setProxies] = useState<ProxyView[]>([]);
  const [extensions, setExtensions] = useState<ExtensionView[]>([]);
  const [diagnosticsInfo, setDiagnosticsInfo] = useState<DiagnosticsInfo | null>(null);
  const [batchProgress, setBatchProgress] = useState<BatchProgressEvent | null>(null);
  const [browserCoreStatus, setBrowserCoreStatus] = useState<BrowserCoreStatus | null>(null);
  const [browserCoreProgress, setBrowserCoreProgress] = useState<BrowserCoreProgress | null>(null);
  const [updaterState, setUpdaterState] = useState<UpdaterState | null>(null);
  const [autoSyncStatus, setAutoSyncStatus] = useState<AutoSyncStatus | null>(null);
  const [remoteStatus, setRemoteStatus] = useState<RemoteControlState | null>(null);
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const [accessKeyInput, setAccessKeyInput] = useState('');
  const [checkingRemote, setCheckingRemote] = useState(false);
  const [syncState, setSyncState] = useState<SyncState | null>(null);
  const [manualCheckSeq, setManualCheckSeq] = useState(0);
  const [limitAlert, setLimitAlert] = useState<string | null>(null);
  const [trimmingRam, setTrimmingRam] = useState(false);
  const [metrics, setMetrics] = useState<SystemMetrics>({
    runningCount: 0,
    queuedCount: 0,
    appRamMb: 0,
    profilesRamMb: 0,
    browserMemoryMb: 0,
    systemFreeRamMb: 4096,
    systemTotalRamMb: 8192,
    systemUsedRamMb: 4096,
    otherWindowsRamMb: 4096,
    cpuLoadPercent: 0,
    activeProxyBridges: 0,
  });

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<ProfileView | null>(null);
  const [bulkCreateOpen, setBulkCreateOpen] = useState(false);
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    description: string;
    onConfirm: () => Promise<void>;
  }>({ open: false, title: '', description: '', onConfirm: async () => {} });

  const addToast = useCallback((type: ToastMessage['type'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-4), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const wrapAction = useCallback(
    async <T,>(fn: () => Promise<T>, successMsg?: string): Promise<T | undefined> => {
      try {
        const res = await fn();
        if (successMsg) addToast('success', successMsg);
        return res;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('Profile limit reached (100/100)') || msg.includes('100/100')) {
          setLimitAlert(msg);
        }
        addToast('error', msg);
        return undefined;
      }
    },
    [addToast]
  );

  const refreshAll = useCallback(async () => {
    const [s, browsers, coreStatus, upState, intelState, remState, profs, px, exts, diag, m, syn] = await Promise.all([
      window.api.getSettings(),
      window.api.detectBrowsers(),
      window.api.getBrowserCoreStatus(),
      window.api.getUpdaterStatus(),
      window.api.getAutoSyncStatus(),
      window.api.getRemoteStatus(),
      window.api.listProfiles(),
      window.api.listProxies(),
      window.api.listExtensions(),
      window.api.getDiagnosticsInfo(),
      window.api.getSystemMetrics(),
      window.api.getSyncState(),
    ]);
    setSettings(s);
    setDetectedBrowsers(browsers);
    setBrowserCoreStatus(coreStatus);
    if (upState) setUpdaterState(upState);
    if (intelState) setAutoSyncStatus(intelState);
    if (remState) setRemoteStatus(remState);
    setProfiles(profs);
    setProxies(px);
    setExtensions(exts);
    setDiagnosticsInfo(diag);
    setMetrics(m);
    if (syn) setSyncState(syn);
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'light');
    root.classList.add(settings.theme);
  }, [settings.theme]);

  const handleToggleSidebar = useCallback(() => {
    setSettings((prev) => {
      const nextCollapsed = !prev.sidebarCollapsed;
      void window.api.updateSettings({ sidebarCollapsed: nextCollapsed }).catch(() => {});
      return { ...prev, sidebarCollapsed: nextCollapsed };
    });
  }, []);

  // Ctrl+B shortcut & responsive compact auto-collapse on narrow (<1080px) viewports
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        handleToggleSidebar();
      }
    };
    const onResize = () => {
      if (window.innerWidth < 1080) {
        setSettings((prev) => (prev.sidebarCollapsed ? prev : { ...prev, sidebarCollapsed: true }));
      }
    };
    onResize();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
    };
  }, [handleToggleSidebar]);

  useEffect(() => {
    const unsubRuntime = window.api.onRuntimeUpdate((states: ProfileRuntimeState[]) => {
      const map = new Map(states.map((s) => [s.profileId, s]));
      setProfiles((prev) =>
        prev.map((p) => {
          const nextRuntime = map.get(p.id);
          return nextRuntime ? { ...p, runtime: nextRuntime } : p;
        })
      );
    });
    const unsubBatch = window.api.onBatchProgress((ev) => {
      if (ev.status === 'completed' || ev.status === 'cancelled') {
        setBatchProgress(null);
      } else {
        setBatchProgress(ev);
      }
    });
    const unsubProfiles = window.api.onProfilesChanged(() => {
      void window.api.listProfiles().then(setProfiles);
      void window.api.listExtensions().then(setExtensions);
    });
    const unsubProxies = window.api.onProxiesChanged(() => {
      void window.api.listProxies().then(setProxies);
    });
    const unsubCore = window.api.onBrowserCoreProgress((ev) => {
      setBrowserCoreProgress(ev);
      if (ev.stage === 'ready' || ev.stage === 'error') {
        setTimeout(() => {
          setBrowserCoreProgress((cur) => (cur?.stage === ev.stage ? null : cur));
        }, 4000);
      }
    });
    const unsubUpdater = window.api.onUpdaterStatus((st) => {
      setUpdaterState(st);
    });
    const unsubAutoSync = window.api.onAutoSyncStatus((st) => {
      setAutoSyncStatus(st);
    });
    const unsubRemote = window.api.onRemoteStatus((st) => {
      setRemoteStatus(st);
      if (st.notice) setNoticeDismissed(false);
    });
    const unsubSync = window.api.onSyncState((st) => {
      setSyncState(st);
    });

    // Pause lightweight 5s polling when ZRC Browser is minimized/hidden so idle CPU stays ~0-1%
    const pollMetrics = () => {
      if (document.hidden) return;
      void window.api.getSystemMetrics().then(setMetrics).catch(() => {});
    };
    const interval = setInterval(pollMetrics, 5000);
    const onVisChange = () => {
      if (!document.hidden) {
        void window.api.getSystemMetrics().then(setMetrics).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      unsubRuntime();
      unsubBatch();
      unsubProfiles();
      unsubProxies();
      unsubCore();
      unsubUpdater();
      unsubAutoSync();
      unsubRemote();
      unsubSync();
      document.removeEventListener('visibilitychange', onVisChange);
      clearInterval(interval);
    };
  }, []);

  const handleToggleTheme = () => {
    const next = settings.theme === 'dark' ? 'light' : 'dark';
    void wrapAction(async () => {
      const updated = await window.api.updateSettings({ theme: next });
      setSettings(updated);
    });
  };

  const handleTrimRam = async () => {
    setTrimmingRam(true);
    try {
      const res = await wrapAction(() => window.api.trimRam());
      if (res) {
        const m = await window.api.getSystemMetrics();
        setMetrics(m);
        addToast(
          'success',
          `Trimmed ${res.trimmedProcesses} process(es): Profiles RAM ${res.beforeMb} MB → ${res.afterMb} MB`
        );
      }
    } finally {
      setTrimmingRam(false);
    }
  };

  const handleInstallBrowserCore = async () => {
    const status = await wrapAction(
      () => window.api.installBrowserCore(),
      'ZRC Browser Core installed and activated as primary engine'
    );
    if (status) {
      setBrowserCoreStatus(status);
      await refreshAll();
    }
  };

  const handleStartSyncGroup = async (ids: string[]) => {
    if (ids.length < 2) {
      addToast('error', 'Launch at least 2 profiles to start the Synchronizer');
      return;
    }
    const res = await wrapAction(() =>
      window.api.startSync({
        masterProfileId: ids[0],
        followerProfileIds: ids.slice(1),
        humanize: false,
        smartTarget: true,
        autoMaster: true,
        autoGrid: true,
      })
    );
    if (res) {
      setSyncState(res);
      addToast('success', `Synchronizer started (${res.followerProfileIds.length + 1} windows synced, F8 to pause)`);
    }
  };

  const handleCheckAllUpdates = useCallback(async () => {
    setManualCheckSeq((n) => n + 1);
    const [intelRes, upRes] = await Promise.all([
      window.api.syncIntelligenceNow().catch(() => null),
      window.api.checkForUpdates().catch(() => null),
    ]);
    if (intelRes) setAutoSyncStatus(intelRes);
    if (upRes) setUpdaterState(upRes);
  }, []);

  const handleToggleSynchronizer = async () => {
    if (syncState?.active) {
      const stopped = await wrapAction(() => window.api.stopSync(), 'Synchronizer stopped');
      if (stopped) setSyncState(stopped);
      return;
    }
    const runningIds = profiles.filter((p) => p.runtime.status === 'running').map((p) => p.id);
    await handleStartSyncGroup(runningIds);
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#F7F8FA] dark:bg-[#0E1014] text-[#0F172A] dark:text-[#F5F6F8]">
      <Sidebar
        activeTab={activeTab}
        collapsed={Boolean(settings.sidebarCollapsed)}
        onToggleCollapse={handleToggleSidebar}
        onSelect={setActiveTab}
        updaterState={updaterState}
        autoSyncStatus={autoSyncStatus}
        counts={{
          profiles: profiles.length,
          running: metrics.runningCount,
          proxies: proxies.length,
          extensions: extensions.filter((e) => e.enabled).length,
        }}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          title={TAB_TITLES[activeTab]}
          sidebarCollapsed={Boolean(settings.sidebarCollapsed)}
          onToggleSidebar={handleToggleSidebar}
          metrics={metrics}
          syncState={syncState}
          autoSyncStatus={autoSyncStatus}
          updaterState={updaterState}
          theme={settings.theme}
          trimmingRam={trimmingRam}
          onToggleTheme={handleToggleTheme}
          onTrimRam={() => void handleTrimRam()}
          onToggleSynchronizer={() => void handleToggleSynchronizer()}
          onCheckAllUpdates={() => void handleCheckAllUpdates()}
          onStopAll={() => {
            setBatchProgress(null);
            void wrapAction(() => window.api.stopAllProfiles(), 'Stopped all running browsers');
          }}
        />

        <AutoUpdateStrip
          autoSyncStatus={autoSyncStatus}
          browserCoreProgress={browserCoreProgress}
          updaterState={updaterState}
          manualCheckSeq={manualCheckSeq}
          onInstallNow={() => void window.api.installUpdateNow()}
          onRetryCheck={() => void handleCheckAllUpdates()}
        />

        {remoteStatus?.notice && !noticeDismissed && (
          <div className="px-4 py-2 border-b border-[#E9D8A6] dark:border-[#D4AF37]/30 bg-[#FBF7EC] dark:bg-[#232018] flex items-center justify-between gap-3 text-xs">
            <span className="font-semibold text-[#92620A] dark:text-[#F6DF92] truncate">
              {remoteStatus.notice}
            </span>
            <button
              type="button"
              onClick={() => setNoticeDismissed(true)}
              className="text-[11px] font-medium text-[#92620A] dark:text-[#E5C158] hover:underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {limitAlert && (
          <div className="px-4 py-2.5 border-b border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-[#2A1417] flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="font-semibold text-[#991B1B] dark:text-red-200">{limitAlert}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('profiles');
                  setLimitAlert(null);
                }}
                className="px-3 py-1 rounded-md bg-[#B91C1C] hover:bg-[#991B1B] text-white font-semibold"
              >
                Open Browser Profiles
              </button>
              <button
                type="button"
                onClick={() => setLimitAlert(null)}
                className="px-2 py-1 text-[#991B1B] dark:text-red-200 hover:underline"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-4 lg:p-5">
          <Suspense fallback={<div className="p-6 text-xs text-[#64748B]">Loading view...</div>}>
          {activeTab === 'dashboard' && (
            <DashboardPage
              profiles={profiles}
              proxies={proxies}
              extensions={extensions}
              metrics={metrics}
              batchProgress={batchProgress}
              browserCoreStatus={browserCoreStatus}
              browserCoreProgress={browserCoreProgress}
              onInstallBrowserCore={handleInstallBrowserCore}
              onQuickBatchLaunch={async (req: QuickBatchRequest) => {
                const res = await wrapAction(() => window.api.quickBatchLaunch(req));
                if (res) {
                  addToast(
                    'success',
                    `Created ${res.createdProfileIds.length} profile(s) & launched ${res.launchedCount} window(s)`
                  );
                  for (const w of res.warnings) addToast('info', w);
                  await refreshAll();
                }
              }}
              onStopAll={async () => {
                setBatchProgress(null);
                await wrapAction(() => window.api.stopAllProfiles(), 'Closed all running browsers');
              }}
              onCancelBatch={async () => {
                setBatchProgress(null);
                await window.api.cancelBatch();
                addToast('info', 'Batch launch queue cancelled');
              }}
              onResumeBatch={async () => {
                await window.api.resumeBatch();
                addToast('info', 'Continuing batch launch');
              }}
              onCleanQuickSessions={async () => {
                const count = await wrapAction(() => window.api.cleanQuickSessions());
                if (count !== undefined) {
                  addToast('success', `Cleaned ${count} closed quick session(s)`);
                }
              }}
              onQuickAddProfile={async () => {
                const created = await wrapAction(() => window.api.quickAddProfile());
                if (created) {
                  addToast('success', `Created ${created.name}`);
                  setActiveTab('profiles');
                }
              }}
              onLaunchProfile={async (id) => {
                await wrapAction(() => window.api.launchProfile(id));
              }}
              onStopProfile={async (id) => {
                await wrapAction(() => window.api.stopProfile(id));
              }}
              onNavigateProfiles={() => setActiveTab('profiles')}
            />
          )}

          {activeTab === 'profiles' && (
            <ProfilesPage
              profiles={profiles}
              proxies={proxies}
              extensions={extensions}
              onQuickAdd={async () => {
                const created = await wrapAction(() => window.api.quickAddProfile());
                if (created) addToast('success', `Created ${created.name}`);
              }}
              onOpenCreate={() => {
                setEditingProfile(null);
                setProfileModalOpen(true);
              }}
              onOpenBulkCreate={() => setBulkCreateOpen(true)}
              onOpenEdit={(prof) => {
                setEditingProfile(prof);
                setProfileModalOpen(true);
              }}
              onLaunch={async (id) => {
                await wrapAction(() => window.api.launchProfile(id));
              }}
              onStop={async (id) => {
                await wrapAction(() => window.api.stopProfile(id));
              }}
              onDuplicate={async (id) => {
                await wrapAction(() => window.api.duplicateProfile(id), 'Profile duplicated');
              }}
              onOpenFolder={async (id) => {
                await wrapAction(() => window.api.openProfileFolder(id));
              }}
              onClearCache={async (id) => {
                await wrapAction(() => window.api.clearProfileCache(id), 'Profile cache cleared');
              }}
              onClearSiteData={async (ids) => {
                await wrapAction(
                  () => window.api.clearProfilesSiteData(ids),
                  `Cleared browsing history & cookies for ${ids.length} profile(s)`
                );
              }}
              onRotateIdentity={async (ids) => {
                await wrapAction(
                  () => window.api.rotateProfileIdentity(ids),
                  `Generated fresh identity & wiped site data for ${ids.length} profile(s)`
                );
              }}
              onWarmUp={async (ids) => {
                addToast('info', `Warming up ${ids.length} profile(s) on mainstream websites...`);
                for (const id of ids) {
                  const res = await wrapAction(() => window.api.warmUpProfile(id));
                  if (res) {
                    const name = profiles.find((p) => p.id === id)?.name ?? 'Profile';
                    addToast(
                      'success',
                      `Warmed up ${name}: visited ${res.visitedCount} trusted sites (${Math.round(res.durationMs / 1000)}s)`
                    );
                  }
                }
              }}
              onDeleteProfiles={(ids) => {
                setConfirmState({
                  open: true,
                  title: `Delete ${ids.length} Profile(s)?`,
                  description:
                    'This permanently removes the selected profile records and their isolated user-data directories, cookies, and sessions.',
                  onConfirm: async () => {
                    await wrapAction(() => window.api.deleteProfiles(ids), `Deleted ${ids.length} profile(s)`);
                    setConfirmState((prev) => ({ ...prev, open: false }));
                  },
                });
              }}
              onBulkLaunch={async (ids) => {
                await wrapAction(() => window.api.launchProfilesBatch(ids));
              }}
              onBulkStop={async (ids) => {
                await wrapAction(() => window.api.stopProfilesBatch(ids), 'Stopped selected profiles');
              }}
              onBulkOpenUrl={async (ids, url) => {
                await wrapAction(() => window.api.openUrlInProfiles(ids, [url]), 'Opened URL in selected profiles');
              }}
              onAssignProxiesSequentially={async (profileIds, proxyIds) => {
                await wrapAction(
                  () => window.api.assignProxiesSequentially(profileIds, proxyIds),
                  'Assigned proxies sequentially'
                );
              }}
              onAssignExtension={async (extId, profileIds) => {
                await wrapAction(
                  () => window.api.assignExtensionToProfiles(extId, profileIds),
                  'Assigned extension to selected profiles'
                );
              }}
              onPasteProxyForProfile={async (profileId, proxyText) => {
                const updated = await wrapAction(() => window.api.pasteAndAssignProxy(profileId, proxyText));
                if (updated?.proxy) {
                  if (updated.proxy.status === 'connected') {
                    addToast(
                      'success',
                      `Proxy live (${updated.proxy.protocol.toUpperCase()}): ${updated.proxy.exitIp ?? updated.proxy.host} (${updated.proxy.countryCode ?? '?'}, ${updated.proxy.latencyMs}ms)`
                    );
                  } else {
                    addToast(
                      'error',
                      `Proxy saved (${updated.proxy.status}): ${updated.proxy.errorMessage ?? 'Connection failed'}`
                    );
                  }
                }
              }}
              onRecheckProxy={async (proxyId) => {
                const res = await wrapAction(() => window.api.testProxy(proxyId));
                if (res) {
                  addToast(
                    res.status === 'connected' ? 'success' : 'error',
                    res.status === 'connected'
                      ? `Verified ${res.exitIp} (${res.countryCode ?? '?'}, ${res.latencyMs}ms)`
                      : `Proxy ${res.status}: ${res.errorMessage ?? 'Unreachable'}`
                  );
                }
              }}
              onRemoveProfileProxy={async (profileId) => {
                await wrapAction(
                  () => window.api.updateProfile({ id: profileId, proxyId: null }),
                  'Removed proxy from profile'
                );
              }}
              onUpdateProfileUrl={async (profileId, startupUrl) => {
                await wrapAction(
                  () => window.api.updateProfile({ id: profileId, startupUrl }),
                  'Updated target URL'
                );
              }}
              onStartSyncSelected={handleStartSyncGroup}
            />
          )}

          {activeTab === 'proxies' && (
            <ProxiesPage
              proxies={proxies}
              onImportProxies={async (text) => {
                const res = await wrapAction(() => window.api.importProxies(text));
                if (res) {
                  addToast(
                    'success',
                    `Imported ${res.created.length} proxy(ies)${
                      res.invalidCount > 0 ? ` (${res.invalidCount} malformed skipped)` : ''
                    }`
                  );
                }
              }}
              onCreateProxy={async (input: CreateProxyInput) => {
                await wrapAction(() => window.api.createProxy(input), 'Proxy saved');
              }}
              onTestProxy={async (id) => {
                const res = await wrapAction(() => window.api.testProxy(id));
                if (res) {
                  addToast(
                    res.status === 'connected' ? 'success' : 'error',
                    res.status === 'connected'
                      ? `Connected (${res.detectedProtocol?.toUpperCase() ?? ''}): ${res.exitIp} (${res.countryCode ?? '?'}, ${res.latencyMs}ms)`
                      : `Proxy failed (${res.status}): ${res.errorMessage ?? 'Unreachable'}`
                  );
                }
              }}
              onTestAllProxies={async (ids) => {
                const res = await wrapAction(() => window.api.testAllProxies(ids));
                if (res) {
                  const ok = res.filter((r) => r.status === 'connected').length;
                  addToast('info', `Proxy check finished: ${ok}/${res.length} connected`);
                }
              }}
              onDeleteProxies={(ids) => {
                setConfirmState({
                  open: true,
                  title: `Delete ${ids.length} Proxy(ies)?`,
                  description: 'Assigned profiles will revert to Direct (no proxy) connection.',
                  onConfirm: async () => {
                    await wrapAction(() => window.api.deleteProxies(ids), `Deleted ${ids.length} proxy(ies)`);
                    setConfirmState((prev) => ({ ...prev, open: false }));
                  },
                });
              }}
              onExportProxies={async (ids) => {
                const text = await wrapAction(() => window.api.exportProxiesText(ids));
                if (text !== undefined) {
                  await navigator.clipboard.writeText(text);
                  addToast('success', 'Copied exported proxies to clipboard');
                }
              }}
            />
          )}

          {activeTab === 'extensions' && (
            <ExtensionsPage
              extensions={extensions}
              profiles={profiles}
              onAddExtension={async () => {
                const added = await wrapAction(() => window.api.pickAndAddExtension());
                if (added) {
                  addToast('success', `Loaded extension: ${added.name} v${added.version}`);
                  setExtensions(await window.api.listExtensions());
                }
              }}
              onToggleExtension={async (id, enabled) => {
                await wrapAction(() => window.api.toggleExtension(id, enabled));
                setExtensions(await window.api.listExtensions());
              }}
              onDeleteExtension={async (id) => {
                await wrapAction(() => window.api.deleteExtension(id), 'Extension removed');
                setExtensions(await window.api.listExtensions());
              }}
              onAssignToProfiles={async (extId, profileIds) => {
                await wrapAction(
                  () => window.api.assignExtensionToProfiles(extId, profileIds),
                  `Assigned extension to ${profileIds.length} profile(s)`
                );
                setExtensions(await window.api.listExtensions());
              }}
            />
          )}

          {activeTab === 'bulk' && (
            <BulkLauncherPage
              profiles={profiles}
              batchProgress={batchProgress}
              syncState={syncState}
              onLaunchBatch={async (ids, overrideUrls) => {
                await wrapAction(() => window.api.launchProfilesBatch(ids, overrideUrls));
              }}
              onStopAll={async () => {
                await wrapAction(() => window.api.stopAllProfiles(), 'Closed all running browsers');
              }}
              onRestartBatch={async (ids) => {
                await wrapAction(() => window.api.restartProfilesBatch(ids), 'Restarted profiles');
              }}
              onTileWindows={async (ids) => {
                const count = await wrapAction(() => window.api.tileWindows(ids));
                if (count !== undefined) addToast('info', `Tiled ${count} window(s)`);
              }}
              onOpenUrls={async (ids, urls) => {
                await wrapAction(() => window.api.openUrlInProfiles(ids, urls), 'Dispatched URLs to profiles');
              }}
              onStartSync={handleStartSyncGroup}
              onStopSync={async () => {
                const st = await wrapAction(() => window.api.stopSync(), 'Synchronizer stopped');
                if (st) setSyncState(st);
              }}
              onCancelBatch={async () => {
                await window.api.cancelBatch();
                addToast('info', 'Batch launch cancelled');
              }}
              onResumeBatch={async () => {
                await window.api.resumeBatch();
                addToast('info', 'Continuing batch launch');
              }}
            />
          )}

          {activeTab === 'diagnostics' && (
            <DiagnosticsPage
              profiles={profiles}
              diagnosticsInfo={diagnosticsInfo}
              onLaunchUrl={async (profileId, url) => {
                await wrapAction(() => window.api.launchProfile(profileId, url));
              }}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsPage
              settings={settings}
              detectedBrowsers={detectedBrowsers}
              browserCoreStatus={browserCoreStatus}
              browserCoreProgress={browserCoreProgress}
              updaterState={updaterState}
              autoSyncStatus={autoSyncStatus}
              onSyncIntelligenceNow={async () => {
                const st = await wrapAction(() => window.api.syncIntelligenceNow(), 'Intelligence & Core checked cleanly');
                if (st) setAutoSyncStatus(st);
                await refreshAll();
              }}
              onInstallBrowserCore={handleInstallBrowserCore}
              onCheckUpdates={async () => {
                const st = await wrapAction(() => window.api.checkForUpdates());
                if (st) setUpdaterState(st);
              }}
              onInstallUpdate={() => void window.api.installUpdateNow()}
              onInstallFromFile={async () => {
                await wrapAction(() => window.api.installUpdateFromFile());
              }}
              onSaveFeedUrl={async (url) => {
                const st = await wrapAction(() => window.api.setUpdateFeedUrl(url), 'Update URL saved');
                if (st) setUpdaterState(st);
              }}
              onSaveSettings={async (partial) => {
                const updated = await wrapAction(
                  () => window.api.updateSettings(partial),
                  'Settings saved'
                );
                if (updated) setSettings(updated);
              }}
              onPickBrowser={() => window.api.pickBrowserExecutable()}
              onRefreshBrowsers={async () => {
                const found = await window.api.detectBrowsers();
                setDetectedBrowsers(found);
                addToast('info', `Detected ${found.length} browser installation(s)`);
              }}
              onExportBackup={async () => {
                const res = await wrapAction(() => window.api.exportBackup());
                if (res) {
                  addToast(
                    'success',
                    `Backup exported (${res.profileCount} profiles, ${res.proxyCount} proxies)`
                  );
                }
              }}
              onImportBackup={async () => {
                const res = await wrapAction(() => window.api.importBackup());
                if (res) {
                  addToast(
                    'success',
                    `Restored ${res.profileCount} profiles & ${res.proxyCount} proxies from backup`
                  );
                  await refreshAll();
                }
              }}
            />
          )}
          </Suspense>
        </main>
      </div>

      <ProfileModal
        open={profileModalOpen}
        editingProfile={editingProfile}
        proxies={proxies}
        extensions={extensions}
        defaultStartupUrl={settings.defaultStartupUrl}
        defaultWidth={settings.defaultWindowWidth}
        defaultHeight={settings.defaultWindowHeight}
        onSave={async (data, isEdit) => {
          if (isEdit) {
            await wrapAction(
              () => window.api.updateProfile(data as UpdateProfileInput),
              'Profile updated'
            );
          } else {
            await wrapAction(
              () => window.api.createProfile(data as CreateProfileInput),
              'Profile created'
            );
          }
        }}
        onClose={() => setProfileModalOpen(false)}
      />

      <BulkCreateModal
        open={bulkCreateOpen}
        proxies={proxies}
        defaultStartupUrl={settings.defaultStartupUrl}
        onCreate={async (input: {
          count: number;
          namePattern: string;
          groupName: string;
          startupUrl: string;
          proxyIds: string[];
          webrtcMode: WebRTCMode;
        }) => {
          await wrapAction(
            () => window.api.bulkCreateProfiles(input),
            `Created ${input.count} profiles`
          );
        }}
        onClose={() => setBulkCreateOpen(false)}
      />

      <ConfirmDialog
        open={confirmState.open}
        title={confirmState.title}
        description={confirmState.description}
        confirmLabel="Delete"
        destructive
        onConfirm={() => void confirmState.onConfirm()}
        onCancel={() => setConfirmState((prev) => ({ ...prev, open: false }))}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />

      {remoteStatus?.locked && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#D4AF37]/45 bg-white dark:bg-[#161920] p-6 shadow-2xl space-y-4">
            <div className="text-center space-y-1.5">
              <div className="inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#FBF7EC] text-[#92620A] border border-[#E9D8A6] dark:bg-[#D4AF37]/15 dark:text-[#F6DF92] dark:border-[#D4AF37]/30">
                ZRC Browser · Access Control
              </div>
              <h2 className="text-base font-bold text-[#0F172A] dark:text-[#F5F6F8]">
                {!remoteStatus.appEnabled ? 'Application Paused' : 'Access Key Required'}
              </h2>
              <p className="text-xs text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
                {remoteStatus.lockMessage || 'Access is currently restricted by the administrator.'}
              </p>
            </div>

            {remoteStatus.appEnabled && remoteStatus.requireAccessKey && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!accessKeyInput.trim()) return;
                  setCheckingRemote(true);
                  void window.api
                    .submitRemoteAccessKey(accessKeyInput.trim())
                    .then((st) => {
                      if (st) setRemoteStatus(st);
                    })
                    .finally(() => setCheckingRemote(false));
                }}
                className="space-y-2.5"
              >
                <input
                  type="text"
                  value={accessKeyInput}
                  onChange={(e) => setAccessKeyInput(e.target.value)}
                  placeholder="Enter access key..."
                  className="w-full rounded-lg border border-[#D5DCE6] dark:border-white/15 bg-[#F7F8FA] dark:bg-[#0E1014] px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#D4AF37]"
                />
                <button
                  type="submit"
                  disabled={checkingRemote || !accessKeyInput.trim()}
                  className="w-full py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-[#F6DF92] border border-[#D4AF37]/45 dark:bg-[#C5932C] dark:text-[#0E1014] text-xs font-bold disabled:opacity-50"
                >
                  {checkingRemote ? 'Verifying...' : 'Unlock ZRC Browser'}
                </button>
              </form>
            )}

            <button
              type="button"
              disabled={checkingRemote}
              onClick={() => {
                setCheckingRemote(true);
                void window.api
                  .checkRemoteStatus()
                  .then((st) => {
                    if (st) setRemoteStatus(st);
                  })
                  .finally(() => setCheckingRemote(false));
              }}
              className="w-full py-2 rounded-lg border border-[#D5DCE6] dark:border-white/15 text-xs font-semibold hover:bg-[#F7F8FA] dark:hover:bg-white/6 disabled:opacity-50"
            >
              {checkingRemote ? 'Checking...' : 'Retry Connection'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
