import {
  Cpu,
  HardDrive,
  Link2,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Scissors,
  Square,
  Sun,
} from 'lucide-react';
import { SyncState, SystemMetrics } from '../../electron/shared/types';
import logoSvg from '../assets/logo.svg';

interface TopBarProps {
  title: string;
  sidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  metrics: SystemMetrics;
  syncState: SyncState | null;
  theme: 'dark' | 'light';
  trimmingRam: boolean;
  onToggleTheme: () => void;
  onTrimRam: () => void;
  onToggleSynchronizer: () => void;
  onStopAll: () => void;
}

export function TopBar({
  title,
  sidebarCollapsed,
  onToggleSidebar,
  metrics,
  syncState,
  theme,
  trimmingRam,
  onToggleTheme,
  onTrimRam,
  onToggleSynchronizer,
  onStopAll,
}: TopBarProps) {
  const freeRamGb = (metrics.systemFreeRamMb / 1024).toFixed(1);
  const otherAppsGb = (metrics.otherWindowsRamMb / 1024).toFixed(1);
  const ramTooltip = `ZRC App: ${metrics.appRamMb} MB | Active Profiles: ${metrics.profilesRamMb} MB | Other Windows Apps: ${otherAppsGb} GB`;

  return (
    <header className="h-14 shrink-0 border-b border-[#D5DCE6] dark:border-[#2B313D] satin-header px-3 sm:px-4 flex items-center justify-between gap-2 sm:gap-3">
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          title={sidebarCollapsed ? 'Open Sidebar (Ctrl+B)' : 'Collapse Sidebar (Ctrl+B)'}
          aria-label={sidebarCollapsed ? 'Open Sidebar' : 'Collapse Sidebar'}
          className="p-1.5 rounded-lg border border-[#CBD5E1] dark:border-[#2E3440] bg-white/80 dark:bg-[#232834] text-[#334155] dark:text-[#D1D5DB] hover:bg-white hover:border-[#C5932C]/60 dark:hover:bg-white/10 transition-colors shrink-0"
        >
          {sidebarCollapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>

        {sidebarCollapsed && (
          <div className="flex items-center gap-2 pr-2.5 border-r border-[#CBD5E1] dark:border-[#2E3440] shrink-0">
            <img src={logoSvg} alt="ZRC Browser" className="w-6 h-6 rounded-md ring-1 ring-[#D4AF37]/45" />
            <span className="text-xs font-bold tracking-tight text-[#0F172A] dark:text-[#F5F6F8] hidden sm:inline whitespace-nowrap">
              ZRC Browser
            </span>
          </div>
        )}

        <h1 className="text-[15px] font-bold tracking-tight text-[#0F172A] dark:text-[#F5F6F8] truncate">
          {title}
        </h1>
      </div>

      <div className="flex items-center gap-2 shrink-0 whitespace-nowrap">
        <div
          title={ramTooltip}
          className="hidden sm:flex items-center gap-2.5 text-xs text-[#334155] dark:text-[#D1D5DB] bg-white/85 dark:bg-[#232834] border border-[#D5DCE6] dark:border-[#2E3440] rounded-lg px-2.5 py-1.5 cursor-help whitespace-nowrap shrink-0"
        >
          <div className="flex items-center gap-1">
            <Play className="w-3 h-3 text-[#15803D] shrink-0" />
            <span className="font-mono font-bold tabular-nums">{metrics.runningCount}</span>
            <span className="text-[#64748B] dark:text-[#9CA3AF]">Live</span>
          </div>
          <div className="h-3.5 w-px bg-[#D5DCE6] dark:bg-white/12 shrink-0" />
          <div className="flex items-center gap-1">
            <HardDrive className="w-3 h-3 text-[#B4821E] dark:text-[#E5C158] shrink-0" />
            <span className="font-mono font-bold tabular-nums">{metrics.profilesRamMb} MB</span>
          </div>
          <div className="h-3.5 w-px bg-[#D5DCE6] dark:bg-white/12 shrink-0" />
          <div className="flex items-center gap-1">
            <span className="text-[#64748B] dark:text-[#9CA3AF]">Free</span>
            <span className="font-mono font-bold tabular-nums">{freeRamGb} GB</span>
          </div>
          <div className="h-3.5 w-px bg-[#D5DCE6] dark:bg-white/12 hidden xl:block shrink-0" />
          <div className="hidden xl:flex items-center gap-1">
            <Cpu className="w-3 h-3 text-[#64748B] dark:text-[#9CA3AF] shrink-0" />
            <span className="font-mono font-bold tabular-nums">{metrics.cpuLoadPercent}%</span>
          </div>
        </div>

        {(metrics.runningCount >= 2 || syncState?.active) && (
          <button
            type="button"
            onClick={onToggleSynchronizer}
            title={syncState?.active ? 'Stop Window Synchronizer' : 'Open Floating Window Synchronizer'}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
              syncState?.active
                ? syncState.paused
                  ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300'
                  : 'border-[#D4AF37] bg-[#0F172A] text-[#F6DF92] dark:bg-[#C5932C] dark:text-[#0E1014]'
                : 'border-[#C5932C]/60 bg-[#FBF7EC] dark:bg-[#232834] hover:bg-[#F5ECCD] text-[#92620A] dark:text-[#F6DF92]'
            }`}
          >
            <Link2 className="w-3.5 h-3.5 shrink-0" />
            <span>
              {syncState?.active
                ? syncState.paused
                  ? `Paused (${syncState.followerProfileIds.length + 1})`
                  : `Sync ON (${syncState.followerProfileIds.length + 1})`
                : `Sync (${metrics.runningCount})`}
            </span>
          </button>
        )}

        <button
          type="button"
          disabled={trimmingRam || metrics.runningCount === 0}
          onClick={onTrimRam}
          title="Trim idle RAM of running browser sessions"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#D5DCE6] dark:border-[#2E3440] bg-white/85 dark:bg-[#232834] hover:bg-[#FBF7EC] hover:border-[#C5932C]/55 hover:text-[#92620A] dark:hover:bg-[#D4AF37]/15 dark:hover:text-[#F6DF92] disabled:opacity-45 text-xs font-medium text-[#334155] dark:text-[#E5E7EB] whitespace-nowrap shrink-0 transition-colors"
        >
          <Scissors className={`w-3.5 h-3.5 shrink-0 ${trimmingRam ? 'animate-spin' : ''}`} />
          <span className="hidden lg:inline">{trimmingRam ? 'Trimming...' : 'Trim RAM'}</span>
        </button>

        {(metrics.runningCount > 0 || metrics.queuedCount > 0) && (
          <button
            type="button"
            onClick={onStopAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
          >
            <Square className="w-3 h-3 fill-current shrink-0" />
            <span>Stop All ({metrics.runningCount})</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
          title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} mode`}
          aria-label="Toggle theme"
          className="p-1.5 rounded-lg border border-[#D5DCE6] dark:border-[#2E3440] bg-white/85 dark:bg-[#232834] hover:bg-[#FBF7EC] hover:border-[#C5932C]/50 dark:hover:bg-white/10 text-[#334155] dark:text-[#E5C158] transition-colors"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
}
