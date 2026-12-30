import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import tls from 'node:tls';
import { isMainThread, Worker } from 'node:worker_threads';
import { ProxyProtocol } from '../shared/types';

const HIGH_WATER_MARK = 262_144; // 256 KB high-throughput socket buffer
const STRIPPED_PROXY_HEADERS = new Set([
  'proxy-connection',
  'proxy-authorization',
  'via',
  'x-forwarded-for',
  'forwarded',
  'x-real-ip',
  'client-ip',
]);

function tuneSocket(sock: net.Socket): void {
  try {
    sock.setNoDelay(true);
    sock.setKeepAlive(true, 30_000);
  } catch {
    // ignore closed/non-tcp socket tuning errors
  }
}

export function stripLeakingProxyHeaders(
  headers: http.IncomingHttpHeaders
): http.OutgoingHttpHeaders {
  const clean: http.OutgoingHttpHeaders = {};
  for (const [k, v] of Object.entries(headers)) {
    if (v === undefined) continue;
    if (STRIPPED_PROXY_HEADERS.has(k.toLowerCase())) continue;
    clean[k] = v;
  }
  return clean;
}

export interface UpstreamProxyConfig {
  protocol: ProxyProtocol;
  host: string;
  port: number;
  username?: string | null;
  password?: string | null;
}

export class ProxyAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProxyAuthError';
  }
}

export class ProxyTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProxyTimeoutError';
  }
}

function parseIpv6ToBytes(ipRaw: string): Buffer | null {
  try {
    const clean = ipRaw.replace(/^\[|\]$/g, '').split('%')[0];
    const parts = clean.split('::');
    if (parts.length > 2) return null;
    const expandHalf = (half: string): number[] => {
      if (!half) return [];
      const segs = half.split(':');
      const words: number[] = [];
      for (const s of segs) {
        if (s.includes('.')) {
          const octs = s.split('.').map(Number);
          if (octs.length !== 4 || octs.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) return [];
          words.push((octs[0] << 8) | octs[1], (octs[2] << 8) | octs[3]);
        } else {
          const v = parseInt(s, 16);
          if (!Number.isFinite(v) || v < 0 || v > 0xffff) return [];
          words.push(v);
        }
      }
      return words;
    };
    const left = expandHalf(parts[0]);
    const right = parts.length === 2 ? expandHalf(parts[1]) : [];
    const fill = parts.length === 2 ? 8 - (left.length + right.length) : 0;
    if (fill < 0) return null;
    const allWords = parts.length === 2 ? [...left, ...new Array<number>(fill).fill(0), ...right] : left;
    if (allWords.length !== 8) return null;
    const out = Buffer.alloc(16);
    for (let i = 0; i < 8; i++) {
      out.writeUInt16BE(allWords[i], i * 2);
    }
    return out;
  } catch {
    return null;
  }
}

export function encodeSocks5Address(host: string): Buffer {
  const cleanHost = host.replace(/^\[|\]$/g, '');
  const ipVer = net.isIP(cleanHost);
  if (ipVer === 4) {
    const octets = cleanHost.split('.').map((n) => Number(n));
    return Buffer.from([0x01, ...octets]);
  }
  if (ipVer === 6) {
    const v6Bytes = parseIpv6ToBytes(cleanHost);
    if (v6Bytes) {
      return Buffer.concat([Buffer.from([0x04]), v6Bytes]);
    }
  }
  // Always send DOMAINNAME (0x03) for hostnames so DNS is resolved remotely (SOCKS5h, zero local DNS leak)
  const hostBuf = Buffer.from(cleanHost, 'utf8');
  if (hostBuf.length > 255) {
    throw new Error('Target hostname exceeds 255 bytes for SOCKS5');
  }
  return Buffer.concat([Buffer.from([0x03, hostBuf.length]), hostBuf]);
}

function socks5ReplyMessage(rep: number): string {
  switch (rep) {
    case 0x01:
      return 'SOCKS5 general server failure';
    case 0x02:
      return 'SOCKS5 connection not allowed by ruleset';
    case 0x03:
      return 'SOCKS5 network unreachable';
    case 0x04:
      return 'SOCKS5 host unreachable';
    case 0x05:
      return 'SOCKS5 connection refused';
    case 0x06:
      return 'SOCKS5 TTL expired';
    case 0x07:
      return 'SOCKS5 command not supported';
    case 0x08:
      return 'SOCKS5 address type not supported';
    default:
      return `SOCKS5 error code 0x${rep.toString(16)}`;
  }
}

