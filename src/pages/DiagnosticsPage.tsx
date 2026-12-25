import { useState } from 'react';
import { ExternalLink, ShieldCheck } from 'lucide-react';
import { DiagnosticsInfo, ProfileView } from '../../electron/shared/types';

interface DiagnosticsPageProps {
  profiles: ProfileView[];
  diagnosticsInfo: DiagnosticsInfo | null;
  onLaunchUrl: (profileId: string, url: string) => Promise<void>;
}

const VERIFICATION_TARGETS = [
  {
    name: 'Iphey Trust Check',
    description: 'Live digital fingerprint trustworthiness & hardware consistency verification',
    urlKey: 'https://iphey.com/',
  },
  {
    name: 'Pixelscan Fingerprint Audit',
    description: 'Full anti-detect consistency, navigator, worker & canvas audit',
    urlKey: 'https://pixelscan.net/',
  },
  {
    name: 'BrowserLeaks WebRTC',
    description: 'Live WebRTC local/public IP leak & STUN verification',
    urlKey: 'https://browserleaks.com/webrtc',
  },
  {
    name: 'BrowserLeaks DNS',
    description: 'Verify DNS resolution routes through the proxy with zero ISP leak',
    urlKey: 'https://browserleaks.com/dns',
  },
  {
    name: 'BrowserLeaks IP',
    description: 'Verify exit IP, ISP, Geo, and timezone alignment',
    urlKey: 'https://browserleaks.com/ip',
  },
  {
    name: 'ZRC Browser Environment Inspector',
    description: 'Inspect active webdriver, Client Hints, WebGL, Canvas, Audio & WebRTC locally',
    urlKey: 'LOCAL',
  },
];

export function DiagnosticsPage({ profiles, diagnosticsInfo, onLaunchUrl }: DiagnosticsPageProps) {
  const [selectedProfileId, setSelectedProfileId] = useState(profiles[0]?.id ?? '');
  const activeId = profiles.some((p) => p.id === selectedProfileId)
    ? selectedProfileId
    : profiles[0]?.id ?? '';
  const selectedProfile = profiles.find((p) => p.id === activeId) ?? null;

  const launchCheck = (urlKey: string) => {
    if (!selectedProfile) return;
    const targetUrl =
      urlKey === 'LOCAL'
        ? `${diagnosticsInfo?.localDiagUrl ?? 'about:blank'}?pid=${encodeURIComponent(selectedProfile.id)}`
        : urlKey;
    void onLaunchUrl(selectedProfile.id, targetUrl);
  };

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.22)] bg-white dark:bg-[#161920]/82 dark:backdrop-blur-xl luxury-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-[#15803D] dark:text-[#4ADE80]" />
            <div>
              <h2 className="text-sm font-semibold">Privacy & Leak Diagnostics</h2>
              <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                Launch any profile directly into live IP, DNS, WebRTC, and fingerprint verification sites
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="diag-prof" className="text-xs font-medium">
              Profile:
            </label>
            <select
              id="diag-prof"
              value={activeId}
              onChange={(e) => setSelectedProfileId(e.target.value)}
              className="rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] px-3 py-1.5 text-xs min-w-[220px]"
            >
              {profiles.length === 0 ? (
                <option value="">No profiles available</option>
              ) : (
                profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.proxy ? `${p.proxy.host}:${p.proxy.port}` : 'Direct'})
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              disabled={!selectedProfile}
              onClick={() => launchCheck('LOCAL')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#15803D] hover:bg-[#166534] text-white disabled:opacity-45 text-xs font-semibold whitespace-nowrap"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Verify Profile Leaks &amp; Trust
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {VERIFICATION_TARGETS.map((item) => (
            <div
              key={item.name}
              className="rounded-md border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] bg-[#F7F8FA] dark:bg-[#0E1014] p-3.5 flex flex-col justify-between gap-3"
            >
              <div>
                <h3 className="text-xs font-semibold">{item.name}</h3>
                <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF] mt-1">{item.description}</p>
              </div>
              <button
                type="button"
                disabled={!selectedProfile}
                onClick={() => launchCheck(item.urlKey)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md bg-[#111318] hover:bg-[#1E232D] text-[#F6DF92] border border-[#D4AF37]/45 dark:bg-[#C5932C] dark:hover:bg-[#B08020] dark:text-[#0E1014] disabled:opacity-45 text-xs font-semibold"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open in Profile
              </button>
            </div>
          ))}
        </div>
      </section>

      {selectedProfile && (
        <section className="rounded-xl border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.22)] bg-white dark:bg-[#161920]/82 dark:backdrop-blur-xl luxury-surface p-4">
          <h3 className="text-xs font-semibold mb-2.5">
            Stored Persistent Fingerprint — {selectedProfile.name}
          </h3>
          <pre className="text-xs font-mono bg-[#F7F8FA] dark:bg-[#0E1014] border border-[#E6E8EE] dark:border-[rgba(212,175,55,0.2)] rounded-md p-3 overflow-x-auto">
            {JSON.stringify(selectedProfile.fingerprint, null, 2)}
          </pre>
        </section>
      )}
    </div>
  );
}
