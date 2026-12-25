import {
  AppWindow,
  Download,
  Globe,
  Play,
  Plus,
  Puzzle,
  Server,
  ShieldAlert,
  Square,
} from 'lucide-react';
import {
  BatchProgressEvent,
  BrowserCoreProgress,
  BrowserCoreStatus,
  ExtensionView,
  MAX_PROFILES,
  MAX_PROXIES,
  ProfileView,
  ProxyView,
  QuickBatchRequest,
  SystemMetrics,
} from '../../electron/shared/types';
import { QuickBatchCard } from '../components/QuickBatchCard';

interface DashboardPageProps {
  profiles: ProfileView[];
  proxies: ProxyView[];
  extensions: ExtensionView[];
  metrics: SystemMetrics;
  batchProgress: BatchProgressEvent | null;
  browserCoreStatus: BrowserCoreStatus | null;
  browserCoreProgress: BrowserCoreProgress | null;
  onInstallBrowserCore: () => Promise<void>;
  onQuickBatchLaunch: (req: QuickBatchRequest) => Promise<void>;
  onStopAll: () => Promise<void>;
  onCancelBatch: () => Promise<void>;
  onResumeBatch: () => Promise<void>;
  onCleanQuickSessions: () => Promise<void>;
  onQuickAddProfile: () => Promise<void>;
  onLaunchProfile: (id: string) => Promise<void>;
  onStopProfile: (id: string) => Promise<void>;
  onNavigateProfiles: () => void;
}