class BufferedSocketReader {
  private buffer = Buffer.alloc(0);
  private waiters: Array<() => void> = [];
  private ended = false;
  private err: Error | null = null;

  constructor(private readonly socket: net.Socket) {
    this.socket.on('data', this.onData);
    this.socket.on('error', this.onError);
    this.socket.on('close', this.onClose);
  }

  private onData = (chunk: Buffer): void => {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    this.notify();
  };

  private onError = (err: Error): void => {
    this.err = err;
    this.notify();
  };

  private onClose = (): void => {
    this.ended = true;
    this.notify();
  };

  private notify(): void {
    const list = this.waiters.splice(0, this.waiters.length);
    for (const wake of list) wake();
  }

  private waitMore(timeoutMs: number): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.err) {
        reject(this.err);
        return;
      }
      if (this.ended) {
        reject(new Error('Upstream proxy closed connection during handshake'));
        return;
      }
      const timer = setTimeout(() => {
        const idx = this.waiters.indexOf(onWake);
        if (idx >= 0) this.waiters.splice(idx, 1);
        reject(new ProxyTimeoutError('Proxy handshake timed out'));
      }, timeoutMs);
      const onWake = () => {
        clearTimeout(timer);
        if (this.err) reject(this.err);
        else if (this.ended && this.buffer.length === 0) {
          reject(new Error('Upstream proxy closed connection during handshake'));
        } else resolve();
      };
      this.waiters.push(onWake);
    });
  }

  public async readExact(length: number, timeoutMs: number): Promise<Buffer> {
    while (this.buffer.length < length) {
      await this.waitMore(timeoutMs);
    }
    const out = this.buffer.subarray(0, length);
    this.buffer = this.buffer.subarray(length);
    return out;
  }

  public async readUntilHeaderEnd(timeoutMs: number): Promise<Buffer> {
    while (true) {
      const idx = this.buffer.indexOf('\r\n\r\n');
      if (idx !== -1) {
        const out = this.buffer.subarray(0, idx);
        this.buffer = this.buffer.subarray(idx + 4);
        return out;
      }
      if (this.buffer.length > 16384) {
        throw new Error('HTTP proxy response headers too large');
      }
      await this.waitMore(timeoutMs);
    }
  }

  public detach(): void {
    this.socket.off('data', this.onData);
    this.socket.off('error', this.onError);
    this.socket.off('close', this.onClose);
    if (this.buffer.length > 0) {
      this.socket.pause();
      this.socket.unshift(this.buffer);
      this.buffer = Buffer.alloc(0);
    }
  }
}

function connectTcp(host: string, port: number, useTls: boolean, timeoutMs: number): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new ProxyTimeoutError(`Timed out connecting to proxy ${host}:${port}`));
    }, timeoutMs);

    const onConnect = () => {
      clearTimeout(timer);
      socket.off('error', onErr);
      tuneSocket(socket);
      resolve(socket);
    };

    const onErr = (err: Error) => {
      clearTimeout(timer);
      socket.destroy();
      reject(err);
    };

    const socket: net.Socket = useTls
      ? tls.connect(
          {
            socket: net.connect({ host, port, highWaterMark: HIGH_WATER_MARK } as net.NetConnectOpts),
            servername: net.isIP(host) ? undefined : host,
          },
          onConnect
        )
      : net.connect({ host, port, highWaterMark: HIGH_WATER_MARK } as net.NetConnectOpts, onConnect);

    socket.once('error', onErr);
  });
}

