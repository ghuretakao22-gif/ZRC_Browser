import fs from 'node:fs';
import path from 'node:path';
import { FingerprintConfig, WebRTCMode } from '../shared/types';
import { resolveLocaleProfileFromCountry, WindowsVoiceDescriptor } from './localeMap';

export interface SyncLocatorConfig {
  port: number;
  token: string;
  profileId: string;
}

export interface StealthExtensionConfig {
  fingerprint: FingerprintConfig;
  webrtcMode: WebRTCMode;
  countryCode?: string | null;
  windowsVoices?: WindowsVoiceDescriptor[];
  syncLocator?: SyncLocatorConfig | null;
}

function buildCoreHelpersSource(): string {
  return `
  function installCoreHelpers(G, patchedFns, markNative) {
    function createRng(seed) {
      let a = seed >>> 0;
      return function() {
        a |= 0;
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    }

    function sanitizeStackStr(s) {
      if (typeof s !== 'string') return s;
      if (
        s.indexOf('chrome-extension://') === -1 &&
        s.indexOf('/inject.js') === -1 &&
        s.indexOf('/sync_locator.js') === -1 &&
        s.indexOf('/locator_bg.js') === -1
      ) {
        return s;
      }
      const lines = s.split('\\n');
      const kept = [];
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (
          line.indexOf('chrome-extension://') !== -1 ||
          line.indexOf('/inject.js') !== -1 ||
          line.indexOf('/sync_locator.js') !== -1 ||
          line.indexOf('/locator_bg.js') !== -1
        ) {
          continue;
        }
        kept.push(line);
      }
      return kept.join('\\n');
    }

    function installErrorStackSanitizer() {
      const ctors = ['Error', 'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError'];
      for (let i = 0; i < ctors.length; i++) {
        const ctorName = ctors[i];
        try {
          const Orig = G[ctorName];
          if (typeof Orig !== 'function') continue;
          const wrapErrInstance = (err) => {
            try {
              const desc = G.Object.getOwnPropertyDescriptor(err, 'stack');
              if (desc && typeof desc.get === 'function') {
                const origGet = desc.get;
                const origSet = desc.set;
                const cleanGet = markNative(function stack() {
                  return sanitizeStackStr(origGet.call(this));
                }, 'get stack');
                G.Object.defineProperty(err, 'stack', {
                  get: cleanGet,
                  set: origSet,
                  configurable: true,
                  enumerable: false,
                });
              }
            } catch {}
            return err;
          };
          const WrappedErr = new G.Proxy(Orig, {
            apply(target, _thisArg, args) {
              return wrapErrInstance(G.Reflect.construct(target, args, target));
            },
            construct(target, args, newTarget) {
              return wrapErrInstance(G.Reflect.construct(target, args, newTarget));
            },
          });
          markNative(WrappedErr, ctorName);
          G[ctorName] = WrappedErr;
        } catch {}
      }
    }

    function throwNativeClean(Ctor, message, calleeFn) {
      const err = new Ctor(message);
      try {
        if (typeof G.Error.captureStackTrace === 'function' && calleeFn) {
          G.Error.captureStackTrace(err, calleeFn);
        }
      } catch {}
      throw err;
    }

    function defineCheckedGetter(targetProto, Ctor, prop, value, getterName, onlyIfDifferent, sampleInstance) {
      if (!targetProto) return;
      try {
        if (onlyIfDifferent && sampleInstance) {
          const existingDesc = G.Object.getOwnPropertyDescriptor(targetProto, prop);
          if (existingDesc && typeof existingDesc.get === 'function') {
            try {
              const cur = existingDesc.get.call(sampleInstance);
              if (G.Array.isArray(value) && G.Array.isArray(cur)) {
                if (cur.length === value.length && value.every((item, idx) => cur[idx] === item)) {
                  return;
                }
              } else if (cur === value) {
                return;
              }
            } catch {}
          }
        }
        const fn = function() {
          if (!this || (Ctor && !(this instanceof Ctor))) {
            throwNativeClean(G.TypeError, 'Illegal invocation', fn);
          }
          return value;
        };
        markNative(fn, getterName || ('get ' + prop));
        G.Object.defineProperty(targetProto, prop, {
          get: fn,
          configurable: true,
          enumerable: true,
        });
      } catch {}
    }

    // Derive authentic Chromium GREASE brand & version matching Chromium's GetGreasedUserAgentBrandVersion
    function getGreaseBrandForMajor(majorNum) {
      const chars = [' ', '(', ':', '-', '.', '/', ')', ';', '=', '?', '_'];
      const versions = ['8', '99', '24'];
      const m = Number(majorNum) || 134;
      const brand = 'Not' + chars[m % chars.length] + 'A' + chars[(m + 1) % chars.length] + 'Brand';
      const version = versions[m % versions.length];
      return { brand, version };
    }

    function resolvePresetChMeta(fp) {
      const preset = fp.devicePreset || 'windows_desktop';
      if (preset === 'macos_desktop') {
        return {
          mobile: false,
          platform: 'macOS',
          platformVersion: '14.5.0',
          architecture: 'arm',
          bitness: '64',
          model: '',
          wow64: false,
          formFactors: ['Desktop'],
        };
      }
      if (preset === 'android_mobile') {
        return {
          mobile: true,
          platform: 'Android',
          platformVersion: '14.0.0',
          architecture: 'arm',
          bitness: '64',
          model: 'Pixel 8',
          wow64: false,
          formFactors: ['Mobile'],
        };
      }
      if (preset === 'iphone_ios') {
        return {
          mobile: true,
          platform: 'iOS',
          platformVersion: '17.5.0',
          architecture: 'arm',
          bitness: '64',
          model: 'iPhone',
          wow64: false,
          formFactors: ['Mobile'],
        };
      }
      if (preset === 'ipad_tablet') {
        return {
          mobile: false,
          platform: 'iPadOS',
          platformVersion: '17.5.0',
          architecture: 'arm',
          bitness: '64',
          model: 'iPad',
          wow64: false,
          formFactors: ['Tablet'],
        };
      }
      return {
        mobile: false,
        platform: 'Windows',
        platformVersion: fp.osVersion === '11.0' ? '15.0.0' : '10.0.0',
        architecture: 'x86',
        bitness: '64',
        model: '',
        wow64: false,
        formFactors: ['Desktop'],
      };
    }

    function buildUaData(fp, origUaData) {
      const majorNum = Number(fp.chromeMajor || 134);
      const major = String(majorNum);
      const fullVer = fp.chromeFullVersion && fp.chromeFullVersion.indexOf(major + '.') === 0
        ? fp.chromeFullVersion
        : (major + '.0.0.0');
      const grease = getGreaseBrandForMajor(majorNum);
      const chMeta = resolvePresetChMeta(fp);

      // Always emit authentic 3-brand Google Chrome order matching HTTP Sec-CH-UA
      const brands = G.Object.freeze([
        G.Object.freeze({ brand: 'Google Chrome', version: major }),
        G.Object.freeze({ brand: 'Chromium', version: major }),
        G.Object.freeze({ brand: grease.brand, version: grease.version }),
      ]);

      const fullVersionList = G.Object.freeze([
        G.Object.freeze({ brand: 'Google Chrome', version: fullVer }),
        G.Object.freeze({ brand: 'Chromium', version: fullVer }),
        G.Object.freeze({ brand: grease.brand, version: grease.version + '.0.0.0' }),
      ]);

      const toJSON = markNative(function toJSON() {
        return { brands: this.brands, mobile: this.mobile, platform: this.platform };
      }, 'toJSON');

      const getHighEntropyValues = markNative(async function getHighEntropyValues(hints) {
        let base = { brands, mobile: chMeta.mobile, platform: chMeta.platform };
        if (origUaData && typeof origUaData.getHighEntropyValues === 'function') {
          try {
            const nat = await origUaData.getHighEntropyValues(hints);
            if (nat && typeof nat === 'object') {
              base = { ...nat };
            }
          } catch {}
        }
        base.brands = brands;
        base.mobile = chMeta.mobile;
        base.platform = chMeta.platform;
        if (G.Array.isArray(hints)) {
          if (hints.includes('architecture')) base.architecture = chMeta.architecture;
          if (hints.includes('bitness')) base.bitness = chMeta.bitness;
          if (hints.includes('model')) base.model = chMeta.model;
          if (hints.includes('platformVersion')) base.platformVersion = chMeta.platformVersion;
          if (hints.includes('uaFullVersion')) base.uaFullVersion = fullVer;
          if (hints.includes('fullVersionList')) base.fullVersionList = fullVersionList;
          if (hints.includes('wow64')) base.wow64 = chMeta.wow64;
          if (hints.includes('formFactors')) base.formFactors = chMeta.formFactors;
        }
        return base;
      }, 'getHighEntropyValues');

      return {
        brands,
        mobile: chMeta.mobile,
        platform: chMeta.platform,
        toJSON,
        getHighEntropyValues,
      };
    }

    // Subtle non-uniform canvas fingerprint normalization (never corrupts solid fills or blank canvases)
    function applyCanvasNoise(data, w, h, seed) {
      const len = data.length;
      if (len < 64) return;
      const sampleCount = 24;
      const sampleStep = Math.max(4, Math.floor(len / sampleCount) & ~3);
      const seenColors = new Set();
      const nonEmptyOffsets = [];
      for (let i = 0; i < len; i += sampleStep) {
        const a = data[i + 3];
        if (a > 0) {
          seenColors.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
          nonEmptyOffsets.push(i);
        }
      }
      if (seenColors.size < 3 || nonEmptyOffsets.length < 4) {
        return;
      }
      const rng = createRng(seed ^ (w * 73856093) ^ (h * 19349663));
      const tweaks = Math.min(6, nonEmptyOffsets.length);
      for (let k = 0; k < tweaks; k++) {
        const pickIdx = nonEmptyOffsets[Math.floor(rng() * nonEmptyOffsets.length)];
        const chan = Math.floor(rng() * 3);
        const cur = data[pickIdx + chan];
        const delta = rng() > 0.5 ? 1 : -1;
        data[pickIdx + chan] = cur === 255 ? 254 : cur === 0 ? 1 : cur + delta;
      }
    }

    function patchWebGLProtos(fp) {
      // Only spoof WebGL Vendor/Renderer when user explicitly chooses Custom Spoof or a non-Windows device preset;
      // default 'real_hardware' on windows_desktop preserves genuine ANGLE hardware GPU & shader limits.
      if (fp.gpuMode !== 'custom_spoof' && (!fp.devicePreset || fp.devicePreset === 'windows_desktop')) return;
      const patchWebGL = (proto) => {
        if (!proto) return;
        const origGetParameter = proto.getParameter;
        proto.getParameter = markNative(function getParameter(param) {
          if (param === 0x9245) return fp.webglVendor;
          if (param === 0x9246) return fp.webglRenderer;
          return origGetParameter.call(this, param);
        }, 'getParameter');
      };
      if (typeof G.WebGLRenderingContext !== 'undefined') patchWebGL(G.WebGLRenderingContext.prototype);
      if (typeof G.WebGL2RenderingContext !== 'undefined') patchWebGL(G.WebGL2RenderingContext.prototype);
    }

    function deriveCoherentWebGpuInfo(fp) {
      const vendorRaw = String(fp.webglVendor || '').toLowerCase();
      const rendRaw = String(fp.webglRenderer || '').toLowerCase();
      const preset = fp.devicePreset || 'windows_desktop';
      if (preset === 'macos_desktop' || preset === 'iphone_ios' || preset === 'ipad_tablet' || vendorRaw.includes('apple')) {
        return { vendor: 'apple', architecture: 'common-3', device: '', description: '' };
      }
      if (vendorRaw.includes('qualcomm') || rendRaw.includes('adreno')) {
        return { vendor: 'qualcomm', architecture: 'adreno-7xx', device: '', description: '' };
      }
      if (vendorRaw.includes('intel') || rendRaw.includes('intel')) {
        return { vendor: 'intel', architecture: 'gen-12lp', device: '', description: '' };
      }
      if (vendorRaw.includes('amd') || rendRaw.includes('radeon')) {
        return { vendor: 'amd', architecture: 'rdna-2', device: '', description: '' };
      }
      let arch = 'ampere';
      if (rendRaw.includes('gt 710') || rendRaw.includes('kepler')) arch = 'kepler';
      else if (rendRaw.includes('gtx 16') || rendRaw.includes('turing')) arch = 'turing';
      else if (rendRaw.includes('rtx 40') || rendRaw.includes('ada')) arch = 'ada-lovelace';
      return { vendor: 'nvidia', architecture: arch, device: '', description: '' };
    }

    function patchWebGPU(fp) {
      try {
        if (typeof G.GPU === 'undefined' || !G.GPU.prototype || typeof G.GPU.prototype.requestAdapter !== 'function') {
          return;
        }
        const needSpoof = fp.gpuMode === 'custom_spoof' || (fp.devicePreset && fp.devicePreset !== 'windows_desktop');
        if (!needSpoof) return;
        const targetInfo = deriveCoherentWebGpuInfo(fp);
        const origRequestAdapter = G.GPU.prototype.requestAdapter;
        const wrappedRequestAdapter = markNative(async function requestAdapter(options) {
          if (!this || !(this instanceof G.GPU)) {
            throwNativeClean(G.TypeError, 'Illegal invocation', wrappedRequestAdapter);
          }
          const adapter = await origRequestAdapter.call(this, options);
          if (!adapter) return adapter;
          const frozenInfo = G.Object.freeze({
            vendor: targetInfo.vendor,
            architecture: targetInfo.architecture,
            device: targetInfo.device,
            description: targetInfo.description,
          });
          try {
            G.Object.defineProperty(adapter, 'info', {
              get: markNative(function info() { return frozenInfo; }, 'get info'),
              configurable: true,
              enumerable: true,
            });
          } catch {}
          if (typeof adapter.requestAdapterInfo === 'function') {
            try {
              G.Object.defineProperty(adapter, 'requestAdapterInfo', {
                value: markNative(async function requestAdapterInfo() { return frozenInfo; }, 'requestAdapterInfo'),
                configurable: true,
              });
            } catch {}
          }
          return adapter;
        }, 'requestAdapter');
        G.GPU.prototype.requestAdapter = wrappedRequestAdapter;
      } catch {}
    }

    function patchOffscreenCanvas(fp) {
      try {
        let origOffscreenGetImageData = null;
        if (typeof G.OffscreenCanvasRenderingContext2D !== 'undefined') {
          origOffscreenGetImageData = G.OffscreenCanvasRenderingContext2D.prototype.getImageData;
          G.OffscreenCanvasRenderingContext2D.prototype.getImageData = markNative(function getImageData(sx, sy, sw, sh, settings) {
            const img = origOffscreenGetImageData.call(this, sx, sy, sw, sh, settings);
            applyCanvasNoise(img.data, img.width, img.height, fp.seed);
            return img;
          }, 'getImageData');
        }
        if (typeof G.OffscreenCanvas !== 'undefined' && G.OffscreenCanvas.prototype.convertToBlob) {
          const origConvertToBlob = G.OffscreenCanvas.prototype.convertToBlob;
          G.OffscreenCanvas.prototype.convertToBlob = markNative(function convertToBlob(options) {
            try {
              if (this.width > 0 && this.height > 0 && origOffscreenGetImageData) {
                const ctx = this.getContext('2d');
                if (ctx) {
                  const copy = new G.OffscreenCanvas(this.width, this.height);
                  const copyCtx = copy.getContext('2d');
                  if (copyCtx) {
                    const img = origOffscreenGetImageData.call(ctx, 0, 0, this.width, this.height);
                    applyCanvasNoise(img.data, img.width, img.height, fp.seed);
                    copyCtx.putImageData(img, 0, 0);
                    return origConvertToBlob.call(copy, options);
                  }
                }
              }
            } catch {}
            return origConvertToBlob.call(this, options);
          }, 'convertToBlob');
        }
      } catch {}
    }

    function patchTimezoneAndIntl(fp) {
      const targetTz = fp.timezone;
      const targetLocale = fp.locale || (fp.languages && fp.languages[0]) || 'en-US';
      if (!G.Intl) return;

      const wrapIntlLocaleOnly = (ctorName, requiresNew) => {
        try {
          const OrigCtor = G.Intl[ctorName];
          if (typeof OrigCtor !== 'function') return;
          const Wrapped = markNative(function(locales, options) {
            if (requiresNew && !new.target) {
              return OrigCtor(locales === undefined ? targetLocale : locales, options);
            }
            const loc = locales === undefined ? targetLocale : locales;
            return new OrigCtor(loc, options);
          }, ctorName);
          Wrapped.prototype = OrigCtor.prototype;
          if (typeof OrigCtor.supportedLocalesOf === 'function') {
            Wrapped.supportedLocalesOf = OrigCtor.supportedLocalesOf.bind(OrigCtor);
          }
          G.Intl[ctorName] = Wrapped;
        } catch {}
      };
      wrapIntlLocaleOnly('NumberFormat', false);
      wrapIntlLocaleOnly('Collator', false);
      wrapIntlLocaleOnly('RelativeTimeFormat', true);
      wrapIntlLocaleOnly('PluralRules', true);

      if (!targetTz || !G.Intl.DateTimeFormat) return;

      const OrigDate = G.Date;
      const OrigDTF = G.Intl.DateTimeFormat;
      const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const origGetTime = OrigDate.prototype.getTime;
      const origSetTime = OrigDate.prototype.setTime;

      const wallFmt = new OrigDTF('en-US', {
        timeZone: targetTz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
      });
      const longFmt = new OrigDTF('en-US', { timeZone: targetTz, timeZoneName: 'long' });

      // Used ONLY while building per-year DST transition cache (~13 samples per year -> O(1) lookups thereafter)
      function measureExactOffsetMin(ms) {
        const d = new OrigDate(ms);
        const parts = wallFmt.formatToParts(d);
        let yr = 1970, mo = 1, da = 1, hh = 0, mm = 0, ss = 0;
        for (let i = 0; i < parts.length; i++) {
          const p = parts[i];
          if (p.type === 'year') yr = Number(p.value);
          else if (p.type === 'month') mo = Number(p.value);
          else if (p.type === 'day') da = Number(p.value);
          else if (p.type === 'hour') hh = Number(p.value) % 24;
          else if (p.type === 'minute') mm = Number(p.value);
          else if (p.type === 'second') ss = Number(p.value);
        }
        const msPart = ((ms % 1000) + 1000) % 1000;
        const wallUtcMs = OrigDate.UTC(yr, mo - 1, da, hh, mm, ss);
        let offsetMin = Math.round(((ms - msPart) - wallUtcMs) / 60000);
        if (offsetMin === 0) offsetMin = 0;
        return offsetMin;
      }

      function measureLongName(ms) {
        try {
          const longParts = longFmt.formatToParts(new OrigDate(ms));
          for (let i = 0; i < longParts.length; i++) {
            if (longParts[i].type === 'timeZoneName') return longParts[i].value;
          }
        } catch {}
        return targetTz;
      }

      function formatGmtStr(offsetMin) {
        const sign = offsetMin <= 0 ? '+' : '-';
        const abs = Math.abs(offsetMin);
        return 'GMT' + sign + String(Math.floor(abs / 60)).padStart(2, '0') + String(abs % 60).padStart(2, '0');
      }

      function findTransitionMs(lo, hi, loOff) {
        let a = lo;
        let b = hi;
        while (b - a > 60000) {
          const mid = a + Math.floor((b - a) / 120000) * 60000;
          const probe = mid <= a ? a + 60000 : mid;
          if (measureExactOffsetMin(probe) === loOff) a = probe;
          else b = probe;
        }
        return b;
      }

      const yearCache = new G.Map();
      function getYearSegments(yr) {
        let segs = yearCache.get(yr);
        if (segs) return segs;
        if (yearCache.size > 32) yearCache.clear();

        const yearStart = OrigDate.UTC(yr, 0, 1, 0, 0, 0);
        const yearEnd = OrigDate.UTC(yr + 1, 0, 1, 0, 0, 0);
        const boundaries = [yearStart];
        const offsets = [measureExactOffsetMin(yearStart)];

        let prevT = yearStart;
        let prevOff = offsets[0];
        for (let mo = 1; mo <= 12; mo++) {
          const sampleT = mo < 12 ? OrigDate.UTC(yr, mo, 1, 0, 0, 0) : yearEnd - 60000;
          const off = measureExactOffsetMin(sampleT);
          if (off !== prevOff) {
            const trMs = findTransitionMs(prevT, sampleT, prevOff);
            boundaries.push(trMs);
            offsets.push(measureExactOffsetMin(trMs + 60000));
            prevOff = offsets[offsets.length - 1];
          }
          prevT = sampleT;
        }
        boundaries.push(yearEnd);

        segs = [];
        for (let i = 0; i < offsets.length; i++) {
          const start = boundaries[i];
          const end = boundaries[i + 1];
          const offsetMin = offsets[i];
          const mid = start + Math.floor((end - start) / 2);
          segs.push({
            start,
            end,
            offsetMin,
            gmtStr: formatGmtStr(offsetMin),
            longName: measureLongName(mid),
          });
        }
        yearCache.set(yr, segs);
        return segs;
      }

      function getSegmentFast(ms) {
        if (!Number.isFinite(ms)) return null;
        const yr = new OrigDate(ms).getUTCFullYear();
        const segs = getYearSegments(yr);
        if (segs.length === 1) return segs[0];
        for (let i = 0; i < segs.length; i++) {
          if (ms >= segs[i].start && ms < segs[i].end) return segs[i];
        }
        return segs[segs.length - 1];
      }

      // Eagerly warm current year so subsequent runtime Date calls have zero Intl overhead
      try { getYearSegments(new OrigDate().getUTCFullYear()); } catch {}

      function targetLocalToUtcMs(yr, moZero, da, hh, mm, ss, msArg) {
        const guessUtcMs = OrigDate.UTC(yr, moZero, da, hh, mm, ss, msArg);
        if (!Number.isFinite(guessUtcMs)) return NaN;
        const s1 = getSegmentFast(guessUtcMs);
        const cand1 = s1 ? guessUtcMs + s1.offsetMin * 60000 : guessUtcMs;
        const s2 = getSegmentFast(cand1);
        return s2 ? guessUtcMs + s2.offsetMin * 60000 : cand1;
      }

      function assertDateThis(ctx, calleeFn) {
        if (!ctx || !(ctx instanceof OrigDate)) {
          throwNativeClean(G.TypeError, 'this is not a Date object.', calleeFn);
        }
        return origGetTime.call(ctx);
      }

      const DateProto = OrigDate.prototype;

      DateProto.getFullYear = markNative(function getFullYear() {
        const ms = assertDateThis(this, DateProto.getFullYear);
        const seg = getSegmentFast(ms);
        return seg ? new OrigDate(ms - seg.offsetMin * 60000).getUTCFullYear() : NaN;
      }, 'getFullYear');

      DateProto.getYear = markNative(function getYear() {
        const ms = assertDateThis(this, DateProto.getYear);
        const seg = getSegmentFast(ms);
        return seg ? (new OrigDate(ms - seg.offsetMin * 60000).getUTCFullYear() - 1900) : NaN;
      }, 'getYear');

      DateProto.getMonth = markNative(function getMonth() {
        const ms = assertDateThis(this, DateProto.getMonth);
        const seg = getSegmentFast(ms);
        return seg ? new OrigDate(ms - seg.offsetMin * 60000).getUTCMonth() : NaN;
      }, 'getMonth');

      DateProto.getDate = markNative(function getDate() {
        const ms = assertDateThis(this, DateProto.getDate);
        const seg = getSegmentFast(ms);
        return seg ? new OrigDate(ms - seg.offsetMin * 60000).getUTCDate() : NaN;
      }, 'getDate');

      DateProto.getDay = markNative(function getDay() {
        const ms = assertDateThis(this, DateProto.getDay);
        const seg = getSegmentFast(ms);
        return seg ? new OrigDate(ms - seg.offsetMin * 60000).getUTCDay() : NaN;
      }, 'getDay');

      DateProto.getHours = markNative(function getHours() {
        const ms = assertDateThis(this, DateProto.getHours);
        const seg = getSegmentFast(ms);
        return seg ? new OrigDate(ms - seg.offsetMin * 60000).getUTCHours() : NaN;
      }, 'getHours');

      DateProto.getMinutes = markNative(function getMinutes() {
        const ms = assertDateThis(this, DateProto.getMinutes);
        const seg = getSegmentFast(ms);
        return seg ? new OrigDate(ms - seg.offsetMin * 60000).getUTCMinutes() : NaN;
      }, 'getMinutes');

      DateProto.getSeconds = markNative(function getSeconds() {
        const ms = assertDateThis(this, DateProto.getSeconds);
        const seg = getSegmentFast(ms);
        return seg ? new OrigDate(ms - seg.offsetMin * 60000).getUTCSeconds() : NaN;
      }, 'getSeconds');

      DateProto.getTimezoneOffset = markNative(function getTimezoneOffset() {
        const ms = assertDateThis(this, DateProto.getTimezoneOffset);
        const seg = getSegmentFast(ms);
        return seg ? seg.offsetMin : NaN;
      }, 'getTimezoneOffset');

      DateProto.setMilliseconds = markNative(function setMilliseconds(msVal) {
        const ms = assertDateThis(this, DateProto.setMilliseconds);
        const seg = getSegmentFast(ms);
        if (!seg) return NaN;
        const sh = new OrigDate(ms - seg.offsetMin * 60000);
        const nextMs = targetLocalToUtcMs(sh.getUTCFullYear(), sh.getUTCMonth(), sh.getUTCDate(), sh.getUTCHours(), sh.getUTCMinutes(), sh.getUTCSeconds(), Number(msVal));
        return origSetTime.call(this, nextMs);
      }, 'setMilliseconds');

      DateProto.setSeconds = markNative(function setSeconds(secVal, msVal) {
        const ms = assertDateThis(this, DateProto.setSeconds);
        const seg = getSegmentFast(ms);
        if (!seg) return NaN;
        const sh = new OrigDate(ms - seg.offsetMin * 60000);
        const nextMs = targetLocalToUtcMs(sh.getUTCFullYear(), sh.getUTCMonth(), sh.getUTCDate(), sh.getUTCHours(), sh.getUTCMinutes(), Number(secVal), arguments.length >= 2 ? Number(msVal) : (((ms % 1000) + 1000) % 1000));
        return origSetTime.call(this, nextMs);
      }, 'setSeconds');

      DateProto.setMinutes = markNative(function setMinutes(minVal, secVal, msVal) {
        const ms = assertDateThis(this, DateProto.setMinutes);
        const seg = getSegmentFast(ms);
        if (!seg) return NaN;
        const sh = new OrigDate(ms - seg.offsetMin * 60000);
        const nextMs = targetLocalToUtcMs(
          sh.getUTCFullYear(),
          sh.getUTCMonth(),
          sh.getUTCDate(),
          sh.getUTCHours(),
          Number(minVal),
          arguments.length >= 2 ? Number(secVal) : sh.getUTCSeconds(),
          arguments.length >= 3 ? Number(msVal) : (((ms % 1000) + 1000) % 1000)
        );
        return origSetTime.call(this, nextMs);
      }, 'setMinutes');

      DateProto.setHours = markNative(function setHours(hrVal, minVal, secVal, msVal) {
        const ms = assertDateThis(this, DateProto.setHours);
        const seg = getSegmentFast(ms);
        if (!seg) return NaN;
        const sh = new OrigDate(ms - seg.offsetMin * 60000);
        const nextMs = targetLocalToUtcMs(
          sh.getUTCFullYear(),
          sh.getUTCMonth(),
          sh.getUTCDate(),
          Number(hrVal),
          arguments.length >= 2 ? Number(minVal) : sh.getUTCMinutes(),
          arguments.length >= 3 ? Number(secVal) : sh.getUTCSeconds(),
          arguments.length >= 4 ? Number(msVal) : (((ms % 1000) + 1000) % 1000)
        );
        return origSetTime.call(this, nextMs);
      }, 'setHours');

      DateProto.setDate = markNative(function setDate(dayVal) {
        const ms = assertDateThis(this, DateProto.setDate);
        const seg = getSegmentFast(ms);
        if (!seg) return NaN;
        const sh = new OrigDate(ms - seg.offsetMin * 60000);
        const nextMs = targetLocalToUtcMs(sh.getUTCFullYear(), sh.getUTCMonth(), Number(dayVal), sh.getUTCHours(), sh.getUTCMinutes(), sh.getUTCSeconds(), (((ms % 1000) + 1000) % 1000));
        return origSetTime.call(this, nextMs);
      }, 'setDate');

      DateProto.setMonth = markNative(function setMonth(moVal, dayVal) {
        const ms = assertDateThis(this, DateProto.setMonth);
        const seg = getSegmentFast(ms);
        if (!seg) return NaN;
        const sh = new OrigDate(ms - seg.offsetMin * 60000);
        const nextMs = targetLocalToUtcMs(sh.getUTCFullYear(), Number(moVal), arguments.length >= 2 ? Number(dayVal) : sh.getUTCDate(), sh.getUTCHours(), sh.getUTCMinutes(), sh.getUTCSeconds(), (((ms % 1000) + 1000) % 1000));
        return origSetTime.call(this, nextMs);
      }, 'setMonth');

      DateProto.setFullYear = markNative(function setFullYear(yrVal, moVal, dayVal) {
        const ms = assertDateThis(this, DateProto.setFullYear);
        const seg = getSegmentFast(ms);
        const sh = seg ? new OrigDate(ms - seg.offsetMin * 60000) : null;
        const nextMs = targetLocalToUtcMs(
          Number(yrVal),
          arguments.length >= 2 ? Number(moVal) : (sh ? sh.getUTCMonth() : 0),
          arguments.length >= 3 ? Number(dayVal) : (sh ? sh.getUTCDate() : 1),
          sh ? sh.getUTCHours() : 0,
          sh ? sh.getUTCMinutes() : 0,
          sh ? sh.getUTCSeconds() : 0,
          seg ? (((ms % 1000) + 1000) % 1000) : 0
        );
        return origSetTime.call(this, nextMs);
      }, 'setFullYear');

      DateProto.setYear = markNative(function setYear(yrVal) {
        assertDateThis(this, DateProto.setYear);
        const n = Number(yrVal);
        const full = (Number.isFinite(n) && n >= 0 && n <= 99) ? 1900 + Math.trunc(n) : n;
        return this.setFullYear(full);
      }, 'setYear');

      DateProto.toDateString = markNative(function toDateString() {
        const ms = assertDateThis(this, DateProto.toDateString);
        const seg = getSegmentFast(ms);
        if (!seg) return 'Invalid Date';
        const sh = new OrigDate(ms - seg.offsetMin * 60000);
        return DAYS[sh.getUTCDay()] + ' ' + MONTHS[sh.getUTCMonth()] + ' ' + String(sh.getUTCDate()).padStart(2, '0') + ' ' + String(sh.getUTCFullYear()).padStart(4, '0');
      }, 'toDateString');

      DateProto.toTimeString = markNative(function toTimeString() {
        const ms = assertDateThis(this, DateProto.toTimeString);
        const seg = getSegmentFast(ms);
        if (!seg) return 'Invalid Date';
        const sh = new OrigDate(ms - seg.offsetMin * 60000);
        const timeStr = String(sh.getUTCHours()).padStart(2, '0') + ':' + String(sh.getUTCMinutes()).padStart(2, '0') + ':' + String(sh.getUTCSeconds()).padStart(2, '0');
        return timeStr + ' ' + seg.gmtStr + ' (' + seg.longName + ')';
      }, 'toTimeString');

      DateProto.toString = markNative(function toString() {
        const ms = assertDateThis(this, DateProto.toString);
        const seg = getSegmentFast(ms);
        if (!seg) return 'Invalid Date';
        const sh = new OrigDate(ms - seg.offsetMin * 60000);
        const timeStr = String(sh.getUTCHours()).padStart(2, '0') + ':' + String(sh.getUTCMinutes()).padStart(2, '0') + ':' + String(sh.getUTCSeconds()).padStart(2, '0');
        return DAYS[sh.getUTCDay()] + ' ' + MONTHS[sh.getUTCMonth()] + ' ' + String(sh.getUTCDate()).padStart(2, '0') + ' ' + String(sh.getUTCFullYear()).padStart(4, '0') + ' ' + timeStr + ' ' + seg.gmtStr + ' (' + seg.longName + ')';
      }, 'toString');

      const origToLocaleString = DateProto.toLocaleString;
      DateProto.toLocaleString = markNative(function toLocaleString(locales, options) {
        const loc = locales === undefined ? targetLocale : locales;
        const opts = options && options.timeZone ? options : G.Object.assign({ timeZone: targetTz }, options || {});
        return origToLocaleString.call(this, loc, opts);
      }, 'toLocaleString');

      const origToLocaleDateString = DateProto.toLocaleDateString;
      DateProto.toLocaleDateString = markNative(function toLocaleDateString(locales, options) {
        const loc = locales === undefined ? targetLocale : locales;
        const opts = options && options.timeZone ? options : G.Object.assign({ timeZone: targetTz }, options || {});
        return origToLocaleDateString.call(this, loc, opts);
      }, 'toLocaleDateString');

      const origToLocaleTimeString = DateProto.toLocaleTimeString;
      DateProto.toLocaleTimeString = markNative(function toLocaleTimeString(locales, options) {
        const loc = locales === undefined ? targetLocale : locales;
        const opts = options && options.timeZone ? options : G.Object.assign({ timeZone: targetTz }, options || {});
        return origToLocaleTimeString.call(this, loc, opts);
      }, 'toLocaleTimeString');

      // Wrap Date constructor so Date() and new Date(year, month, ...) use targetTz
      const WrappedDate = markNative(function Date(a0, a1, a2, a3, a4, a5, a6) {
        if (!new.target) {
          return new OrigDate().toString();
        }
        if (arguments.length === 0) return new OrigDate();
        if (arguments.length === 1) return new OrigDate(a0);
        const y = Number(a0);
        const m = Number(a1);
        const d = arguments.length >= 3 ? Number(a2) : 1;
        const h = arguments.length >= 4 ? Number(a3) : 0;
        const min = arguments.length >= 5 ? Number(a4) : 0;
        const s = arguments.length >= 6 ? Number(a5) : 0;
        const msArg = arguments.length >= 7 ? Number(a6) : 0;
        return new OrigDate(targetLocalToUtcMs(y, m, d, h, min, s, msArg));
      }, 'Date');
      try { G.Object.defineProperty(WrappedDate, 'length', { value: 7, configurable: true }); } catch {}
      WrappedDate.prototype = DateProto;
      WrappedDate.now = OrigDate.now;
      WrappedDate.parse = OrigDate.parse;
      WrappedDate.UTC = OrigDate.UTC;
      try {
        G.Object.defineProperty(DateProto, 'constructor', { value: WrappedDate, writable: true, configurable: true });
      } catch {}
      G.Date = WrappedDate;

      const origResolvedOptions = OrigDTF.prototype.resolvedOptions;
      OrigDTF.prototype.resolvedOptions = markNative(function resolvedOptions() {
        const res = origResolvedOptions.call(this);
        if (!this.__zrcExplicitTz) res.timeZone = targetTz;
        return res;
      }, 'resolvedOptions');

      const WrappedDTF = markNative(function DateTimeFormat(locales, options) {
        const loc = locales === undefined ? targetLocale : locales;
        let hasExplicitTz = false;
        let optsToPass = options;
        if (options === undefined) {
          optsToPass = { timeZone: targetTz };
        } else if (options !== null && typeof options === 'object') {
          const ownTzDesc = G.Object.getOwnPropertyDescriptor(options, 'timeZone');
          if (ownTzDesc) {
            hasExplicitTz = Boolean(ownTzDesc.get || ownTzDesc.value !== undefined);
          } else if (!('timeZone' in options)) {
            try {
              const proto = G.Object.getPrototypeOf(options);
              optsToPass = G.Object.defineProperties(
                G.Object.create(proto),
                G.Object.getOwnPropertyDescriptors(options)
              );
              optsToPass.timeZone = targetTz;
            } catch {
              optsToPass = options;
            }
          } else {
            hasExplicitTz = true;
          }
        }
        const instance = new OrigDTF(loc, optsToPass);
        if (hasExplicitTz) {
          try {
            G.Object.defineProperty(instance, '__zrcExplicitTz', { value: true, enumerable: false });
          } catch {}
        }
        return instance;
      }, 'DateTimeFormat');
      WrappedDTF.prototype = OrigDTF.prototype;
      WrappedDTF.supportedLocalesOf = OrigDTF.supportedLocalesOf.bind(OrigDTF);
      G.Intl.DateTimeFormat = WrappedDTF;
    }

    return { createRng, installErrorStackSanitizer, throwNativeClean, defineCheckedGetter, getGreaseBrandForMajor, buildUaData, applyCanvasNoise, patchWebGLProtos, patchWebGPU, patchOffscreenCanvas, patchTimezoneAndIntl };
  }
`;
}

