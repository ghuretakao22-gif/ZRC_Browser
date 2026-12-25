import { randomBytes } from 'node:crypto';
import http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';

export interface ElementTargetSignature {
  tag: string;
  id: string;
  name: string;
  type: string;
  placeholder: string;
  ariaLabel: string;
  role: string;
  hrefPath: string;
  formAction: string;
  dataTestId: string;
  innerText: string;
  exactText: string;
  parentHeadingText: string;
  cardHeading: string;
  cardImgTokens: string[];
  clickedSubRole: 'button' | 'image' | 'body';
  imgAlt: string;
  imgSrcPath: string;
  svgTitle: string;
  classTokens: string[];
  nthIndex: number;
  frameUrlPath: string;
  elemRx: number;
  elemRy: number;
  ratioXInElem: number;
  ratioYInElem: number;
  isGenericCanvas: boolean;
}

export interface FollowerLocateHit {
  profileId: string;
  tx: number;
  ty: number;
  score: number;
}

export interface ResolveClickTargetsResult {
  hits: FollowerLocateHit[];
  rejectedProfileIds: string[];
  fallbackProfileIds: string[];
}

interface PendingClickRequest {
  reqId: string;
  rx: number;
  ry: number;
  signature: ElementTargetSignature | null;
  expectedFollowers: Set<string>;
  allFollowerIds: string[];
  hits: Map<string, FollowerLocateHit>;
  rejected: Set<string>;
  settled: boolean;
  timer: NodeJS.Timeout;
  resolve: (result: ResolveClickTargetsResult) => void;
}

/**
 * Ephemeral 127.0.0.1 loopback coordinator for Smart Target element-lock sync.
 * Isolated MV3 extension service workers connect using a per-session random token.
 * Dormant unless SyncManager activates Smart Target mode.
 */
export class SyncLocatorBridge {
  private server: http.Server;
  private wss: WebSocketServer;
  public port = 0;
  public readonly token = randomBytes(20).toString('hex');

  private active = false;
  private paused = false;
  private smartTarget = true;
  private autoMaster = true;
  private zoomPercent = 100;
  private masterProfileId: string | null = null;
  private followerProfileIds = new Set<string>();
  private onConnectionChange?: () => void;

  private profileSockets = new Map<string, Set<WebSocket>>();
  private recentSignatures = new Map<string, { ts: number; sig: ElementTargetSignature }>();
  private ignoreEchoUntil = new Map<string, number>();
  private pendingSignatureWaiters: Array<{
    profileId: string;
    resolve: (sig: ElementTargetSignature | null) => void;
  }> = [];
  private pendingLocateRequests = new Map<string, PendingClickRequest>();
  private connectionWaiters = new Map<string, Array<() => void>>();
  private reqCounter = 1;

  constructor(onConnectionChange?: () => void) {
    this.onConnectionChange = onConnectionChange;
    this.server = http.createServer((_req, res) => {
      res.writeHead(404);
      res.end();
    });
    this.wss = new WebSocketServer({ noServer: true });
    this.wss.on('connection', (ws, req) => this.handleConnection(ws, req));
    this.server.on('upgrade', (req, socket, head) => {
      try {
        const origin = String(req.headers.origin || '');
        if (origin && !origin.startsWith('chrome-extension://')) {
          socket.destroy();
          return;
        }
        const parsed = new URL(req.url || '/', 'http://127.0.0.1');
        if (parsed.searchParams.get('token') !== this.token) {
          socket.destroy();
          return;
        }
        const profileId = parsed.searchParams.get('profileId') || '';
        if (!profileId) {
          socket.destroy();
          return;
        }
        this.wss.handleUpgrade(req, socket, head, (ws) => {
          this.wss.emit('connection', ws, req);
        });
      } catch {
        socket.destroy();
      }
    });
  }

  public setOnConnectionChange(cb: () => void): void {
    this.onConnectionChange = cb;
  }

  public getConnectedProfileIds(): string[] {
    const out: string[] = [];
    for (const [profileId, set] of this.profileSockets.entries()) {
      for (const ws of set) {
        if (ws.readyState === WebSocket.OPEN) {
          out.push(profileId);
          break;
        }
      }
    }
    return out;
  }