async function openSocks5Tunnel(
  upstream: UpstreamProxyConfig,
  targetHost: string,
  targetPort: number,
  timeoutMs = 15000
): Promise<net.Socket> {
  const socket = await connectTcp(upstream.host, upstream.port, false, timeoutMs);
  const reader = new BufferedSocketReader(socket);
  try {
    const hasAuth = Boolean(upstream.username || upstream.password);
    const methods = hasAuth ? Buffer.from([0x05, 0x02, 0x00, 0x02]) : Buffer.from([0x05, 0x01, 0x00]);
    socket.write(methods);

    const greeting = await reader.readExact(2, timeoutMs);
    if (greeting[0] !== 0x05) {
      throw new Error(`Invalid SOCKS5 version byte: ${greeting[0]}`);
    }
    const chosenMethod = greeting[1];
    if (chosenMethod === 0xff) {
      throw new ProxyAuthError('SOCKS5 server rejected all authentication methods');
    }

    if (chosenMethod === 0x02) {
      const userBuf = Buffer.from(upstream.username ?? '', 'utf8');
      const passBuf = Buffer.from(upstream.password ?? '', 'utf8');
      if (userBuf.length > 255 || passBuf.length > 255) {
        throw new ProxyAuthError('SOCKS5 username/password exceeds 255 bytes');
      }
      const authReq = Buffer.concat([
        Buffer.from([0x01, userBuf.length]),
        userBuf,
        Buffer.from([passBuf.length]),
        passBuf,
      ]);
      socket.write(authReq);
      const authRes = await reader.readExact(2, timeoutMs);
      if (authRes[1] !== 0x00) {
        throw new ProxyAuthError('SOCKS5 authentication failed (invalid username or password)');
      }
    }

    const addrBuf = encodeSocks5Address(targetHost);
    const portBuf = Buffer.alloc(2);
    portBuf.writeUInt16BE(targetPort, 0);
    const connectReq = Buffer.concat([Buffer.from([0x05, 0x01, 0x00]), addrBuf, portBuf]);
    socket.write(connectReq);

    const replyHead = await reader.readExact(4, timeoutMs);
    if (replyHead[0] !== 0x05) {
      throw new Error('Invalid SOCKS5 CONNECT reply');
    }
    if (replyHead[1] !== 0x00) {
      throw new Error(socks5ReplyMessage(replyHead[1]));
    }

    const atyp = replyHead[3];
    if (atyp === 0x01) {
      await reader.readExact(4 + 2, timeoutMs);
    } else if (atyp === 0x04) {
      await reader.readExact(16 + 2, timeoutMs);
    } else if (atyp === 0x03) {
      const lenBuf = await reader.readExact(1, timeoutMs);
      await reader.readExact(lenBuf[0] + 2, timeoutMs);
    } else {
      throw new Error(`Unsupported SOCKS5 reply ATYP: ${atyp}`);
    }

    reader.detach();
    return socket;
  } catch (err) {
    reader.detach();
    socket.destroy();
    throw err;
  }
}

async function openHttpUpstreamTunnel(
  upstream: UpstreamProxyConfig,
  targetHost: string,
  targetPort: number,
  timeoutMs = 15000
): Promise<net.Socket> {
  const socket = await connectTcp(upstream.host, upstream.port, upstream.protocol === 'https', timeoutMs);
  const reader = new BufferedSocketReader(socket);

  try {
    const authority = `${targetHost}:${targetPort}`;
    const headers = [`CONNECT ${authority} HTTP/1.1`, `Host: ${authority}`, 'Proxy-Connection: Keep-Alive'];
    if (upstream.username || upstream.password) {
      const token = Buffer.from(`${upstream.username ?? ''}:${upstream.password ?? ''}`, 'utf8').toString('base64');
      headers.push(`Proxy-Authorization: Basic ${token}`);
    }
    socket.write(`${headers.join('\r\n')}\r\n\r\n`);

    const headBuf = await reader.readUntilHeaderEnd(timeoutMs);
    const headText = headBuf.toString('latin1');
    const statusLine = headText.split('\r\n')[0] ?? '';
    const statusMatch = statusLine.match(/^HTTP\/\d\.\d\s+(\d{3})/i);
    const code = statusMatch ? Number(statusMatch[1]) : 0;

    if (code === 407) {
      throw new ProxyAuthError('Upstream HTTP proxy authentication failed (407)');
    }
    if (code < 200 || code >= 300) {
      throw new Error(`Upstream HTTP proxy rejected CONNECT (${statusLine})`);
    }

    reader.detach();
    return socket;
  } catch (err) {
    reader.detach();
    socket.destroy();
    throw err;
  }
}

