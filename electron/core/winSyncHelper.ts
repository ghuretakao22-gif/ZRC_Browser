import { ChildProcessByStdio, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable, Writable } from 'node:stream';

function getPowerShellExe(): string {
  const sysRoot = process.env.SystemRoot || 'C:\\Windows';
  const full = path.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return fs.existsSync(full) ? full : 'powershell.exe';
}

const SYNC_PS_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type -ErrorAction Continue -ReferencedAssemblies System.Windows.Forms,System.Drawing -TypeDefinition @"
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

public static class ZrcWinSyncEngine {
    public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
    public delegate IntPtr LowLevelProc(int nCode, IntPtr wParam, IntPtr lParam);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern IntPtr SetWindowsHookEx(int idHook, LowLevelProc lpfn, IntPtr hMod, uint dwThreadId);

    [DllImport("user32.dll", SetLastError = true)]
    public static extern bool UnhookWindowsHookEx(IntPtr hhk);

    [DllImport("user32.dll")]
    public static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern IntPtr GetModuleHandle(string lpModuleName);

    [DllImport("kernel32.dll")]
    public static extern uint GetCurrentThreadId();

    [DllImport("user32.dll")]
    public static extern bool PostThreadMessage(uint idThread, uint Msg, IntPtr wParam, IntPtr lParam);

    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr hWndParent, EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassNameW(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr hwnd, uint gaFlags);
    [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(POINT Point);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);
    [DllImport("user32.dll")] public static extern int GetWindowTextLengthW(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hWnd, out RECT lpRect);
    [DllImport("user32.dll")] public static extern bool ScreenToClient(IntPtr hWnd, ref POINT lpPoint);
    [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr hWnd, ref POINT lpPoint);
    [DllImport("user32.dll")] public static extern bool PostMessageW(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll")] public static extern IntPtr SendMessageW(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
    [DllImport("user32.dll", SetLastError = true)] public static extern IntPtr SendMessageTimeoutW(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam, uint fuFlags, uint uTimeout, out IntPtr lpdwResult);
    [DllImport("user32.dll")] public static extern uint MapVirtualKeyW(uint uCode, uint uMapType);
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);
    [DllImport("user32.dll")] public static extern short GetKeyState(int nVirtKey);
    [DllImport("user32.dll")] public static extern int ToUnicode(uint wVirtKey, uint wScanCode, byte[] lpKeyState, [Out, MarshalAs(UnmanagedType.LPWStr)] StringBuilder pwszBuff, int cchBuff, uint wFlags);

    [DllImport("kernel32.dll", SetLastError = true)] public static extern IntPtr CreateToolhelp32Snapshot(uint dwFlags, uint th32ProcessID);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool Process32FirstW(IntPtr hSnapshot, ref PROCESSENTRY32W lppe);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool Process32NextW(IntPtr hSnapshot, ref PROCESSENTRY32W lppe);
    [DllImport("kernel32.dll", SetLastError = true)] public static extern bool CloseHandle(IntPtr hObject);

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