function buildWorkerPreludeSource(payloadJson: string): string {
  return `(() => {
  const FP = ${payloadJson}.fp;
  const nativeToString = Function.prototype.toString;
  const patchedFns = new WeakMap();
  const markNative = (fn, fnName) => {
    if (typeof fn !== 'function') return fn;
    patchedFns.set(fn, 'function ' + (fnName || fn.name || '') + '() { [native code] }');
    return fn;
  };
  const spoofedToString = function toString() {
    if (typeof this === 'function' && patchedFns.has(this)) return patchedFns.get(this);
    return nativeToString.call(this);
  };
  markNative(spoofedToString, 'toString');
  try {
    Object.defineProperty(Function.prototype, 'toString', { value: spoofedToString, writable: true, configurable: true });
  } catch {}

  ${buildCoreHelpersSource()}
  const H = installCoreHelpers(self, patchedFns, markNative);
  H.installErrorStackSanitizer();

  try {
    if (typeof WorkerNavigator !== 'undefined') {
      const wnProto = WorkerNavigator.prototype;
      const wNav = self.navigator;
      let origWorkerUaData = null;
      try { origWorkerUaData = wNav && wNav.userAgentData ? wNav.userAgentData : null; } catch {}

      H.defineCheckedGetter(wnProto, WorkerNavigator, 'webdriver', false, 'get webdriver', true, wNav);
      H.defineCheckedGetter(wnProto, WorkerNavigator, 'userAgent', FP.userAgent, 'get userAgent', true, wNav);
      H.defineCheckedGetter(wnProto, WorkerNavigator, 'appVersion', FP.userAgent.indexOf('Mozilla/') === 0 ? FP.userAgent.slice(8) : FP.userAgent, 'get appVersion', true, wNav);
      H.defineCheckedGetter(wnProto, WorkerNavigator, 'hardwareConcurrency', FP.hardwareConcurrency, 'get hardwareConcurrency', false, wNav);
      H.defineCheckedGetter(wnProto, WorkerNavigator, 'deviceMemory', FP.deviceMemory, 'get deviceMemory', false, wNav);
      H.defineCheckedGetter(wnProto, WorkerNavigator, 'platform', FP.platform, 'get platform', true, wNav);
      H.defineCheckedGetter(wnProto, WorkerNavigator, 'languages', Object.freeze([...(FP.languages || ['en-US', 'en'])]), 'get languages', true, wNav);
      H.defineCheckedGetter(wnProto, WorkerNavigator, 'language', (FP.languages && FP.languages[0]) || FP.locale || 'en-US', 'get language', true, wNav);
      H.defineCheckedGetter(wnProto, WorkerNavigator, 'userAgentData', H.buildUaData(FP, origWorkerUaData), 'get userAgentData', false, wNav);
    }
  } catch {}

  H.patchTimezoneAndIntl(FP);
  H.patchOffscreenCanvas(FP);
  H.patchWebGLProtos(FP);
  H.patchWebGPU(FP);
})();`;
}

