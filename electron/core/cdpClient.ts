import { ChildProcess } from 'node:child_process';
import http from 'node:http';
import { Writable, Readable } from 'node:stream';
import WebSocket from 'ws';

function fetchJson<T>(url: string, timeoutMs = 1500): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as T);
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error('CDP HTTP timeout')));
  });
}

async function waitForBrowserWsUrl(debugPort: number, maxWaitMs = 8000): Promise<string> {
  const deadline = Date.now() + maxWaitMs;
  let delay = 150;
  while (Date.now() < deadline) {
    try {
      const ver = await fetchJson<{ webSocketDebuggerUrl?: string }>(
        `http://127.0.0.1:${debugPort}/json/version`,
        1000
      );
      if (ver.webSocketDebuggerUrl) {
        return ver.webSocketDebuggerUrl;
      }
    } catch {
      // retry until ready
    }
    await new Promise((r) => setTimeout(r, delay));
    delay = Math.min(350, delay + 50);
  }
  throw new Error(`Timed out waiting for temporary extension loader on port ${debugPort}`);
}

/**
 * Legacy fallback when pipe transport isn't active: calls Extensions.loadUnpacked
 * over a short-lived local WS and closes within 1.5s. Never uses Runtime.enable or page targets.
 */
export async function loadUnpackedExtensionsOneShotAndClose(
  debugPort: number,
  extensionPaths: string[]
): Promise<void> {
  if (extensionPaths.length === 0) return;
  const wsUrl = await waitForBrowserWsUrl(debugPort, 8000);

  await new Promise<void>((resolve) => {
    const ws = new WebSocket(wsUrl);
    let msgId = 1;
    let settled = false;
    const pending = new Map<number, () => void>();

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(hardTimer);
      for (const done of pending.values()) done();
      pending.clear();
      try {
        ws.close();
      } catch {
        // ignore
      }
      resolve();
    };

    const hardTimer = setTimeout(finish, 1500);

    ws.on('error', finish);
    ws.on('close', finish);
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { id?: number };
        if (msg.id !== undefined) {
          const done = pending.get(msg.id);
          if (done) {
            pending.delete(msg.id);
            done();
          }
        }
      } catch {
        // ignore
      }
    });

    ws.once('open', () => {
      void (async () => {
        for (const extPath of extensionPaths) {
          if (settled || ws.readyState !== WebSocket.OPEN) break;
          await new Promise<void>((res) => {
            const id = msgId++;
            pending.set(id, res);
            ws.send(JSON.stringify({ id, method: 'Extensions.loadUnpacked', params: { path: extPath } }), () => {});
            setTimeout(res, 700);
          });
        }
        finish();
      })();
    });
  });
}

export interface PipeStealthOptions {
  timezoneId: string | null;
  locale: string | null;
  userAgent: string;
  acceptLanguage: string;
  platform: string;
  hardwareConcurrency: number;
  workerPreludeScript: string;
  extensionPathsToLoad?: string[];
  onExtensionsLoaded?: () => void;
}

/**
 * Zero-port OS pipe controller (--remote-debugging-pipe).
 * - Opens ZERO TCP sockets on 127.0.0.1 (immune to local port scanning).
 * - Attaches STRICTLY to http(s) service_worker targets via Target.setAutoAttach filter
 *   so page/iframe/tab targets are NEVER touched (consoleCdpTrap stays false, zero debugger pause).
 * - Never calls Runtime.enable anywhere.
 */