    static ZrcWinSyncEngine() {
        try {
            SetProcessDpiAwarenessContext(new IntPtr(-4));
        } catch {
            try { SetProcessDPIAware(); } catch { }
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct POINT { public int X, Y; }

    [StructLayout(LayoutKind.Sequential)]
    public struct RECT { public int Left, Top, Right, Bottom; }

    [StructLayout(LayoutKind.Sequential)]
    public struct MSLLHOOKSTRUCT {
        public POINT pt;
        public uint mouseData;
        public uint flags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct KBDLLHOOKSTRUCT {
        public uint vkCode;
        public uint scanCode;
        public uint flags;
        public uint time;
        public IntPtr dwExtraInfo;
    }

    private const int WH_KEYBOARD_LL = 13;
    private const int WH_MOUSE_LL = 14;
    private const uint GW_OWNER = 4;
    private const uint GA_ROOT = 2;
    private const uint TH32CS_SNAPPROCESS = 0x00000002;
    private const uint WM_QUIT = 0x0012;
    private const uint WM_ACTIVATE = 0x0006;
    private const uint WM_SETFOCUS = 0x0007;
    private const uint WM_MOUSEACTIVATE = 0x0021;
    private const uint WM_NCACTIVATE = 0x0086;

    private const uint WM_MOUSEMOVE = 0x0200;
    private const uint WM_LBUTTONDOWN = 0x0201;
    private const uint WM_LBUTTONUP = 0x0202;
    private const uint WM_RBUTTONDOWN = 0x0204;
    private const uint WM_RBUTTONUP = 0x0205;
    private const uint WM_MBUTTONDOWN = 0x0207;
    private const uint WM_MBUTTONUP = 0x0208;
    private const uint WM_MOUSEWHEEL = 0x020A;

    private const uint WM_KEYDOWN = 0x0100;
    private const uint WM_KEYUP = 0x0101;
    private const uint WM_CHAR = 0x0102;
    private const uint WM_SYSKEYDOWN = 0x0104;
    private const uint WM_SYSKEYUP = 0x0105;

    private const int VK_SHIFT = 0x10;
    private const int VK_CONTROL = 0x11;
    private const int VK_MENU = 0x12;
    private const int VK_CAPITAL = 0x14;
    private const int VK_F8 = 0x77;
    private const int VK_V = 0x56;

    private class SyncWorkItem {
        public string Kind; // mouse, wheel, key, paste
        public uint Msg;
        public int ScreenX;
        public int ScreenY;
        public short WheelDelta;
        public uint VkCode;
        public uint ScanCode;
        public uint Flags;
        public bool ShiftDown;
        public bool CapsOn;
        public IntPtr MasterTopHwnd;
        public uint MasterPid;
        public uint[] Followers;
        public uint SwitchedMasterPid;
    }

    private class PendingSmartClick {
        public string ClickId;
        public double Rx;
        public double Ry;
        public int DownWParam;
        public uint[] Followers;
        public int Handled; // 0 = waiting, 1 = dispatched
        public volatile bool HasPendingUp;
        public int UpWParam;
        public System.Threading.Timer FallbackTimer;
    }

    private class HwndPairCache {
        public IntPtr Top;
        public IntPtr Render;
        public long TickMs;
    }

    private const uint SMTO_ABORTIFHUNG = 0x0002;
    private static readonly object _stateLock = new object();
    private static readonly object _moveLock = new object();
    private static volatile bool _hooksRunning = false;
    private static volatile bool _paused = false;
    private static volatile bool _humanize = true;
    private static volatile bool _smartTarget = true;
    private static volatile bool _autoMaster = true;
    private static volatile int _minDelayMs = 45;
    private static volatile int _maxDelayMs = 165;
    private static volatile int _jitterPx = 1;
    private static volatile uint _masterPid = 0;
    private static uint[] _followerPids = new uint[0];
    private static readonly ConcurrentDictionary<uint, BlockingCollection<Action>> _followerQueues = new ConcurrentDictionary<uint, BlockingCollection<Action>>();
    private static HashSet<uint> _masterTreePids = new HashSet<uint>();
    private static readonly Dictionary<uint, HashSet<uint>> _treeCache = new Dictionary<uint, HashSet<uint>>();
    private static readonly ConcurrentDictionary<uint, HwndPairCache> _hwndCache = new ConcurrentDictionary<uint, HwndPairCache>();
    private static readonly ConcurrentDictionary<uint, long> _lastActivatedMs = new ConcurrentDictionary<uint, long>();
    private static readonly ConcurrentDictionary<uint, double[]> _lastSmartNormByPid = new ConcurrentDictionary<uint, double[]>();
    private static readonly ConcurrentDictionary<uint, bool> _lastSmartSkippedByPid = new ConcurrentDictionary<uint, bool>();
    private static readonly ConcurrentDictionary<uint, int[]> _lastJitterByPid = new ConcurrentDictionary<uint, int[]>();
    private static readonly ConcurrentDictionary<string, PendingSmartClick> _pendingSmartClicks = new ConcurrentDictionary<string, PendingSmartClick>();
    private static PendingSmartClick _activeSmartClick = null;
    private static int _clickSeq = 1;
    private static long _lastTreeRefreshTick = 0;

    // Coalesced latest-move slot (~33 Hz non-blocking fan-out)
    private static volatile bool _hasPendingMove = false;
    private static int _moveScreenX = 0;
    private static int _moveScreenY = 0;
    private static IntPtr _moveMasterTop = IntPtr.Zero;
    private static AutoResetEvent _moveSignal = new AutoResetEvent(false);
    private static Thread _moveThread = null;

    private static IntPtr _mouseHook = IntPtr.Zero;
    private static IntPtr _keyHook = IntPtr.Zero;
    private static LowLevelProc _mouseProc;
    private static LowLevelProc _keyProc;
    private static Thread _hookThread;
    private static uint _hookThreadId = 0;

    private static BlockingCollection<SyncWorkItem> _workQueue;
    private static Thread _routerThread;
    private static readonly Random _rng = new Random();

    private static volatile bool _leftDown = false;
    private static volatile bool _rightDown = false;
    private static volatile bool _middleDown = false;

    private static IntPtr MakeLParam(int lo, int hi) {
        return (IntPtr)(((hi & 0xFFFF) << 16) | (lo & 0xFFFF));
    }

    private static long NowMs() {
        return Stopwatch.GetTimestamp() * 1000L / Stopwatch.Frequency;
    }

    private static IntPtr MakeKeyLParam(uint scanCode, bool isExtended, bool isKeyUp) {
        uint val = 1u | ((scanCode & 0xFFu) << 16);
        if (isExtended) val |= (1u << 24);
        if (isKeyUp) val |= (1u << 30) | (1u << 31);
        return (IntPtr)(int)val;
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
        if (rootPid == 0) return tree;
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

    private static void RefreshProcessTreesIfNeeded(bool force) {
        long now = Stopwatch.GetTimestamp() * 1000L / Stopwatch.Frequency;
        if (!force && (now - _lastTreeRefreshTick) < 1500L) return;
        Dictionary<uint, List<uint>> map = SnapshotParentMap();
        lock (_stateLock) {
            _masterTreePids = ExpandTree(map, _masterPid);
            _treeCache.Clear();
            foreach (uint f in _followerPids) {
                _treeCache[f] = ExpandTree(map, f);
            }
            _lastTreeRefreshTick = now;
        }
    }

    public static IntPtr FindTopWindowForPid(uint pid) {
        if (pid == 0) return IntPtr.Zero;
        RefreshProcessTreesIfNeeded(false);
        HashSet<uint> pidSet;
        lock (_stateLock) {
            if (pid == _masterPid && _masterTreePids.Count > 0) {
                pidSet = _masterTreePids;
            } else if (!_treeCache.TryGetValue(pid, out pidSet) || pidSet.Count == 0) {
                pidSet = new HashSet<uint> { pid };
            }
        }
        IntPtr found = IntPtr.Zero;
        IntPtr fallback = IntPtr.Zero;
        StringBuilder cls = new StringBuilder(64);
        EnumWindows((hWnd, lParam) => {
            if (!IsWindowVisible(hWnd)) return true;
            if (GetWindow(hWnd, GW_OWNER) != IntPtr.Zero) return true;
            if (GetWindowTextLengthW(hWnd) <= 0) return true;
            uint wpid = 0;
            GetWindowThreadProcessId(hWnd, out wpid);
            if (pidSet.Contains(wpid)) {
                cls.Clear();
                GetClassNameW(hWnd, cls, cls.Capacity);
                if (cls.ToString().StartsWith("Chrome_WidgetWin")) {
                    found = hWnd;
                    return false;
                }
                if (fallback == IntPtr.Zero) fallback = hWnd;
            }
            return true;
        }, IntPtr.Zero);
        return found != IntPtr.Zero ? found : fallback;
    }

    public static string ResolveWindowsJson(uint[] pids) {
        RefreshProcessTreesIfNeeded(true);
        StringBuilder sb = new StringBuilder();
        sb.Append("[");
        for (int i = 0; i < pids.Length; i++) {
            uint p = pids[i];
            IntPtr top = FindTopWindowForPid(p);
            IntPtr render = top != IntPtr.Zero ? FindActiveRenderWindow(top) : IntPtr.Zero;
            if (i > 0) sb.Append(",");
            sb.Append("{\\"pid\\":").Append(p)
              .Append(",\\"topHwnd\\":").Append(top.ToInt64())
              .Append(",\\"renderHwnd\\":").Append(render.ToInt64()).Append("}");
        }
        sb.Append("]");
        return sb.ToString();
    }

    public static IntPtr FindActiveRenderWindow(IntPtr topHwnd) {
        if (topHwnd == IntPtr.Zero || !IsWindow(topHwnd)) return IntPtr.Zero;
        IntPtr best = IntPtr.Zero;
        int bestArea = 0;
        StringBuilder cls = new StringBuilder(128);
        EnumChildWindows(topHwnd, (child, lParam) => {
            if (!IsWindowVisible(child)) return true;
            cls.Clear();
            int len = GetClassNameW(child, cls, cls.Capacity);
            if (len > 0 && cls.ToString() == "Chrome_RenderWidgetHostHWND") {
                RECT r;
                if (GetClientRect(child, out r)) {
                    int w = r.Right - r.Left;
                    int h = r.Bottom - r.Top;
                    int area = w * h;
                    if (w > 20 && h > 20 && area > bestArea) {
                        bestArea = area;
                        best = child;
                    }
                }
            }
            return true;
        }, IntPtr.Zero);
        return best != IntPtr.Zero ? best : topHwnd;
    }

    private static string ReadClipboardTextSafe() {
        string result = "";
        Thread sta = new Thread(() => {
            try {
                if (Clipboard.ContainsText()) {
                    result = Clipboard.GetText() ?? "";
                }
            } catch { }
        });
        sta.SetApartmentState(ApartmentState.STA);
        sta.IsBackground = true;
        sta.Start();
        sta.Join(250);
        return result;
    }

    private static IntPtr _cachedMasterTop = IntPtr.Zero;
    private static IntPtr _cachedMasterRender = IntPtr.Zero;
    private static long _lastMasterCacheTick = 0;

    private static IntPtr GetMasterRenderCached(IntPtr masterTop) {
        long now = Stopwatch.GetTimestamp() * 1000L / Stopwatch.Frequency;
        if (masterTop == _cachedMasterTop &&
            _cachedMasterRender != IntPtr.Zero &&
            IsWindow(_cachedMasterRender) &&
            IsWindowVisible(_cachedMasterRender) &&
            (now - _lastMasterCacheTick) < 250L) {
            return _cachedMasterRender;
        }
        _cachedMasterTop = masterTop;
        _cachedMasterRender = FindActiveRenderWindow(masterTop);
        _lastMasterCacheTick = now;
        return _cachedMasterRender;
    }

    private static uint ResolveOrPromoteSyncedPid(uint windowPid, out uint masterOut, out uint[] followersOut, out uint switchedToPid) {
        switchedToPid = 0;
        lock (_stateLock) {
            if (_masterPid != 0 && (windowPid == _masterPid || _masterTreePids.Contains(windowPid))) {
                masterOut = _masterPid;
                followersOut = _followerPids;
                return _masterPid;
            }
            if (_autoMaster && _followerPids != null) {
                for (int i = 0; i < _followerPids.Length; i++) {
                    uint fPid = _followerPids[i];
                    HashSet<uint> fTree = null;
                    _treeCache.TryGetValue(fPid, out fTree);
                    if (windowPid == fPid || (fTree != null && fTree.Contains(windowPid))) {
                        uint prevMaster = _masterPid;
                        HashSet<uint> prevTree = _masterTreePids;
                        uint[] nextFollowers = new uint[_followerPids.Length];
                        Array.Copy(_followerPids, nextFollowers, _followerPids.Length);
                        if (prevMaster != 0) {
                            nextFollowers[i] = prevMaster;
                            _treeCache[prevMaster] = prevTree ?? new HashSet<uint> { prevMaster };
                        }
                        _masterPid = fPid;
                        _masterTreePids = (fTree != null && fTree.Count > 0) ? fTree : new HashSet<uint> { fPid };
                        _followerPids = nextFollowers;
                        _treeCache.Remove(fPid);
                        _cachedMasterTop = IntPtr.Zero;
                        _cachedMasterRender = IntPtr.Zero;
                        _lastSmartNormByPid.Clear();
                        _lastSmartSkippedByPid.Clear();
                        masterOut = _masterPid;
                        followersOut = nextFollowers;
                        switchedToPid = fPid;
                        return _masterPid;
                    }
                }
            }
        }
        masterOut = 0;
        followersOut = null;
        return 0;
    }

    private static IntPtr MouseHookCallback(int nCode, IntPtr wParam, IntPtr lParam) {
        if (nCode >= 0 && _hooksRunning && !_paused && _masterPid != 0) {
            uint msg = (uint)wParam.ToInt64();
            if (msg == WM_MOUSEMOVE || msg == WM_LBUTTONDOWN || msg == WM_LBUTTONUP ||
                msg == WM_RBUTTONDOWN || msg == WM_RBUTTONUP || msg == WM_MBUTTONDOWN ||
                msg == WM_MBUTTONUP || msg == WM_MOUSEWHEEL) {

                if (msg == WM_LBUTTONDOWN) _leftDown = true;
                else if (msg == WM_LBUTTONUP) _leftDown = false;
                else if (msg == WM_RBUTTONDOWN) _rightDown = true;
                else if (msg == WM_RBUTTONUP) _rightDown = false;
                else if (msg == WM_MBUTTONDOWN) _middleDown = true;
                else if (msg == WM_MBUTTONUP) _middleDown = false;

                MSLLHOOKSTRUCT hs = (MSLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(MSLLHOOKSTRUCT));
                IntPtr rawHwnd = IntPtr.Zero;
                bool isClickOrWheel = (msg != WM_MOUSEMOVE && msg != WM_LBUTTONUP && msg != WM_RBUTTONUP && msg != WM_MBUTTONUP);
                if (_autoMaster && isClickOrWheel) {
                    rawHwnd = WindowFromPoint(hs.pt);
                } else {
                    rawHwnd = GetForegroundWindow();
                }
                IntPtr fg = rawHwnd != IntPtr.Zero ? GetAncestor(rawHwnd, GA_ROOT) : IntPtr.Zero;
                if (fg == IntPtr.Zero) fg = rawHwnd;
                uint fgPid = 0;
                if (fg != IntPtr.Zero) GetWindowThreadProcessId(fg, out fgPid);

                uint matchedMaster = 0;
                uint[] snapFollowers = null;
                uint switchedTo = 0;
                if (fg != IntPtr.Zero && fgPid != 0) {
                    ResolveOrPromoteSyncedPid(fgPid, out matchedMaster, out snapFollowers, out switchedTo);
                }
                if (matchedMaster != 0) {
                    if (msg == WM_MOUSEMOVE) {
                        lock (_moveLock) {
                            _moveScreenX = hs.pt.X;
                            _moveScreenY = hs.pt.Y;
                            _moveMasterTop = fg;
                            _hasPendingMove = true;
                        }
                        _moveSignal.Set();
                    } else {
                        var q = _workQueue;
                        if (q != null && !q.IsAddingCompleted) {
                            short wheelDelta = msg == WM_MOUSEWHEEL ? unchecked((short)((hs.mouseData >> 16) & 0xFFFF)) : (short)0;
                            q.TryAdd(new SyncWorkItem {
                                Kind = msg == WM_MOUSEWHEEL ? "wheel" : "mouse",
                                Msg = msg,
                                ScreenX = hs.pt.X,
                                ScreenY = hs.pt.Y,
                                WheelDelta = wheelDelta,
                                MasterTopHwnd = fg,
                                MasterPid = matchedMaster,
                                Followers = snapFollowers,
                                SwitchedMasterPid = switchedTo,
                            });
                        }
                    }
                }
            }
        }
        return CallNextHookEx(_mouseHook, nCode, wParam, lParam);
    }

    private static IntPtr KeyboardHookCallback(int nCode, IntPtr wParam, IntPtr lParam) {
        if (nCode >= 0 && _hooksRunning && !_paused && _masterPid != 0) {
            uint msg = (uint)wParam.ToInt64();
            if (msg == WM_KEYDOWN || msg == WM_KEYUP || msg == WM_SYSKEYDOWN || msg == WM_SYSKEYUP) {
                KBDLLHOOKSTRUCT ks = (KBDLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(KBDLLHOOKSTRUCT));
                if (ks.vkCode == VK_F8) {
                    return CallNextHookEx(_keyHook, nCode, wParam, lParam);
                }
                IntPtr rawFg = GetForegroundWindow();
                IntPtr fg = rawFg != IntPtr.Zero ? GetAncestor(rawFg, GA_ROOT) : IntPtr.Zero;
                if (fg == IntPtr.Zero) fg = rawFg;
                uint fgPid = 0;
                if (fg != IntPtr.Zero) GetWindowThreadProcessId(fg, out fgPid);

                uint matchedMaster = 0;
                uint[] snapFollowers = null;
                uint switchedTo = 0;
                if (fg != IntPtr.Zero && fgPid != 0) {
                    ResolveOrPromoteSyncedPid(fgPid, out matchedMaster, out snapFollowers, out switchedTo);
                }
                if (matchedMaster != 0) {
                    var q = _workQueue;
                    if (q != null && !q.IsAddingCompleted) {
                        bool ctrl = (GetAsyncKeyState(VK_CONTROL) & 0x8000) != 0;
                        bool alt = (GetAsyncKeyState(VK_MENU) & 0x8000) != 0;
                        bool shift = (GetAsyncKeyState(VK_SHIFT) & 0x8000) != 0;
                        bool caps = (GetKeyState(VK_CAPITAL) & 1) != 0;

                        if ((msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN) && ctrl && !alt && ks.vkCode == VK_V) {
                            q.TryAdd(new SyncWorkItem {
                                Kind = "paste",
                                MasterTopHwnd = fg,
                                MasterPid = matchedMaster,
                                Followers = snapFollowers,
                                SwitchedMasterPid = switchedTo,
                            });
                        } else if (!ctrl && !alt) {
                            q.TryAdd(new SyncWorkItem {
                                Kind = "key",
                                Msg = msg == WM_SYSKEYDOWN ? WM_KEYDOWN : (msg == WM_SYSKEYUP ? WM_KEYUP : msg),
                                VkCode = ks.vkCode,
                                ScanCode = ks.scanCode,
                                Flags = ks.flags,
                                ShiftDown = shift,
                                CapsOn = caps,
                                MasterTopHwnd = fg,
                                MasterPid = matchedMaster,
                                Followers = snapFollowers,
                                SwitchedMasterPid = switchedTo,
                            });
                        }
                    }
                }
            }
        }
        return CallNextHookEx(_keyHook, nCode, wParam, lParam);
    }

    private static string TranslateChars(uint vk, uint scan, bool shift, bool caps) {
        byte[] state = new byte[256];
        if (shift) state[VK_SHIFT] = 0x80;
        if (caps) state[VK_CAPITAL] = 0x01;
        StringBuilder sb = new StringBuilder(8);
        int count = ToUnicode(vk, scan, state, sb, sb.Capacity, 0);
        if (count > 0) return sb.ToString(0, count);
        return "";
    }

    private static bool GetFollowerHwndsCached(uint fPid, out IntPtr fTop, out IntPtr fRender) {
        long now = NowMs();
        HwndPairCache cached;
        if (_hwndCache.TryGetValue(fPid, out cached) &&
            cached != null &&
            (now - cached.TickMs) < 400L &&
            cached.Top != IntPtr.Zero &&
            cached.Render != IntPtr.Zero &&
            IsWindow(cached.Top) &&
            IsWindow(cached.Render) &&
            !IsIconic(cached.Top)) {
            fTop = cached.Top;
            fRender = cached.Render;
            return true;
        }
        fTop = FindTopWindowForPid(fPid);
        if (fTop == IntPtr.Zero || IsIconic(fTop)) {
            fRender = IntPtr.Zero;
            return false;
        }
        fRender = FindActiveRenderWindow(fTop);
        if (fRender == IntPtr.Zero) return false;
        _hwndCache[fPid] = new HwndPairCache { Top = fTop, Render = fRender, TickMs = now };
        return true;
    }

    private static void ActivateFollowerLight(uint fPid, IntPtr fTop, IntPtr fRender, bool isMouseDown) {
        IntPtr res;
        long now = NowMs();
        if (isMouseDown) {
            SendMessageTimeoutW(fTop, WM_NCACTIVATE, (IntPtr)1, IntPtr.Zero, SMTO_ABORTIFHUNG, 10, out res);
            SendMessageTimeoutW(fTop, WM_ACTIVATE, (IntPtr)2, IntPtr.Zero, SMTO_ABORTIFHUNG, 10, out res);
            SendMessageTimeoutW(fRender, WM_MOUSEACTIVATE, fTop, (IntPtr)((0x0201 << 16) | 1), SMTO_ABORTIFHUNG, 10, out res);
            SendMessageTimeoutW(fRender, WM_SETFOCUS, IntPtr.Zero, IntPtr.Zero, SMTO_ABORTIFHUNG, 10, out res);
            _lastActivatedMs[fPid] = now;
        } else {
            long prev;
            if (!_lastActivatedMs.TryGetValue(fPid, out prev) || (now - prev) > 1200L) {
                SendMessageTimeoutW(fTop, WM_NCACTIVATE, (IntPtr)1, IntPtr.Zero, SMTO_ABORTIFHUNG, 8, out res);
                SendMessageTimeoutW(fTop, WM_ACTIVATE, (IntPtr)2, IntPtr.Zero, SMTO_ABORTIFHUNG, 8, out res);
                SendMessageTimeoutW(fRender, WM_SETFOCUS, IntPtr.Zero, IntPtr.Zero, SMTO_ABORTIFHUNG, 8, out res);
                _lastActivatedMs[fPid] = now;
            }
        }
    }

    private static int NextClickDelayMs() {
        if (!_humanize) return 0;
        lock (_rng) {
            int lo = Math.Max(0, Math.Min(400, _minDelayMs));
            int hi = Math.Max(lo, Math.Min(500, _maxDelayMs));
            return _rng.Next(lo, hi + 1);
        }
    }

    private static int NextKeyDwellDelayMs() {
        if (!_humanize) return 0;
        lock (_rng) {
            int baseMin = Math.Max(12, Math.Min(60, _minDelayMs / 3));
            int baseMax = Math.Max(baseMin, Math.Min(110, _maxDelayMs / 2));
            return _rng.Next(baseMin, baseMax + 1);
        }
    }

    private static void EnqueueFollowerAction(uint fPid, Action work) {
        BlockingCollection<Action> q = _followerQueues.GetOrAdd(fPid, pid => {
            BlockingCollection<Action> created = new BlockingCollection<Action>(512);
            Thread t = new Thread(() => {
                foreach (Action act in created.GetConsumingEnumerable()) {
                    try { act(); } catch { }
                }
            });
            t.IsBackground = true;
            t.Start();
            return created;
        });
        if (!q.IsAddingCompleted) {
            q.TryAdd(work);
        }
    }

    private static void MoveFlushLoop() {
        while (_hooksRunning) {
            _moveSignal.WaitOne(80);
            if (!_hooksRunning) break;
            if (_paused) continue;

            int sx, sy;
            IntPtr mTop;
            lock (_moveLock) {
                if (!_hasPendingMove) continue;
                _hasPendingMove = false;
                sx = _moveScreenX;
                sy = _moveScreenY;
                mTop = _moveMasterTop;
            }
            if (mTop == IntPtr.Zero || IsIconic(mTop)) continue;
            IntPtr masterRender = GetMasterRenderCached(mTop);
            if (masterRender == IntPtr.Zero) continue;
            RECT mRect;
            if (!GetClientRect(masterRender, out mRect)) continue;
            int mw = mRect.Right - mRect.Left;
            int mh = mRect.Bottom - mRect.Top;
            if (mw <= 0 || mh <= 0) continue;

            POINT clientPt = new POINT { X = sx, Y = sy };
            if (!ScreenToClient(masterRender, ref clientPt)) continue;
            if (clientPt.X < 0 || clientPt.Y < 0 || clientPt.X >= mw || clientPt.Y >= mh) continue;

            double rx = (double)clientPt.X / (double)mw;
            double ry = (double)clientPt.Y / (double)mh;
            uint[] followers;
            lock (_stateLock) { followers = _followerPids; }
            if (followers == null || followers.Length == 0) continue;

            int moveWParam = (_leftDown ? 0x0001 : 0) | (_rightDown ? 0x0002 : 0) | (_middleDown ? 0x0010 : 0);
            Parallel.ForEach(followers, fPid => {
                IntPtr fTop, fRender;
                if (!GetFollowerHwndsCached(fPid, out fTop, out fRender)) return;
                RECT fRect;
                if (!GetClientRect(fRender, out fRect)) return;
                int fw = fRect.Right - fRect.Left;
                int fh = fRect.Bottom - fRect.Top;
                if (fw <= 0 || fh <= 0) return;
                int fx = Math.Max(0, Math.Min(fw - 1, (int)Math.Round(rx * fw)));
                int fy = Math.Max(0, Math.Min(fh - 1, (int)Math.Round(ry * fh)));
                PostMessageW(fRender, WM_MOUSEMOVE, (IntPtr)moveWParam, MakeLParam(fx, fy));
            });

            Thread.Sleep(28);
        }
    }

    private static void ExecuteSmartClick(PendingSmartClick pending, Dictionary<uint, double[]> resolvedByPid, HashSet<uint> skipPidSet) {
        if (pending == null) return;
        if (Interlocked.CompareExchange(ref pending.Handled, 1, 0) != 0) return;

        bool alsoUp;
        int upWp;
        lock (pending) {
            alsoUp = pending.HasPendingUp;
            upWp = pending.UpWParam;
        }
        try {
            if (pending.FallbackTimer != null) pending.FallbackTimer.Dispose();
        } catch { }
        PendingSmartClick removed;
        _pendingSmartClicks.TryRemove(pending.ClickId, out removed);

        uint[] followers = pending.Followers;
        if (followers == null || followers.Length == 0) return;

        Parallel.ForEach(followers, fPid => {
            double useRx = pending.Rx;
            double useRy = pending.Ry;
            double[] custom = null;
            bool hasHit = resolvedByPid != null && resolvedByPid.TryGetValue(fPid, out custom) && custom != null && custom.Length >= 2;
            if (hasHit) {
                useRx = custom[0];
                useRy = custom[1];
                _lastSmartSkippedByPid[fPid] = false;
            } else if (skipPidSet != null && skipPidSet.Contains(fPid)) {
                // Follower actively checked its DOM and rejected (missing/conflict): skip safely, never blind-click wrong card
                _lastSmartSkippedByPid[fPid] = true;
                return;
            } else {
                // Disconnected/loading follower or timeout -> immediate 1:1 coordinate fallback so clicks never vanish
                _lastSmartSkippedByPid[fPid] = false;
            }
            _lastSmartNormByPid[fPid] = new double[] { useRx, useRy };

            int jx = 0, jy = 0;
            if (_humanize && _jitterPx > 0) {
                lock (_rng) {
                    jx = _rng.Next(-_jitterPx, _jitterPx + 1);
                    jy = _rng.Next(-_jitterPx, _jitterPx + 1);
                }
                _lastJitterByPid[fPid] = new int[] { jx, jy };
            }

            int delayMs = NextClickDelayMs();
            if (delayMs > 0) Thread.Sleep(delayMs);

            IntPtr fTop, fRender;
            if (!GetFollowerHwndsCached(fPid, out fTop, out fRender)) return;
            RECT fRect;
            if (!GetClientRect(fRender, out fRect)) return;
            int fw = fRect.Right - fRect.Left;
            int fh = fRect.Bottom - fRect.Top;
            if (fw <= 0 || fh <= 0) return;

            int fx = Math.Max(0, Math.Min(fw - 1, (int)Math.Round(useRx * fw) + jx));
            int fy = Math.Max(0, Math.Min(fh - 1, (int)Math.Round(useRy * fh) + jy));
            ActivateFollowerLight(fPid, fTop, fRender, true);
            PostMessageW(fRender, WM_LBUTTONDOWN, (IntPtr)pending.DownWParam, MakeLParam(fx, fy));
            if (alsoUp) {
                PostMessageW(fRender, WM_LBUTTONUP, (IntPtr)upWp, MakeLParam(fx, fy));
            }
        });
    }

    public static void ApplyClickTargets(string clickId, uint[] pids, double[] txs, double[] tys, uint[] skipPids) {
        if (string.IsNullOrEmpty(clickId)) return;
        PendingSmartClick pending;
        if (!_pendingSmartClicks.TryGetValue(clickId, out pending) || pending == null) return;
        Dictionary<uint, double[]> map = new Dictionary<uint, double[]>();
        if (pids != null && txs != null && tys != null) {
            int n = Math.Min(pids.Length, Math.Min(txs.Length, tys.Length));
            for (int i = 0; i < n; i++) {
                map[pids[i]] = new double[] { txs[i], tys[i] };
            }
        }
        HashSet<uint> skipSet = new HashSet<uint>();
        if (skipPids != null) {
            for (int i = 0; i < skipPids.Length; i++) skipSet.Add(skipPids[i]);
        }
        ExecuteSmartClick(pending, map, skipSet);
    }

    private static void RouterLoop(BlockingCollection<SyncWorkItem> queue) {
        foreach (SyncWorkItem item in queue.GetConsumingEnumerable()) {
            if (!_hooksRunning || _paused) continue;
            if (item.SwitchedMasterPid != 0) {
                Console.WriteLine("HOOK_MASTER:" + item.SwitchedMasterPid.ToString(CultureInfo.InvariantCulture));
                Console.Out.Flush();
            }
            uint[] followers = item.Followers;
            uint activeMasterPid = item.MasterPid != 0 ? item.MasterPid : _masterPid;
            if (followers == null) {
                lock (_stateLock) {
                    followers = _followerPids;
                    if (activeMasterPid == 0) activeMasterPid = _masterPid;
                }
            }
            if (followers == null || followers.Length == 0) continue;

            if (item.Kind == "mouse" || item.Kind == "wheel") {
                if (item.MasterTopHwnd == IntPtr.Zero || IsIconic(item.MasterTopHwnd)) continue;
                IntPtr masterRender = GetMasterRenderCached(item.MasterTopHwnd);
                if (masterRender == IntPtr.Zero) continue;
                RECT mRect;
                if (!GetClientRect(masterRender, out mRect)) continue;
                int mw = mRect.Right - mRect.Left;
                int mh = mRect.Bottom - mRect.Top;
                if (mw <= 0 || mh <= 0) continue;

                POINT clientPt = new POINT { X = item.ScreenX, Y = item.ScreenY };
                if (!ScreenToClient(masterRender, ref clientPt)) continue;
                if (clientPt.X < 0 || clientPt.Y < 0 || clientPt.X >= mw || clientPt.Y >= mh) continue;

                double rx = (double)clientPt.X / (double)mw;
                double ry = (double)clientPt.Y / (double)mh;

                if (item.Kind == "wheel") {
                    short wDelta = item.WheelDelta;
                    foreach (uint fPidCopy in followers) {
                        uint fPid = fPidCopy;
                        EnqueueFollowerAction(fPid, () => {
                            int delayMs = NextKeyDwellDelayMs();
                            if (delayMs > 0) Thread.Sleep(delayMs);
                            IntPtr fTop, fRender;
                            if (!GetFollowerHwndsCached(fPid, out fTop, out fRender)) return;
                            RECT fRect;
                            if (!GetClientRect(fRender, out fRect)) return;
                            int fw = fRect.Right - fRect.Left;
                            int fh = fRect.Bottom - fRect.Top;
                            if (fw <= 0 || fh <= 0) return;
                            int fx = Math.Max(0, Math.Min(fw - 1, (int)Math.Round(rx * fw)));
                            int fy = Math.Max(0, Math.Min(fh - 1, (int)Math.Round(ry * fh)));
                            POINT scr = new POINT { X = fx, Y = fy };
                            if (ClientToScreen(fRender, ref scr)) {
                                PostMessageW(fRender, WM_MOUSEWHEEL, (IntPtr)(((int)wDelta) << 16), MakeLParam(scr.X, scr.Y));
                            }
                        });
                    }
                    continue;
                }

                int msgWParam = 0;
                if (item.Msg == WM_LBUTTONDOWN) msgWParam = 0x0001;
                else if (item.Msg == WM_RBUTTONDOWN) msgWParam = 0x0002;
                else if (item.Msg == WM_MBUTTONDOWN) msgWParam = 0x0010;

                if (_smartTarget && item.Msg == WM_LBUTTONDOWN) {
                    int seq = Interlocked.Increment(ref _clickSeq);
                    string clickId = "c" + seq.ToString(CultureInfo.InvariantCulture);
                    PendingSmartClick pending = new PendingSmartClick {
                        ClickId = clickId,
                        Rx = rx,
                        Ry = ry,
                        DownWParam = msgWParam,
                        Followers = followers,
                        Handled = 0,
                        HasPendingUp = false,
                        UpWParam = 0
                    };
                    _pendingSmartClicks[clickId] = pending;
                    _activeSmartClick = pending;
                    pending.FallbackTimer = new System.Threading.Timer(_ => {
                        ExecuteSmartClick(pending, null, null);
                    }, null, 260, Timeout.Infinite);

                    string line = string.Format(
                        CultureInfo.InvariantCulture,
                        "HOOK_CLICK:{0}:{1}:{2:F6}:{3:F6}",
                        clickId,
                        activeMasterPid,
                        rx,
                        ry
                    );
                    Console.WriteLine(line);
                    Console.Out.Flush();
                    continue;
                }

                if (_smartTarget && item.Msg == WM_LBUTTONUP) {
                    PendingSmartClick sc = _activeSmartClick;
                    if (sc != null) {
                        bool attachedToPending = false;
                        lock (sc) {
                            if (sc.Handled == 0) {
                                sc.UpWParam = msgWParam;
                                sc.HasPendingUp = true;
                                attachedToPending = true;
                            }
                        }
                        if (attachedToPending) continue;
                    }
                }

                bool isDown = item.Msg == WM_LBUTTONDOWN || item.Msg == WM_RBUTTONDOWN || item.Msg == WM_MBUTTONDOWN;
                bool isUp = item.Msg == WM_LBUTTONUP || item.Msg == WM_RBUTTONUP || item.Msg == WM_MBUTTONUP;
                uint winMsg = item.Msg;

                Parallel.ForEach(followers, fPid => {
                    double useRx = rx;
                    double useRy = ry;
                    if (_smartTarget && winMsg == WM_LBUTTONUP) {
                        bool wasSkipped = false;
                        if (_lastSmartSkippedByPid.TryGetValue(fPid, out wasSkipped) && wasSkipped) {
                            return;
                        }
                        double[] prevNorm;
                        if (_lastSmartNormByPid.TryGetValue(fPid, out prevNorm) && prevNorm != null && prevNorm.Length >= 2) {
                            useRx = prevNorm[0];
                            useRy = prevNorm[1];
                        }
                    }

                    int jx = 0, jy = 0;
                    if (_humanize && _jitterPx > 0) {
                        if (isDown) {
                            lock (_rng) {
                                jx = _rng.Next(-_jitterPx, _jitterPx + 1);
                                jy = _rng.Next(-_jitterPx, _jitterPx + 1);
                            }
                            _lastJitterByPid[fPid] = new int[] { jx, jy };
                        } else if (isUp) {
                            int[] prevJ;
                            if (_lastJitterByPid.TryGetValue(fPid, out prevJ) && prevJ != null && prevJ.Length >= 2) {
                                jx = prevJ[0];
                                jy = prevJ[1];
                            }
                        }
                    }

                    int delayMs = NextClickDelayMs();
                    if (delayMs > 0) Thread.Sleep(delayMs);

                    IntPtr fTop, fRender;
                    if (!GetFollowerHwndsCached(fPid, out fTop, out fRender)) return;
                    RECT fRect;
                    if (!GetClientRect(fRender, out fRect)) return;
                    int fw = fRect.Right - fRect.Left;
                    int fh = fRect.Bottom - fRect.Top;
                    if (fw <= 0 || fh <= 0) return;

                    int fx = Math.Max(0, Math.Min(fw - 1, (int)Math.Round(useRx * fw) + jx));
                    int fy = Math.Max(0, Math.Min(fh - 1, (int)Math.Round(useRy * fh) + jy));
                    if (isDown) ActivateFollowerLight(fPid, fTop, fRender, true);
                    PostMessageW(fRender, winMsg, (IntPtr)msgWParam, MakeLParam(fx, fy));
                });
            } else if (item.Kind == "key") {
                bool isKeyUp = item.Msg == WM_KEYUP;
                bool isExt = (item.Flags & 0x01u) != 0u;
                string chars = !isKeyUp ? TranslateChars(item.VkCode, item.ScanCode, item.ShiftDown, item.CapsOn) : "";
                uint winMsg = item.Msg;
                uint vk = item.VkCode;
                uint sc = item.ScanCode != 0u ? item.ScanCode : MapVirtualKeyW(item.VkCode, 0u);
                string txt = chars;

                foreach (uint fPidCopy in followers) {
                    uint fPid = fPidCopy;
                    EnqueueFollowerAction(fPid, () => {
                        int delayMs = !isKeyUp ? NextKeyDwellDelayMs() : 0;
                        if (delayMs > 0) Thread.Sleep(delayMs);
                        IntPtr fTop, fRender;
                        if (!GetFollowerHwndsCached(fPid, out fTop, out fRender)) return;
                        ActivateFollowerLight(fPid, fTop, fRender, false);
                        if (!isKeyUp && !string.IsNullOrEmpty(txt) && txt[0] >= ' ') {
                            foreach (char ch in txt) {
                                if (ch >= ' ') {
                                    PostMessageW(fRender, WM_CHAR, (IntPtr)(int)ch, MakeKeyLParam(sc, false, false));
                                }
                            }
                        } else {
                            PostMessageW(fRender, winMsg, (IntPtr)(int)vk, MakeKeyLParam(sc, isExt, isKeyUp));
                        }
                    });
                }
            } else if (item.Kind == "paste") {
                string clipText = ReadClipboardTextSafe();
                if (!string.IsNullOrEmpty(clipText)) {
                    foreach (uint fPidCopy in followers) {
                        uint fPid = fPidCopy;
                        EnqueueFollowerAction(fPid, () => {
                            int delayMs = NextKeyDwellDelayMs();
                            if (delayMs > 0) Thread.Sleep(delayMs);
                            IntPtr fTop, fRender;
                            if (!GetFollowerHwndsCached(fPid, out fTop, out fRender)) return;
                            ActivateFollowerLight(fPid, fTop, fRender, true);
                            foreach (char ch in clipText) {
                                if ((int)ch == 13) continue;
                                if ((int)ch == 10) {
                                    PostMessageW(fRender, WM_KEYDOWN, (IntPtr)0x0D, MakeKeyLParam(0x1Cu, false, false));
                                    PostMessageW(fRender, WM_KEYUP, (IntPtr)0x0D, MakeKeyLParam(0x1Cu, false, true));
                                } else {
                                    PostMessageW(fRender, WM_CHAR, (IntPtr)(int)ch, MakeKeyLParam(0u, false, false));
                                }
                            }
                        });
                    }
                }
            }
        }
    }

    public static void Configure(uint masterPid, uint[] followerPids, bool humanize, int minMs, int maxMs, int jitterPx, bool paused, bool smartTarget, bool autoMaster) {
        lock (_stateLock) {
            _masterPid = masterPid;
            _followerPids = followerPids ?? new uint[0];
            _humanize = humanize;
            _smartTarget = smartTarget;
            _autoMaster = autoMaster;
            _minDelayMs = minMs;
            _maxDelayMs = maxMs;
            _jitterPx = jitterPx;
            _paused = paused;
            _hwndCache.Clear();
            _lastActivatedMs.Clear();
            _lastSmartNormByPid.Clear();
            _lastSmartSkippedByPid.Clear();
            _lastTreeRefreshTick = 0;
        }
        RefreshProcessTreesIfNeeded(true);

        if (!_hooksRunning && masterPid != 0) {
            StartHooks();
        }
    }

    public static void SetPaused(bool paused) {
        _paused = paused;
    }

    public static void ReplayMasterEvent(uint msg, double normX, double normY, short wheelDelta, uint vkCode, uint scanCode, bool shiftDown, uint targetMasterPid) {
        uint useMasterPid = _masterPid;
        uint[] snapFollowers = null;
        uint switchedTo = 0;
        if (targetMasterPid != 0) {
            uint resolved = ResolveOrPromoteSyncedPid(targetMasterPid, out useMasterPid, out snapFollowers, out switchedTo);
            if (resolved == 0) useMasterPid = targetMasterPid;
        }
        IntPtr mTop = FindTopWindowForPid(useMasterPid);
        if (mTop == IntPtr.Zero) return;
        IntPtr mRender = FindActiveRenderWindow(mTop);
        if (mRender == IntPtr.Zero) return;
        RECT r;
        if (!GetClientRect(mRender, out r)) return;
        int mw = Math.Max(1, r.Right - r.Left);
        int mh = Math.Max(1, r.Bottom - r.Top);
        int cx = Math.Max(0, Math.Min(mw - 1, (int)Math.Round(normX * mw)));
        int cy = Math.Max(0, Math.Min(mh - 1, (int)Math.Round(normY * mh)));

        // Dispatch directly to Master's render widget (simulating OS input reaching Master even on locked screen)
        if (msg == WM_MOUSEWHEEL) {
            POINT mScr = new POINT { X = cx, Y = cy };
            ClientToScreen(mRender, ref mScr);
            PostMessageW(mRender, WM_MOUSEWHEEL, (IntPtr)(((int)wheelDelta) << 16), MakeLParam(mScr.X, mScr.Y));
        } else if (msg == WM_MOUSEMOVE || msg == WM_LBUTTONDOWN || msg == WM_LBUTTONUP) {
            if (msg == WM_LBUTTONDOWN) {
                SendMessageW(mTop, WM_NCACTIVATE, (IntPtr)1, IntPtr.Zero);
                SendMessageW(mTop, WM_ACTIVATE, (IntPtr)2, IntPtr.Zero);
                SendMessageW(mRender, WM_MOUSEACTIVATE, mTop, (IntPtr)((0x0201 << 16) | 1));
                SendMessageW(mRender, WM_SETFOCUS, IntPtr.Zero, IntPtr.Zero);
            }
            int wp = msg == WM_LBUTTONDOWN ? 0x0001 : 0;
            PostMessageW(mRender, msg, (IntPtr)wp, MakeLParam(cx, cy));
        } else if (msg == WM_KEYDOWN || msg == WM_KEYUP) {
            SendMessageW(mTop, WM_NCACTIVATE, (IntPtr)1, IntPtr.Zero);
            SendMessageW(mTop, WM_ACTIVATE, (IntPtr)2, IntPtr.Zero);
            SendMessageW(mRender, WM_SETFOCUS, IntPtr.Zero, IntPtr.Zero);
            bool isUp = msg == WM_KEYUP;
            uint scUse = scanCode != 0u ? scanCode : MapVirtualKeyW(vkCode, 0u);
            string txt = (!isUp) ? TranslateChars(vkCode, scUse, shiftDown, false) : "";
            if (!isUp && !string.IsNullOrEmpty(txt) && txt[0] >= ' ') {
                foreach (char ch in txt) {
                    if (ch >= ' ') PostMessageW(mRender, WM_CHAR, (IntPtr)(int)ch, MakeKeyLParam(scUse, false, false));
                }
            } else {
                PostMessageW(mRender, msg, (IntPtr)(int)vkCode, MakeKeyLParam(scUse, false, isUp));
            }
        }

        // Push through the EXACT production RouterLoop -> Parallel.ForEach pipeline
        if (_hooksRunning && !_paused) {
            var q = _workQueue;
            if (q != null && !q.IsAddingCompleted) {
                if (snapFollowers == null) {
                    lock (_stateLock) { snapFollowers = _followerPids; }
                }
                if (msg == WM_MOUSEWHEEL || msg == WM_MOUSEMOVE || msg == WM_LBUTTONDOWN || msg == WM_LBUTTONUP) {
                    POINT scr = new POINT { X = cx, Y = cy };
                    ClientToScreen(mRender, ref scr);
                    q.TryAdd(new SyncWorkItem {
                        Kind = msg == WM_MOUSEWHEEL ? "wheel" : "mouse",
                        Msg = msg,
                        ScreenX = scr.X,
                        ScreenY = scr.Y,
                        WheelDelta = wheelDelta,
                        MasterTopHwnd = mTop,
                        MasterPid = useMasterPid,
                        Followers = snapFollowers,
                        SwitchedMasterPid = switchedTo,
                    });
                } else if (msg == WM_KEYDOWN || msg == WM_KEYUP) {
                    q.TryAdd(new SyncWorkItem {
                        Kind = "key",
                        Msg = msg,
                        VkCode = vkCode,
                        ScanCode = scanCode,
                        Flags = 0,
                        ShiftDown = shiftDown,
                        CapsOn = false,
                        MasterTopHwnd = mTop,
                        MasterPid = useMasterPid,
                        Followers = snapFollowers,
                        SwitchedMasterPid = switchedTo,
                    });
                }
            }
        }
    }

    public static void BroadcastText(uint[] targetPids, string text) {
        if (targetPids == null || string.IsNullOrEmpty(text)) return;
        Parallel.ForEach(targetPids, pid => {
            IntPtr top, render;
            if (!GetFollowerHwndsCached(pid, out top, out render)) return;
            ActivateFollowerLight(pid, top, render, true);
            foreach (char ch in text) {
                if ((int)ch == 13) continue;
                if ((int)ch == 10) {
                    PostMessageW(render, WM_KEYDOWN, (IntPtr)0x0D, MakeKeyLParam(0x1Cu, false, false));
                    PostMessageW(render, WM_KEYUP, (IntPtr)0x0D, MakeKeyLParam(0x1Cu, false, true));
                } else {
                    PostMessageW(render, WM_CHAR, (IntPtr)(int)ch, MakeKeyLParam(0u, false, false));
                }
            }
        });
    }

    public static void StartHooks() {
        lock (_stateLock) {
            if (_hooksRunning) return;
            _hooksRunning = true;
            _workQueue = new BlockingCollection<SyncWorkItem>(256);
            var qRef = _workQueue;
            _routerThread = new Thread(() => RouterLoop(qRef));
            _routerThread.IsBackground = true;
            _routerThread.Start();

            _moveThread = new Thread(() => MoveFlushLoop());
            _moveThread.IsBackground = true;
            _moveThread.Start();

            ManualResetEventSlim hookReady = new ManualResetEventSlim(false);
            _hookThread = new Thread(() => {
                _hookThreadId = GetCurrentThreadId();
                _mouseProc = MouseHookCallback;
                _keyProc = KeyboardHookCallback;
                IntPtr hMod = IntPtr.Zero;
                try {
                    using (Process cur = Process.GetCurrentProcess()) {
                        hMod = GetModuleHandle(cur.MainModule.ModuleName);
                    }
                } catch { hMod = IntPtr.Zero; }

                _mouseHook = SetWindowsHookEx(WH_MOUSE_LL, _mouseProc, hMod, 0);
                _keyHook = SetWindowsHookEx(WH_KEYBOARD_LL, _keyProc, hMod, 0);
                hookReady.Set();
                try {
                    Application.Run();
                } finally {
                    if (_mouseHook != IntPtr.Zero) { UnhookWindowsHookEx(_mouseHook); _mouseHook = IntPtr.Zero; }
                    if (_keyHook != IntPtr.Zero) { UnhookWindowsHookEx(_keyHook); _keyHook = IntPtr.Zero; }
                    _hookThreadId = 0;
                }
            });
            _hookThread.SetApartmentState(ApartmentState.STA);
            _hookThread.IsBackground = true;
            _hookThread.Start();
            hookReady.Wait(1500);
        }
    }

    public static void StopHooks() {
        lock (_stateLock) {
            _hooksRunning = false;
            _paused = false;
            _leftDown = false;
            _rightDown = false;
            _middleDown = false;
            _hasPendingMove = false;
            try { _moveSignal.Set(); } catch { }

            if (_hookThreadId != 0) {
                PostThreadMessage(_hookThreadId, WM_QUIT, IntPtr.Zero, IntPtr.Zero);
            }
            if (_workQueue != null) {
                try { _workQueue.CompleteAdding(); } catch { }
                _workQueue = null;
            }
            foreach (var fq in _followerQueues.Values) {
                try { fq.CompleteAdding(); } catch { }
            }
            _followerQueues.Clear();
            foreach (var kv in _pendingSmartClicks) {
                try {
                    if (kv.Value != null && kv.Value.FallbackTimer != null) kv.Value.FallbackTimer.Dispose();
                } catch { }
            }
            _pendingSmartClicks.Clear();
            _activeSmartClick = null;
            _hwndCache.Clear();
            _lastActivatedMs.Clear();
            _lastSmartNormByPid.Clear();
            _lastSmartSkippedByPid.Clear();
        }
    }
}
"@

[Console]::Out.WriteLine("SYNC_READY")
[Console]::Out.Flush()

while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    $line = $line.Trim()
    if (-not $line) { continue }
    try {
        $cmd = $line | ConvertFrom-Json
        if ($cmd.cmd -eq "configure") {
            $arr = @($cmd.followerPids)
            $fPids = New-Object uint32[] $arr.Count
            for ($i = 0; $i -lt $arr.Count; $i++) { $fPids[$i] = [uint32]$arr[$i] }
            $useSmart = $true
            if ($null -ne $cmd.smartTarget) { $useSmart = [bool]$cmd.smartTarget }
            $useAutoMaster = $true
            if ($null -ne $cmd.autoMaster) { $useAutoMaster = [bool]$cmd.autoMaster }
            [ZrcWinSyncEngine]::Configure(
                [uint32]$cmd.masterPid,
                $fPids,
                [bool]$cmd.humanize,
                [int]$cmd.minMs,
                [int]$cmd.maxMs,
                [int]$cmd.jitterPx,
                [bool]$cmd.paused,
                $useSmart,
                $useAutoMaster
            )
            [Console]::Out.WriteLine("SYNC_OK")
            [Console]::Out.Flush()
        } elseif ($cmd.cmd -eq "clickTargets") {
            $tList = @($cmd.targets)
            $tPids = New-Object uint32[] $tList.Count
            $tX = New-Object double[] $tList.Count
            $tY = New-Object double[] $tList.Count
            for ($i = 0; $i -lt $tList.Count; $i++) {
                $tPids[$i] = [uint32]$tList[$i].pid
                $tX[$i] = [double]$tList[$i].tx
                $tY[$i] = [double]$tList[$i].ty
            }
            $sList = @($cmd.skipPids)
            $sPids = New-Object uint32[] $sList.Count
            for ($i = 0; $i -lt $sList.Count; $i++) { $sPids[$i] = [uint32]$sList[$i] }
            [ZrcWinSyncEngine]::ApplyClickTargets([string]$cmd.clickId, $tPids, $tX, $tY, $sPids)
        } elseif ($cmd.cmd -eq "pause") {
            [ZrcWinSyncEngine]::SetPaused([bool]$cmd.paused)
            [Console]::Out.WriteLine("SYNC_OK")
            [Console]::Out.Flush()
        } elseif ($cmd.cmd -eq "replay") {
            $tMaster = [uint32]0
            if ($null -ne $cmd.targetMasterPid) { $tMaster = [uint32]$cmd.targetMasterPid }
            [ZrcWinSyncEngine]::ReplayMasterEvent(
                [uint32]$cmd.msg,
                [double]$cmd.normX,
                [double]$cmd.normY,
                [int16]$cmd.wheelDelta,
                [uint32]$cmd.vkCode,
                [uint32]$cmd.scanCode,
                [bool]$cmd.shiftDown,
                $tMaster
            )
            [Console]::Out.WriteLine("SYNC_OK")
            [Console]::Out.Flush()
        } elseif ($cmd.cmd -eq "text") {
            $arr = @($cmd.pids)
            $tPids = New-Object uint32[] $arr.Count
            for ($i = 0; $i -lt $arr.Count; $i++) { $tPids[$i] = [uint32]$arr[$i] }
            [ZrcWinSyncEngine]::BroadcastText($tPids, [string]$cmd.text)
            [Console]::Out.WriteLine("SYNC_OK")
            [Console]::Out.Flush()
        } elseif ($cmd.cmd -eq "resolve") {
            $arr = @($cmd.pids)
            $rPids = New-Object uint32[] $arr.Count
            for ($i = 0; $i -lt $arr.Count; $i++) { $rPids[$i] = [uint32]$arr[$i] }
            $json = [ZrcWinSyncEngine]::ResolveWindowsJson($rPids)
            [Console]::Out.WriteLine("RESOLVED:" + $json)
            [Console]::Out.Flush()
        } elseif ($cmd.cmd -eq "stop") {
            [ZrcWinSyncEngine]::StopHooks()
            [Console]::Out.WriteLine("SYNC_STOPPED")
            [Console]::Out.Flush()
        }
    } catch {
        [Console]::Out.WriteLine("SYNC_ERR:" + $_.Exception.Message)
        [Console]::Out.Flush()
    }
}
[ZrcWinSyncEngine]::StopHooks()
`;

export interface WinSyncConfigureOptions {
  masterPid: number;
  followerPids: number[];
  humanize: boolean;
  minMs: number;
  maxMs: number;
  jitterPx: number;
  paused: boolean;
  smartTarget: boolean;
  autoMaster: boolean;
}

export interface ClickTargetCoordinate {
  pid: number;
  tx: number;
  ty: number;
}

export interface ResolvedWindowInfo {
  pid: number;
  topHwnd: number;
  renderHwnd: number;
}

export class WinSyncHelper {
  private proc: ChildProcessByStdio<Writable, Readable, Readable> | null = null;
  private readyPromise: Promise<void> | null = null;
  private scriptFilePath: string | null = null;
  private resolveWaiters: Array<(items: ResolvedWindowInfo[]) => void> = [];
  private masterClickHandler: ((clickId: string, masterPid: number, rx: number, ry: number) => void) | null = null;
  private autoMasterHandler: ((masterPid: number) => void) | null = null;

  public onMasterClick(handler: (clickId: string, masterPid: number, rx: number, ry: number) => void): void {
    this.masterClickHandler = handler;
  }

  public onAutoMaster(handler: (masterPid: number) => void): void {
    this.autoMasterHandler = handler;
  }

  public ensureStarted(): Promise<void> {
    if (process.platform !== 'win32') return Promise.resolve();
    if (this.proc && this.readyPromise) return this.readyPromise;

    const psExe = getPowerShellExe();
    const scriptPath = path.join(os.tmpdir(), `zrc-sync-engine-${process.pid}.ps1`);
    fs.writeFileSync(scriptPath, SYNC_PS_SCRIPT, 'utf8');
    this.scriptFilePath = scriptPath;

    const proc = spawn(
      psExe,
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath],
      {
        stdio: ['pipe', 'pipe', 'pipe'],
        windowsHide: true,
      }
    );
    proc.stderr.on('data', (chunk: Buffer) => {
      const errTxt = chunk.toString('utf8').trim();
      if (errTxt) console.error('[WinSyncHelper PS]', errTxt);
    });
    this.proc = proc;

    this.readyPromise = new Promise<void>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.readyPromise = null;
          reject(new Error('Win32 Synchronizer engine timed out starting PowerShell helper'));
        }
      }, 15000);

      let buf = '';
      proc.stdout.on('data', (chunk: Buffer) => {
        buf += chunk.toString('utf8');
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() ?? '';
        for (const l of lines) {
          const trimmed = l.trim();
          if (trimmed === 'SYNC_READY' && !settled) {
            settled = true;
            clearTimeout(timer);
            resolve();
          } else if (trimmed.startsWith('SYNC_ERR:')) {
            console.error('[WinSyncHelper]', trimmed);
          } else if (trimmed.startsWith('HOOK_MASTER:')) {
            const mPid = Number.parseInt(trimmed.slice(12), 10);
            if (Number.isFinite(mPid) && mPid > 0 && this.autoMasterHandler) {
              this.autoMasterHandler(mPid);
            }
          } else if (trimmed.startsWith('HOOK_CLICK:')) {
            const parts = trimmed.split(':');
            if (parts.length >= 5 && this.masterClickHandler) {
              const clickId = parts[1];
              const mPid = Number.parseInt(parts[2], 10);
              const rx = Number.parseFloat(parts[3]);
              const ry = Number.parseFloat(parts[4]);
              if (clickId && Number.isFinite(rx) && Number.isFinite(ry)) {
                this.masterClickHandler(clickId, Number.isFinite(mPid) ? mPid : 0, rx, ry);
              }
            }
          } else if (trimmed.startsWith('RESOLVED:')) {
            let parsed: ResolvedWindowInfo[] = [];
            try {
              parsed = JSON.parse(trimmed.slice(9)) as ResolvedWindowInfo[];
            } catch {
              parsed = [];
            }
            this.resolveWaiters.shift()?.(parsed);
          }
        }
      });

      proc.on('error', (err) => {
        this.proc = null;
        this.readyPromise = null;
        while (this.resolveWaiters.length > 0) this.resolveWaiters.shift()?.([]);
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error(`Win32 Synchronizer helper failed to launch: ${err.message}`));
        }
      });

      proc.once('exit', (code) => {
        this.proc = null;
        this.readyPromise = null;
        while (this.resolveWaiters.length > 0) this.resolveWaiters.shift()?.([]);
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error(`Win32 Synchronizer helper exited prematurely (code ${code ?? 'unknown'})`));
        }
      });
    });

    return this.readyPromise;
  }

  public async resolveWindows(pids: number[]): Promise<ResolvedWindowInfo[]> {
    if (process.platform !== 'win32' || pids.length === 0) return [];
    await this.ensureStarted();
    if (!this.proc) return [];
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        const idx = this.resolveWaiters.indexOf(onDone);
        if (idx >= 0) this.resolveWaiters.splice(idx, 1);
        resolve([]);
      }, 3500);
      const onDone = (items: ResolvedWindowInfo[]) => {
        clearTimeout(timer);
        resolve(items);
      };
      this.resolveWaiters.push(onDone);
      try {
        this.proc!.stdin.write(`${JSON.stringify({ cmd: 'resolve', pids })}\n`);
      } catch {
        clearTimeout(timer);
        resolve([]);
      }
    });
  }

  public sendClickTargets(clickId: string, targets: ClickTargetCoordinate[], skipPids: number[] = []): void {
    if (process.platform !== 'win32' || !this.proc) return;
    try {
      this.proc.stdin.write(`${JSON.stringify({ cmd: 'clickTargets', clickId, targets, skipPids })}\n`);
    } catch {
      // ignore
    }
  }

  public async configure(opts: WinSyncConfigureOptions): Promise<void> {
    if (process.platform !== 'win32') return;
    await this.ensureStarted();
    if (!this.proc) return;
    try {
      this.proc.stdin.write(`${JSON.stringify({ cmd: 'configure', ...opts })}\n`);
    } catch {
      // ignore closed pipe
    }
  }

  public async setPaused(paused: boolean): Promise<void> {
    if (process.platform !== 'win32' || !this.proc) return;
    try {
      this.proc.stdin.write(`${JSON.stringify({ cmd: 'pause', paused })}\n`);
    } catch {
      // ignore
    }
  }

  public async broadcastText(pids: number[], text: string): Promise<void> {
    if (process.platform !== 'win32' || pids.length === 0 || !text) return;
    await this.ensureStarted();
    if (!this.proc) return;
    try {
      this.proc.stdin.write(`${JSON.stringify({ cmd: 'text', pids, text })}\n`);
    } catch {
      // ignore
    }
  }

  public async replayMasterEvent(opts: {
    msg: number;
    normX?: number;
    normY?: number;
    wheelDelta?: number;
    vkCode?: number;
    scanCode?: number;
    shiftDown?: boolean;
    targetMasterPid?: number;
  }): Promise<void> {
    if (process.platform !== 'win32' || !this.proc) return;
    try {
      this.proc.stdin.write(
        `${JSON.stringify({
          cmd: 'replay',
          msg: opts.msg,
          normX: opts.normX ?? 0.5,
          normY: opts.normY ?? 0.1,
          wheelDelta: opts.wheelDelta ?? 0,
          vkCode: opts.vkCode ?? 0,
          scanCode: opts.scanCode ?? 0,
          shiftDown: Boolean(opts.shiftDown),
          targetMasterPid: opts.targetMasterPid ?? 0,
        })}\n`
      );
    } catch {
      // ignore
    }
  }

  public async stopHooks(): Promise<void> {
    if (process.platform !== 'win32' || !this.proc) return;
    try {
      this.proc.stdin.write(`${JSON.stringify({ cmd: 'stop' })}\n`);
    } catch {
      // ignore
    }
  }

  public close(): void {
    if (this.proc) {
      try {
        this.proc.stdin.write(`${JSON.stringify({ cmd: 'stop' })}\n`);
        this.proc.stdin.end();
        this.proc.kill();
      } catch {
        // ignore
      }
      this.proc = null;
      this.readyPromise = null;
    }
    if (this.scriptFilePath && fs.existsSync(this.scriptFilePath)) {
      try {
        fs.unlinkSync(this.scriptFilePath);
      } catch {
        // ignore
      }
      this.scriptFilePath = null;
    }
  }
}
