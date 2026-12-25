import { app } from 'electron';
import os from 'node:os';
import { SystemMetrics } from '../shared/types';
import { ProfileLauncher } from './profileLauncher';
import { WinWindowHelper } from './winWindowHelper';

export class ResourceMonitor {
  private prevCpuTimes = os.cpus().map((c) => ({ ...c.times }));
  private lastCpuPercent = 0;

  public sampleCpuPercent(): number {
    const current = os.cpus();
    let idleDiff = 0;
    let totalDiff = 0;
    for (let i = 0; i < current.length; i++) {
      const prev = this.prevCpuTimes[i];
      const cur = current[i].times;
      if (!prev) continue;
      const prevTotal = prev.user + prev.nice + prev.sys + prev.idle + prev.irq;
      const curTotal = cur.user + cur.nice + cur.sys + cur.idle + cur.irq;
      idleDiff += cur.idle - prev.idle;
      totalDiff += curTotal - prevTotal;
    }
    this.prevCpuTimes = current.map((c) => ({ ...c.times }));
    if (totalDiff > 0) {
      this.lastCpuPercent = Math.max(0, Math.min(100, Math.round(((totalDiff - idleDiff) / totalDiff) * 100)));
    }
    return this.lastCpuPercent;
  }

  public getElectronAppRamMb(): number {
    try {
      if (app && typeof app.getAppMetrics === 'function') {
        const metrics = app.getAppMetrics();
        const kb = metrics.reduce((sum, m) => sum + (m.memory?.workingSetSize ?? 0), 0);
        if (kb > 0) return Math.round(kb / 1024);
      }
    } catch {
      // headless fallback
    }
    return Math.round(process.memoryUsage().rss / (1024 * 1024));
  }

  public async collectMetrics(
    launcher: ProfileLauncher,
    winHelper?: WinWindowHelper
  ): Promise<SystemMetrics> {
    const states = launcher.getAllRuntimeStates();
    const runningCount = states.filter((s) => s.status === 'running').length;
    const queuedCount = states.filter((s) => s.status === 'queued' || s.status === 'launching').length;

    const systemTotalRamMb = Math.round(os.totalmem() / (1024 * 1024));
    const systemFreeRamMb = Math.round(os.freemem() / (1024 * 1024));
    const systemUsedRamMb = Math.max(0, systemTotalRamMb - systemFreeRamMb);
    const cpuLoadPercent = this.sampleCpuPercent();
    const appRamMb = this.getElectronAppRamMb();

    let profilesRamMb = 0;
    const runningEntries = launcher.getRunningPids();
    if (runningEntries.length > 0 && winHelper && process.platform === 'win32') {
      const pidMap = await winHelper.queryMemory(runningEntries.map((p) => p.pid));
      launcher.updateMemoryMetrics(pidMap);
      for (const mb of pidMap.values()) {
        profilesRamMb += mb;
      }
    }

    const otherWindowsRamMb = Math.max(0, systemUsedRamMb - appRamMb - profilesRamMb);

    return {
      runningCount,
      queuedCount,
      appRamMb,
      profilesRamMb: Math.round(profilesRamMb),
      browserMemoryMb: Math.round(profilesRamMb),
      systemFreeRamMb,
      systemTotalRamMb,
      systemUsedRamMb,
      otherWindowsRamMb,
      cpuLoadPercent,
      activeProxyBridges: launcher.getActiveProxyBridgeCount(),
    };
  }
}