export async function openTunnelThroughUpstream(
  upstream: UpstreamProxyConfig,
  targetHost: string,
  targetPort: number,
  timeoutMs = 15000
): Promise<net.Socket> {
  if (upstream.protocol === 'socks5') {
    return openSocks5Tunnel(upstream, targetHost, targetPort, timeoutMs);
  }
  return openHttpUpstreamTunnel(upstream, targetHost, targetPort, timeoutMs);
}

export class ProxyServerHost {
  private server: http.Server;
  private activeSockets = new Set<net.Socket>();
  public port = 0;

  constructor(private readonly upstream: UpstreamProxyConfig) {
    this.server = http.createServer(
      { highWaterMark: HIGH_WATER_MARK } as http.ServerOptions,
      (req, res) => this.handleHttpRequest(req, res)
    );
    this.server.keepAliveTimeout = 60_000;
    this.server.headersTimeout = 60_000;
    this.server.on('connect', (req, clientSocket, head) =>
      void this.handleConnect(req, clientSocket as net.Socket, head)
    );
    this.server.on('connection', (sock) => {
      tuneSocket(sock);
      this.activeSockets.add(sock);
      sock.setTimeout(120_000, () => {
        if (!sock.destroyed) sock.destroy();
      });
      sock.on('error', () => {
        if (!sock.destroyed) sock.destroy();
      });
      sock.on('close', () => this.activeSockets.delete(sock));
    });
  }

