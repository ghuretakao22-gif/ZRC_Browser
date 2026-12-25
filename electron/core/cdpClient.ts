import http from 'node:http';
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
 * Fallback ONLY for branded retail Google Chrome v137+ when ZRC Browser Core is not yet installed.
 * Strictly one-shot: calls Extensions.loadUnpacked, enforces a 2s hard cap, and immediately closes WS.
 * NEVER enables Target.setAutoAttach, Runtime.enable, or Debugger.* so anti-debugger traps never fire.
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

    // Never leave a debugger WebSocket open beyond 1.5 seconds after connection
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