export function buildWorkerPreludeScript(config: StealthExtensionConfig): string {
  const resolvedLocale = resolveLocaleProfileFromCountry(config.countryCode, config.fingerprint.timezone);
  const windowsVoices = config.windowsVoices && config.windowsVoices.length > 0
    ? config.windowsVoices
    : resolvedLocale.windowsVoices;
  const payload = JSON.stringify({
    fp: config.fingerprint,
    webrtcMode: config.webrtcMode,
    voices: windowsVoices,
  });
  return buildWorkerPreludeSource(payload);
}

export function buildStealthScript(config: StealthExtensionConfig): string {
  const resolvedLocale = resolveLocaleProfileFromCountry(config.countryCode, config.fingerprint.timezone);
  const windowsVoices = config.windowsVoices && config.windowsVoices.length > 0
    ? config.windowsVoices
    : resolvedLocale.windowsVoices;

  const payload = JSON.stringify({
    fp: config.fingerprint,
    webrtcMode: config.webrtcMode,
    voices: windowsVoices,
  });

  const workerPrelude = buildWorkerPreludeSource(payload);

  return `(() => {
  const CFG = ${payload};
  const FP = CFG.fp;
  const WORKER_PRELUDE = ${JSON.stringify(workerPrelude)};
  const patchedWindows = new WeakSet();
  const patchedFns = new WeakMap();

  ${buildCoreHelpersSource()}

  function patchToStringForWindow(W) {
    try {
      const origTs = W.Function.prototype.toString;
      const wrappedTs = function toString() {
        if (typeof this === 'function' && patchedFns.has(this)) {
          return patchedFns.get(this);
        }
        return origTs.call(this);
      };
      patchedFns.set(wrappedTs, 'function toString() { [native code] }');
      W.Object.defineProperty(W.Function.prototype, 'toString', {
        value: wrappedTs,
        writable: true,
        configurable: true,
      });
    } catch {}
  }

  function markNativeFor(fn, fnName) {
    if (typeof fn !== 'function') return fn;
    patchedFns.set(fn, 'function ' + (fnName || fn.name || '') + '() { [native code] }');
    return fn;
  }

  function applyWindowChromeSurface(W) {
    try {
      if (!W.chrome) {
        W.Object.defineProperty(W, 'chrome', { value: {}, writable: true, configurable: true, enumerable: true });
      }
      const c = W.chrome;
      if (!c.app) {
        c.app = {
          isInstalled: false,
          InstallState: { DISABLED: 'disabled', INSTALLED: 'installed', NOT_INSTALLED: 'not_installed' },
          RunningState: { CANNOT_RUN: 'cannot_run', READY_TO_RUN: 'ready_to_run', RUNNING: 'running' },
          getDetails: markNativeFor(function getDetails() { return null; }, 'getDetails'),
          getIsInstalled: markNativeFor(function getIsInstalled() { return false; }, 'getIsInstalled'),
          runningState: markNativeFor(function runningState() { return 'cannot_run'; }, 'runningState'),
        };
      }
      if (!c.csi) {
        c.csi = markNativeFor(function csi() {
          return { onloadT: Date.now(), pageT: Math.round(W.performance.now()), startE: Date.now(), tran: 15 };
        }, 'csi');
      }
      if (!c.loadTimes) {
        c.loadTimes = markNativeFor(function loadTimes() {
          return {
            requestTime: Date.now() / 1000,
            startLoadTime: Date.now() / 1000,
            commitLoadTime: Date.now() / 1000,
            finishDocumentLoadTime: Date.now() / 1000,
            finishLoadTime: Date.now() / 1000,
            firstPaintTime: Date.now() / 1000,
            firstPaintAfterLoadTime: 0,
            navigationType: 'Other',
            wasFetchedViaSpdy: true,
            wasNpnNegotiated: true,
            npnNegotiatedProtocol: 'h2',
            wasAlternateProtocolAvailable: false,
            connectionInfo: 'h2',
          };
        }, 'loadTimes');
      }
      // Do NOT fabricate window.chrome.runtime on normal web pages: stock extensionless Chrome exposes no chrome.runtime!
    } catch {}
  }

  function applyStealthToWindow(W) {
    if (!W || patchedWindows.has(W)) return;
    patchedWindows.add(W);

    patchToStringForWindow(W);
    const H = installCoreHelpers(W, patchedFns, markNativeFor);
    H.installErrorStackSanitizer();

    const navProto = W.Navigator.prototype;
    const nav = W.navigator;
    let origUaData = null;
    try { origUaData = nav && nav.userAgentData ? nav.userAgentData : null; } catch {}

    // 1. Only override Navigator getters on .prototype if native Chromium value differs (never add own props to navigator!)
    H.defineCheckedGetter(navProto, W.Navigator, 'webdriver', false, 'get webdriver', true, nav);

    // 2. Navigator hardware, UA, language & Client Hints (with strict Illegal invocation receiver guard)
    H.defineCheckedGetter(navProto, W.Navigator, 'userAgent', FP.userAgent, 'get userAgent', true, nav);
    H.defineCheckedGetter(navProto, W.Navigator, 'appVersion', FP.userAgent.indexOf('Mozilla/') === 0 ? FP.userAgent.slice(8) : FP.userAgent, 'get appVersion', true, nav);
    H.defineCheckedGetter(navProto, W.Navigator, 'platform', FP.platform, 'get platform', true, nav);
    H.defineCheckedGetter(navProto, W.Navigator, 'languages', W.Object.freeze([...FP.languages]), 'get languages', true, nav);
    H.defineCheckedGetter(navProto, W.Navigator, 'language', FP.languages[0] || 'en-US', 'get language', true, nav);
    H.defineCheckedGetter(navProto, W.Navigator, 'hardwareConcurrency', FP.hardwareConcurrency, 'get hardwareConcurrency', false, nav);
    H.defineCheckedGetter(navProto, W.Navigator, 'deviceMemory', FP.deviceMemory, 'get deviceMemory', false, nav);
    if (typeof FP.maxTouchPoints === 'number' && FP.maxTouchPoints > 0) {
      H.defineCheckedGetter(navProto, W.Navigator, 'maxTouchPoints', FP.maxTouchPoints, 'get maxTouchPoints', false, nav);
    }
    H.defineCheckedGetter(navProto, W.Navigator, 'userAgentData', H.buildUaData(FP, origUaData), 'get userAgentData', false, nav);

    // 2b. Authentic desktop window.chrome object
    applyWindowChromeSurface(W);

    // 2c. Full DST-accurate Timezone & Geolocation consistency
    H.patchTimezoneAndIntl(FP);
    try {
      if (FP.latitude !== null && FP.longitude !== null && typeof W.Geolocation !== 'undefined') {
        const makeGeoPos = () => ({
          coords: {
            latitude: FP.latitude,
            longitude: FP.longitude,
            accuracy: 25,
            altitude: null,
            altitudeAccuracy: null,
            heading: null,
            speed: null,
          },
          timestamp: Date.now(),
        });
        W.Geolocation.prototype.getCurrentPosition = markNativeFor(function getCurrentPosition(success) {
          if (typeof success === 'function') setTimeout(() => success(makeGeoPos()), 15);
        }, 'getCurrentPosition');
        W.Geolocation.prototype.watchPosition = markNativeFor(function watchPosition(success) {
          if (typeof success === 'function') setTimeout(() => success(makeGeoPos()), 15);
          return 1;
        }, 'watchPosition');
      }
    } catch {}

    // 3. Screen & DevicePixelRatio (strict Screen instanceof check + skip when identical to native)
    if (typeof W.Screen !== 'undefined') {
      const scrProto = W.Screen.prototype;
      const scr = W.screen;
      H.defineCheckedGetter(scrProto, W.Screen, 'width', FP.screenWidth, 'get width', true, scr);
      H.defineCheckedGetter(scrProto, W.Screen, 'height', FP.screenHeight, 'get height', true, scr);
      H.defineCheckedGetter(scrProto, W.Screen, 'availWidth', FP.availWidth, 'get availWidth', true, scr);
      H.defineCheckedGetter(scrProto, W.Screen, 'availHeight', FP.availHeight, 'get availHeight', true, scr);
      H.defineCheckedGetter(scrProto, W.Screen, 'colorDepth', 24, 'get colorDepth', true, scr);
      H.defineCheckedGetter(scrProto, W.Screen, 'pixelDepth', 24, 'get pixelDepth', true, scr);
    }
    if (W.devicePixelRatio !== FP.devicePixelRatio) {
      H.defineCheckedGetter(W, W.Window || null, 'devicePixelRatio', FP.devicePixelRatio, 'get devicePixelRatio', false, W);
    }

    // 3b. CSS matchMedia (device-width / device-height) strict parity with screen dimensions
    try {
      if (typeof W.matchMedia === 'function') {
        const origMatchMedia = W.matchMedia;
        const evalDeviceQueries = (qStr) => {
          const re = /\\(\\s*(min-device-width|max-device-width|device-width|min-device-height|max-device-height|device-height)\\s*:\\s*(\\d+(?:\\.\\d+)?)px\\s*\\)/gi;
          let matchedAny = false;
          let allPass = true;
          let m;
          while ((m = re.exec(qStr)) !== null) {
            matchedAny = true;
            const feat = m[1].toLowerCase();
            const val = Number(m[2]);
            const sw = Number(FP.screenWidth || 1920);
            const sh = Number(FP.screenHeight || 1080);
            if (feat === 'device-width' && sw !== val) allPass = false;
            else if (feat === 'min-device-width' && sw < val) allPass = false;
            else if (feat === 'max-device-width' && sw > val) allPass = false;
            else if (feat === 'device-height' && sh !== val) allPass = false;
            else if (feat === 'min-device-height' && sh < val) allPass = false;
            else if (feat === 'max-device-height' && sh > val) allPass = false;
          }
          return matchedAny ? allPass : null;
        };
        W.matchMedia = markNativeFor(function matchMedia(query) {
          const mql = origMatchMedia.call(this, query);
          const qStr = String(query || '');
          const override = evalDeviceQueries(qStr);
          if (override === null || qStr.includes(',')) return mql;
          try {
            const wrapped = W.Object.create(W.MediaQueryList ? W.MediaQueryList.prototype : mql);
            W.Object.defineProperty(wrapped, 'matches', { get: markNativeFor(function matches() { return override; }, 'get matches'), enumerable: true });
            W.Object.defineProperty(wrapped, 'media', { get: markNativeFor(function media() { return mql.media; }, 'get media'), enumerable: true });
            W.Object.defineProperty(wrapped, 'onchange', {
              get() { return mql.onchange; },
              set(fn) { mql.onchange = fn; },
              enumerable: true,
            });
            wrapped.addEventListener = (...a) => mql.addEventListener(...a);
            wrapped.removeEventListener = (...a) => mql.removeEventListener(...a);
            wrapped.addListener = (...a) => mql.addListener(...a);
            wrapped.removeListener = (...a) => mql.removeListener(...a);
            return wrapped;
          } catch {
            return mql;
          }
        }, 'matchMedia');
      }
    } catch {}

    // 4. Subtle non-poisoning Canvas & OffscreenCanvas Noise (ClientRects untouched!)
    try {
      const origGetImageData = W.CanvasRenderingContext2D.prototype.getImageData;
      const wrappedGetImageData = markNativeFor(function getImageData(sx, sy, sw, sh, settings) {
        if (!this || !(this instanceof W.CanvasRenderingContext2D)) {
          H.throwNativeClean(W.TypeError, 'Illegal invocation', wrappedGetImageData);
        }
        const img = origGetImageData.call(this, sx, sy, sw, sh, settings);
        H.applyCanvasNoise(img.data, img.width, img.height, FP.seed);
        return img;
      }, 'getImageData');
      W.CanvasRenderingContext2D.prototype.getImageData = wrappedGetImageData;

      const cloneAndNoiseCanvas = (src) => {
        if (!src || src.width === 0 || src.height === 0) return src;
        const ctx2d = src.getContext('2d');
        if (!ctx2d) return src;
        const copy = W.document.createElement('canvas');
        copy.width = src.width;
        copy.height = src.height;
        const copyCtx = copy.getContext('2d');
        if (!copyCtx) return src;
        const img = origGetImageData.call(ctx2d, 0, 0, src.width, src.height);
        H.applyCanvasNoise(img.data, img.width, img.height, FP.seed);
        copyCtx.putImageData(img, 0, 0);
        return copy;
      };

      const origToDataURL = W.HTMLCanvasElement.prototype.toDataURL;
      const wrappedToDataURL = markNativeFor(function toDataURL(type, quality) {
        if (!this || !(this instanceof W.HTMLCanvasElement)) {
          H.throwNativeClean(W.TypeError, 'Illegal invocation', wrappedToDataURL);
        }
        try {
          const copy = cloneAndNoiseCanvas(this);
          return origToDataURL.call(copy, type, quality);
        } catch {
          return origToDataURL.call(this, type, quality);
        }
      }, 'toDataURL');
      W.HTMLCanvasElement.prototype.toDataURL = wrappedToDataURL;

      const origToBlob = W.HTMLCanvasElement.prototype.toBlob;
      const wrappedToBlob = markNativeFor(function toBlob(callback, type, quality) {
        if (!this || !(this instanceof W.HTMLCanvasElement)) {
          H.throwNativeClean(W.TypeError, 'Illegal invocation', wrappedToBlob);
        }
        try {
          const copy = cloneAndNoiseCanvas(this);
          return origToBlob.call(copy, callback, type, quality);
        } catch {
          return origToBlob.call(this, callback, type, quality);
        }
      }, 'toBlob');
      W.HTMLCanvasElement.prototype.toBlob = wrappedToBlob;
    } catch {}

    H.patchOffscreenCanvas(FP);

    // 5. WebGL & WebGPU Vendor/Renderer Parity
    try {
      H.patchWebGLProtos(FP);
      H.patchWebGPU(FP);
    } catch {}

    // 6. AudioContext deterministic & idempotent noise (no double-mutation on repeated getChannelData)
    try {
      if (typeof W.AudioBuffer !== 'undefined') {
        const origGetChannelData = W.AudioBuffer.prototype.getChannelData;
        const noisedBuffers = new W.WeakMap();
        W.AudioBuffer.prototype.getChannelData = markNativeFor(function getChannelData(channel) {
          const data = origGetChannelData.call(this, channel);
          let chSet = noisedBuffers.get(this);
          if (!chSet) {
            chSet = new W.Set();
            noisedBuffers.set(this, chSet);
          }
          if (!chSet.has(channel)) {
            chSet.add(channel);
            const rng = H.createRng(FP.seed ^ (channel + 1) ^ data.length);
            const step = Math.max(1, Math.floor(data.length / 32));
            for (let i = 0; i < data.length; i += step) {
              data[i] = data[i] + (rng() - 0.5) * 1e-7;
            }
          }
          return data;
        }, 'getChannelData');
      }
      if (typeof W.AnalyserNode !== 'undefined') {
        const origGetFloatFreq = W.AnalyserNode.prototype.getFloatFrequencyData;
        W.AnalyserNode.prototype.getFloatFrequencyData = markNativeFor(function getFloatFrequencyData(array) {
          origGetFloatFreq.call(this, array);
          const rng = H.createRng(FP.seed ^ array.length);
          for (let i = 0; i < array.length; i += Math.max(1, Math.floor(array.length / 16))) {
            if (Number.isFinite(array[i])) {
              array[i] = array[i] + (rng() - 0.5) * 1e-4;
            }
          }
        }, 'getFloatFrequencyData');
      }
    } catch {}

    // 7. Synchronous blank iframe.contentWindow / contentDocument protection
    try {
      if (typeof W.HTMLIFrameElement !== 'undefined') {
        const cwDesc = W.Object.getOwnPropertyDescriptor(W.HTMLIFrameElement.prototype, 'contentWindow');
        const cdDesc = W.Object.getOwnPropertyDescriptor(W.HTMLIFrameElement.prototype, 'contentDocument');
        if (cwDesc && cwDesc.get) {
          const origCwGet = cwDesc.get;
          const wrappedCwGet = markNativeFor(function contentWindow() {
            if (!this || !(this instanceof W.HTMLIFrameElement)) {
              H.throwNativeClean(W.TypeError, 'Illegal invocation', wrappedCwGet);
            }
            const cw = origCwGet.call(this);
            try {
              if (cw && cw.Navigator) applyStealthToWindow(cw);
            } catch {}
            return cw;
          }, 'get contentWindow');
          W.Object.defineProperty(W.HTMLIFrameElement.prototype, 'contentWindow', {
            get: wrappedCwGet,
            configurable: true,
            enumerable: true,
          });
        }
        if (cdDesc && cdDesc.get && cwDesc && cwDesc.get) {
          const origCdGet = cdDesc.get;
          const origCwGet2 = cwDesc.get;
          const wrappedCdGet = markNativeFor(function contentDocument() {
            if (!this || !(this instanceof W.HTMLIFrameElement)) {
              H.throwNativeClean(W.TypeError, 'Illegal invocation', wrappedCdGet);
            }
            try {
              const cw = origCwGet2.call(this);
              if (cw && cw.Navigator) applyStealthToWindow(cw);
            } catch {}
            return origCdGet.call(this);
          }, 'get contentDocument');
          W.Object.defineProperty(W.HTMLIFrameElement.prototype, 'contentDocument', {
            get: wrappedCdGet,
            configurable: true,
            enumerable: true,
          });
        }
      }
    } catch {}

    // 7b. Synchronous window.open popup protection (covers about:blank & same-origin popups immediately)
    try {
      if (typeof W.open === 'function') {
        const origWinOpen = W.open;
        W.open = markNativeFor(function open(url, target, windowFeatures) {
          const pop = origWinOpen.apply(this, arguments);
          try {
            if (pop && pop.Navigator) applyStealthToWindow(pop);
          } catch {}
          return pop;
        }, 'open');
      }
    } catch {}

    // 8. Dedicated Worker & SharedWorker parity wrappers (includes full timezone + navigator + WebGL)
    try {
      const delayedRevokes = new Set();
      const origRevoke = W.URL && W.URL.revokeObjectURL ? W.URL.revokeObjectURL.bind(W.URL) : null;
      if (origRevoke) {
        W.URL.revokeObjectURL = markNativeFor(function revokeObjectURL(url) {
          if (delayedRevokes.has(url)) {
            setTimeout(() => {
              delayedRevokes.delete(url);
              try { origRevoke(url); } catch {}
            }, 3000);
            return;
          }
          return origRevoke(url);
        }, 'revokeObjectURL');
      }

      const buildShimmedWorkerUrl = (scriptURL, isModule) => {
        const rawUrl = scriptURL instanceof W.URL ? scriptURL.href : String(scriptURL);
        const resolved = new W.URL(rawUrl, W.location.href);
        const isBlob = resolved.protocol === 'blob:';
        const isSameOriginHttp =
          (resolved.protocol === 'http:' || resolved.protocol === 'https:') &&
          resolved.origin === W.location.origin;

        if (!isBlob && !isSameOriginHttp) return null;
        if (isBlob) delayedRevokes.add(resolved.href);
        let wrapperUrl;
        if (isModule) {
          const preludeBlob = new W.Blob([WORKER_PRELUDE], { type: 'application/javascript' });
          const preludeUrl = W.URL.createObjectURL(preludeBlob);
          const entryCode = 'import ' + JSON.stringify(preludeUrl) + ';\\nimport ' + JSON.stringify(resolved.href) + ';';
          wrapperUrl = W.URL.createObjectURL(new W.Blob([entryCode], { type: 'application/javascript' }));
          setTimeout(() => {
            try { if (origRevoke) { origRevoke(preludeUrl); origRevoke(wrapperUrl); } } catch {}
          }, 10000);
        } else {
          const classicCode = WORKER_PRELUDE + '\\nimportScripts(' + JSON.stringify(resolved.href) + ');';
          wrapperUrl = W.URL.createObjectURL(new W.Blob([classicCode], { type: 'application/javascript' }));
          setTimeout(() => {
            try { if (origRevoke) origRevoke(wrapperUrl); } catch {}
          }, 10000);
        }
        return wrapperUrl;
      };

      if (typeof W.Worker !== 'undefined') {
        const OrigWorker = W.Worker;
        const WrappedWorker = markNativeFor(function Worker(scriptURL, options) {
          if (!new.target) {
            H.throwNativeClean(W.TypeError, "Failed to construct 'Worker': Please use the 'new' operator.", WrappedWorker);
          }
          try {
            const isModule = options && options.type === 'module';
            const wrapperUrl = buildShimmedWorkerUrl(scriptURL, isModule);
            if (wrapperUrl) return new OrigWorker(wrapperUrl, options);
          } catch {}
          return new OrigWorker(scriptURL, options);
        }, 'Worker');
        WrappedWorker.prototype = OrigWorker.prototype;
        W.Worker = WrappedWorker;
      }

      if (typeof W.SharedWorker !== 'undefined') {
        const OrigSharedWorker = W.SharedWorker;
        const WrappedSharedWorker = markNativeFor(function SharedWorker(scriptURL, optionsOrName) {
          if (!new.target) {
            H.throwNativeClean(W.TypeError, "Failed to construct 'SharedWorker': Please use the 'new' operator.", WrappedSharedWorker);
          }
          try {
            const isModule = Boolean(optionsOrName && typeof optionsOrName === 'object' && optionsOrName.type === 'module');
            const wrapperUrl = buildShimmedWorkerUrl(scriptURL, isModule);
            if (wrapperUrl) {
              return arguments.length >= 2
                ? new OrigSharedWorker(wrapperUrl, optionsOrName)
                : new OrigSharedWorker(wrapperUrl);
            }
          } catch {}
          return arguments.length >= 2
            ? new OrigSharedWorker(scriptURL, optionsOrName)
            : new OrigSharedWorker(scriptURL);
        }, 'SharedWorker');
        WrappedSharedWorker.prototype = OrigSharedWorker.prototype;
        W.SharedWorker = WrappedSharedWorker;
      }
    } catch {}

    // 9. WebRTC Leak Guard (ICE candidates + SDP sanitization + IPv6 ULA/link-local filter)
    try {
      if (CFG.webrtcMode === 'proxy_only' && typeof W.RTCPeerConnection !== 'undefined') {
        const isPrivateCandidate = (candStr) => {
          if (!candStr) return false;
          return /(?:10\\.\\d+\\.\\d+\\.\\d+|192\\.168\\.\\d+\\.\\d+|172\\.(?:1[6-9]|2\\d|3[01])\\.\\d+\\.\\d+|169\\.254\\.\\d+\\.\\d+|\\.local\\b|\\btyp host\\b|(?:fe80|fc[0-9a-f]{2}|fd[0-9a-f]{2}):)/i.test(candStr);
        };
        const sanitizeSdpDesc = (desc) => {
          if (!desc || typeof desc.sdp !== 'string') return desc;
          const cleaned = desc.sdp
            .split(/\\r?\\n/)
            .filter((line) => !line.startsWith('a=candidate:') || !isPrivateCandidate(line))
            .join('\\r\\n');
          return { type: desc.type, sdp: cleaned };
        };
        const OrigRTC = W.RTCPeerConnection;
        const origLocalDescGetter = W.Object.getOwnPropertyDescriptor(OrigRTC.prototype, 'localDescription')?.get;
        const origCurrLocalDescGetter = W.Object.getOwnPropertyDescriptor(OrigRTC.prototype, 'currentLocalDescription')?.get;
        const origPendLocalDescGetter = W.Object.getOwnPropertyDescriptor(OrigRTC.prototype, 'pendingLocalDescription')?.get;

        const WrappedRTC = markNativeFor(function RTCPeerConnection(rtcConfig, constraints) {
          let nextCfg = { iceTransportPolicy: 'relay' };
          if (rtcConfig && typeof rtcConfig === 'object') {
            try {
              const proto = W.Object.getPrototypeOf(rtcConfig);
              nextCfg = W.Object.defineProperties(
                W.Object.create(proto),
                W.Object.getOwnPropertyDescriptors(rtcConfig)
              );
              nextCfg.iceTransportPolicy = 'relay';
            } catch {
              nextCfg = rtcConfig;
            }
          }
          const pc = new OrigRTC(nextCfg, constraints);
          let userOnIce = null;
          let iceHooked = false;
          const origAddListener = pc.addEventListener.bind(pc);
          W.Object.defineProperty(pc, 'onicecandidate', {
            get() { return userOnIce; },
            set(fn) {
              userOnIce = fn;
              if (!iceHooked) {
                iceHooked = true;
                origAddListener('icecandidate', (ev) => {
                  if (ev?.candidate?.candidate && isPrivateCandidate(ev.candidate.candidate)) return;
                  if (typeof userOnIce === 'function') userOnIce.call(pc, ev);
                });
              }
            },
            configurable: true,
          });
          pc.addEventListener = markNativeFor(function addEventListener(type, listener, options) {
            if (type === 'icecandidate' && typeof listener === 'function') {
              return origAddListener(type, (ev) => {
                if (ev?.candidate?.candidate && isPrivateCandidate(ev.candidate.candidate)) return;
                listener.call(this, ev);
              }, options);
            }
            return origAddListener(type, listener, options);
          }, 'addEventListener');
          if (origLocalDescGetter) {
            W.Object.defineProperty(pc, 'localDescription', {
              get: markNativeFor(function localDescription() {
                return sanitizeSdpDesc(origLocalDescGetter.call(this));
              }, 'get localDescription'),
              configurable: true,
            });
          }
          if (origCurrLocalDescGetter) {
            W.Object.defineProperty(pc, 'currentLocalDescription', {
              get: markNativeFor(function currentLocalDescription() {
                return sanitizeSdpDesc(origCurrLocalDescGetter.call(this));
              }, 'get currentLocalDescription'),
              configurable: true,
            });
          }
          if (origPendLocalDescGetter) {
            W.Object.defineProperty(pc, 'pendingLocalDescription', {
              get: markNativeFor(function pendingLocalDescription() {
                return sanitizeSdpDesc(origPendLocalDescGetter.call(this));
              }, 'get pendingLocalDescription'),
              configurable: true,
            });
          }
          return pc;
        }, 'RTCPeerConnection');
        WrappedRTC.prototype = OrigRTC.prototype;
        W.RTCPeerConnection = WrappedRTC;
        if (typeof W.webkitRTCPeerConnection !== 'undefined') {
          W.webkitRTCPeerConnection = WrappedRTC;
        }
      }
    } catch {}

    // 10. SpeechSynthesis Windows Voices alignment (prevents host OS language leak)
    try {
      if (W.speechSynthesis && typeof W.speechSynthesis.getVoices === 'function' && Array.isArray(CFG.voices) && CFG.voices.length > 0) {
        const mappedVoices = CFG.voices.map((v, idx) =>
          W.Object.freeze({
            voiceURI: v.name,
            name: v.name,
            lang: v.lang,
            localService: v.localService !== false,
            default: idx === 0 || Boolean(v.default),
          })
        );
        W.speechSynthesis.getVoices = markNativeFor(function getVoices() {
          return mappedVoices.slice();
        }, 'getVoices');
        if (typeof W.SpeechSynthesis !== 'undefined' && W.SpeechSynthesis.prototype) {
          W.SpeechSynthesis.prototype.getVoices = markNativeFor(function getVoices() {
            return mappedVoices.slice();
          }, 'getVoices');
        }
      }
    } catch {}

    // 11. MediaDevices generic desktop enumeration (1 audioinput, 1 audiooutput, 1 videoinput, empty ungranted labels)
    try {
      const makeHexId = (salt) => {
        const rng = H.createRng(FP.seed ^ salt);
        let hex = '';
        for (let i = 0; i < 64; i++) {
          hex += Math.floor(rng() * 16).toString(16);
        }
        return hex;
      };
      const genericDevices = W.Object.freeze([
        W.Object.freeze({ deviceId: 'default', kind: 'audioinput', label: '', groupId: makeHexId(101), toJSON() { return { deviceId: this.deviceId, kind: this.kind, label: this.label, groupId: this.groupId }; } }),
        W.Object.freeze({ deviceId: 'default', kind: 'audiooutput', label: '', groupId: makeHexId(202), toJSON() { return { deviceId: this.deviceId, kind: this.kind, label: this.label, groupId: this.groupId }; } }),
        W.Object.freeze({ deviceId: makeHexId(303), kind: 'videoinput', label: '', groupId: makeHexId(404), toJSON() { return { deviceId: this.deviceId, kind: this.kind, label: this.label, groupId: this.groupId }; } }),
      ]);
      if (typeof W.MediaDevices !== 'undefined' && W.MediaDevices.prototype && typeof W.MediaDevices.prototype.enumerateDevices === 'function') {
        W.MediaDevices.prototype.enumerateDevices = markNativeFor(async function enumerateDevices() {
          return genericDevices.slice();
        }, 'enumerateDevices');
      }
    } catch {}
  }

  applyStealthToWindow(window);
})();
`;
}

