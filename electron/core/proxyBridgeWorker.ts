import { parentPort } from 'node:worker_threads';
import { ProxyServerHost, UpstreamProxyConfig } from './proxyBridge';

type WorkerRequest =
  | { cmd: 'start'; reqId: number; bridgeId: number; upstream: UpstreamProxyConfig }
  | { cmd: 'close'; reqId: number; bridgeId: number };

const hosts = new Map<number, ProxyServerHost>();

if (parentPort) {
  parentPort.on('message', async (msg: WorkerRequest) => {
    try {
      if (msg.cmd === 'start') {
        const host = new ProxyServerHost(msg.upstream);
        const port = await host.start();
        hosts.set(msg.bridgeId, host);
        parentPort!.postMessage({ reqId: msg.reqId, ok: true, port });
        return;
      }
      if (msg.cmd === 'close') {
        const host = hosts.get(msg.bridgeId);
        if (host) {
          hosts.delete(msg.bridgeId);
          await host.close();
        }
        parentPort!.postMessage({ reqId: msg.reqId, ok: true });
      }
    } catch (err) {
      parentPort!.postMessage({
        reqId: msg.reqId,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });
}