export function attachPipeStealthSession(proc: ChildProcess, opts: PipeStealthOptions): {
  waitExtensionsLoaded: Promise<void>;
  dispose: () => void;
} {
  const pipeIn = proc.stdio[3] as Writable | null | undefined;
  const pipeOut = proc.stdio[4] as Readable | null | undefined;
  if (!pipeIn || !pipeOut) {
    opts.onExtensionsLoaded?.();
    return {
      waitExtensionsLoaded: Promise.resolve(),
      dispose: () => {},
    };
  }

  let closed = false;
  let msgId = 1;
  let buffer = Buffer.alloc(0);
  const pendingCalls = new Map<number, (msg: Record<string, unknown>) => void>();

  const sendPipe = (method: string, params: Record<string, unknown> = {}, sessionId?: string): Promise<Record<string, unknown> | null> => {
    if (closed || !pipeIn.writable) return Promise.resolve(null);
    const id = msgId++;
    const payload = sessionId ? { id, method, params, sessionId } : { id, method, params };
    return new Promise((resolve) => {
      const t = setTimeout(() => {
        pendingCalls.delete(id);
        resolve(null);
      }, 1500);
      pendingCalls.set(id, (msg) => {
        clearTimeout(t);
        resolve(msg);
      });
      try {
        pipeIn.write(`${JSON.stringify(payload)}\0`);
      } catch {
        clearTimeout(t);
        pendingCalls.delete(id);
        resolve(null);
      }
    });
  };

  const handleServiceWorkerAttach = async (sessionId: string, url: string) => {
    try {
      if (!url.startsWith('chrome-extension://') && !url.startsWith('devtools://')) {
        const tasks: Array<Promise<unknown>> = [];
        if (opts.timezoneId) {
          tasks.push(sendPipe('Emulation.setTimezoneOverride', { timezoneId: opts.timezoneId }, sessionId));
        }
        if (opts.locale) {
          tasks.push(sendPipe('Emulation.setLocaleOverride', { locale: opts.locale }, sessionId));
        }
        if (opts.hardwareConcurrency > 0) {
          tasks.push(
            sendPipe(
              'Emulation.setHardwareConcurrencyOverride',
              { hardwareConcurrency: opts.hardwareConcurrency },
              sessionId
            )
          );
        }
        tasks.push(
          sendPipe(
            'Emulation.setUserAgentOverride',
            {
              userAgent: opts.userAgent,
              acceptLanguage: opts.acceptLanguage,
              platform: opts.platform,
            },
            sessionId
          )
        );
        if (opts.workerPreludeScript) {
          tasks.push(sendPipe('Runtime.evaluate', { expression: opts.workerPreludeScript }, sessionId));
        }
        await Promise.race([
          Promise.allSettled(tasks),
          new Promise((r) => setTimeout(r, 400)),
        ]);
      }
    } catch {
      // always resume waiting worker
    } finally {
      await sendPipe('Runtime.runIfWaitingForDebugger', {}, sessionId);
    }
  };

  pipeOut.on('data', (chunk: Buffer) => {
    if (closed) return;
    buffer = Buffer.concat([buffer, chunk]);
    let zeroIdx: number;
    while ((zeroIdx = buffer.indexOf(0)) !== -1) {
      const rawStr = buffer.subarray(0, zeroIdx).toString('utf8');
      buffer = buffer.subarray(zeroIdx + 1);
      if (!rawStr) continue;
      try {
        const msg = JSON.parse(rawStr) as Record<string, unknown>;
        const id = typeof msg.id === 'number' ? msg.id : null;
        if (id !== null && pendingCalls.has(id)) {
          const cb = pendingCalls.get(id)!;
          pendingCalls.delete(id);
          cb(msg);
          continue;
        }
        if (msg.method === 'Target.attachedToTarget' && msg.params && typeof msg.params === 'object') {
          const params = msg.params as {
            sessionId?: string;
            targetInfo?: { type?: string; url?: string };
          };
          const sid = params.sessionId;
          const tType = params.targetInfo?.type ?? '';
          const tUrl = params.targetInfo?.url ?? '';
          if (sid) {
            if (tType === 'service_worker') {
              void handleServiceWorkerAttach(sid, tUrl);
            } else {
              void sendPipe('Runtime.runIfWaitingForDebugger', {}, sid);
            }
          }
        }
      } catch {
        // ignore malformed CDP frame
      }
    }
  });

  const dispose = () => {
    if (closed) return;
    closed = true;
    for (const cb of pendingCalls.values()) {
      try { cb({}); } catch {}
    }
    pendingCalls.clear();
    try { pipeIn.end(); } catch {}
    try { pipeOut.destroy(); } catch {}
  };

  pipeIn.on('error', () => {});
  pipeOut.on('error', () => {});
  proc.once('exit', dispose);

  // Strictly attach ONLY to service_worker targets; never attach to page/iframe/tab targets
  void sendPipe('Target.setAutoAttach', {
    autoAttach: true,
    waitForDebuggerOnStart: true,
    flatten: true,
    filter: [
      { type: 'service_worker', exclude: false },
      { type: 'page', exclude: true },
      { type: 'iframe', exclude: true },
      { type: 'tab', exclude: true },
      { type: 'worker', exclude: true },
      { type: 'shared_worker', exclude: true },
      { type: 'browser', exclude: true },
      { type: 'other', exclude: true },
    ],
  });

  const extPaths = opts.extensionPathsToLoad ?? [];
  const waitExtensionsLoaded = (async () => {
    if (extPaths.length === 0) {
      opts.onExtensionsLoaded?.();
      return;
    }
    // Brief settle so Browser Extensions subsystem is ready over pipe
    await new Promise((r) => setTimeout(r, 350));
    for (const extPath of extPaths) {
      if (closed) break;
      await Promise.race([
        sendPipe('Extensions.loadUnpacked', { path: extPath }),
        new Promise((r) => setTimeout(r, 1500)),
      ]);
    }
    opts.onExtensionsLoaded?.();
  })();

  return { waitExtensionsLoaded, dispose };
}