export function deriveGreaseBrandForMajor(majorNum: number): { brand: string; version: string } {
  const chars = [' ', '(', ':', '-', '.', '/', ')', ';', '=', '?', '_'];
  const versions = ['8', '99', '24'];
  const m = Number(majorNum) || 134;
  return {
    brand: `Not${chars[m % chars.length]}A${chars[(m + 1) % chars.length]}Brand`,
    version: versions[m % versions.length],
  };
}

export function buildHeaderRules(fp: FingerprintConfig): unknown[] {
  const majorNum = Number(fp.chromeMajor || 134);
  const major = String(majorNum);
  const grease = deriveGreaseBrandForMajor(majorNum);
  const secChUa = `"Google Chrome";v="${major}", "Chromium";v="${major}", "${grease.brand}";v="${grease.version}"`;
  const preset = fp.devicePreset ?? 'windows_desktop';
  const chPlatform =
    preset === 'macos_desktop'
      ? '"macOS"'
      : preset === 'android_mobile'
        ? '"Android"'
        : preset === 'iphone_ios' || preset === 'ipad_tablet'
          ? '"iOS"'
          : '"Windows"';
  const chMobile = preset === 'android_mobile' || preset === 'iphone_ios' ? '?1' : '?0';

  // Send ONLY standard default low-entropy headers on normal requests (never unsolicited high-entropy Client Hints)
  return [
    {
      id: 1,
      priority: 1,
      action: {
        type: 'modifyHeaders',
        requestHeaders: [
          { header: 'Accept-Language', operation: 'set', value: fp.acceptLanguage || 'en-US,en;q=0.9' },
          { header: 'Sec-CH-UA', operation: 'set', value: secChUa },
          { header: 'Sec-CH-UA-Mobile', operation: 'set', value: chMobile },
          { header: 'Sec-CH-UA-Platform', operation: 'set', value: chPlatform },
        ],
      },
      condition: {
        urlFilter: '*',
        resourceTypes: [
          'main_frame',
          'sub_frame',
          'stylesheet',
          'script',
          'image',
          'font',
          'object',
          'xmlhttprequest',
          'ping',
          'csp_report',
          'media',
          'websocket',
          'webtransport',
          'webbundle',
          'other',
        ],
      },
    },
  ];
}

