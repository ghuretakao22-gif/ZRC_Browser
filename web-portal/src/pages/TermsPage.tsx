import { ArrowLeft, FileText } from 'lucide-react';

interface TermsPageProps {
  onBack: () => void;
}

export function TermsPage({ onBack }: TermsPageProps) {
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
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-lg font-bold">ZRC Browser — Terms of Use</h1>
              <p className="text-xs text-[#94A3B8]">Effective Date: December 25, 2026</p>
            </div>
          </div>

          <div className="space-y-4 text-xs sm:text-sm text-[#CBD5E1] leading-relaxed">
            <section className="space-y-1.5">
              <h2 className="text-sm font-bold text-[#F6DF92]">1. Authorized Desktop Software</h2>
              <p>
                ZRC Browser is provided as a standalone multi-profile desktop browser isolation utility for privacy
                protection, multi-account management, QA testing, and authorized workflow automation. Official
                installers are distributed exclusively through <span className="font-mono">coremail.shop</span> and the
                official GitHub repository.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-sm font-bold text-[#F6DF92]">2. Acceptable Use &amp; Compliance</h2>
              <p>
                Users are solely responsible for ensuring their proxies, browser sessions, and workflows comply with
                applicable local laws and third-party website terms of service. ZRC Browser must never be used for
                unauthorized network intrusion, malware distribution, or abusive activity.
              </p>
            </section>

            <section className="space-y-1.5">
              <h2 className="text-sm font-bold text-[#F6DF92]">3. Integrity &amp; Uninstallation</h2>
              <p>
                Always verify the published SHA-256 checksum on <span className="font-mono">coremail.shop</span> before
                executing any downloaded package. ZRC Browser includes standard Windows Add/Remove Programs uninstallation
                and does not restrict removal.
              </p>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
