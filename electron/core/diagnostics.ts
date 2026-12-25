import http from 'node:http';
import { DiagnosticProfileMeta } from './profileLauncher';

const DIAGNOSTICS_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>ZRC Browser — Zero-Leak &amp; Trust Scorecard</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', system-ui, -apple-system, sans-serif; background: #0d1017; color: #e5e7eb; margin: 0; padding: 24px; }
    .wrap { max-width: 1080px; margin: 0 auto; }
    .header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 18px 20px; border-radius: 12px; background: #141822; border: 1px solid rgba(212,175,55,0.28); margin-bottom: 18px; }
    h1 { font-size: 19px; margin: 0 0 4px; color: #f9fafb; }
    p.sub { color: #9ca3af; margin: 0; font-size: 12.5px; }
    .score-pill { padding: 8px 16px; border-radius: 999px; font-weight: 700; font-size: 13px; letter-spacing: .04em; border: 1px solid transparent; }
    .score-pass { background: rgba(21,128,61,0.2); color: #4ade80; border-color: rgba(74,222,128,0.4); }
    .score-fail { background: rgba(185,28,28,0.22); color: #f87171; border-color: rgba(248,113,113,0.4); }
    .checks { display: grid; grid-template-columns: repeat(auto-fit, minmax(310px, 1fr)); gap: 12px; margin-bottom: 18px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 12px; }
    .card { background: #141822; border: 1px solid #232938; border-radius: 10px; padding: 13px 14px; }
    .card.pass { border-color: rgba(74,222,128,0.3); }
    .card.fail { border-color: rgba(248,113,113,0.45); }
    .row { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 6px; }
    .badge { font-size: 10.5px; font-weight: 700; padding: 2px 8px; border-radius: 999px; text-transform: uppercase; }
    .b-pass { background: rgba(21,128,61,0.22); color: #4ade80; }
    .b-fail { background: rgba(185,28,28,0.25); color: #f87171; }
    .b-info { background: rgba(59,130,246,0.18); color: #93c5fd; }
    .label { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: #9ca3af; font-weight: 600; }
    .val { font-family: ui-monospace, Consolas, monospace; font-size: 12.5px; word-break: break-all; color: #f8fafc; line-height: 1.45; }
    .section-title { font-size: 12px; text-transform: uppercase; letter-spacing: .08em; color: #d4af37; margin: 18px 0 10px; font-weight: 700; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="header">
      <div>
        <h1 id="title">ZRC Browser — Live Zero-Leak &amp; Trust Scorecard</h1>
        <p class="sub" id="subtitle">Running live runtime, HTTP Client Hints, Timezone, WebRTC, Blank Iframe, and Worker audits...</p>
      </div>
      <div id="overallBadge" class="score-pill score-pass">ANALYZING...</div>
    </div>

    <div class="section-title">Zero-Leak &amp; Anti-Fraud Parity Gates</div>
    <div class="checks" id="scorecard"></div>

    <div class="section-title">Fingerprint &amp; Isolation Telemetry</div>
    <div class="grid" id="cards"></div>
  </div>
  <script>
    const checks = [];
    const cards = [];
    const addCheck = (label, ok, detail) => checks.push({ label, ok: Boolean(ok), detail });
    const addCard = (label, value, tag) => cards.push({ label, value, tag: tag || 'INFO' });

    async function sha256(str) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
    }

    async function checkWorkerParity(expectedTz, expectedWebdriver, expectedCores) {
      return new Promise((resolve) => {
        try {
          const code = "self.postMessage({ webdriver: navigator.webdriver, ua: navigator.userAgent, tz: Intl.DateTimeFormat().resolvedOptions().timeZone, cores: navigator.hardwareConcurrency, locale: Intl.NumberFormat().resolvedOptions().locale });";
          const blobUrl = URL.createObjectURL(new Blob([code], { type: 'application/javascript' }));
          const w = new Worker(blobUrl);
          const t = setTimeout(() => { try { w.terminate(); } catch {} resolve({ ok: false, error: 'Worker timeout' }); }, 3000);
          w.onmessage = (e) => {
            clearTimeout(t);
            try { w.terminate(); } catch {}
            URL.revokeObjectURL(blobUrl);
            const d = e.data || {};
            const tzOk = !expectedTz || d.tz === expectedTz;
            const wdOk = d.webdriver === expectedWebdriver;
            const coreOk = d.cores === expectedCores;
            resolve({ ok: tzOk && wdOk && coreOk, data: d });
          };
          w.onerror = (err) => {
            clearTimeout(t);
            resolve({ ok: false, error: String(err.message || 'Worker error') });
          };
        } catch (err) {
          resolve({ ok: false, error: String(err) });
        }
      });
    }

    async function run() {
      const params = new URLSearchParams(location.search);
      const pid = params.get('pid') || '';
      let echo = { headers: {}, meta: null };
      try {
        const res = await fetch('/echo-headers' + (pid ? '?pid=' + encodeURIComponent(pid) : ''), { cache: 'no-store' });
        if (res.ok) echo = await res.json();
      } catch {}

      const meta = echo.meta;
      const hdrs = echo.headers || {};
      if (meta && meta.profileName) {
        document.getElementById('title').textContent = 'ZRC Browser — Scorecard: ' + meta.profileName;
        document.getElementById('subtitle').textContent =
          'Target Exit: ' + (meta.exitIp || 'Direct') +
          (meta.countryCode ? ' [' + meta.countryCode + ']' : '') +
          ' | Timezone: ' + (meta.targetTimezone || 'System') +
          ' | Locale: ' + (meta.targetLocale || navigator.language);
      }

      // 1. navigator.webdriver === false (Desktop Chrome standard)
      const wdPass = navigator.webdriver === false;
      addCheck('navigator.webdriver === false', wdPass, 'Actual: ' + JSON.stringify(navigator.webdriver));

      // 2. Exit IP & Country Card + Guard
      if (meta) {
        addCard('Exit IP & Country', (meta.exitIp || 'Direct') + (meta.countryCode ? ' (' + meta.countryCode + (meta.city ? ' - ' + meta.city : '') + ')' : ''), 'LIVE');
      }

      // 3. Timezone & Locale Alignment
      const activeTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const expectedTz = meta && meta.targetTimezone ? meta.targetTimezone : activeTz;
      const tzPass = activeTz === expectedTz && (
        expectedTz === 'Asia/Dhaka' || !new Date().toString().includes('Bangladesh')
      );
      addCheck('Timezone & Date Parity', tzPass, 'Resolved: ' + activeTz + ' | Offset: ' + new Date().getTimezoneOffset() + ' min | Expected: ' + expectedTz);

      // 4. HTTP Headers vs JS Navigator / Client Hints + Zero Chrome for Testing
      const httpUa = String(hdrs['user-agent'] || '');
      const httpSecChUa = String(hdrs['sec-ch-ua'] || '');
      const httpSecFull = String(hdrs['sec-ch-ua-full-version-list'] || '');
      const httpLang = String(hdrs['accept-language'] || '');
      const noCftMarker = !/Chrome for Testing|HeadlessChrome/i.test(httpUa + ' ' + httpSecChUa + ' ' + httpSecFull + ' ' + navigator.userAgent);
      const uaMatch = !httpUa || httpUa === navigator.userAgent;
      const langPrimary = (navigator.languages && navigator.languages[0]) || navigator.language || '';
      const langMatch = !httpLang || httpLang.toLowerCase().includes(langPrimary.toLowerCase());
      let hev = null;
      try {
        hev = navigator.userAgentData ? await navigator.userAgentData.getHighEntropyValues(['platform', 'platformVersion', 'architecture', 'bitness', 'model', 'uaFullVersion', 'fullVersionList']) : null;
      } catch {}
      const chNoCft = !hev || !JSON.stringify(hev).includes('Chrome for Testing');
      addCheck(
        'HTTP <-> JS UA & Client Hints Parity',
        noCftMarker && uaMatch && langMatch && chNoCft,
        'UA Match: ' + uaMatch + ' | Lang: ' + (httpLang || langPrimary) + ' | Zero CfT: ' + (noCftMarker && chNoCft)
      );

      // 5. Synchronous Blank Iframe Parity
      let iframeOk = false;
      let iframeDetail = '';
      try {
        const ifr = document.createElement('iframe');
        document.body.appendChild(ifr);
        const cw = ifr.contentWindow;
        const iwWd = cw.navigator.webdriver;
        const iwTz = cw.Intl.DateTimeFormat().resolvedOptions().timeZone;
        const iwCores = cw.navigator.hardwareConcurrency;
        ifr.remove();
        iframeOk = iwWd === false && iwTz === activeTz && iwCores === navigator.hardwareConcurrency;
        iframeDetail = 'webdriver=' + iwWd + ', tz=' + iwTz + ', cores=' + iwCores;
      } catch (e) {
        iframeDetail = String(e);
      }
      addCheck('Blank Iframe ContentWindow Parity', iframeOk, iframeDetail);

      // 6. Web Worker Parity
      const wrk = await checkWorkerParity(activeTz, false, navigator.hardwareConcurrency);
      addCheck(
        'Web Worker Parity',
        wrk.ok,
        wrk.data ? ('webdriver=' + wrk.data.webdriver + ', tz=' + wrk.data.tz + ', cores=' + wrk.data.cores) : String(wrk.error || 'Failed')
      );

      // 7. WebRTC Zero Local Leak
      let webrtcOk = true;
      let webrtcVal = '';
      try {
        const candidates = [];
        const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
        pc.createDataChannel('test');
        pc.onicecandidate = (e) => {
          if (e.candidate && e.candidate.candidate) {
            candidates.push(e.candidate.candidate);
          }
        };
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await new Promise(r => setTimeout(r, 1200));
        const sdp = pc.localDescription && pc.localDescription.sdp ? pc.localDescription.sdp : '';
        pc.close();
        const combined = candidates.join('\\n') + '\\n' + sdp;
        const privateRe = /(?:10\\.\\d+\\.\\d+\\.\\d+|192\\.168\\.\\d+\\.\\d+|172\\.(?:1[6-9]|2\\d|3[01])\\.\\d+\\.\\d+|169\\.254\\.\\d+\\.\\d+|\\.local\\b|\\btyp host\\b|(?:fe80|fc[0-9a-f]{2}|fd[0-9a-f]{2}):)/i;
        const leakFound = privateRe.test(combined);
        webrtcOk = !leakFound;
        webrtcVal = candidates.length === 0 && !leakFound
          ? '0 local/private/mDNS candidates (Protected)'
          : (leakFound ? 'LEAK DETECTED: ' + candidates.join(' | ') : candidates.join(' | '));
      } catch (e) {
        webrtcOk = true;
        webrtcVal = 'Blocked / Unavailable (' + String(e) + ')';
      }
      addCheck('Zero Local WebRTC IP Leak', webrtcOk, webrtcVal);

      // 8. SpeechSynthesis Locale & Un-jittered Rects
      const voices = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
      const firstVoice = voices[0] ? (voices[0].name + ' [' + voices[0].lang + ']') : 'None';
      const el = document.createElement('div');
      el.textContent = 'ZRC Geometry Check';
      el.style.cssText = 'position:absolute;left:-9999px;width:120px;height:24px;font:14px Arial;';
      document.body.appendChild(el);
      const r1 = el.getBoundingClientRect();
      const r2 = el.getBoundingClientRect();
      el.remove();
      const rectStable = r1.width === 120 && r2.width === 120 && r1.height === r2.height;
      addCheck('Layout Integrity & Native Rects', rectStable, '120x24 stable: ' + rectStable + ' | Voice: ' + firstVoice);

      // Telemetry Cards
      addCard('User-Agent (JS)', navigator.userAgent);
      addCard('Platform / Hardware', navigator.platform + ' | Cores: ' + navigator.hardwareConcurrency + ' | RAM: ' + navigator.deviceMemory + ' GB');
      addCard('Screen / DPR', screen.width + 'x' + screen.height + ' (avail ' + screen.availWidth + 'x' + screen.availHeight + ') @ ' + window.devicePixelRatio + 'x');
      addCard('Locale / Intl', navigator.language + ' [' + navigator.languages.join(', ') + '] | NumberFormat: ' + Intl.NumberFormat().resolvedOptions().locale);
      addCard('High-Entropy Client Hints', hev ? JSON.stringify(hev) : 'Unavailable');

      try {
        const c = document.createElement('canvas');
        const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
        const dbg = gl && gl.getExtension('WEBGL_debug_renderer_info');
        const vendor = gl && dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : 'N/A';
        const renderer = gl && dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'N/A';
        addCard('WebGL Vendor / Renderer', vendor + ' / ' + renderer);
      } catch (e) { addCard('WebGL', String(e)); }

      try {
        const c = document.createElement('canvas');
        c.width = 240; c.height = 60;
        const ctx = c.getContext('2d');
        ctx.textBaseline = 'top';
        ctx.font = '16px Arial';
        ctx.fillStyle = '#f60';
        ctx.fillRect(10, 10, 100, 30);
        ctx.fillStyle = '#069';
        ctx.fillText('ZRC-FP-Check-2026', 14, 16);
        addCard('Canvas Fingerprint Hash', await sha256(c.toDataURL()));
      } catch (e) { addCard('Canvas Hash', String(e)); }

      try {
        const ac = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 4410, 44100);
        const osc = ac.createOscillator();
        osc.type = 'triangle';
        osc.frequency.value = 1000;
        osc.connect(ac.destination);
        osc.start(0);
        const buf = await ac.startRendering();
        const ch = buf.getChannelData(0);
        let acc = '';
        for (let i = 0; i < 64; i++) acc += ch[i].toFixed(9) + ',';
        addCard('Audio Fingerprint Hash', await sha256(acc));
      } catch (e) { addCard('Audio Hash', String(e)); }

      try {
        let token = localStorage.getItem('zrc_profile_session_token');
        if (!token) {
          token = crypto.randomUUID();
          localStorage.setItem('zrc_profile_session_token', token);
          document.cookie = 'zrc_session=' + token + '; path=/; max-age=31536000';
        }
        addCard('Profile Storage Token', token);
      } catch (e) { addCard('Storage Token', String(e)); }

      const passCount = checks.filter(c => c.ok).length;
      const allPass = passCount === checks.length;
      const badge = document.getElementById('overallBadge');
      badge.className = 'score-pill ' + (allPass ? 'score-pass' : 'score-fail');
      badge.textContent = (allPass ? 'ALL GATES PASSED ' : 'ISSUES DETECTED ') + '(' + passCount + '/' + checks.length + ')';

      document.getElementById('scorecard').innerHTML = checks.map(c =>
        '<div class="card ' + (c.ok ? 'pass' : 'fail') + '">' +
        '<div class="row"><div class="label">' + c.label + '</div>' +
        '<span class="badge ' + (c.ok ? 'b-pass' : 'b-fail') + '">' + (c.ok ? 'PASS' : 'FAIL') + '</span></div>' +
        '<div class="val" data-check="' + c.label + '">' + String(c.detail).replace(/</g, '&lt;') + '</div></div>'
      ).join('');

      document.getElementById('cards').innerHTML = cards.map(c =>
        '<div class="card"><div class="row"><div class="label">' + c.label + '</div><span class="badge b-info">' + c.tag + '</span></div>' +
        '<div class="val" data-diag="' + c.label + '">' + String(c.value).replace(/</g, '&lt;') + '</div></div>'
      ).join('');

      window.__DIAG_RESULT__ = { passCount, total: checks.length, allPass, checks };
      window.__DIAG_DONE__ = true;
    }
    run();
  </script>
</body>
</html>`;

export class DiagnosticsServer {
  private server: http.Server | null = null;
  private profileMetaMap = new Map<string, DiagnosticProfileMeta>();
  private lastProfileMeta: DiagnosticProfileMeta | null = null;
  public port = 0;

  public setProfileMeta(meta: DiagnosticProfileMeta): void {
    this.profileMetaMap.set(meta.profileId, meta);
    this.lastProfileMeta = meta;
  }

  public start(): Promise<number> {
    if (this.server) return Promise.resolve(this.port);
    this.server = http.createServer((req, res) => {
      const parsed = new URL(req.url || '/', 'http://127.0.0.1');
      if (parsed.pathname === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
        return;
      }
      if (parsed.pathname === '/echo-headers') {
        const pid = parsed.searchParams.get('pid') || '';
        const meta = (pid ? this.profileMetaMap.get(pid) : null) ?? this.lastProfileMeta;
        res.writeHead(200, {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        });
        res.end(JSON.stringify({ headers: req.headers, meta }));
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Accept-CH': 'Sec-CH-UA, Sec-CH-UA-Mobile, Sec-CH-UA-Model, Sec-CH-UA-Platform, Sec-CH-UA-Platform-Version, Sec-CH-UA-Arch, Sec-CH-UA-Bitness, Sec-CH-UA-Full-Version-List',
      });
      res.end(DIAGNOSTICS_HTML);
    });
    return new Promise((resolve, reject) => {
      this.server!.once('error', reject);
      this.server!.listen(0, '127.0.0.1', () => {
        const addr = this.server!.address();
        if (!addr || typeof addr === 'string') {
          reject(new Error('Failed to start diagnostics server'));
          return;
        }
        this.port = addr.port;
        resolve(this.port);
      });
    });
  }

  public getUrl(): string {
    return `http://127.0.0.1:${this.port}/`;
  }

  public close(): void {
    this.server?.close();
    this.server = null;
  }
}