function buildLocatorBackgroundScript(cfg: SyncLocatorConfig, fp?: FingerprintConfig): string {
  const majorNum = Number(fp?.chromeMajor || 159);
  const fullVer =
    fp?.chromeFullVersion && fp.chromeFullVersion.startsWith(`${majorNum}.`)
      ? fp.chromeFullVersion
      : `${majorNum}.0.0.0`;
  const grease = deriveGreaseBrandForMajor(majorNum);
  const fullVersionListHeader = `"Google Chrome";v="${fullVer}", "Chromium";v="${fullVer}", "${grease.brand}";v="${grease.version}.0.0.0"`;
  const preset = fp?.devicePreset ?? 'windows_desktop';
  const chHintsByLowerHeader: Record<string, string> = {
    'sec-ch-ua-full-version-list': fullVersionListHeader,
    'sec-ch-ua-platform-version':
      preset === 'macos_desktop'
        ? '"14.5.0"'
        : preset === 'android_mobile'
          ? '"14.0.0"'
          : preset === 'iphone_ios' || preset === 'ipad_tablet'
            ? '"17.5.0"'
            : fp?.osVersion === '11.0'
              ? '"15.0.0"'
              : '"10.0.0"',
    'sec-ch-ua-arch': preset === 'windows_desktop' ? '"x86"' : '"arm"',
    'sec-ch-ua-bitness': '"64"',
    'sec-ch-ua-model':
      preset === 'android_mobile'
        ? '"Pixel 8"'
        : preset === 'iphone_ios'
          ? '"iPhone"'
          : preset === 'ipad_tablet'
            ? '"iPad"'
            : '""',
    'sec-ch-ua-wow64': '?0',
    'sec-ch-ua-form-factors':
      preset === 'android_mobile' || preset === 'iphone_ios'
        ? '"Mobile"'
        : preset === 'ipad_tablet'
          ? '"Tablet"'
          : '"Desktop"',
  };

  return `// ZRC Smart Lock isolated Service Worker relay (immune to page Mixed Content / PNA / CSP)
const CFG = ${JSON.stringify({ port: cfg.port, token: cfg.token, profileId: cfg.profileId, fullVersionList: fullVersionListHeader, chHints: chHintsByLowerHeader })};
let ws = null;
let syncActive = false;
let syncRole = 'idle';
let autoMaster = true;
let currentZoomFactor = 1;
let reconnectTimer = null;
let pingTimer = null;
const tabPorts = new Map();

function applyZoomToTab(tabId, factor) {
  if (typeof tabId !== 'number' || !Number.isFinite(factor)) return;
  try {
    chrome.tabs.getZoom(tabId, (cur) => {
      if (chrome.runtime.lastError) return;
      if (Math.abs((cur || 1) - factor) > 0.01) {
        chrome.tabs.setZoom(tabId, factor, () => {
          void chrome.runtime.lastError;
        });
      }
    });
  } catch {}
}

function applyZoomToAllTabs(factor) {
  try {
    chrome.tabs.query({}, (tabs) => {
      if (chrome.runtime.lastError || !Array.isArray(tabs)) return;
      for (const tab of tabs) {
        if (typeof tab.id === 'number') {
          applyZoomToTab(tab.id, factor);
        }
      }
    });
  } catch {}
}

function broadcastStateToContent() {
  const msg = { type: 'sync_state', active: syncActive, role: syncRole, autoMaster, zoomFactor: currentZoomFactor };
  for (const ports of tabPorts.values()) {
    for (const port of ports) {
      try { port.postMessage(msg); } catch {}
    }
  }
  try {
    chrome.tabs.query({}, (tabs) => {
      if (chrome.runtime.lastError || !Array.isArray(tabs)) return;
      for (const tab of tabs) {
        if (typeof tab.id !== 'number') continue;
        try {
          chrome.tabs.sendMessage(tab.id, msg, () => { void chrome.runtime.lastError; });
        } catch {}
      }
    });
  } catch {}
}

function findPrimaryWebTab(cb) {
  try {
    chrome.tabs.query({ active: true }, (tabs) => {
      void chrome.runtime.lastError;
      const list = Array.isArray(tabs) ? tabs : [];
      const preferred =
        list.find((t) => typeof t.id === 'number' && t.url && !t.url.startsWith('chrome://') && !t.url.startsWith('devtools://')) ||
        list.find((t) => typeof t.id === 'number');
      cb(preferred || null);
    });
  } catch {
    cb(null);
  }
}

function dispatchToActiveTab(messageObj) {
  findPrimaryWebTab((tab) => {
    if (!tab || typeof tab.id !== 'number') return;
    const ports = tabPorts.get(tab.id);
    if (ports && ports.size > 0) {
      for (const p of ports) {
        try { p.postMessage(messageObj); } catch {}
      }
      return;
    }
    try {
      chrome.tabs.sendMessage(tab.id, messageObj, { frameId: 0 }, () => {
        void chrome.runtime.lastError;
      });
    } catch {}
  });
}

function sendLocateResult(reqId, res) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    if (res && res.matched && typeof res.tx === 'number' && typeof res.ty === 'number') {
      ws.send(JSON.stringify({
        type: 'locate_result',
        reqId,
        matched: true,
        tx: res.tx,
        ty: res.ty,
        score: res.score || 0,
      }));
    } else {
      ws.send(JSON.stringify({ type: 'locate_result', reqId, matched: false }));
    }
  } catch {}
}

function handleLocateRequest(reqId, signature) {
  findPrimaryWebTab((tab) => {
    if (!tab || typeof tab.id !== 'number') {
      sendLocateResult(reqId, { matched: false });
      return;
    }
    const tabId = tab.id;
    try {
      chrome.tabs.sendMessage(tabId, { type: 'locate', reqId, signature }, { frameId: 0 }, (resp) => {
        if (!chrome.runtime.lastError && resp && resp.matched) {
          sendLocateResult(reqId, resp);
          return;
        }
        // Fallback: check cross-origin subframes if top-frame + same-origin search missed
        try {
          chrome.tabs.sendMessage(tabId, { type: 'locate_subframe', reqId, signature }, (subResp) => {
            if (chrome.runtime.lastError || !subResp || !subResp.matched || !subResp.frameUrl) {
              sendLocateResult(reqId, { matched: false });
              return;
            }
            chrome.tabs.sendMessage(
              tabId,
              { type: 'resolve_frame_rect', frameUrl: subResp.frameUrl, cxInFrame: subResp.cxInFrame, cyInFrame: subResp.cyInFrame, score: subResp.score },
              { frameId: 0 },
              (resolved) => {
                void chrome.runtime.lastError;
                sendLocateResult(reqId, resolved && resolved.matched ? resolved : { matched: false });
              }
            );
          });
        } catch {
          sendLocateResult(reqId, { matched: false });
        }
      });
    } catch {
      sendLocateResult(reqId, { matched: false });
    }
  });
}

function relayMasterPayloadToWs(msg) {
  if (!msg || typeof msg !== 'object') return;
  if (
    msg.type === 'master_click_sig' ||
    msg.type === 'master_scroll' ||
    msg.type === 'master_input' ||
    msg.type === 'master_focus'
  ) {
    ensureWs();
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify(msg));
      } catch {}
    }
  }
}

function scheduleReconnect() {
  if (reconnectTimer) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    ensureWs();
  }, 1500);
}

function ensureWs() {
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
  try {
    const url = 'ws://127.0.0.1:' + CFG.port + '/?token=' + encodeURIComponent(CFG.token) + '&profileId=' + encodeURIComponent(CFG.profileId);
    const sock = new WebSocket(url);
    ws = sock;
    sock.onopen = () => {
      if (pingTimer) clearInterval(pingTimer);
      pingTimer = setInterval(() => {
        if (sock.readyState === WebSocket.OPEN) {
          try { sock.send('{"type":"ping"}'); } catch {}
        }
      }, 20000);
    };
    sock.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data || '{}'));
        if (msg.type === 'state') {
          syncActive = !!msg.active;
          syncRole = msg.role || 'idle';
          autoMaster = msg.autoMaster !== false;
          if (typeof msg.zoomFactor === 'number' && Number.isFinite(msg.zoomFactor)) {
            const nextZ = Math.max(0.5, Math.min(2.0, msg.zoomFactor));
            if (Math.abs(nextZ - currentZoomFactor) > 0.01) {
              currentZoomFactor = nextZ;
              applyZoomToAllTabs(currentZoomFactor);
            }
          }
          broadcastStateToContent();
        } else if (msg.type === 'locate' && msg.reqId && msg.signature) {
          handleLocateRequest(msg.reqId, msg.signature);
        } else if (msg.type === 'apply_scroll' || msg.type === 'apply_input' || msg.type === 'apply_focus') {
          if (syncActive && syncRole === 'follower') {
            dispatchToActiveTab(msg);
          }
        }
      } catch {}
    };
    sock.onclose = () => {
      if (ws === sock) ws = null;
      if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
      scheduleReconnect();
    };
    sock.onerror = () => {
      try { sock.close(); } catch {}
    };
  } catch {
    scheduleReconnect();
  }
}

chrome.runtime.onConnect.addListener((port) => {
  if (!port || port.name !== 'zrc-sync') return;
  const tabId = port.sender && port.sender.tab && typeof port.sender.tab.id === 'number' ? port.sender.tab.id : -1;
  if (tabId >= 0) {
    let set = tabPorts.get(tabId);
    if (!set) {
      set = new Set();
      tabPorts.set(tabId, set);
    }
    set.add(port);
  }
  ensureWs();
  try {
    port.postMessage({ type: 'sync_state', active: syncActive, role: syncRole, autoMaster, zoomFactor: currentZoomFactor });
  } catch {}
  port.onMessage.addListener((msg) => {
    relayMasterPayloadToWs(msg);
  });
  port.onDisconnect.addListener(() => {
    if (tabId >= 0) {
      const set = tabPorts.get(tabId);
      if (set) {
        set.delete(port);
        if (set.size === 0) tabPorts.delete(tabId);
      }
    }
  });
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return false;
  if (msg.type === 'get_sync_state') {
    ensureWs();
    sendResponse({ active: syncActive, role: syncRole, autoMaster, zoomFactor: currentZoomFactor });
    return false;
  }
  if (msg.type === 'wakeup') {
    ensureWs();
    sendResponse({ ok: true, connected: Boolean(ws && ws.readyState === WebSocket.OPEN) });
    return false;
  }
  relayMasterPayloadToWs(msg);
  return false;
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  ensureWs();
  if (changeInfo && changeInfo.status === 'complete') {
    if (Math.abs(currentZoomFactor - 1) > 0.01) {
      applyZoomToTab(tabId, currentZoomFactor);
    }
    if (syncActive) {
      try {
        chrome.tabs.sendMessage(tabId, { type: 'sync_state', active: syncActive, role: syncRole, autoMaster, zoomFactor: currentZoomFactor }, () => {
          void chrome.runtime.lastError;
        });
      } catch {}
    }
  }
});

const acceptedChOrigins = new Set();
function installAcceptChSessionRule(origin, acceptChLower) {
  if (!chrome.declarativeNetRequest || !chrome.declarativeNetRequest.updateSessionRules) return;
  const requested = acceptChLower.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const headersToSet = [];
  for (const key of requested) {
    if (Object.prototype.hasOwnProperty.call(CFG.chHints, key)) {
      const hdrName = key
        .replace(/^sec-ch-ua/, 'Sec-CH-UA')
        .replace(/-full-version-list/i, '-Full-Version-List')
        .replace(/-platform-version/i, '-Platform-Version')
        .replace(/-arch/i, '-Arch')
        .replace(/-bitness/i, '-Bitness')
        .replace(/-model/i, '-Model')
        .replace(/-wow64/i, '-WoW64')
        .replace(/-form-factors/i, '-Form-Factors');
      headersToSet.push({ header: hdrName, operation: 'set', value: CFG.chHints[key] });
    }
  }
  if (headersToSet.length === 0) return;
  const cacheKey = origin + '|' + requested.sort().join(',');
  if (acceptedChOrigins.has(cacheKey)) return;
  acceptedChOrigins.add(cacheKey);
  let h = 0;
  for (let i = 0; i < origin.length; i++) h = ((h * 31) + origin.charCodeAt(i)) | 0;
  const ruleId = 10000 + (Math.abs(h) % 900000);
  try {
    chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [ruleId],
      addRules: [{
        id: ruleId,
        priority: 5,
        action: {
          type: 'modifyHeaders',
          requestHeaders: headersToSet,
        },
        condition: {
          urlFilter: origin + '/*',
          resourceTypes: ['main_frame', 'sub_frame', 'stylesheet', 'script', 'image', 'font', 'object', 'xmlhttprequest', 'ping', 'media', 'websocket', 'other'],
        },
      }],
    }, () => { void chrome.runtime.lastError; });
  } catch {}
}

try {
  if (chrome.webRequest && chrome.webRequest.onHeadersReceived) {
    chrome.webRequest.onHeadersReceived.addListener((details) => {
      if (!details || !details.url || !Array.isArray(details.responseHeaders)) return;
      let acceptCh = '';
      for (const hdr of details.responseHeaders) {
        if (hdr && hdr.name && hdr.name.toLowerCase() === 'accept-ch') {
          acceptCh = String(hdr.value || '').toLowerCase();
          break;
        }
      }
      if (!acceptCh) return;
      try {
        const origin = new URL(details.url).origin;
        if (origin && origin !== 'null') installAcceptChSessionRule(origin, acceptCh);
      } catch {}
    }, { urls: ['<all_urls>'], types: ['main_frame', 'sub_frame'] }, ['responseHeaders', 'extraHeaders']);
  }
} catch {}

try {
  chrome.alarms.create('zrc-sync-keepalive', { periodInMinutes: 0.5 });
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm && alarm.name === 'zrc-sync-keepalive') {
      ensureWs();
    }
  });
} catch {}

ensureWs();
`;
}