  public waitForProfileReady(profileId: string, timeoutMs = 1500): Promise<boolean> {
    const set = this.profileSockets.get(profileId);
    if (set) {
      for (const ws of set) {
        if (ws.readyState === WebSocket.OPEN) return Promise.resolve(true);
      }
    }
    return new Promise<boolean>((resolve) => {
      let done = false;
      const finish = (ok: boolean) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(ok);
      };
      const timer = setTimeout(() => finish(false), timeoutMs);
      let list = this.connectionWaiters.get(profileId);
      if (!list) {
        list = [];
        this.connectionWaiters.set(profileId, list);
      }
      list.push(() => finish(true));
    });
  }

  public async start(): Promise<number> {
    return new Promise<number>((resolve, reject) => {
      const onErr = (err: Error) => reject(err);
      this.server.once('error', onErr);
      this.server.listen(0, '127.0.0.1', () => {
        this.server.off('error', onErr);
        const addr = this.server.address();
        if (!addr || typeof addr === 'string') {
          reject(new Error('Failed to bind SyncLocatorBridge ephemeral port'));
          return;
        }
        this.port = addr.port;
        resolve(this.port);
      });
    });
  }

  public setSyncState(opts: {
    active: boolean;
    paused: boolean;
    smartTarget: boolean;
    autoMaster?: boolean;
    zoomPercent?: number;
    masterProfileId: string | null;
    followerProfileIds: string[];
  }): void {
    this.active = opts.active;
    this.paused = opts.paused;
    this.smartTarget = opts.smartTarget;
    if (typeof opts.autoMaster === 'boolean') {
      this.autoMaster = opts.autoMaster;
    }
    if (typeof opts.zoomPercent === 'number' && Number.isFinite(opts.zoomPercent)) {
      this.zoomPercent = Math.max(50, Math.min(200, Math.round(opts.zoomPercent)));
    }
    this.masterProfileId = opts.masterProfileId;
    this.followerProfileIds = new Set(opts.followerProfileIds);
    this.broadcastStateToAllProfiles();
  }

  public setZoomPercent(zoomPercent: number): void {
    this.zoomPercent = Math.max(50, Math.min(200, Math.round(zoomPercent)));
    this.broadcastStateToAllProfiles();
  }

  private broadcastStateToAllProfiles(): void {
    for (const [profileId, set] of this.profileSockets.entries()) {
      const role = !this.active
        ? 'idle'
        : profileId === this.masterProfileId
          ? 'master'
          : this.followerProfileIds.has(profileId)
            ? 'follower'
            : 'idle';
      const msg = JSON.stringify({
        type: 'state',
        active: this.active && !this.paused && this.smartTarget,
        role,
        autoMaster: this.autoMaster,
        zoomFactor: this.zoomPercent / 100,
      });
      for (const ws of set) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(msg);
        }
      }
    }
  }

  private broadcastToFollowers(payloadObj: Record<string, unknown>, excludeProfileId?: string | null): void {
    if (!this.active || this.paused || !this.smartTarget) return;
    const raw = JSON.stringify(payloadObj);
    const skipId = excludeProfileId ?? this.masterProfileId;
    for (const fid of this.followerProfileIds) {
      if (fid === skipId) continue;
      const set = this.profileSockets.get(fid);
      if (!set) continue;
      for (const ws of set) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(raw);
        }
      }
    }
  }

  private handleConnection(ws: WebSocket, req: http.IncomingMessage): void {
    try {
      const parsed = new URL(req.url || '/', 'http://127.0.0.1');
      if (parsed.searchParams.get('token') !== this.token) {
        ws.close(1008, 'Unauthorized');
        return;
      }
      const profileId = parsed.searchParams.get('profileId') || '';
      if (!profileId) {
        ws.close(1008, 'Missing profileId');
        return;
      }

      let set = this.profileSockets.get(profileId);
      if (!set) {
        set = new Set();
        this.profileSockets.set(profileId, set);
      }
      set.add(ws);
      const waiters = this.connectionWaiters.get(profileId);
      if (waiters && waiters.length > 0) {
        this.connectionWaiters.delete(profileId);
        for (const wake of waiters) {
          try { wake(); } catch {}
        }
      }
      this.onConnectionChange?.();

      const role = !this.active
        ? 'idle'
        : profileId === this.masterProfileId
          ? 'master'
          : this.followerProfileIds.has(profileId)
            ? 'follower'
            : 'idle';
      ws.send(
        JSON.stringify({
          type: 'state',
          active: this.active && !this.paused && this.smartTarget,
          role,
          autoMaster: this.autoMaster,
          zoomFactor: this.zoomPercent / 100,
        })
      );

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString('utf8')) as {
            type?: string;
            signature?: ElementTargetSignature;
            payload?: Record<string, unknown>;
            reqId?: string;
            matched?: boolean;
            tx?: number;
            ty?: number;
            score?: number;
          };

          if (process.env.ZRC_SYNC_DEBUG === '1' && msg.type && msg.type !== 'ping') {
            console.log(
              '[SyncLocatorBridge] msg',
              msg.type,
              'from',
              profileId,
              'active=',
              this.active,
              'master=',
              this.masterProfileId,
              msg.signature ? `card=${msg.signature.cardHeading} role=${msg.signature.clickedSubRole} text=${msg.signature.exactText}` : ''
            );
          }

          if (msg.type === 'master_click_sig' && msg.signature) {
            const echoUntil = this.ignoreEchoUntil.get(profileId) ?? 0;
            if (profileId !== this.masterProfileId && Date.now() < echoUntil) {
              if (process.env.ZRC_SYNC_DEBUG === '1') {
                console.log('[SyncLocatorBridge] suppressed follower echo sig from', profileId);
              }
              return;
            }
            const isSynced =
              this.active &&
              !this.paused &&
              (profileId === this.masterProfileId || (this.autoMaster && this.followerProfileIds.has(profileId)));
            if (isSynced) {
              this.recentSignatures.set(profileId, { ts: Date.now(), sig: msg.signature });
              for (let i = this.pendingSignatureWaiters.length - 1; i >= 0; i--) {
                const w = this.pendingSignatureWaiters[i];
                if (w.profileId === profileId) {
                  this.pendingSignatureWaiters.splice(i, 1);
                  w.resolve(msg.signature);
                }
              }
            }
          } else if (msg.type === 'master_scroll' && msg.payload) {
            if (this.active && !this.paused && profileId === this.masterProfileId) {
              this.broadcastToFollowers({ type: 'apply_scroll', payload: msg.payload }, profileId);
            }
          } else if (msg.type === 'master_input' && msg.payload) {
            if (this.active && !this.paused && profileId === this.masterProfileId) {
              this.broadcastToFollowers({ type: 'apply_input', payload: msg.payload }, profileId);
            }
          } else if (msg.type === 'master_focus' && msg.payload) {
            if (this.active && !this.paused && profileId === this.masterProfileId) {
              this.broadcastToFollowers({ type: 'apply_focus', payload: msg.payload }, profileId);
            }
          } else if (msg.type === 'locate_result' && msg.reqId) {
            const pending = this.pendingLocateRequests.get(msg.reqId);
            if (pending && !pending.settled) {
              if (
                msg.matched &&
                typeof msg.tx === 'number' &&
                typeof msg.ty === 'number' &&
                Number.isFinite(msg.tx) &&
                Number.isFinite(msg.ty)
              ) {
                const prev = pending.hits.get(profileId);
                const nextScore = msg.score ?? 0;
                if (!prev || nextScore > prev.score) {
                  pending.hits.set(profileId, {
                    profileId,
                    tx: Math.max(0, Math.min(1, msg.tx)),
                    ty: Math.max(0, Math.min(1, msg.ty)),
                    score: nextScore,
                  });
                }
              } else {
                pending.rejected.add(profileId);
              }
              pending.expectedFollowers.delete(profileId);
              if (pending.expectedFollowers.size === 0) {
                this.finishLocateRequest(msg.reqId);
              }
            }
          }
        } catch {
          // ignore malformed frames
        }
      });

      ws.on('close', () => {
        const s = this.profileSockets.get(profileId);
        if (s) {
          s.delete(ws);
          if (s.size === 0) this.profileSockets.delete(profileId);
        }
        this.onConnectionChange?.();
      });
      ws.on('error', () => {
        // ignore socket errors
      });
    } catch {
      try {
        ws.close();
      } catch {
        // ignore
      }
    }
  }

  private finishLocateRequest(reqId: string): void {
    const req = this.pendingLocateRequests.get(reqId);
    if (!req || req.settled) return;
    req.settled = true;
    clearTimeout(req.timer);
    this.pendingLocateRequests.delete(reqId);
    const hits = Array.from(req.hits.values());
    const hitSet = new Set(hits.map((h) => h.profileId));
    const isCanvasFallback = Boolean(req.signature?.isGenericCanvas);
    const rejectedProfileIds: string[] = [];
    const fallbackProfileIds: string[] = [];

    for (const fid of req.allFollowerIds) {
      this.recentSignatures.delete(fid);
      if (hitSet.has(fid)) {
        this.ignoreEchoUntil.set(fid, Date.now() + 140);
        continue;
      }
      if (!isCanvasFallback && req.rejected.has(fid)) {
        // Connected follower checked its DOM and actively returned NOT_FOUND/CONFLICT -> skip safely
        rejectedProfileIds.push(fid);
      } else {
        // Disconnected / unreachable / timed out follower -> fall back immediately to 1:1 coordinates
        this.ignoreEchoUntil.set(fid, Date.now() + 140);
        fallbackProfileIds.push(fid);
      }
    }

    req.resolve({
      hits,
      rejectedProfileIds,
      fallbackProfileIds,
    });
    if (process.env.ZRC_SYNC_DEBUG === '1') {
      console.log(
        '[SyncLocatorBridge] resolve',
        reqId,
        'sig=',
        JSON.stringify({
          tag: req.signature?.tag,
          exactText: req.signature?.exactText,
          cardHeading: req.signature?.cardHeading,
          cardImgTokens: req.signature?.cardImgTokens,
          clickedSubRole: req.signature?.clickedSubRole,
        }),
        'hits=',
        hits.map((h) => `${h.profileId}(${h.score})`),
        'rejected=',
        rejectedProfileIds,
        'fallback=',
        fallbackProfileIds
      );
    }
  }

  private async waitForRecentSignature(
    profileId: string,
    maxWaitMs = 95
  ): Promise<ElementTargetSignature | null> {
    this.ignoreEchoUntil.delete(profileId);
    const existing = this.recentSignatures.get(profileId);
    if (existing && Date.now() - existing.ts <= 80) {
      this.recentSignatures.delete(profileId);
      return existing.sig;
    }
    this.recentSignatures.delete(profileId);
    return new Promise((resolve) => {
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        const idx = this.pendingSignatureWaiters.indexOf(waiter);
        if (idx >= 0) this.pendingSignatureWaiters.splice(idx, 1);
        resolve(null);
      }, maxWaitMs);
      const waiter = {
        profileId,
        resolve: (sig: ElementTargetSignature | null) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          this.recentSignatures.delete(profileId);
          resolve(sig);
        },
      };
      this.pendingSignatureWaiters.push(waiter);
    });
  }

  /**
   * Coordinates Master click signature -> parallel follower DOM element matching within <= 180ms budget.
   * Returns immediately (~10-20ms) when connected followers reply.
   * Actively rejected connected followers skip safely; disconnected/timed-out followers fall back to 1:1 Win32 coordinates.
   */
  public async resolveClickTargets(
    _rx: number,
    _ry: number,
    masterProfileId: string,
    followerIds: string[],
    totalBudgetMs = 220
  ): Promise<ResolveClickTargetsResult> {
    if (!this.active || this.paused || !this.smartTarget || followerIds.length === 0) {
      return { hits: [], rejectedProfileIds: [], fallbackProfileIds: [...followerIds] };
    }

    const start = Date.now();
    const sig = await this.waitForRecentSignature(masterProfileId, 95);
    if (!sig || sig.isGenericCanvas) {
      if (process.env.ZRC_SYNC_DEBUG === '1') {
        console.log('[SyncLocatorBridge] No/canvas sig within 95ms for', masterProfileId, 'sig=', Boolean(sig));
      }
      // No DOM signature received within 95ms OR pure <canvas> -> allow 1:1 proportional coordinates so clicks never vanish
      return { hits: [], rejectedProfileIds: [], fallbackProfileIds: [...followerIds] };
    }

    const remainingMs = Math.max(25, totalBudgetMs - (Date.now() - start));
    const connectedFollowers = followerIds.filter((fid) => {
      const s = this.profileSockets.get(fid);
      if (!s) return false;
      for (const ws of s) {
        if (ws.readyState === WebSocket.OPEN) return true;
      }
      return false;
    });
    if (connectedFollowers.length === 0) {
      return { hits: [], rejectedProfileIds: [], fallbackProfileIds: [...followerIds] };
    }

    const reqId = `loc-${this.reqCounter++}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => this.finishLocateRequest(reqId), remainingMs);
      const entry: PendingClickRequest = {
        reqId,
        rx: _rx,
        ry: _ry,
        signature: sig,
        expectedFollowers: new Set(connectedFollowers),
        allFollowerIds: [...followerIds],
        hits: new Map(),
        rejected: new Set(),
        settled: false,
        timer,
        resolve,
      };
      this.pendingLocateRequests.set(reqId, entry);

      const payload = JSON.stringify({ type: 'locate', reqId, signature: sig });
      for (const fid of connectedFollowers) {
        const s = this.profileSockets.get(fid);
        if (!s) continue;
        for (const ws of s) {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(payload);
          }
        }
      }
    });
  }

  public close(): void {
    for (const reqId of Array.from(this.pendingLocateRequests.keys())) {
      this.finishLocateRequest(reqId);
    }
    try {
      this.wss.close();
      this.server.close();
    } catch {
      // ignore
    }
    this.profileSockets.clear();
  }
}