export function DashboardPage({
  profiles,
  proxies,
  extensions,
  metrics,
  batchProgress,
  browserCoreStatus,
  browserCoreProgress,
  onInstallBrowserCore,
  onQuickBatchLaunch,
  onStopAll,
  onCancelBatch,
  onResumeBatch,
  onCleanQuickSessions,
  onQuickAddProfile,
  onLaunchProfile,
  onStopProfile,
  onNavigateProfiles,
}: DashboardPageProps) {
  const runningProfiles = profiles.filter(
    (p) => p.runtime.status === 'running' || p.runtime.status === 'launching' || p.runtime.status === 'queued'
  );
  const closedQuickSessionsCount = profiles.filter(
    (p) => p.isEphemeral && p.runtime.status === 'stopped'
  ).length;
  const activeExts = extensions.filter((e) => e.enabled).length;
  const connectedProxies = proxies.filter((p) => p.status === 'connected').length;

  const isCoreInstalling =
    Boolean(browserCoreStatus?.installing) ||
    Boolean(browserCoreProgress && browserCoreProgress.stage !== 'ready' && browserCoreProgress.stage !== 'error');

  const kpis = [
    {
      label: 'Total Profiles',
      value: `${profiles.length} / ${MAX_PROFILES}`,
      sub: `${runningProfiles.length} active`,
      icon: AppWindow,
    },
    {
      label: 'Profiles RAM',
      value: `${metrics.profilesRamMb} MB`,
      sub: `${metrics.runningCount} live · App ${metrics.appRamMb} MB`,
      icon: Play,
    },
    {
      label: 'Saved Proxies',
      value: `${proxies.length} / ${MAX_PROXIES}`,
      sub: `${connectedProxies} verified`,
      icon: Globe,
    },
    {
      label: 'Extensions',
      value: String(activeExts),
      sub: `${extensions.length} installed`,
      icon: Puzzle,
    },
    {
      label: 'PC Free RAM',
      value: `${(metrics.systemFreeRamMb / 1024).toFixed(1)} GB`,
      sub: `${metrics.cpuLoadPercent}% CPU · ${(metrics.systemTotalRamMb / 1024).toFixed(0)} GB Total`,
      icon: Server,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-[15px] font-bold tracking-tight text-[#0F172A] dark:text-[#F5F6F8]">
            Dashboard
          </h2>
          <p className="text-xs text-[#64748B] dark:text-[#9CA3AF]">
            Manage isolated browser profiles and proxy sessions
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onQuickAddProfile()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-[#F6DF92] border border-[#D4AF37]/45 dark:bg-[#C5932C] dark:hover:bg-[#B08020] dark:text-[#0E1014] dark:border-[#E5C158] text-xs font-semibold shadow-sm transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          New Profile
        </button>
      </div>

      {(!browserCoreStatus?.installed || isCoreInstalling) && (
        <div className="rounded-xl border border-[#E9D8A6] dark:border-[rgba(212,175,55,0.28)] bg-[#FBF7EC] dark:bg-[#232730] px-4 py-3 luxury-surface">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#0F172A] border border-[#D4AF37]/45 flex items-center justify-center text-[#F2D680] shrink-0">
                {isCoreInstalling ? (
                  <Download className="w-4 h-4 animate-bounce" />
                ) : (
                  <ShieldAlert className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold tracking-tight text-[#0F172A] dark:text-[#F6DF92]">
                  {isCoreInstalling
                    ? 'Installing ZRC Browser Engine...'
                    : 'Install Managed Browser Engine'}
                </div>
                <div className="text-[11px] text-[#475569] dark:text-[#CBD5E1] truncate">
                  {browserCoreProgress?.message ??
                    'Downloads the isolated browser runtime for extensions and proxy sessions.'}
                </div>
              </div>
            </div>
            {!isCoreInstalling && (
              <button
                type="button"
                onClick={() => void onInstallBrowserCore()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-[#F6DF92] border border-[#D4AF37]/45 dark:bg-[#C5932C] dark:hover:bg-[#B08020] dark:text-[#0E1014] text-xs font-semibold shadow-sm transition-all shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                Install Browser Engine
              </button>
            )}
          </div>
          {isCoreInstalling && browserCoreProgress && (
            <div className="mt-2.5">
              <div className="h-1.5 rounded-full bg-[#E6E8EE] dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-[#C5932C] transition-all duration-200"
                  style={{ width: `${Math.max(4, browserCoreProgress.percent)}%` }}
                />
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="rounded-xl border border-[#E6E8EE] dark:border-[#2E3440] bg-white dark:bg-[#1B1F27] px-4 py-3.5 luxury-surface"
            >
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#9CA3AF]">
                <span>{kpi.label}</span>
                <span className="p-1 rounded-md bg-[#FBF7EC] dark:bg-[#D4AF37]/12 border border-[#E9D8A6] dark:border-[#D4AF37]/25">
                  <Icon className="w-3.5 h-3.5 text-[#B4821E] dark:text-[#E5C158]" />
                </span>
              </div>
              <div className="mt-2 text-xl font-bold tracking-tight text-[#0F172A] dark:text-[#F5F6F8] tabular-nums">
                {kpi.value}
              </div>
              <div className="mt-0.5 text-[11px] text-[#64748B] dark:text-[#9CA3AF] truncate">{kpi.sub}</div>
            </div>
          );
        })}
      </div>

      <QuickBatchCard
        runningCount={metrics.runningCount}
        closedQuickSessionsCount={closedQuickSessionsCount}
        batchProgress={batchProgress}
        onLaunchBatch={onQuickBatchLaunch}
        onStopAll={onStopAll}
        onCancelBatch={onCancelBatch}
        onResumeBatch={onResumeBatch}
        onCleanQuickSessions={onCleanQuickSessions}
      />

      <section className="rounded-xl border border-[#E6E8EE] dark:border-[#2E3440] bg-white dark:bg-[#1B1F27] p-4 luxury-surface">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-sm font-bold tracking-tight text-[#0F172A] dark:text-[#F5F6F8]">
              Active Sessions
            </h2>
            <p className="text-[11px] text-[#64748B] dark:text-[#9CA3AF]">
              Active browser sessions
            </p>
          </div>
          <button
            type="button"
            onClick={onNavigateProfiles}
            className="text-xs font-semibold text-[#92620A] dark:text-[#E5C158] hover:underline"
          >
            Open Profiles Table →
          </button>
        </div>

        {runningProfiles.length === 0 ? (
          <div className="py-7 text-center text-xs text-[#64748B] dark:text-[#9CA3AF] border border-dashed border-[#E6E8EE] dark:border-white/12 rounded-lg">
            No browser windows running yet. Paste proxies above or click <strong>New Profile</strong>.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {runningProfiles.map((prof) => (
              <div
                key={prof.id}
                className="flex items-center justify-between gap-3 p-3 rounded-lg border border-[#E6E8EE] dark:border-[#2E3440] bg-[#F7F8FA] dark:bg-[#14171D]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        prof.runtime.status === 'running' ? 'bg-[#15803D]' : 'bg-[#B45309] animate-pulse'
                      }`}
                    />
                    <span className="text-xs font-semibold truncate text-[#0F172A] dark:text-[#F5F6F8]">
                      {prof.name}
                    </span>
                    {prof.runtime.stage && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-[#FBF7EC] dark:bg-[#D4AF37]/15 border border-[#E9D8A6] dark:border-[#D4AF37]/30 text-[#92620A] dark:text-[#F2D680] font-semibold">
                        {prof.runtime.stage}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] font-mono text-[#64748B] dark:text-[#9CA3AF] truncate mt-0.5">
                    {prof.proxy
                      ? `${prof.proxy.protocol}://${prof.proxy.host}:${prof.proxy.port}`
                      : 'Direct'}{' '}
                    · {prof.runtime.memoryMb > 0 ? `${prof.runtime.memoryMb} MB` : `PID ${prof.runtime.pid ?? '—'}`}
                  </div>
                </div>
                {prof.runtime.status === 'running' ? (
                  <button
                    type="button"
                    onClick={() => void onStopProfile(prof.id)}
                    className="px-2.5 py-1 rounded-md bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-semibold shrink-0 inline-flex items-center gap-1"
                  >
                    <Square className="w-3 h-3 fill-current" />
                    Stop
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void onLaunchProfile(prof.id)}
                    className="px-2.5 py-1 rounded-md bg-amber-100 dark:bg-amber-500/20 text-[#B45309] dark:text-amber-300 text-xs font-medium shrink-0"
                  >
                    {prof.runtime.stage ?? prof.runtime.status}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