  public start(): Promise<number> {
    return new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(0, '127.0.0.1', () => {
        this.server.off('error', reject);
        const addr = this.server.address();
        if (!addr || typeof addr === 'string') {
          reject(new Error('Failed to bind local proxy bridge port'));
          return;
        }
        this.port = addr.port;
        resolve(this.port);
      });
    });
  }

  public async close(): Promise<void> {
    for (const sock of this.activeSockets) {
      sock.destroy();
    }
    this.activeSockets.clear();
    await new Promise<void>((resolve) => {
      this.server.close(() => resolve());
    });
  }

  private async handleConnect(req: http.IncomingMessage, clientSocket: net.Socket, head: Buffer): Promise<void> {
    tuneSocket(clientSocket);
    const rawTarget = req.url ?? '';
    const lastColon = rawTarget.lastIndexOf(':');
    if (lastColon <= 0) {
      clientSocket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
      return;
    }
    const targetHost = rawTarget.slice(0, lastColon).replace(/^\[|\]$/g, '');
    const targetPort = Number(rawTarget.slice(lastColon + 1));
    if (!targetHost || !Number.isInteger(targetPort)) {
      clientSocket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
      return;
    }

    let upstreamSocket: net.Socket | null = null;
    try {
      upstreamSocket = await openTunnelThroughUpstream(this.upstream, targetHost, targetPort);
      tuneSocket(upstreamSocket);
      this.activeSockets.add(upstreamSocket);
      upstreamSocket.setTimeout(120_000, () => {
        if (upstreamSocket && !upstreamSocket.destroyed) upstreamSocket.destroy();
      });
      upstreamSocket.on('close', () => this.activeSockets.delete(upstreamSocket!));

      if (clientSocket.destroyed) {
        upstreamSocket.destroy();
        return;
      }

      clientSocket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head.length > 0) {
        upstreamSocket.write(head);
      }

      const teardown = () => {
        if (!clientSocket.destroyed) clientSocket.destroy();
        if (upstreamSocket && !upstreamSocket.destroyed) upstreamSocket.destroy();
      };
      clientSocket.on('error', teardown);
      clientSocket.on('close', teardown);
      upstreamSocket.on('error', teardown);
      upstreamSocket.on('close', teardown);

      upstreamSocket.pipe(clientSocket);
      clientSocket.pipe(upstreamSocket);
    } catch (err) {
      if (upstreamSocket && !upstreamSocket.destroyed) upstreamSocket.destroy();
      if (!clientSocket.destroyed) {
        const status = err instanceof ProxyAuthError ? '407 Proxy Authentication Required' : '502 Bad Gateway';
        try {
          clientSocket.end(`HTTP/1.1 ${status}\r\n\r\n`);
        } catch {
          clientSocket.destroy();
        }
      }
    }
  }

  private handleHttpRequest(req: http.IncomingMessage, res: http.ServerResponse): void {
    const rawUrl = req.url ?? '';
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.writeHead(400);
      res.end('Invalid proxy URL');
      return;
    }

    const targetHost = parsed.hostname;
    const targetPort = parsed.port ? Number(parsed.port) : parsed.protocol === 'https:' ? 443 : 80;
    const sanitizedHeaders = stripLeakingProxyHeaders(req.headers);

    if (this.upstream.protocol === 'socks5') {
      const bodyChunks: Buffer[] = [];
      let reqEnded = false;
      let forwardReq: http.ClientRequest | null = null;

      req.on('error', () => {
        if (forwardReq && !forwardReq.destroyed) forwardReq.destroy();
      });
      req.on('data', (chunk: Buffer) => {
        if (forwardReq) forwardReq.write(chunk);
        else bodyChunks.push(chunk);
      });
      req.on('end', () => {
        reqEnded = true;
        if (forwardReq) forwardReq.end();
      });

      void openTunnelThroughUpstream(this.upstream, targetHost, targetPort)
        .then((tunnelSock) => {
          tuneSocket(tunnelSock);
          this.activeSockets.add(tunnelSock);
          tunnelSock.setTimeout(120_000, () => {
            if (!tunnelSock.destroyed) tunnelSock.destroy();
          });
          tunnelSock.on('close', () => this.activeSockets.delete(tunnelSock));
          tunnelSock.on('error', () => {
            if (!res.headersSent) res.writeHead(502);
            if (!res.writableEnded) res.end('Upstream tunnel closed');
          });

          forwardReq = http.request(
            {
              host: targetHost,
              port: targetPort,
              method: req.method,
              path: `${parsed.pathname}${parsed.search}`,
              headers: { ...sanitizedHeaders, host: parsed.host },
              createConnection: () => {
                tunnelSock.resume();
                return tunnelSock;
              },
            },
            (upRes) => {
              res.writeHead(upRes.statusCode ?? 502, upRes.headers);
              upRes.on('error', () => res.destroy());
              upRes.pipe(res);
            }
          );
          forwardReq.on('error', () => {
            if (!res.headersSent) res.writeHead(502);
            if (!res.writableEnded) res.end('Upstream proxy request failed');
          });
          for (const c of bodyChunks) {
            forwardReq.write(c);
          }
          if (reqEnded) {
            forwardReq.end();
          }
        })
        .catch((err) => {
          if (!res.headersSent) res.writeHead(err instanceof ProxyAuthError ? 407 : 502);
          res.end('Failed to establish SOCKS5 tunnel');
        });
      return;
    }

    // Upstream HTTP/HTTPS proxy forwarding (Proxy-Authorization stays ONLY on upstream proxy hop)
    const proxyHeaders: http.OutgoingHttpHeaders = { ...sanitizedHeaders };
    if (this.upstream.username || this.upstream.password) {
      const token = Buffer.from(
        `${this.upstream.username ?? ''}:${this.upstream.password ?? ''}`,
        'utf8'
      ).toString('base64');
      proxyHeaders['proxy-authorization'] = `Basic ${token}`;
    }

    const upstreamReq = http.request(
      {
        host: this.upstream.host,
        port: this.upstream.port,
        method: req.method,
        path: rawUrl,
        headers: proxyHeaders,
        timeout: 120_000,
        createConnection: () => {
          const s = this.upstream.protocol === 'https'
            ? tls.connect({
                socket: net.connect({
                  host: this.upstream.host,
                  port: this.upstream.port,
                  highWaterMark: HIGH_WATER_MARK,
                } as net.NetConnectOpts),
                servername: net.isIP(this.upstream.host) ? undefined : this.upstream.host,
              })
            : net.connect({
                host: this.upstream.host,
                port: this.upstream.port,
                highWaterMark: HIGH_WATER_MARK,
              } as net.NetConnectOpts);
          tuneSocket(s);
          s.setTimeout(120_000, () => {
            if (!s.destroyed) s.destroy();
          });
          return s;
        },
      },
      (upRes) => {
        res.writeHead(upRes.statusCode ?? 502, upRes.headers);
        upRes.on('error', () => res.destroy());
        upRes.pipe(res);
      }
    );

    upstreamReq.on('timeout', () => {
      upstreamReq.destroy(new ProxyTimeoutError('Upstream HTTP proxy request timed out'));
    });

    upstreamReq.on('error', () => {
      if (!res.headersSent) res.writeHead(502);
      if (!res.writableEnded) res.end('Upstream HTTP proxy error');
    });
    req.on('error', () => upstreamReq.destroy());
    req.pipe(upstreamReq);
  }
}

