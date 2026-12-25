import { ChildProcessByStdio, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Readable, Writable } from 'node:stream';

function getPowerShellExe(): string {
  const sysRoot = process.env.SystemRoot || 'C:\\Windows';
  const full = path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return fs.existsSync(full) ? full : 'powershell.exe';
}

const PS_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

public static class ZrcWinHelper {
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);
    [DllImport("user32.dll")] public static extern int GetWindowTextLengthW(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern IntPtr SendMessageW(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr LoadImageW(IntPtr hInst, string lpszName, uint uType, int cxDesired, int cyDesired, uint fuLoad);
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr hWnd, bool fAltTab);
    [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
    [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassNameW(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();

    static ZrcWinHelper() {
        try {
            SetProcessDpiAwarenessContext(new IntPtr(-4));
        } catch {
            try { SetProcessDPIAware(); } catch { }
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left, Top, Right, Bottom; }

    [DllImport("kernel32.dll", SetLastError = true)] public static extern IntPtr CreateToolhelp32Snapshot(uint dwFlags, uint th32ProcessID);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool Process32FirstW(IntPtr hSnapshot, ref PROCESSENTRY32W lppe);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool Process32NextW(IntPtr hSnapshot, ref PROCESSENTRY32W lppe);
    [DllImport("kernel32.dll", SetLastError = true)] public static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, uint dwProcessId);
    [DllImport("kernel32.dll", SetLastError = true)] public static extern bool CloseHandle(IntPtr hObject);
    [DllImport("kernel32.dll", SetLastError = true)] public static extern bool SetProcessWorkingSetSize(IntPtr hProcess, IntPtr dwMinimumWorkingSetSize, IntPtr dwMaximumWorkingSetSize);
    [DllImport("psapi.dll", SetLastError = true)] public static extern bool EmptyWorkingSet(IntPtr hProcess);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    public struct PROCESSENTRY32W {
        public uint dwSize;
        public uint cntUsage;
        public uint th32ProcessID;
        public IntPtr th32DefaultHeapID;
        public uint th32ModuleID;
        public uint cntThreads;
        public uint th32ParentProcessID;
        public int pcPriClassBase;
        public uint dwFlags;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)]
        public string szExeFile;
    }

    [StructLayout(LayoutKind.Sequential, Pack = 4)]
    public struct PROPERTYKEY {
        public Guid fmtid;
        public uint pid;
    }

    [StructLayout(LayoutKind.Explicit, Size = 24)]
    public struct PROPVARIANT {
        [FieldOffset(0)] public ushort vt;
        [FieldOffset(8)] public IntPtr pwszVal;
    }

    [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IPropertyStore {
        int GetCount(out uint cProps);
        int GetAt(uint iProp, out PROPERTYKEY pkey);
        int GetValue(ref PROPERTYKEY key, out PROPVARIANT pv);
        int SetValue(ref PROPERTYKEY key, ref PROPVARIANT pv);
        int Commit();
    }

    [DllImport("shell32.dll")]
    public static extern int SHGetPropertyStoreForWindow(IntPtr hwnd, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IPropertyStore propertyStore);

    [DllImport("ole32.dll")]
    public static extern int PropVariantClear(ref PROPVARIANT pvar);

    private static readonly uint WM_SETICON = 0x0080;
    private static readonly uint IMAGE_ICON = 1;
    private static readonly uint LR_LOADFROMFILE = 0x0010;
    private static readonly uint GW_OWNER = 4;
    private static readonly ushort VT_LPWSTR = 31;
    private static readonly uint TH32CS_SNAPPROCESS = 0x00000002;
    private static readonly uint PROCESS_SET_QUOTA = 0x0100;
    private static readonly uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;

    private static Guid IID_IPropertyStore = new Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99");
    private static Guid PKEY_APPUSERMODEL_FMTID = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3");

    private static void SetPropString(IPropertyStore store, uint pid, string val) {
        PROPERTYKEY pk = new PROPERTYKEY { fmtid = PKEY_APPUSERMODEL_FMTID, pid = pid };
        PROPVARIANT pv = new PROPVARIANT { vt = VT_LPWSTR, pwszVal = Marshal.StringToCoTaskMemUni(val) };
        try {
            store.SetValue(ref pk, ref pv);
        } finally {
            PropVariantClear(ref pv);
        }
    }

    private static Dictionary<uint, List<uint>> SnapshotParentMap() {
        Dictionary<uint, List<uint>> children = new Dictionary<uint, List<uint>>();
        IntPtr snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if (snap == IntPtr.Zero || snap == new IntPtr(-1)) return children;
        try {
            PROCESSENTRY32W entry = new PROCESSENTRY32W();
            entry.dwSize = (uint)Marshal.SizeOf(typeof(PROCESSENTRY32W));
            if (Process32FirstW(snap, ref entry)) {
                do {
                    List<uint> list;
                    if (!children.TryGetValue(entry.th32ParentProcessID, out list)) {
                        list = new List<uint>();
                        children[entry.th32ParentProcessID] = list;
                    }
                    list.Add(entry.th32ProcessID);
                } while (Process32NextW(snap, ref entry));
            }
        } finally {
            CloseHandle(snap);
        }
        return children;
    }

    private static HashSet<uint> ExpandTree(Dictionary<uint, List<uint>> childrenMap, uint rootPid) {
        HashSet<uint> tree = new HashSet<uint>();
        Queue<uint> q = new Queue<uint>();
        q.Enqueue(rootPid);
        while (q.Count > 0) {
            uint p = q.Dequeue();
            if (!tree.Add(p)) continue;
            List<uint> kids;
            if (childrenMap.TryGetValue(p, out kids)) {
                foreach (uint k in kids) q.Enqueue(k);
            }
        }
        return tree;
    }

    public static string QueryMemoryJson(uint[] rootPids) {
        Dictionary<uint, List<uint>> childrenMap = SnapshotParentMap();
        Dictionary<int, long> procMb = new Dictionary<int, long>();
        foreach (Process p in Process.GetProcesses()) {
            try {
                string n = p.ProcessName.ToLowerInvariant();
                if (n == "chrome" || n == "msedge" || n == "brave" || n == "chromium") {
                    procMb[p.Id] = p.WorkingSet64;
                }
            } catch { }
            finally { p.Dispose(); }
        }
        StringBuilder sb = new StringBuilder();
        sb.Append("{");
        for (int i = 0; i < rootPids.Length; i++) {
            uint rpid = rootPids[i];
            HashSet<uint> tree = ExpandTree(childrenMap, rpid);
            long totalBytes = 0;
            foreach (uint pid in tree) {
                long b;
                if (procMb.TryGetValue((int)pid, out b)) totalBytes += b;
            }
            long mb = totalBytes / (1024L * 1024L);
            if (i > 0) sb.Append(",");
            sb.Append("\\"").Append(rpid).Append("\\":").Append(mb);
        }
        sb.Append("}");
        return sb.ToString();
    }

    public static int TrimProcessTrees(uint[] rootPids, bool skipForeground) {
        Dictionary<uint, List<uint>> childrenMap = SnapshotParentMap();
        uint fgPid = 0;
        if (skipForeground) {
            IntPtr fg = GetForegroundWindow();
            if (fg != IntPtr.Zero) {
                GetWindowThreadProcessId(fg, out fgPid);
            }
        }
        HashSet<uint> allPids = new HashSet<uint>();
        foreach (uint rpid in rootPids) {
            HashSet<uint> tree = ExpandTree(childrenMap, rpid);
            if (skipForeground && fgPid != 0 && tree.Contains(fgPid)) {
                continue;
            }
            foreach (uint p in tree) {
                allPids.Add(p);
            }
        }
        int trimmed = 0;
        foreach (uint pid in allPids) {
            IntPtr hProc = OpenProcess(PROCESS_SET_QUOTA | PROCESS_QUERY_LIMITED_INFORMATION, false, pid);
            if (hProc != IntPtr.Zero) {
                try {
                    bool ok = EmptyWorkingSet(hProc);
                    if (!ok) ok = SetProcessWorkingSetSize(hProc, new IntPtr(-1), new IntPtr(-1));
                    if (ok) trimmed++;
                } finally {
                    CloseHandle(hProc);
                }
            }
        }
        return trimmed;
    }

    public static List<IntPtr> FindTopWindows(HashSet<uint> pids) {
        Dictionary<uint, List<uint>> childrenMap = SnapshotParentMap();
        HashSet<uint> expanded = new HashSet<uint>();
        foreach (uint p in pids) {
            foreach (uint k in ExpandTree(childrenMap, p)) expanded.Add(k);
        }
        List<IntPtr> result = new List<IntPtr>();
        StringBuilder cls = new StringBuilder(64);
        EnumWindows((hWnd, lParam) => {
            if (!IsWindowVisible(hWnd)) return true;
            if (GetWindow(hWnd, GW_OWNER) != IntPtr.Zero) return true;
            if (GetWindowTextLengthW(hWnd) <= 0) return true;
            uint wpid = 0;
            GetWindowThreadProcessId(hWnd, out wpid);
            if (expanded.Contains(wpid)) {
                cls.Clear();
                GetClassNameW(hWnd, cls, cls.Capacity);
                if (cls.ToString().StartsWith("Chrome_WidgetWin")) {
                    result.Insert(0, hWnd);
                } else {
                    result.Add(hWnd);
                }
            }
            return true;
        }, IntPtr.Zero);
        return result;
    }

    public static bool ApplyWindowBrand(IntPtr hWnd, string appId, string displayName, string iconPath, IntPtr hSmall, IntPtr hBig) {
        try {
            if (hSmall != IntPtr.Zero) SendMessageW(hWnd, WM_SETICON, (IntPtr)0, hSmall);
            if (hBig != IntPtr.Zero) SendMessageW(hWnd, WM_SETICON, (IntPtr)1, hBig);

            IPropertyStore store;
            int hr = SHGetPropertyStoreForWindow(hWnd, ref IID_IPropertyStore, out store);
            if (hr == 0 && store != null) {
                SetPropString(store, 5, appId);
                SetPropString(store, 3, iconPath + ",0");
                SetPropString(store, 4, displayName);
                store.Commit();
                Marshal.ReleaseComObject(store);
            }
            return true;
        } catch {
            return false;
        }
    }

    public static IntPtr LoadIconSmall(string path) {
        return LoadImageW(IntPtr.Zero, path, IMAGE_ICON, 16, 16, LR_LOADFROMFILE);
    }

    public static IntPtr LoadIconBig(string path) {
        return LoadImageW(IntPtr.Zero, path, IMAGE_ICON, 32, 32, LR_LOADFROMFILE);
    }

    public static void BrandPidAsync(uint rootPid, string appId, string displayName, string iconPath, IntPtr hSmall, IntPtr hBig) {
        System.Threading.Tasks.Task.Run(() => {
            HashSet<IntPtr> applied = new HashSet<IntPtr>();
            HashSet<uint> pids = new HashSet<uint>();
            pids.Add(rootPid);
            for (int attempt = 0; attempt < 40; attempt++) {
                List<IntPtr> wins = FindTopWindows(pids);
                foreach (IntPtr h in wins) {
                    if (!applied.Contains(h)) {
                        ApplyWindowBrand(h, appId, displayName, iconPath, hSmall, hBig);
                        applied.Add(h);
                    }
                }
                if (applied.Count > 0 && attempt >= 8) break;
                System.Threading.Thread.Sleep(200);
            }
        });
    }

    private static void MoveWindowFlushDwm(IntPtr hWnd, int targetX, int targetY, int targetW, int targetH) {
        // First estimate DWM invisible border (Windows 10/11 Chrome usually has 7px left/right/bottom drop-shadow inset)
        RECT wr, frame;
        int padL = 7, padT = 0, padR = 7, padB = 7;
        if (GetWindowRect(hWnd, out wr) && DwmGetWindowAttribute(hWnd, 9, out frame, Marshal.SizeOf(typeof(RECT))) == 0) {
            if (frame.Right > frame.Left && wr.Right > wr.Left) {
                padL = Math.Max(0, frame.Left - wr.Left);
                padT = Math.Max(0, frame.Top - wr.Top);
                padR = Math.Max(0, wr.Right - frame.Right);
                padB = Math.Max(0, wr.Bottom - frame.Bottom);
            }
        }
        MoveWindow(hWnd, targetX - padL, targetY - padT, targetW + padL + padR, targetH + padT + padB, true);
        // Refine once DWM updates extended frame bounds after restore/move
        if (GetWindowRect(hWnd, out wr) && DwmGetWindowAttribute(hWnd, 9, out frame, Marshal.SizeOf(typeof(RECT))) == 0) {
            int nPadL = Math.Max(0, frame.Left - wr.Left);
            int nPadT = Math.Max(0, frame.Top - wr.Top);
            int nPadR = Math.Max(0, wr.Right - frame.Right);
            int nPadB = Math.Max(0, wr.Bottom - frame.Bottom);
            if (nPadL != padL || nPadT != padT || nPadR != padR || nPadB != padB) {
                MoveWindow(hWnd, targetX - nPadL, targetY - nPadT, targetW + nPadL + nPadR, targetH + nPadT + nPadB, true);
            }
        }
        BringWindowToTop(hWnd);
    }

    public static int TileByPids(uint[] pids, int[] xs, int[] ys, int[] ws, int[] hs) {
        Dictionary<uint, List<uint>> childrenMap = SnapshotParentMap();
        Dictionary<uint, int> map = new Dictionary<uint, int>();
        for (int i = 0; i < pids.Length; i++) {
            foreach (uint k in ExpandTree(childrenMap, pids[i])) {
                if (!map.ContainsKey(k)) map[k] = i;
            }
        }
        int moved = 0;
        List<int> movedList = new List<int>();
        List<IntPtr> movedHwnds = new List<IntPtr>();
        HashSet<int> movedIndices = new HashSet<int>();
        StringBuilder cls = new StringBuilder(64);
        EnumWindows((hWnd, lParam) => {
            if (!IsWindowVisible(hWnd)) return true;
            if (GetWindow(hWnd, GW_OWNER) != IntPtr.Zero) return true;
            if (GetWindowTextLengthW(hWnd) <= 0) return true;
            uint wpid = 0;
            GetWindowThreadProcessId(hWnd, out wpid);
            int idx;
            if (map.TryGetValue(wpid, out idx) && !movedIndices.Contains(idx)) {
                cls.Clear();
                GetClassNameW(hWnd, cls, cls.Capacity);
                if (!cls.ToString().StartsWith("Chrome_WidgetWin")) return true;
                ShowWindow(hWnd, 9);
                MoveWindowFlushDwm(hWnd, xs[idx], ys[idx], ws[idx], hs[idx]);
                movedIndices.Add(idx);
                movedList.Add(idx);
                movedHwnds.Add(hWnd);
                moved++;
            }
            return true;
        }, IntPtr.Zero);

        // Post-move uniform verification: ensure Chrome didn't clamp individual windows to uneven sizes
        if (movedHwnds.Count >= 2) {
            System.Threading.Thread.Sleep(40);
            int minW = int.MaxValue, maxW = 0, minH = int.MaxValue, maxH = 0;
            for (int m = 0; m < movedHwnds.Count; m++) {
                RECT rr;
                if (GetWindowRect(movedHwnds[m], out rr)) {
                    int rw = rr.Right - rr.Left;
                    int rh = rr.Bottom - rr.Top;
                    if (rw < minW) minW = rw;
                    if (rw > maxW) maxW = rw;
                    if (rh < minH) minH = rh;
                    if (rh > maxH) maxH = rh;
                }
            }
            if ((maxW - minW) > 2 || (maxH - minH) > 2) {
                int uniW = Math.Max(ws[0], maxW);
                int uniH = Math.Max(hs[0], maxH);
                for (int m = 0; m < movedHwnds.Count; m++) {
                    int idx = movedList[m];
                    ShowWindow(movedHwnds[m], 9);
                    MoveWindowFlushDwm(movedHwnds[m], xs[idx], ys[idx], uniW, uniH);
                }
            }
        }
        return moved;
    }

    public static bool FocusByPid(uint pid) {
        HashSet<uint> set = new HashSet<uint>();
        set.Add(pid);
        List<IntPtr> wins = FindTopWindows(set);
        if (wins.Count == 0) return false;
        IntPtr h = wins[0];
        if (IsIconic(h)) ShowWindow(h, 9);
        IntPtr fg = GetForegroundWindow();
        uint dummy = 0;
        uint fgTid = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out dummy) : 0;
        uint curTid = GetCurrentThreadId();
        uint tgtTid = GetWindowThreadProcessId(h, out dummy);
        if (fgTid != 0 && fgTid != curTid) AttachThreadInput(curTid, fgTid, true);
        if (tgtTid != 0 && tgtTid != curTid) AttachThreadInput(curTid, tgtTid, true);
        try {
            SwitchToThisWindow(h, true);
            BringWindowToTop(h);
            return SetForegroundWindow(h);
        } finally {
            if (fgTid != 0 && fgTid != curTid) AttachThreadInput(curTid, fgTid, false);
            if (tgtTid != 0 && tgtTid != curTid) AttachThreadInput(curTid, tgtTid, false);
        }
    }

    public static string GetRectsJson(uint[] pids) {
        StringBuilder sb = new StringBuilder();
        sb.Append("{");
        bool first = true;
        foreach (uint pid in pids) {
            HashSet<uint> set = new HashSet<uint>();
            set.Add(pid);
            List<IntPtr> wins = FindTopWindows(set);
            if (wins.Count > 0) {
                RECT r;
                if (GetWindowRect(wins[0], out r)) {
                    if (!first) sb.Append(",");
                    first = false;
                    sb.Append("\\"").Append(pid).Append("\\":{\\"x\\":").Append(r.Left)
                      .Append(",\\"y\\":").Append(r.Top)
                      .Append(",\\"w\\":").Append(r.Right - r.Left)
                      .Append(",\\"h\\":").Append(r.Bottom - r.Top).Append("}");
                }
            }
        }
        sb.Append("}");
        return sb.ToString();
    }
}
"@

$cachedIconPath = ""
$hSmall = [IntPtr]::Zero
$hBig = [IntPtr]::Zero

while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    $line = $line.Trim()
    if (-not $line) { continue }
    try {
        $cmd = $line | ConvertFrom-Json
        if ($cmd.cmd -eq "brand") {
            $iconPath = [string]$cmd.iconPath
            if ($iconPath -and ($iconPath -ne $cachedIconPath) -and (Test-Path -LiteralPath $iconPath)) {
                $cachedIconPath = $iconPath
                $hSmall = [ZrcWinHelper]::LoadIconSmall($iconPath)
                $hBig = [ZrcWinHelper]::LoadIconBig($iconPath)
            }
            $rootPid = [uint32]$cmd.pid
            $appId = [string]$cmd.appId
            $displayName = [string]$cmd.displayName
            [ZrcWinHelper]::BrandPidAsync($rootPid, $appId, $displayName, $cachedIconPath, $hSmall, $hBig)
        } elseif ($cmd.cmd -eq "mem") {
            $arr = @($cmd.pids)
            $pids = New-Object uint32[] $arr.Count
            for ($i = 0; $i -lt $arr.Count; $i++) { $pids[$i] = [uint32]$arr[$i] }
            $json = [ZrcWinHelper]::QueryMemoryJson($pids)
            [Console]::Out.WriteLine("MEM:" + $json)
            [Console]::Out.Flush()
        } elseif ($cmd.cmd -eq "trim") {
            $arr = @($cmd.pids)
            $pids = New-Object uint32[] $arr.Count
            for ($i = 0; $i -lt $arr.Count; $i++) { $pids[$i] = [uint32]$arr[$i] }
            $skipFg = [bool]$cmd.skipForeground
            $count = [ZrcWinHelper]::TrimProcessTrees($pids, $skipFg)
            [Console]::Out.WriteLine("TRIMMED:" + $count)
            [Console]::Out.Flush()
        } elseif ($cmd.cmd -eq "tile") {
            $items = @($cmd.items)
            if ($items.Count -gt 0) {
                $pids = New-Object uint32[] $items.Count
                $xs = New-Object int[] $items.Count
                $ys = New-Object int[] $items.Count
                $ws = New-Object int[] $items.Count
                $hs = New-Object int[] $items.Count
                for ($i = 0; $i -lt $items.Count; $i++) {
                    $pids[$i] = [uint32]$items[$i].pid
                    $xs[$i] = [int]$items[$i].x
                    $ys[$i] = [int]$items[$i].y
                    $ws[$i] = [int]$items[$i].w
                    $hs[$i] = [int]$items[$i].h
                }
                $moved = [ZrcWinHelper]::TileByPids($pids, $xs, $ys, $ws, $hs)
                [Console]::Out.WriteLine("TILED:" + $moved)
                [Console]::Out.Flush()
            }
        } elseif ($cmd.cmd -eq "focus") {
            $ok = [ZrcWinHelper]::FocusByPid([uint32]$cmd.pid)
            [Console]::Out.WriteLine("FOCUSED:" + ($(if ($ok) { 1 } else { 0 })))
            [Console]::Out.Flush()
        } elseif ($cmd.cmd -eq "rects") {
            $arr = @($cmd.pids)
            $pids = New-Object uint32[] $arr.Count
            for ($i = 0; $i -lt $arr.Count; $i++) { $pids[$i] = [uint32]$arr[$i] }
            $json = [ZrcWinHelper]::GetRectsJson($pids)
            [Console]::Out.WriteLine("RECTS:" + $json)
            [Console]::Out.Flush()
        } elseif ($cmd.cmd -eq "fgpid") {
            $fgHwnd = [ZrcWinHelper]::GetForegroundWindow()
            [uint32]$fgPid = 0
            if ($fgHwnd -ne [IntPtr]::Zero) { [void][ZrcWinHelper]::GetWindowThreadProcessId($fgHwnd, [ref]$fgPid) }
            [Console]::Out.WriteLine("FGPID:" + $fgPid)
            [Console]::Out.Flush()
        }
    } catch { }
}
`;

export class WinWindowHelper {
  private proc: ChildProcessByStdio<Writable, Readable, null> | null = null;
  private tileWaiters: Array<(moved: number) => void> = [];
  private memWaiters: Array<(map: Map<number, number>) => void> = [];
  private trimWaiters: Array<(count: number) => void> = [];
  private rectWaiters: Array<(map: Map<number, { x: number; y: number; w: number; h: number }>) => void> = [];
  private fgPidWaiters: Array<(pid: number) => void> = [];

  public start(): void {
    if (process.platform !== 'win32' || this.proc) return;
    const psExe = getPowerShellExe();
    const proc = spawn(psExe, ['-NoProfile', '-NonInteractive', '-Command', '-'], {
      stdio: ['pipe', 'pipe', 'ignore'],
      windowsHide: true,
    });
    this.proc = proc;

    proc.on('error', () => {
      this.proc = null;
      this.flushWaiters();
    });

    let stdoutBuf = '';
    proc.stdout.on('data', (chunk: Buffer) => {
      stdoutBuf += chunk.toString('utf8');
      const lines = stdoutBuf.split(/\r?\n/);
      stdoutBuf = lines.pop() ?? '';
      for (const l of lines) {
        if (l.startsWith('TILED:')) {
          const n = Number(l.slice(6).trim());
          this.tileWaiters.shift()?.(Number.isFinite(n) ? n : 0);
        } else if (l.startsWith('TRIMMED:')) {
          const n = Number(l.slice(8).trim());
          this.trimWaiters.shift()?.(Number.isFinite(n) ? n : 0);
        } else if (l.startsWith('MEM:')) {
          const map = new Map<number, number>();
          try {
            const obj = JSON.parse(l.slice(4)) as Record<string, number>;
            for (const [k, v] of Object.entries(obj)) {
              map.set(Number(k), Math.round(Number(v) || 0));
            }
          } catch {
            // ignore
          }
          this.memWaiters.shift()?.(map);
        } else if (l.startsWith('RECTS:')) {
          const map = new Map<number, { x: number; y: number; w: number; h: number }>();
          try {
            const obj = JSON.parse(l.slice(6)) as Record<string, { x: number; y: number; w: number; h: number }>;
            for (const [k, v] of Object.entries(obj)) {
              map.set(Number(k), v);
            }
          } catch {
            // ignore
          }
          this.rectWaiters.shift()?.(map);
        } else if (l.startsWith('FGPID:')) {
          const n = Number(l.slice(6).trim());
          this.fgPidWaiters.shift()?.(Number.isFinite(n) ? n : 0);
        }
      }
    });

    proc.once('exit', () => {
      this.proc = null;
      this.flushWaiters();
    });

    proc.stdin.write(`${PS_SCRIPT}\n`);
  }

  private flushWaiters(): void {
    while (this.tileWaiters.length > 0) this.tileWaiters.shift()?.(0);
    while (this.trimWaiters.length > 0) this.trimWaiters.shift()?.(0);
    while (this.memWaiters.length > 0) this.memWaiters.shift()?.(new Map());
    while (this.rectWaiters.length > 0) this.rectWaiters.shift()?.(new Map());
    while (this.fgPidWaiters.length > 0) this.fgPidWaiters.shift()?.(0);
  }

  public brandBrowserWindow(pid: number, profileId: string, profileName: string, iconPath: string): void {
    if (process.platform !== 'win32') return;
    if (!iconPath || !fs.existsSync(iconPath)) return;
    if (!this.proc) this.start();
    if (!this.proc) return;
    const payload = JSON.stringify({
      cmd: 'brand',
      pid,
      appId: `ZRCBrowser.Profile.${profileId}`,
      displayName: `${profileName} — ZRC Browser`,
      iconPath,
    });
    try {
      this.proc.stdin.write(`${payload}\n`);
    } catch {
      // ignore closed pipe
    }
  }

  public queryMemory(pids: number[]): Promise<Map<number, number>> {
    if (process.platform !== 'win32' || pids.length === 0) return Promise.resolve(new Map());
    if (!this.proc) this.start();
    if (!this.proc) return Promise.resolve(new Map());
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        const idx = this.memWaiters.indexOf(onDone);
        if (idx >= 0) this.memWaiters.splice(idx, 1);
        resolve(new Map());
      }, 3000);
      const onDone = (map: Map<number, number>) => {
        clearTimeout(timer);
        resolve(map);
      };
      this.memWaiters.push(onDone);
      try {
        this.proc!.stdin.write(`${JSON.stringify({ cmd: 'mem', pids })}\n`);
      } catch {
        clearTimeout(timer);
        resolve(new Map());
      }
    });
  }

  public trimProcesses(pids: number[], skipForeground = false): Promise<number> {
    if (process.platform !== 'win32' || pids.length === 0) return Promise.resolve(0);
    if (!this.proc) this.start();
    if (!this.proc) return Promise.resolve(0);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        const idx = this.trimWaiters.indexOf(onDone);
        if (idx >= 0) this.trimWaiters.splice(idx, 1);
        resolve(0);
      }, 4000);
      const onDone = (n: number) => {
        clearTimeout(timer);
        resolve(n);
      };
      this.trimWaiters.push(onDone);
      try {
        this.proc!.stdin.write(`${JSON.stringify({ cmd: 'trim', pids, skipForeground })}\n`);
      } catch {
        clearTimeout(timer);
        resolve(0);
      }
    });
  }

  public tileWindows(items: Array<{ pid: number; x: number; y: number; w: number; h: number }>): Promise<number> {
    if (process.platform !== 'win32' || items.length === 0) return Promise.resolve(0);
    if (!this.proc) this.start();
    if (!this.proc) return Promise.resolve(0);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        const idx = this.tileWaiters.indexOf(onDone);
        if (idx >= 0) this.tileWaiters.splice(idx, 1);
        resolve(0);
      }, 4000);
      const onDone = (n: number) => {
        clearTimeout(timer);
        resolve(n);
      };
      this.tileWaiters.push(onDone);
      try {
        this.proc!.stdin.write(`${JSON.stringify({ cmd: 'tile', items })}\n`);
      } catch {
        clearTimeout(timer);
        resolve(0);
      }
    });
  }

  public focusWindow(pid: number): void {
    if (process.platform !== 'win32' || !pid) return;
    if (!this.proc) this.start();
    if (!this.proc) return;
    try {
      this.proc.stdin.write(`${JSON.stringify({ cmd: 'focus', pid })}\n`);
    } catch {
      // ignore
    }
  }

  public getWindowRects(pids: number[]): Promise<Map<number, { x: number; y: number; w: number; h: number }>> {
    if (process.platform !== 'win32' || pids.length === 0) return Promise.resolve(new Map());
    if (!this.proc) this.start();
    if (!this.proc) return Promise.resolve(new Map());
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        const idx = this.rectWaiters.indexOf(onDone);
        if (idx >= 0) this.rectWaiters.splice(idx, 1);
        resolve(new Map());
      }, 3000);
      const onDone = (map: Map<number, { x: number; y: number; w: number; h: number }>) => {
        clearTimeout(timer);
        resolve(map);
      };
      this.rectWaiters.push(onDone);
      try {
        this.proc!.stdin.write(`${JSON.stringify({ cmd: 'rects', pids })}\n`);
      } catch {
        clearTimeout(timer);
        resolve(new Map());
      }
    });
  }

  public getForegroundPid(): Promise<number> {
    if (process.platform !== 'win32') return Promise.resolve(0);
    if (!this.proc) this.start();
    if (!this.proc) return Promise.resolve(0);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        const idx = this.fgPidWaiters.indexOf(onDone);
        if (idx >= 0) this.fgPidWaiters.splice(idx, 1);
        resolve(0);
      }, 1500);
      const onDone = (pid: number) => {
        clearTimeout(timer);
        resolve(pid);
      };
      this.fgPidWaiters.push(onDone);
      try {
        this.proc!.stdin.write(`${JSON.stringify({ cmd: 'fgpid' })}\n`);
      } catch {
        clearTimeout(timer);
        resolve(0);
      }
    });
  }

  public close(): void {
    if (this.proc) {
      try {
        this.proc.stdin.end();
        this.proc.kill();
      } catch {
        // ignore
      }
      this.proc = null;
    }
  }
}
