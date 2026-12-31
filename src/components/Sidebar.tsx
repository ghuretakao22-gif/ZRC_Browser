import {
  AppWindow,
  Globe,
  Layers,
  PanelLeftClose,
  Puzzle,
  Rocket,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { AutoSyncStatus, UpdaterState } from '../../electron/shared/types';
import logoSvg from '../assets/logo.svg';

export type NavTab =
  | 'dashboard'
  | 'profiles'
  | 'proxies'
  | 'extensions'
  | 'bulk'
  | 'diagnostics'
  | 'settings';

interface SidebarProps {
  activeTab: NavTab;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onSelect: (tab: NavTab) => void;
  updaterState: UpdaterState | null;
  autoSyncStatus: AutoSyncStatus | null;
  counts: {
    profiles: number;
    running: number;
    proxies: number;
    extensions: number;
  };
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof Rocket }> = [
  { id: 'dashboard', label: 'Quick Launch', icon: Rocket },
  { id: 'profiles', label: 'Browser Profiles', icon: AppWindow },
  { id: 'proxies', label: 'Proxy Manager', icon: Globe },
  { id: 'extensions', label: 'Extensions', icon: Puzzle },
  { id: 'bulk', label: 'Bulk Launcher', icon: Layers },
  { id: 'diagnostics', label: 'Privacy Check', icon: ShieldCheck },
  { id: 'settings', label: 'Settings & Backup', icon: Settings },
];

export function Sidebar({
  activeTab,
  collapsed,
  onToggleCollapse,
  onSelect,
  updaterState,
  autoSyncStatus,
  counts,
}: SidebarProps) {
  const versionText = `v${updaterState?.currentVersion ?? '1.8.1'}`;
  const isUpdateReady = updaterState?.stage === 'downloaded';
  const isUpdateError = updaterState?.stage === 'error';
  const isUpdateChecking =
    updaterState?.stage === 'checking' ||
    updaterState?.stage === 'downloading' ||
    autoSyncStatus?.stage === 'syncing_intel' ||
    autoSyncStatus?.stage === 'updating_core';
  const engineLabel = isUpdateReady
    ? 'Update Ready'
    : isUpdateChecking
      ? 'Updating...'
      : isUpdateError
        ? 'Update Check Failed'
        : autoSyncStatus?.dailyBuildId
          ? `Engine Live · ${autoSyncStatus.dailyBuildId}`
          : "Engine Live · Today's Build";

  return (
    <aside
      aria-hidden={collapsed}
      className={`shrink-0 flex flex-col transition-all duration-200 ease-out frosted-sidebar border-[#CBD5E1] dark:border-[#2E3440] ${
        collapsed
          ? 'w-0 overflow-hidden border-r-0 opacity-0 pointer-events-none'
          : 'w-56 xl:w-60 border-r opacity-100'
      }`}
    >
      <div className="h-14 px-3.5 xl:px-4 flex items-center justify-between gap-2 border-b border-[#CBD5E1]/80 dark:border-[#2E3440] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src={logoSvg}
            alt="ZRC Browser"
            className="w-8 h-8 rounded-lg shrink-0 ring-1 ring-[#D4AF37]/45 shadow-sm"
          />
          <div className="min-w-0">
            <div className="text-[13px] font-bold tracking-tight text-[#0F172A] dark:text-[#F5F6F8] truncate">
              ZRC Browser
            </div>
            <div className="text-[10px] font-semibold tracking-wider uppercase text-[#B4821E] dark:text-[#E5C158] truncate">
              Anti-Detect Engine
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Collapse sidebar (Ctrl+B)"
          aria-label="Collapse sidebar"
          className="p-1.5 rounded-lg text-[#475569] hover:text-[#0F172A] hover:bg-white/60 dark:text-[#9CA3AF] dark:hover:text-[#F5F6F8] dark:hover:bg-white/8 transition-colors shrink-0"
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      <nav aria-label="Primary Navigation" className="flex-1 px-3 py-3 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          let badge: string | null = null;
          if (item.id === 'profiles') badge = `${counts.profiles}`;
          if (item.id === 'proxies') badge = `${counts.proxies}`;
          if (item.id === 'extensions') badge = `${counts.extensions}`;
          if (item.id === 'bulk' && counts.running > 0) badge = `${counts.running}`;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[13px] transition-all text-left border ${
                active
                  ? 'bg-white dark:bg-[#2E3440] text-[#0F172A] dark:text-[#F6DF92] font-semibold border-[rgba(197,147,44,0.35)] shadow-[0_2px_8px_rgba(15,23,42,0.08),inset_3px_0_0_#C5932C]'
                  : 'border-transparent font-medium text-[#334155] dark:text-[#CBD5E1] hover:bg-white/55 hover:text-[#0F172A] dark:hover:bg-white/8 dark:hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[#B4821E] dark:text-[#E5C158]' : 'text-[#475569] dark:text-[#9CA3AF]'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {badge !== null && (
                <span
                  className={`text-[11px] px-1.5 py-0.5 rounded-md font-semibold tabular-nums shrink-0 ${
                    active
                      ? 'bg-[#FBF3DB] text-[#92620A] dark:bg-[#D4AF37]/20 dark:text-[#F6DF92]'
                      : 'bg-[#E2E8F0] text-[#1E293B] dark:bg-white/10 dark:text-[#CBD5E1]'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-4 py-3 border-t border-[#CBD5E1]/80 dark:border-[#2E3440] text-[11px] text-[#475569] dark:text-[#9CA3AF] shrink-0">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-[#0F172A] dark:text-[#E5E7EB] tabular-nums">{versionText}</span>
          <button
            type="button"
            onClick={() => onSelect('settings')}
            className="inline-flex items-center gap-1.5 hover:underline text-left"
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                isUpdateReady
                  ? 'bg-[#C5932C]'
                  : isUpdateChecking
                    ? 'bg-amber-500 animate-pulse'
                    : 'bg-[#15803D]'
              }`}
            />
            <span className="truncate">{engineLabel}</span>
          </button>
        </div>
      </div>
    </aside>
  );
}
