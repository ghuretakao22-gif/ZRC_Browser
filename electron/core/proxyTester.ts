import https from 'node:https';
import http from 'node:http';
import tls from 'node:tls';
import { ProxyProtocol, ProxyTestResult } from '../shared/types';
import {
  openTunnelThroughUpstream,
  ProxyAuthError,
  ProxyTimeoutError,
  UpstreamProxyConfig,
} from './proxyBridge';

interface GeoPayload {
  exitIp: string | null;
  country: string | null;
  countryCode: string | null;
  city: string | null;
  timezone: string | null;
  latitude: number | null;
  longitude: number | null;
}

export class GeoEndpointError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GeoEndpointError';
  }
}

const GEO_TIMEOUT_MS = 10000;
const GEO_CACHE_TTL_MS = 10 * 60 * 1000; // 10-minute in-memory Geo-IP fast-path cache
const geoCache = new Map<string, { expiresAt: number; payload: GeoPayload }>();

function getGeoCacheKey(u: UpstreamProxyConfig): string {
  return `${u.protocol}:${u.host}:${u.port}:${u.username ?? ''}`;
}

export function clearGeoCache(): void {
  geoCache.clear();
}

function requestJsonViaTunnel(
  upstream: UpstreamProxyConfig,
  targetUrl: string,
  timeoutMs = GEO_TIMEOUT_MS
): Promise<Record<string, unknown>> {
  const parsed = new URL(targetUrl);
  const isHttps = parsed.protocol === 'https:';
  const port = parsed.port ? Number(parsed.port) : isHttps ? 443 : 80;

  return new Promise((resolve, reject) => {
    let settled = false;
    const finishErr = (err: Error) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    void openTunnelThroughUpstream(upstream, parsed.hostname, port, timeoutMs)
      .then((tunnelSock) => {
        const transportSock = isHttps
          ? tls.connect({ socket: tunnelSock, servername: parsed.hostname })
          : tunnelSock;

        const mod = isHttps ? https : http;
        const req = mod.request(
          {
            hostname: parsed.hostname,
            port,
            path: `${parsed.pathname}${parsed.search}`,
            method: 'GET',
            headers: {
              Host: parsed.host,
              Accept: 'application/json',
              'User-Agent': 'ZRC-Login/1.0',
              Connection: 'close',
            },
            createConnection: () => transportSock,
          },
          (res) => {
            const chunks: Buffer[] = [];
            res.on('data', (c: Buffer) => chunks.push(c));
            res.on('end', () => {
              if (settled) return;
              settled = true;
              const body = Buffer.concat(chunks).toString('utf8');
              if ((res.statusCode ?? 0) >= 400) {
                reject(new GeoEndpointError(`Geo lookup HTTP ${res.statusCode}`));
                return;
              }
              try {
                resolve(JSON.parse(body) as Record<string, unknown>);
              } catch {
                reject(new GeoEndpointError('Invalid JSON from geo lookup endpoint'));
              }
            });
          }
        );

        req.setTimeout(timeoutMs, () => {
          req.destroy(new GeoEndpointError('Geo lookup request timed out'));
        });
        req.on('error', (err) => finishErr(new GeoEndpointError(err.message)));
        req.end();
      })
      .catch(finishErr);
  });
}

async function queryIpWhoIs(upstream: UpstreamProxyConfig, timeoutMs = GEO_TIMEOUT_MS): Promise<GeoPayload> {
  const data = await requestJsonViaTunnel(upstream, 'https://ipwho.is/', timeoutMs);
  if (data.success === false) {
    throw new GeoEndpointError(String(data.message ?? 'ipwho.is failed'));
  }
  const tzObj = data.timezone as { id?: string } | undefined;
  return {
    exitIp: typeof data.ip === 'string' ? data.ip : null,
    country: typeof data.country === 'string' ? data.country : null,
    countryCode: typeof data.country_code === 'string' ? data.country_code : null,
    city: typeof data.city === 'string' ? data.city : null,
    timezone: tzObj?.id ?? null,
    latitude: typeof data.latitude === 'number' ? data.latitude : null,
    longitude: typeof data.longitude === 'number' ? data.longitude : null,
  };
}