interface WorkerResponse {
  reqId: number;
  ok: boolean;
  port?: number;
  error?: string;
}

class WorkerBridgePool {
  private worker: Worker | null = null;
  private workerFailed = false;
  private nextReqId = 1;
  private nextBridgeId = 1;
  private pending = new Map<
    number,
    { resolve: (portOrVoid: number) => void; reject: (err: Error) => void }
  >();

  private ensureWorker(): Worker | null {
    if (!isMainThread || this.workerFailed) return null;
    if (this.worker) return this.worker;
    const workerScript = path.join(__dirname, 'proxyBridgeWorker.js');
    if (!fs.existsSync(workerScript)) {
      this.workerFailed = true;
      return null;
    }
    try {
      const w = new Worker(workerScript);
      w.unref();
      w.on('message', (msg: WorkerResponse) => {
        const p = this.pending.get(msg.reqId);
        if (!p) return;
        this.pending.delete(msg.reqId);
        if (msg.ok) p.resolve(msg.port ?? 0);
        else p.reject(new Error(msg.error || 'Proxy worker failure'));
      });
      w.on('error', () => {
        this.workerFailed = true;
        this.worker = null;
        for (const p of this.pending.values()) {
          p.reject(new Error('Proxy worker crashed'));
        }
        this.pending.clear();
      });
      w.on('exit', () => {
        this.worker = null;
      });
      this.worker = w;
      return w;
    } catch {
      this.workerFailed = true;
      return null;
    }
  }

  public allocBridgeId(): number {
    return this.nextBridgeId++;
  }

  public requestStart(bridgeId: number, upstream: UpstreamProxyConfig): Promise<number> | null {
    const w = this.ensureWorker();
    if (!w) return null;
    const reqId = this.nextReqId++;
    return new Promise((resolve, reject) => {
      this.pending.set(reqId, { resolve, reject });
      w.postMessage({ cmd: 'start', reqId, bridgeId, upstream });
    });
  }

  public requestClose(bridgeId: number): Promise<void> {
    if (!this.worker) return Promise.resolve();
    const reqId = this.nextReqId++;
    return new Promise((resolve) => {
      this.pending.set(reqId, {
        resolve: () => resolve(),
        reject: () => resolve(),
      });
      try {
        this.worker!.postMessage({ cmd: 'close', reqId, bridgeId });
      } catch {
        this.pending.delete(reqId);
        resolve();
      }
    });
  }
}

const sharedWorkerPool = new WorkerBridgePool();

/**
 * Worker-thread isolated Local Proxy Bridge (zero Electron main-thread network blocking),
 * with seamless in-process ProxyServerHost fallback.
 */
export class LocalProxyBridge {
  private bridgeId = sharedWorkerPool.allocBridgeId();
  private inWorker = false;
  private fallbackHost: ProxyServerHost | null = null;
  public port = 0;

  constructor(private readonly upstream: UpstreamProxyConfig) {}

  public async start(): Promise<number> {
    const workerAttempt = sharedWorkerPool.requestStart(this.bridgeId, this.upstream);
    if (workerAttempt) {
      try {
        this.port = await workerAttempt;
        this.inWorker = true;
        return this.port;
      } catch {
        // Fall through cleanly to in-process ProxyServerHost
      }
    }
    this.fallbackHost = new ProxyServerHost(this.upstream);
    this.port = await this.fallbackHost.start();
    this.inWorker = false;
    return this.port;
  }

  public async close(): Promise<void> {
    if (this.inWorker) {
      this.inWorker = false;
      await sharedWorkerPool.requestClose(this.bridgeId);
    }
    if (this.fallbackHost) {
      await this.fallbackHost.close();
      this.fallbackHost = null;
    }
  }
}
