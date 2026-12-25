import { ArrowLeft, ShieldCheck } from 'lucide-react';

interface PrivacyPageProps {
  onBack: () => void;
}

export function PrivacyPage({ onBack }: PrivacyPageProps) {
  return (
    <div className="min-h-screen bg-[#090B10] text-[#F5F6F8] px-4 py-8 sm:py-12">
      <div className="max-w-3xl mx-auto space-y-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/12 bg-white/5 hover:bg-white/10 text-xs font-medium text-[#CBD5E1]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to coremail.shop
        </button>

        <div className="gold-glass rounded-2xl border border-white/12 p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#F6DF92]">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-lg font-bold">ZRC Browser — Privacy Policy</h1>
              <p className="text-xs text-[#94A3B8]">Effective Date: December 25, 2026</p>
            </div>
          </div>

          <div className="space-y-4 text-xs sm:text-sm text-[#CBD5E1] leading-relaxed">
            <section className="space-y-1.5">
              <h2 className="text-sm font-bold text-[#F6DF92]">1. 100% Local Data Storage &amp; Zero Telemetry</h2>
              <p>
                ZRC Browser operates entirely on your local device. All browser profiles, cookies, session data,
                fingerprints, and proxy credentials are stored exclusively on your local disk using isolated SQLite
                storage and OS-native credential encryption (Windows DPAPI via Electron SafeStorage). We never collect,
                upload, or sell your browsing history, credentials, or proxy lists.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-sm font-bold text-[#F6DF92]">2. Zero Adware, Zero Bundled Software &amp; Non-Intrusive Install</h2>
              <p>
                The official ZRC Browser installer bundles zero third-party toolbars, adware, or hidden background miners.
                Installing or running ZRC Browser never modifies your host Google Chrome, Microsoft Edge, system proxy,
                or Windows Registry browser defaults.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-sm font-bold text-[#F6DF92]">3. Minimal Update &amp; Service Checks</h2>
              <p>
                ZRC Browser performs lightweight read-only HTTPS requests to <span className="font-mono">coremail.shop</span>{' '}
                solely to check app availability (<span className="font-mono">/api/status</span>), verify software updates,
                and sync public Chrome Stable version templates (<span className="font-mono">/api/daily-intel</span>). No
                personal profile data is transmitted in these requests.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-sm font-bold text-[#F6DF92]">4. Clean Uninstallation</h2>
              <p>
                You may uninstall ZRC Browser at any time via standard Windows <strong>Settings -&gt; Apps -&gt; Installed apps</strong>{' '}
                (Add/Remove Programs). Local profile data remains safely under your user AppData folder unless you choose
                to delete it manually.
              </p>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