async function queryIpSb(upstream: UpstreamProxyConfig, timeoutMs = GEO_TIMEOUT_MS): Promise<GeoPayload> {
  const data = await requestJsonViaTunnel(upstream, 'https://api.ip.sb/geoip', timeoutMs);
  if (typeof data.ip !== 'string') {
    throw new GeoEndpointError('api.ip.sb returned no IP');
  }
  const lat = typeof data.latitude === 'number' ? data.latitude : Number(data.latitude);
  const lon = typeof data.longitude === 'number' ? data.longitude : Number(data.longitude);
  return {
    exitIp: data.ip,
    country: typeof data.country === 'string' ? data.country : null,
    countryCode: typeof data.country_code === 'string' ? data.country_code : null,
    city: typeof data.city === 'string' ? data.city : null,
    timezone: typeof data.timezone === 'string' ? data.timezone : null,
    latitude: Number.isFinite(lat) ? lat : null,
    longitude: Number.isFinite(lon) ? lon : null,
  };
}

async function queryIpApi(upstream: UpstreamProxyConfig, timeoutMs = GEO_TIMEOUT_MS): Promise<GeoPayload> {
  const data = await requestJsonViaTunnel(
    upstream,
    'http://ip-api.com/json/?fields=status,country,countryCode,city,lat,lon,timezone,query',
    timeoutMs
  );
  if (data.status !== 'success') {
    throw new GeoEndpointError(String(data.message ?? 'ip-api.com failed'));
  }
  return {
    exitIp: typeof data.query === 'string' ? data.query : null,
    country: typeof data.country === 'string' ? data.country : null,
    countryCode: typeof data.countryCode === 'string' ? data.countryCode : null,
    city: typeof data.city === 'string' ? data.city : null,
    timezone: typeof data.timezone === 'string' ? data.timezone : null,
    latitude: typeof data.lat === 'number' ? data.lat : null,
    longitude: typeof data.lon === 'number' ? data.lon : null,
  };
}

export async function lookupGeoWithFallback(
  upstream: UpstreamProxyConfig,
  overrideProviders?: Array<(u: UpstreamProxyConfig, timeoutMs?: number) => Promise<GeoPayload>>,
  timeoutMs = GEO_TIMEOUT_MS,
  bypassCache = false
): Promise<GeoPayload> {
  const cacheKey = getGeoCacheKey(upstream);
  if (!bypassCache && !overrideProviders) {
    const cached = geoCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.payload;
    }
  }

  const providers = overrideProviders ?? [queryIpWhoIs, queryIpSb, queryIpApi];
  try {
    const payload = await Promise.any(providers.map((queryFn) => queryFn(upstream, timeoutMs)));
    if (!overrideProviders) {
      geoCache.set(cacheKey, { expiresAt: Date.now() + GEO_CACHE_TTL_MS, payload });
    }
    return payload;
  } catch (err) {
    if (err instanceof AggregateError && Array.isArray(err.errors) && err.errors.length > 0) {
      const authErr = err.errors.find((e) => e instanceof ProxyAuthError);
      if (authErr) throw authErr;
      const timeoutErr = err.errors.find((e) => e instanceof ProxyTimeoutError);
      if (timeoutErr) throw timeoutErr;
      throw err.errors[0];
    }
    throw err;
  }
}