function buildLocatorContentScript(): string {
  return `(() => {
  // Strictly isolated MV3 world: zero window/DOM globals, zero 127.0.0.1 network calls.
  let syncActive = false;
  let syncRole = 'idle';
  let autoMaster = true;
  let lastSigTs = 0;
  let port = null;
  let ignoreScrollUntil = 0;
  let applyingInputUntil = 0;
  let pendingScrollTarget = null;
  let scrollRafScheduled = false;
  let cachedInputEl = null;
  let cachedInputKey = '';
  let cachedInputTs = 0;

  function ensurePort() {
    if (port) return port;
    try {
      const p = chrome.runtime.connect({ name: 'zrc-sync' });
      port = p;
      p.onMessage.addListener((msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'sync_state') {
          syncActive = !!msg.active;
          syncRole = msg.role || 'idle';
          autoMaster = msg.autoMaster !== false;
        } else if (msg.type === 'apply_focus' && msg.payload) {
          if (syncActive && syncRole === 'follower' && window === window.top) {
            applyFollowerFocus(msg.payload);
          }
        }
      });
      p.onDisconnect.addListener(() => {
        if (port === p) port = null;
      });
      return p;
    } catch {
      return null;
    }
  }

  function postToBg(msg) {
    const p = ensurePort();
    if (p) {
      try {
        p.postMessage(msg);
        return;
      } catch {
        port = null;
      }
    }
    try {
      chrome.runtime.sendMessage(msg, () => { void chrome.runtime.lastError; });
    } catch {}
  }

  function wakeSyncBg() {
    const hadPort = Boolean(port);
    const p = ensurePort();
    if (!hadPort || !p) {
      postToBg({ type: 'wakeup' });
    }
  }

  ensurePort();
  try {
    chrome.runtime.sendMessage({ type: 'get_sync_state' }, (resp) => {
      void chrome.runtime.lastError;
      if (resp && typeof resp === 'object') {
        syncActive = !!resp.active;
        syncRole = resp.role || 'idle';
        autoMaster = resp.autoMaster !== false;
      }
    });
  } catch {}

  window.addEventListener('focus', wakeSyncBg, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') wakeSyncBg();
  }, { passive: true });

  function normText(s) {
    return String(s || '').replace(/\\s+/g, ' ').trim();
  }

  function extractPath(href) {
    if (!href) return '';
    try {
      const u = new URL(href, location.href);
      return (u.pathname || '') + (u.search || '') + (u.hash || '');
    } catch {
      return String(href || '').slice(0, 120);
    }
  }

  function cleanClasses(el) {
    if (!el || !el.classList) return [];
    const out = [];
    for (let i = 0; i < el.classList.length && out.length < 6; i++) {
      const c = el.classList[i];
      if (!c || /^[a-z]{1,3}[_-][0-9a-f]{4,}$/i.test(c) || /^css-[0-9a-z]+$/i.test(c)) continue;
      out.push(c);
    }
    return out;
  }

  function extractHeadingText(el, ownExact) {
    let cur = el ? el.parentElement : null;
    for (let d = 0; d < 4 && cur && cur !== document.body && cur !== document.documentElement; d++) {
      try {
        const h = cur.querySelector('h1, h2, h3, h4, h5, h6, legend, [class*="title"], [class*="header"], [class*="name"], [data-title], [data-provider]');
        if (h && h !== el) {
          const ht = normText(h.innerText || h.textContent || '').toLowerCase().slice(0, 80);
          if (ht && ht !== ownExact && ht.length >= 2) return ht;
        }
      } catch {}
      cur = cur.parentElement;
    }
    return '';
  }

  const GENERIC_CTA_RE = /^(open|open\\s*[→\\->»]+|start|claim|play|select|verified|view|go|earn|launch|enter|join)$/i;
  const IMG_STOP_WORDS = new Set([
    'http', 'https', 'www', 'com', 'net', 'org', 'png', 'jpg', 'jpeg', 'svg', 'webp', 'gif', 'ico',
    'img', 'image', 'images', 'logo', 'logos', 'icon', 'icons', 'asset', 'assets', 'static', 'cdn',
    'media', 'thumb', 'banner', 'card', 'offer', 'provider', 'upload', 'uploads', 'file', 'files', 'data'
  ]);

  function tokenizeImgAttr(str) {
    const out = [];
    const parts = String(str || '').toLowerCase().split(/[^a-z0-9]+/);
    for (let i = 0; i < parts.length && out.length < 6; i++) {
      const p = parts[i];
      if (!p || p.length < 3 || IMG_STOP_WORDS.has(p) || /^[0-9a-f]{8,}$/.test(p)) continue;
      if (!out.includes(p)) out.push(p);
    }
    return out;
  }

  function extractCardContext(el, rawClicked) {
    const rc = rawClicked && rawClicked.nodeType === 1 ? rawClicked : el;
    const rcTag = rc && rc.tagName ? rc.tagName.toLowerCase() : '';
    const elTag = el && el.tagName ? el.tagName.toLowerCase() : '';
    const elRole = el && el.getAttribute ? (el.getAttribute('role') || '').toLowerCase() : '';
    const elType = el && el.getAttribute ? (el.getAttribute('type') || '').toLowerCase() : '';
    const elTxt = el ? normText(el.innerText || el.textContent || '') : '';
    let clickedSubRole = 'card';
    if (rcTag === 'img' || rcTag === 'svg' || elTag === 'img' || elTag === 'svg' || (el && el.querySelector && el.querySelector('img, svg') && elTxt.length < 3)) {
      clickedSubRole = 'image';
    } else if (el && isClickableControl(el, elTag, elRole, elType)) {
      clickedSubRole = 'button';
    }

    const vw = window.innerWidth || 1200;
    let cur = el;
    for (let d = 0; d < 6 && cur && cur !== document.body && cur !== document.documentElement; d++) {
      try {
        const rect = cur.getBoundingClientRect ? cur.getBoundingClientRect() : null;
        if (rect && rect.width < vw * 0.85 && rect.height >= 36 && rect.height < 680) {
          const cls = String(cur.className || '').toLowerCase();
          const tagC = (cur.tagName || '').toLowerCase();
          const hasCardAttr = cur.hasAttribute('data-provider') || cur.hasAttribute('data-offer') || cur.hasAttribute('data-card');
          const hasCardClass = /(card|offer|provider|wall|tile|item|partner|box)/.test(cls) || tagC === 'article' || tagC === 'li';
          const pCh = cur.parentElement && cur.parentElement.children ? cur.parentElement.children.length : 0;
          const hasSibs = pCh >= 2 && pCh <= 60;
          if (hasCardAttr || hasCardClass || (hasSibs && d >= 1)) {
            let cardHeading = normText(cur.getAttribute('data-provider') || cur.getAttribute('data-offer') || '').toLowerCase().slice(0, 60);
            if (!cardHeading) {
              const hs = cur.querySelectorAll('h1, h2, h3, h4, h5, h6, [data-provider], [data-offer], [class*="title"], [class*="name"], [class*="brand"], [class*="heading"], strong, b');
              for (let i = 0; i < hs.length; i++) {
                const ht = normText(hs[i].innerText || hs[i].textContent || '').toLowerCase().slice(0, 60);
                if (ht && ht.length >= 2 && ht.length <= 60 && !GENERIC_CTA_RE.test(ht)) {
                  cardHeading = ht;
                  break;
                }
              }
            }
            if (!cardHeading) {
              const leaves = cur.querySelectorAll('p, span, div, a');
              for (let i = 0; i < leaves.length && i < 12; i++) {
                if (leaves[i].children && leaves[i].children.length > 0) continue;
                const lt = normText(leaves[i].innerText || leaves[i].textContent || '').toLowerCase().slice(0, 48);
                if (lt && lt.length >= 2 && lt.length <= 48 && !GENERIC_CTA_RE.test(lt)) {
                  cardHeading = lt;
                  break;
                }
              }
            }

            const cardImgTokens = [];
            const imgs = cur.querySelectorAll('img, svg');
            for (let i = 0; i < imgs.length && i < 4 && cardImgTokens.length < 6; i++) {
              const im = imgs[i];
              const rawAttr = [
                im.getAttribute('src') || '',
                im.getAttribute('alt') || '',
                im.getAttribute('aria-label') || '',
                im.getAttribute('title') || '',
              ].join(' ');
              const toks = tokenizeImgAttr(rawAttr);
              for (const tk of toks) {
                if (!cardImgTokens.includes(tk) && cardImgTokens.length < 6) cardImgTokens.push(tk);
              }
            }

            if (cardHeading || cardImgTokens.length > 0) {
              return { cardHeading, cardImgTokens, clickedSubRole };
            }
          }
        }
      } catch {}
      cur = cur.parentElement;
    }
    return { cardHeading: '', cardImgTokens: [], clickedSubRole };
  }

  function findSemanticTarget(raw) {
    let el = raw && raw.nodeType === 1 ? raw : raw && raw.parentElement ? raw.parentElement : null;
    if (!el) return null;
    const rawSvg = el.tagName === 'SVG' ? el : (el.closest ? el.closest('svg') : null);
    if (el.tagName === 'IMG' || rawSvg) {
      const mediaEl = el.tagName === 'IMG' ? el : rawSvg;
      const smallWrap = mediaEl.closest ? mediaEl.closest('a, button, [role="button"], [role="link"]') : null;
      if (smallWrap) {
        const wTxt = normText(smallWrap.innerText || smallWrap.textContent || '');
        if (wTxt.length <= 32) return smallWrap;
      }
      return mediaEl;
    }
    const interactive = el.closest(
      'a, button, input, select, textarea, label, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [onclick], [tabindex], [data-testid], [data-test-id], [data-cy], [data-provider], [data-offer]'
    );
    if (interactive) {
      const txt = normText(interactive.innerText || interactive.textContent || '');
      if (txt.length <= 160 || el === interactive) {
        return interactive;
      }
    }
    let cur = el;
    for (let d = 0; d < 4 && cur && cur !== document.body && cur !== document.documentElement; d++) {
      const cs = getComputedStyle(cur);
      const t = normText(cur.innerText || cur.textContent || '');
      if ((cs && cs.cursor === 'pointer' && t.length <= 120) || cur.hasAttribute('data-testid') || cur.id) {
        return cur;
      }
      cur = cur.parentElement;
    }
    return el;
  }

  function computeNthIndex(el) {
    if (!el || !el.parentElement) return 0;
    const tag = el.tagName;
    let idx = 0;
    const ch = el.parentElement.children;
    for (let i = 0; i < ch.length; i++) {
      if (ch[i] === el) return idx;
      if (ch[i].tagName === tag) idx++;
    }
    return 0;
  }

  function buildSignature(target, evClientX, evClientY, rawClicked) {
    const rect = target.getBoundingClientRect();
    let absLeft = rect.left;
    let absTop = rect.top;
    let vw = window.innerWidth || 1;
    let vh = window.innerHeight || 1;
    try {
      let win = window;
      while (win && win !== win.top) {
        const fe = win.frameElement;
        if (!fe) break;
        const fr = fe.getBoundingClientRect();
        absLeft += fr.left;
        absTop += fr.top;
        win = win.parent;
      }
      if (window.top && window.top.innerWidth > 0) {
        vw = window.top.innerWidth;
        vh = window.top.innerHeight;
      }
    } catch {}

    const rawText = normText(target.innerText || target.textContent || target.value || '');
    const exactText = rawText.toLowerCase().slice(0, 100);
    const imgEl = target.tagName === 'IMG' ? target : (target.querySelector ? target.querySelector('img') : null);
    const imgAlt = normText(
      target.getAttribute('alt') || (imgEl ? imgEl.getAttribute('alt') : '')
    ).slice(0, 80);
    const imgSrcPath = imgEl ? extractPath(imgEl.getAttribute('src') || imgEl.src || '') : '';
    const svgTitleEl = target.querySelector ? target.querySelector('svg title') : null;
    const svgTitle = normText((svgTitleEl ? svgTitleEl.textContent : '') || target.getAttribute('title') || '').slice(0, 80);
    const formEl = target.closest ? target.closest('form') : null;
    const formAction = formEl ? extractPath(formEl.getAttribute('action') || '') : '';
    const tag = (target.tagName || '').toLowerCase();

    let rxElem = 0.5;
    let ryElem = 0.5;
    if (typeof evClientX === 'number' && typeof evClientY === 'number' && rect.width > 0 && rect.height > 0) {
      rxElem = Math.max(0.12, Math.min(0.88, (evClientX - rect.left) / rect.width));
      ryElem = Math.max(0.12, Math.min(0.88, (evClientY - rect.top) / rect.height));
    }

    const rawTag = rawClicked && rawClicked.tagName ? rawClicked.tagName.toLowerCase() : tag;
    const isGenericCanvas =
      rawTag === 'canvas' ||
      ((tag === 'body' || tag === 'html') && !exactText && !target.id && !target.getAttribute('aria-label'));
    const cardCtx = extractCardContext(target, rawClicked || target);

    return {
      tag,
      id: target.id || '',
      name: target.getAttribute('name') || '',
      type: target.getAttribute('type') || '',
      placeholder: target.getAttribute('placeholder') || '',
      ariaLabel: normText(target.getAttribute('aria-label') || '').slice(0, 80),
      role: target.getAttribute('role') || '',
      hrefPath: target.tagName === 'A' ? extractPath(target.getAttribute('href') || target.href || '') : '',
      formAction,
      dataTestId: target.getAttribute('data-testid') || target.getAttribute('data-test-id') || target.getAttribute('data-cy') || '',
      innerText: rawText.slice(0, 100),
      exactText,
      parentHeadingText: extractHeadingText(target, exactText),
      cardHeading: cardCtx.cardHeading,
      cardImgTokens: cardCtx.cardImgTokens,
      clickedSubRole: cardCtx.clickedSubRole,
      imgAlt,
      imgSrcPath,
      svgTitle,
      classTokens: cleanClasses(target),
      nthIndex: computeNthIndex(target),
      frameUrlPath: window === window.top ? '__top__' : (location.pathname + location.search),
      elemRx: Math.max(0, Math.min(1, (absLeft + rect.width / 2) / Math.max(1, vw))),
      elemRy: Math.max(0, Math.min(1, (absTop + rect.height / 2) / Math.max(1, vh))),
      ratioXInElem: rxElem,
      ratioYInElem: ryElem,
      isGenericCanvas,
    };
  }

  function onMasterPointerDown(ev) {
    if (!syncActive || (syncRole !== 'master' && !(autoMaster && syncRole === 'follower'))) return;
    if (!ev.isTrusted) return;
    if (typeof ev.button === 'number' && ev.button !== 0) return;
    wakeSyncBg();
    const now = performance.now();
    if (now - lastSigTs < 32) return;
    const target = findSemanticTarget(ev.target);
    if (!target) return;
    lastSigTs = now;
    const sig = buildSignature(target, ev.clientX, ev.clientY, ev.target);
    postToBg({ type: 'master_click_sig', signature: sig });
  }

  window.addEventListener('pointerdown', onMasterPointerDown, { capture: true, passive: true });
  window.addEventListener('mousedown', onMasterPointerDown, { capture: true, passive: true });

  // Note: Typing, Backspace, Paste, and Scrolling are dispatched natively via Win32 OS messages
  // in ZrcWinSyncEngine so Follower DOM events carry isTrusted === true with zero synthetic InputEvents.

  // ---- MASTER EDITABLE FOCUS SYNC (no synthetic DOM value/InputEvent mutation) ----
  function isEditableElement(el) {
    if (!el || el.nodeType !== 1) return false;
    const tag = (el.tagName || '').toUpperCase();
    if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (tag === 'INPUT') {
      const t = (el.getAttribute('type') || 'text').toLowerCase();
      return t !== 'button' && t !== 'submit' && t !== 'reset' && t !== 'image' && t !== 'file';
    }
    return Boolean(el.isContentEditable);
  }

  window.addEventListener('focusin', (ev) => {
    if (!syncActive || syncRole !== 'master') return;
    if (Date.now() < applyingInputUntil) return;
    const el = ev.target;
    if (!isEditableElement(el)) return;
    postToBg({ type: 'master_focus', payload: { fieldSig: buildSignature(el) } });
  }, { capture: true, passive: true });

  function isVisibleElement(el, doc) {
    if (!el || !el.getBoundingClientRect) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return null;
    const win = doc.defaultView || window;
    const cs = win.getComputedStyle(el);
    if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') === 0) return null;
    return rect;
  }

  const CLICKABLE_TAGS = new Set(['a', 'button', 'summary', 'label']);
  function isClickableControl(el, tag, role, type) {
    if (CLICKABLE_TAGS.has(tag)) return true;
    if (tag === 'input' && (type === 'submit' || type === 'button' || type === 'reset')) return true;
    if (role === 'button' || role === 'link' || role === 'tab' || role === 'menuitem') return true;
    return el.hasAttribute('onclick');
  }

  function scoreElement(el, rect, offX, offY, vw, vh, sig) {
    let score = 0;
    const tag = (el.tagName || '').toLowerCase();
    const id = el.id || '';
    const dti = el.getAttribute('data-testid') || el.getAttribute('data-test-id') || el.getAttribute('data-cy') || '';
    const name = el.getAttribute('name') || '';
    const type = (el.getAttribute('type') || '').toLowerCase();
    const ph = el.getAttribute('placeholder') || '';
    const aria = normText(el.getAttribute('aria-label') || '');
    const role = (el.getAttribute('role') || '').toLowerCase();
    const hrefPath = tag === 'a' ? extractPath(el.getAttribute('href') || el.href || '') : '';
    const rawText = normText(el.innerText || el.textContent || el.value || '');
    const exactText = rawText.toLowerCase().slice(0, 100);
    const imgEl = tag === 'img' ? el : (el.querySelector ? el.querySelector('img') : null);
    const imgAlt = normText(el.getAttribute('alt') || (imgEl ? imgEl.getAttribute('alt') : '')).slice(0, 80);
    const imgSrcPath = imgEl ? extractPath(imgEl.getAttribute('src') || imgEl.src || '') : '';
    const svgTitleEl = el.querySelector ? el.querySelector('svg title') : null;
    const svgTitle = normText((svgTitleEl ? svgTitleEl.textContent : '') || el.getAttribute('title') || '').slice(0, 80);
    const formEl = el.closest ? el.closest('form') : null;
    const formAction = formEl ? extractPath(formEl.getAttribute('action') || '') : '';
    const candHeading = sig.parentHeadingText ? extractHeadingText(el, exactText) : '';
    const needCardCtx = Boolean(sig.cardHeading || (sig.cardImgTokens && sig.cardImgTokens.length > 0));
    const candCard = needCardCtx ? extractCardContext(el, el) : null;
    let cardMatched = false;

    // Hard negative conflict penalties to prevent blind/wrong clicks (e.g. Login vs Register, AdswedMedia vs Upwall)
    if (sig.exactText && sig.exactText.length >= 2 && exactText && exactText.length >= 2 && sig.exactText !== exactText) {
      const sameId = Boolean(sig.id && id === sig.id);
      if (!sameId && isClickableControl(el, tag, role, type)) {
        const eitherContains = exactText.includes(sig.exactText) || sig.exactText.includes(exactText);
        if (!eitherContains) {
          score -= 200;
        }
      }
    }
    if (sig.parentHeadingText && sig.parentHeadingText.length >= 3 && candHeading && candHeading.length >= 3) {
      if (candHeading !== sig.parentHeadingText && !candHeading.includes(sig.parentHeadingText) && !sig.parentHeadingText.includes(candHeading)) {
        score -= 200;
      }
    }

    if (sig.cardHeading && candCard && candCard.cardHeading) {
      if (candCard.cardHeading === sig.cardHeading) {
        score += 120;
        cardMatched = true;
      } else if (
        Math.min(candCard.cardHeading.length, sig.cardHeading.length) >= 4 &&
        (candCard.cardHeading.includes(sig.cardHeading) || sig.cardHeading.includes(candCard.cardHeading))
      ) {
        score += 60;
        cardMatched = true;
      } else {
        score -= 250;
      }
    } else if (sig.cardHeading && (!candCard || !candCard.cardHeading) && GENERIC_CTA_RE.test(exactText)) {
      score -= 120;
    }

    if (sig.cardImgTokens && sig.cardImgTokens.length > 0 && candCard && candCard.cardImgTokens && candCard.cardImgTokens.length > 0) {
      let imgTokMatch = 0;
      for (const t of sig.cardImgTokens) {
        if (candCard.cardImgTokens.includes(t)) imgTokMatch++;
      }
      if (imgTokMatch > 0) {
        score += 120;
        cardMatched = true;
      } else if (!cardMatched) {
        score -= 250;
      }
    }

    if (cardMatched) {
      if (sig.clickedSubRole === 'image' && (tag === 'img' || tag === 'svg' || (el.querySelector && el.querySelector('img, svg') && exactText.length < 3))) {
        score += 45;
      } else if (sig.clickedSubRole === 'button' && isClickableControl(el, tag, role, type)) {
        score += 35;
      }
    }

    if (sig.id && id === sig.id) score += 120;
    if (sig.dataTestId && dti === sig.dataTestId) score += 120;

    if (sig.exactText && exactText) {
      if (exactText === sig.exactText) {
        score += (tag === sig.tag || role === sig.role) ? 110 : 95;
      } else if (sig.exactText.length >= 3 && sig.exactText.length <= 60 && (exactText.includes(sig.exactText) || sig.exactText.includes(exactText))) {
        score += 40;
      }
    }

    if (sig.name && name === sig.name && tag === sig.tag) {
      score += (!sig.type || type === (sig.type || '').toLowerCase()) ? 100 : 75;
    }
    if (sig.placeholder && ph === sig.placeholder) score += 100;

    if (sig.hrefPath && hrefPath) {
      if (hrefPath === sig.hrefPath) score += 95;
      else if (hrefPath.endsWith(sig.hrefPath) || sig.hrefPath.endsWith(hrefPath)) score += 45;
    }

    if (sig.parentHeadingText && candHeading && candHeading === sig.parentHeadingText) {
      score += 95;
    }

    if (sig.ariaLabel && aria) {
      if (aria === sig.ariaLabel) score += 85;
      else if (aria.toLowerCase() === sig.ariaLabel.toLowerCase()) score += 70;
    }
    if (sig.imgAlt && imgAlt && imgAlt.toLowerCase() === sig.imgAlt.toLowerCase()) score += 85;
    if (sig.imgSrcPath && imgSrcPath && imgSrcPath === sig.imgSrcPath) score += 85;
    if (sig.svgTitle && svgTitle && svgTitle.toLowerCase() === sig.svgTitle.toLowerCase()) score += 65;
    if (sig.formAction && formAction && formAction === sig.formAction) score += 35;

    if (sig.tag && tag === sig.tag) score += 10;
    if (sig.role && role === (sig.role || '').toLowerCase()) score += 12;
    if (sig.type && type === (sig.type || '').toLowerCase()) score += 15;

    if (sig.classTokens && sig.classTokens.length > 0 && el.classList) {
      let overlap = 0;
      for (const c of sig.classTokens) {
        if (el.classList.contains(c)) overlap += 4;
      }
      score += Math.min(18, overlap);
    }

    if (score >= 55 && computeNthIndex(el) === sig.nthIndex) {
      score += 8;
    }

    const candRx = (offX + rect.left + rect.width / 2) / Math.max(1, vw);
    const candRy = (offY + rect.top + rect.height / 2) / Math.max(1, vh);
    const dist = Math.hypot(candRx - (sig.elemRx || 0.5), candRy - (sig.elemRy || 0.5));
    score += Math.max(0, 6 * (1 - Math.min(1, dist)));

    return score;
  }

  function findBestElementInTree(sig, selectorOverride) {
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;
    let best = null;
    let bestScore = -999;
    const seen = new Set();
    const selector = selectorOverride || 'a, button, input, select, textarea, label, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [onclick], [tabindex], [data-testid], [data-test-id], [data-provider], [data-offer], img, svg, div, span, li, p, h1, h2, h3, h4';

    function collectAndScore(rootNode, doc, offX, offY, shadowDepth) {
      if (!rootNode || shadowDepth > 3) return;
      const candidates = [];
      try {
        if (sig.id && rootNode.getElementById) {
          const byId = rootNode.getElementById(sig.id);
          if (byId) candidates.push(byId);
        }
        const list = rootNode.querySelectorAll ? rootNode.querySelectorAll(selector) : [];
        const cap = Math.min(list.length, 450);
        for (let i = 0; i < cap; i++) {
          const node = list[i];
          candidates.push(node);
          if (node.shadowRoot) {
            collectAndScore(node.shadowRoot, doc, offX, offY, shadowDepth + 1);
          }
        }
      } catch {}

      for (let i = 0; i < candidates.length; i++) {
        const el = candidates[i];
        if (!el || seen.has(el)) continue;
        seen.add(el);
        const rect = isVisibleElement(el, doc);
        if (!rect) continue;
        const sc = scoreElement(el, rect, offX, offY, vw, vh, sig);
        if (sc > bestScore) {
          bestScore = sc;
          best = { el, doc, offX, offY };
        }
      }
    }

    function scanDoc(doc, offX, offY, frameDepth) {
      if (!doc || frameDepth > 3) return;
      collectAndScore(doc, doc, offX, offY, 0);
      try {
        const frames = doc.querySelectorAll('iframe');
        for (let i = 0; i < frames.length && i < 8; i++) {
          const fr = frames[i];
          const frRect = fr.getBoundingClientRect();
          if (frRect.width < 10 || frRect.height < 10) continue;
          try {
            if (fr.contentDocument) {
              scanDoc(fr.contentDocument, offX + frRect.left, offY + frRect.top, frameDepth + 1);
            }
          } catch {}
        }
      } catch {}
    }

    scanDoc(document, 0, 0, 0);
    return { best, bestScore };
  }

  function locateBestMatch(sig) {
    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;
    const { best, bestScore } = findBestElementInTree(sig);

    if (!best || bestScore < 75) {
      return { matched: false };
    }

    let rect = best.el.getBoundingClientRect();
    let frameOffX = best.offX;
    let frameOffY = best.offY;
    const rxIn = typeof sig.ratioXInElem === 'number' ? sig.ratioXInElem : 0.5;
    const ryIn = typeof sig.ratioYInElem === 'number' ? sig.ratioYInElem : 0.5;
    let cx = frameOffX + rect.left + rect.width * rxIn;
    let cy = frameOffY + rect.top + rect.height * ryIn;

    if (cx < 4 || cx > vw - 4 || cy < 4 || cy > vh - 4) {
      try {
        ignoreScrollUntil = Date.now() + 80;
        best.el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      } catch {
        try { best.el.scrollIntoView(false); } catch {}
      }
      rect = best.el.getBoundingClientRect();
      if (best.doc !== document && best.doc.defaultView && best.doc.defaultView.frameElement) {
        try {
          let w = best.doc.defaultView;
          let ox = 0;
          let oy = 0;
          while (w && w !== window) {
            const fe = w.frameElement;
            if (!fe) break;
            const fr = fe.getBoundingClientRect();
            ox += fr.left;
            oy += fr.top;
            w = w.parent;
          }
          frameOffX = ox;
          frameOffY = oy;
        } catch {}
      }
      cx = frameOffX + rect.left + rect.width * rxIn;
      cy = frameOffY + rect.top + rect.height * ryIn;
    }

    const clampedX = Math.max(2, Math.min(vw - 2, cx));
    const clampedY = Math.max(2, Math.min(vh - 2, cy));
    return {
      matched: true,
      tx: clampedX / Math.max(1, vw),
      ty: clampedY / Math.max(1, vh),
      score: bestScore,
    };
  }

  function findMatchedEditable(fieldSig) {
    if (!fieldSig) return null;
    const key = [fieldSig.id, fieldSig.name, fieldSig.placeholder, fieldSig.dataTestId, fieldSig.ariaLabel, fieldSig.tag].join('|');
    if (cachedInputEl && cachedInputEl.isConnected && key === cachedInputKey && Date.now() - cachedInputTs < 600) {
      return cachedInputEl;
    }
    const { best, bestScore } = findBestElementInTree(fieldSig, 'input, textarea, select, [contenteditable="true"], [contenteditable=""]');
    if (!best || bestScore < 75) return null;
    cachedInputEl = best.el;
    cachedInputKey = key;
    cachedInputTs = Date.now();
    return best.el;
  }

  function applyFollowerFocus(payload) {
    const el = findMatchedEditable(payload.fieldSig);
    if (!el) return;
    applyingInputUntil = Date.now() + 50;
    try { el.focus({ preventScroll: true }); } catch { try { el.focus(); } catch {} }
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg !== 'object') return false;
    if (msg.type === 'sync_state') {
      syncActive = !!msg.active;
      syncRole = msg.role || 'idle';
      return false;
    }
    if (msg.type === 'locate' && msg.signature) {
      if (window !== window.top) return false;
      try {
        sendResponse(locateBestMatch(msg.signature));
      } catch {
        sendResponse({ matched: false });
      }
      return false;
    }
    if (msg.type === 'locate_subframe' && msg.signature) {
      if (window === window.top) return false;
      try {
        const vw = window.innerWidth || 1;
        const vh = window.innerHeight || 1;
        const { best, bestScore } = findBestElementInTree(msg.signature);
        if (best && bestScore >= 75) {
          const rect = best.el.getBoundingClientRect();
          if (rect.top < 0 || rect.bottom > vh) {
            try { best.el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }); } catch {}
          }
          const r2 = best.el.getBoundingClientRect();
          const rxIn = typeof msg.signature.ratioXInElem === 'number' ? msg.signature.ratioXInElem : 0.5;
          const ryIn = typeof msg.signature.ratioYInElem === 'number' ? msg.signature.ratioYInElem : 0.5;
          sendResponse({
            matched: true,
            frameUrl: location.href,
            cxInFrame: best.offX + r2.left + r2.width * rxIn,
            cyInFrame: best.offY + r2.top + r2.height * ryIn,
            score: bestScore,
          });
        }
      } catch {}
      return false;
    }
    if (msg.type === 'resolve_frame_rect' && msg.frameUrl) {
      if (window !== window.top) return false;
      try {
        const vw = window.innerWidth || 1;
        const vh = window.innerHeight || 1;
        const frames = document.querySelectorAll('iframe');
        for (let i = 0; i < frames.length; i++) {
          const fr = frames[i];
          if (fr.src && (fr.src === msg.frameUrl || msg.frameUrl.startsWith(fr.src.split('#')[0]))) {
            const frRect = fr.getBoundingClientRect();
            const cx = Math.max(2, Math.min(vw - 2, frRect.left + Number(msg.cxInFrame || 0)));
            const cy = Math.max(2, Math.min(vh - 2, frRect.top + Number(msg.cyInFrame || 0)));
            sendResponse({ matched: true, tx: cx / Math.max(1, vw), ty: cy / Math.max(1, vh), score: msg.score || 80 });
            return false;
          }
        }
      } catch {}
      sendResponse({ matched: false });
      return false;
    }
    return false;
  });
})();
`;
}

