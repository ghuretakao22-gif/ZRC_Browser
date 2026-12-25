import { useState } from 'react';
import {
  Activity,
  Apple,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Cpu,
  Download,
  Globe,
  Info,
  Layers,
  Lock,
  Monitor,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { PublicStatusPayload } from '../App';

interface LandingPageProps {
  status: PublicStatusPayload | null;
  onNavigate: (to: 'home' | 'admin' | 'privacy' | 'terms') => void;
}

const FALLBACK_WIN_SHA256 = 'df680728975b544c30ffc336060ecacb24bba206519f5d8916ff02b3b5994ac5';

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '100.2 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function LandingPage({ status, onNavigate }: LandingPageProps) {
  const [copiedHash, setCopiedHash] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const version = status?.latestVersion || '1.7.0';
  const winUrl = status?.downloadUrlWin || '/api/releases/ZRC.Browser.Setup.1.7.0.exe';
  const macUrl = status?.downloadUrlMac || null;
  const sha256Win = status?.fileSha256Win || FALLBACK_WIN_SHA256;
  const releaseDate = status?.releaseDate
    ? new Date(status.releaseDate).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
    : 'Dec 25, 2026';

  const handleCopySha = async () => {
    try {
      await navigator.clipboard.writeText(sha256Win);
      setCopiedHash(true);
      setTimeout(() => setCopiedHash(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const features = [
    {
      icon: ShieldCheck,
      title: 'Zero-Leak Anti-Fraud Core',
      desc: 'Main Window, SharedWorker, Blank Iframe & Worker parity with clean Error.stack frames and native Client Hints.',
    },
    {
      icon: Globe,
      title: '250+ Country Auto-Sync',
      desc: 'Per-launch live exit-IP Geo, DST-accurate O(1) Timezone, Locale, Speech Voices, and Fail-Closed ATYP 0x03 SOCKS5.',
    },
    {
      icon: Zap,
      title: 'Worker-Thread Proxy Engine',
      desc: 'Isolated high-throughput SOCKS5/HTTP bridge off the UI thread so concurrent enterprise checkouts never lag.',
    },
    {
      icon: Layers,
      title: 'Smart Lock Multi-Sync',
      desc: 'Native Win32 isTrusted=true mirroring across pixel-identical 5-window grids with card-aware element locking.',
    },
    {
      icon: Cpu,
      title: 'Autonomous Daily Intel',
      desc: 'Self-updating Chrome Stable versions, GREASE brands & 120+ hardware templates synced daily at 00:00 UTC.',
    },
    {
      icon: Lock,
      title: 'Clean Local Storage Only',
      desc: '100% isolated profile directories, SQLite WAL storage, zero bundled adware, and standard Add/Remove uninstall.',
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#090B10] text-[#F5F6F8] relative overflow-x-hidden">
      <div className="pointer-events-none absolute inset-x-0 -top-40 h-96 bg-[radial-gradient(ellipse_at_top,rgba(212,175,55,0.16),transparent_65%)]" />

      {status?.notice && (
        <div className="relative z-10 bg-[#1B170D] border-b border-[#D4AF37]/35 px-4 py-2 text-center text-xs font-medium text-[#F6DF92]">
          {status.notice}
        </div>
      )}

      <header className="relative z-10 border-b border-white/10 bg-[#0B0E14]/80 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#0F172A] border border-[#D4AF37]/60 flex items-center justify-center shadow-lg shrink-0">
              <span className="text-lg font-black bg-gradient-to-br from-[#F6DF92] to-[#C5932C] bg-clip-text text-transparent">
                Z
              </span>
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight truncate">ZRC Browser</div>
              <div className="text-[10px] font-semibold uppercase tracking-widest text-[#D4AF37] truncate">
                Anti-Detect Engine
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <a
              href="/api/daily-intel"
              target="_blank"
              rel="noreferrer"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-white/5 hover:bg-white/10 text-xs font-medium text-[#CBD5E1] transition-colors"
            >
              <Activity className="w-3.5 h-3.5 text-[#D4AF37]" />
              Intel {status?.dailyIntel?.dailyBuildId ?? 'Live'}
            </a>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#D4AF37]/40 bg-[#D4AF37]/10 hover:bg-[#D4AF37]/20 text-xs font-semibold text-[#F6DF92] transition-colors"
            >
              <Lock className="w-3.5 h-3.5" />
              Admin
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-16 space-y-14">
        <section className="text-center max-w-3xl mx-auto space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-[#D4AF37]/40 bg-[#D4AF37]/10 text-[11px] font-semibold text-[#F6DF92]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              v{version} Release · {releaseDate} · Zero-Leak Red-Team Verified
            </span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight">
            Multi-Profile Isolation Built for{' '}
            <span className="bg-gradient-to-r from-[#F6DF92] via-[#E5C158] to-[#C5932C] bg-clip-text text-transparent">
              Strict Enterprise Trust
            </span>
          </h1>

          <p className="text-sm sm:text-base text-[#94A3B8] leading-relaxed max-w-2xl mx-auto">
            Launch isolated Chromium sessions with automatic 250+ country proxy sync, native OS-level multi-window
            synchronizer, zero CDP detection, and autonomous daily fingerprint intelligence.
          </p>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 pt-2">
            <a
              href={winUrl}
              className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-gradient-to-r from-[#E5C158] to-[#C5932C] hover:from-[#F2D680] hover:to-[#D4AF37] text-[#090B10] font-bold text-sm shadow-[0_8px_30px_rgba(212,175,55,0.28)] transition-all"
            >
              <Monitor className="w-4 h-4" />
              <span>Download for Windows (x64)</span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-black/15">
                v{version} · {formatBytes(status?.fileSizeWin)}
              </span>
            </a>

            {macUrl ? (
              <a
                href={macUrl}
                className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-sm font-semibold text-[#F5F6F8] transition-colors"
              >
                <Apple className="w-4 h-4 text-[#F6DF92]" />
                <span>Download macOS (Universal)</span>
              </a>
            ) : (
              <div className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl border border-white/12 bg-white/4 text-xs sm:text-sm font-medium text-[#94A3B8]">
                <Apple className="w-4 h-4 text-[#D4AF37]" />
                <span>macOS Universal DMG · CI Ready</span>
              </div>
            )}
          </div>

          <div className="flex flex-col items-center gap-2.5 pt-1">
            <div className="inline-flex flex-wrap items-center justify-center gap-2 px-3 py-1.5 rounded-xl border border-white/12 bg-white/5 text-[11px] max-w-full">
              <span className="inline-flex items-center gap-1 font-semibold text-emerald-400 shrink-0">
                <ShieldCheck className="w-3.5 h-3.5" />
                SHA-256 Verified Checksum:
              </span>
              <code className="font-mono text-[#CBD5E1] break-all sm:break-normal text-[10.5px]">
                {sha256Win}
              </code>
              <button
                type="button"
                onClick={() => void handleCopySha()}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-white/15 bg-white/8 hover:bg-white/15 text-[#F6DF92] font-semibold transition-colors shrink-0"
              >
                {copiedHash ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                {copiedHash ? 'Copied' : 'Copy'}
              </button>
            </div>

            <div className="w-full max-w-xl text-left">
              <button
                type="button"
                onClick={() => setGuideOpen((v) => !v)}
                className="w-full flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl border border-white/10 bg-white/4 hover:bg-white/8 text-xs font-medium text-[#CBD5E1] transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <Info className="w-3.5 h-3.5 text-[#D4AF37]" />
                  First-Time Windows Install Guide
                </span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${guideOpen ? 'rotate-180' : ''}`} />
              </button>
              {guideOpen && (
                <div className="mt-1.5 rounded-xl border border-[#D4AF37]/25 bg-[#12151E] px-4 py-3 text-xs text-[#CBD5E1] space-y-1.5">
                  <p className="font-semibold text-[#F6DF92]">
                    If Windows SmartScreen appears on a new release:
                  </p>
                  <ol className="list-decimal list-inside space-y-1 text-[#94A3B8]">
                    <li>
                      Click <strong className="text-[#F5F6F8]">More info</strong> in the SmartScreen prompt.
                    </li>
                    <li>
                      Click <strong className="text-[#F5F6F8]">Run anyway</strong> (unsigned open-source build — verify
                      the SHA-256 checksum shown above).
                    </li>
                  </ol>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 text-left">
            {[
              { label: 'Current Version', value: `v${version}` },
              { label: 'Chrome Core', value: status?.dailyIntel?.chromeVersion || '159.0.8154.112' },
              { label: 'Device Templates', value: `${status?.dailyIntel?.templateCount ?? 120} Profiles` },
              { label: 'Service Status', value: status?.appEnabled === false ? 'Paused' : 'Online 24/7' },
            ].map((item) => (
              <div key={item.label} className="gold-glass rounded-xl border border-white/10 px-3.5 py-2.5">
                <div className="text-[10px] uppercase tracking-wider text-[#94A3B8] font-semibold">
                  {item.label}
                </div>
                <div className="text-xs sm:text-sm font-bold text-[#F6DF92] mt-0.5 truncate">{item.value}</div>
              </div>
            ))}
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {features.map((f) => {
            const Icon = f.icon;
            return (
              <div key={f.title} className="gold-glass rounded-2xl border border-white/10 p-5 space-y-2.5">
                <div className="w-9 h-9 rounded-lg bg-[#D4AF37]/12 border border-[#D4AF37]/35 flex items-center justify-center text-[#F6DF92]">
                  <Icon className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-bold text-[#F5F6F8]">{f.title}</h2>
                <p className="text-xs text-[#94A3B8] leading-relaxed">{f.desc}</p>
              </div>
            );
          })}
        </section>

        <section className="gold-glass rounded-2xl border border-[#D4AF37]/25 p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F6DF92]">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              Live Auto-Update &amp; Daily Intelligence Endpoints
            </div>
            <p className="text-xs text-[#94A3B8]">
              Every installed ZRC Browser syncs daily fingerprints &amp; delta releases directly from{' '}
              <span className="font-mono text-[#E2E8F0]">coremail.shop</span>.
            </p>
          </div>
          <a
            href={winUrl}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37]/15 hover:bg-[#D4AF37]/25 border border-[#D4AF37]/40 text-xs font-bold text-[#F6DF92] shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Direct Installer
          </a>
        </section>
      </main>

      <footer className="relative z-10 border-t border-white/10 py-5 px-4 text-center text-xs text-[#64748B]">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>
            ZRC Browser v{version} · coremail.shop · Automated Daily Build {status?.dailyIntel?.dailyBuildId ?? 'Active'}
          </span>
          <div className="flex items-center gap-4 text-[#94A3B8]">
            <button type="button" onClick={() => onNavigate('privacy')} className="hover:text-[#F6DF92] transition-colors">
              Privacy Policy
            </button>
            <button type="button" onClick={() => onNavigate('terms')} className="hover:text-[#F6DF92] transition-colors">
              Terms of Use
            </button>
            <a
              href="https://github.com/ghuretakao22-gif/ZRC_Browser"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#F6DF92] transition-colors"
            >
              GitHub Source
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