export async function testProxyConnection(
  proxyId: string,
  upstream: UpstreamProxyConfig,
  options?: { hardCapMs?: number; autoDetectProtocol?: boolean; bypassCache?: boolean }
): Promise<ProxyTestResult> {
  const start = Date.now();
  const hardCapMs = options?.hardCapMs;
  const autoDetect = options?.autoDetectProtocol ?? false;
  const bypassCache = options?.bypassCache ?? true;
  const perProviderTimeout = hardCapMs && hardCapMs > 0 ? Math.max(1800, hardCapMs) : GEO_TIMEOUT_MS;

  const tryProtocol = async (proto: ProxyProtocol): Promise<GeoPayload> => {
    return lookupGeoWithFallback({ ...upstream, protocol: proto }, undefined, perProviderTimeout, bypassCache);
  };

  const run = async (): Promise<ProxyTestResult> => {
    try {
      let detectedProtocol: ProxyProtocol = upstream.protocol;
      let geo: GeoPayload;

      if (autoDetect) {
        try {
          geo = await tryProtocol('socks5');
          detectedProtocol = 'socks5';
        } catch (socksErr) {
          // If SOCKS5 server explicitly rejected username/password via RFC 1929, don't mask auth_failed;
          // if SOCKS5 handshake/protocol failed (e.g. HTTP proxy replied "HTTP/1.1"), try HTTP!
          const msg = socksErr instanceof Error ? socksErr.message : '';
          if (socksErr instanceof ProxyAuthError && /SOCKS5 authentication failed/i.test(msg)) {
            throw socksErr;
          }
          geo = await tryProtocol('http');
          detectedProtocol = 'http';
        }
      } else {
        geo = await tryProtocol(upstream.protocol);
      }

      const latencyMs = Date.now() - start;
      return {
        proxyId,
        status: 'connected',
        detectedProtocol,
        exitIp: geo.exitIp,
        country: geo.country,
        countryCode: geo.countryCode,
        city: geo.city,
        timezone: geo.timezone,
        latitude: geo.latitude,
        longitude: geo.longitude,
        latencyMs,
        errorMessage: null,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const status =
        err instanceof ProxyAuthError
          ? 'auth_failed'
          : err instanceof ProxyTimeoutError || /timeout|timed out/i.test(msg)
            ? 'timeout'
            : 'unreachable';
      return {
        proxyId,
        status,
        exitIp: null,
        country: null,
        countryCode: null,
        city: null,
        timezone: null,
        latitude: null,
        longitude: null,
        latencyMs: null,
        errorMessage: msg,
      };
    }
  };

  if (!hardCapMs || hardCapMs <= 0) {
    return run();
  }

  let capTimer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      run(),
      new Promise<ProxyTestResult>((resolve) => {
        capTimer = setTimeout(() => {
          resolve({
            proxyId,
            status: 'timeout',
            exitIp: null,
            country: null,
            countryCode: null,
            city: null,
            timezone: null,
            latitude: null,
            longitude: null,
            latencyMs: null,
            errorMessage: `Proxy check exceeded ${hardCapMs}ms cap`,
          });
        }, hardCapMs);
      }),
    ]);
  } finally {
    if (capTimer) clearTimeout(capTimer);
  }
}

export async function testProxiesBatch(
  items: Array<{ proxyId: string; upstream: UpstreamProxyConfig; autoDetectProtocol?: boolean }>,
  concurrency = 5,
  perProxyCapMs = 12000
): Promise<ProxyTestResult[]> {
  const results: ProxyTestResult[] = new Array(items.length);
  let cursor = 0;

  const worker = async (): Promise<void> => {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) return;
      const item = items[idx];
      results[idx] = await testProxyConnection(item.proxyId, item.upstream, {
        hardCapMs: perProxyCapMs,
        autoDetectProtocol: item.autoDetectProtocol,
      });
    }
  };

  const count = Math.min(Math.max(1, concurrency), Math.max(1, items.length));
  await Promise.all(Array.from({ length: count }, () => worker()));
  return results;
}

/**
 * Fast fail-closed pre-launch tunnel check (zero local DNS lookup) so dead or auth-failing
 * proxies halt profile launch before Chrome ever opens.
 */
export async function quickProxyReachabilityCheck(
  upstream: UpstreamProxyConfig,
  timeoutMs = 4500
): Promise<void> {
  const sock = await openTunnelThroughUpstream(upstream, '1.1.1.1', 443, timeoutMs);
  try {
    sock.destroy();
  } catch {
    // ignore
  }
}