export function writeStealthExtension(profileDir: string, config: StealthExtensionConfig): string {
  const extDir = path.join(profileDir, '_stealth_ext');
  fs.mkdirSync(extDir, { recursive: true });

  const hasLocator = Boolean(config.syncLocator && config.syncLocator.port > 0);
  const contentScripts: Array<Record<string, unknown>> = [
    {
      matches: ['<all_urls>'],
      js: ['inject.js'],
      run_at: 'document_start',
      all_frames: true,
      match_about_blank: true,
      world: 'MAIN',
    },
  ];
  if (hasLocator) {
    contentScripts.push({
      matches: ['<all_urls>'],
      js: ['sync_locator.js'],
      run_at: 'document_idle',
      all_frames: true,
      world: 'ISOLATED',
    });
  }

  // Zero icons, zero action, zero web_accessible_resources => completely invisible to sites & toolbar
  const manifest: Record<string, unknown> = {
    manifest_version: 3,
    name: 'Browser Runtime Guard',
    version: '1.2.1',
    description: 'Profile environment alignment layer',
    permissions: hasLocator ? ['declarativeNetRequest', 'tabs', 'alarms', 'webRequest'] : ['declarativeNetRequest'],
    host_permissions: hasLocator ? ['<all_urls>', 'http://127.0.0.1/*'] : ['<all_urls>'],
    declarative_net_request: {
      rule_resources: [
        {
          id: 'header_rules',
          enabled: true,
          path: 'rules.json',
        },
      ],
    },
    ...(hasLocator ? { background: { service_worker: 'locator_bg.js' } } : {}),
    content_scripts: contentScripts,
  };

  const injectJs = buildStealthScript(config);
  const rulesJson = buildHeaderRules(config.fingerprint);
  fs.writeFileSync(path.join(extDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  fs.writeFileSync(path.join(extDir, 'rules.json'), JSON.stringify(rulesJson, null, 2), 'utf8');
  fs.writeFileSync(path.join(extDir, 'inject.js'), injectJs, 'utf8');

  if (hasLocator && config.syncLocator) {
    fs.writeFileSync(path.join(extDir, 'locator_bg.js'), buildLocatorBackgroundScript(config.syncLocator, config.fingerprint), 'utf8');
    fs.writeFileSync(path.join(extDir, 'sync_locator.js'), buildLocatorContentScript(), 'utf8');
  } else {
    try { fs.unlinkSync(path.join(extDir, 'locator_bg.js')); } catch {}
    try { fs.unlinkSync(path.join(extDir, 'sync_locator.js')); } catch {}
  }

  return extDir;
}
