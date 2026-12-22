using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;

namespace Yapp
{
    // Yapp helper: one small background process that owns the Windows pieces
    // Electron cannot do cleanly on its own.
    //
    //   stdout: READY <0|1>, DOWN, UP, CANCEL, LEVEL <0-1000>, MICS_BEGIN,
    //           MIC <index> <base64 name>, MICS_END, RECSTARTED, RECSTOPPED,
    //           RECERROR <why>, PASTED, PASTEERR <why>, COPIED, COPYERR <why>,
    //           FOREGROUND <base64 exe\tname\ttitle>, SELECTION <base64 text>,
    //           SELECTION_EMPTY, ERROR <why>
    //   stdin:  SETKEY <vk,vk>, MICS, RECSTART <base64 path> <device>, RECSTOP,
    //           CANCELARM <0|1>, PASTE <base64 text>, COPY <base64 text>,
    //           GETSELECTION, ENTER, TAB, QUIT
    //
    // Talk-key downs/ups and Esc are swallowed only when they belong to the
    // configured talk chord while a recording is armed.
    static class Emitter
    {
        static readonly object Gate = new object();
        static readonly Queue<string> Pending = new Queue<string>();
        static readonly AutoResetEvent Signal = new AutoResetEvent(false);
        static Thread writer;
        static volatile bool running;

        public static void Start()
        {
            if (writer != null) return;
            running = true;
            writer = new Thread(WriteLoop);
            writer.IsBackground = true;
            writer.Start();
        }

        public static void Stop()
        {
            running = false;
            Signal.Set();
        }

        public static void Emit(string line)
        {
            lock (Gate)
            {
                Pending.Enqueue(line);
                if (Pending.Count > 1000) Pending.Dequeue();
            }
            Signal.Set();
        }

        static void WriteLoop()
        {
            while (running)
            {
                Signal.WaitOne(150);
                Drain();
            }
            Drain();
        }

        static void Drain()
        {
            while (true)
            {
                string line;
                lock (Gate)
                {
                    if (Pending.Count == 0) return;
                    line = Pending.Dequeue();
                }
                try
                {
                    Console.Out.Write(line);
                    Console.Out.Write("\n");
                    Console.Out.Flush();
                }
                catch { }
            }
        }
    }

    static class KeyboardHook
    {
        delegate IntPtr HookProc(int nCode, IntPtr wParam, IntPtr lParam);

        [StructLayout(LayoutKind.Sequential)]
        struct KBDLLHOOKSTRUCT
        {
            public uint vkCode, scanCode, flags, time;
            public IntPtr dwExtraInfo;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct POINT { public int x, y; }

        [StructLayout(LayoutKind.Sequential)]
        struct MSG
        {
            public IntPtr hwnd;
            public uint message;
            public IntPtr wParam, lParam;
            public uint time;
            public POINT pt;
        }

        [DllImport("user32.dll", SetLastError = true)]
        static extern IntPtr SetWindowsHookEx(int idHook, HookProc lpfn, IntPtr hMod, uint dwThreadId);
        [DllImport("user32.dll")]
        static extern bool UnhookWindowsHookEx(IntPtr hhk);
        [DllImport("user32.dll")]
        static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);
        [DllImport("user32.dll")]
        static extern int GetMessage(out MSG lpMsg, IntPtr hWnd, uint wMsgFilterMin, uint wMsgFilterMax);
        [DllImport("user32.dll")]
        static extern bool TranslateMessage(ref MSG lpMsg);
        [DllImport("user32.dll")]
        static extern IntPtr DispatchMessage(ref MSG lpMsg);
        [DllImport("user32.dll")]
        static extern bool PostThreadMessage(uint idThread, uint msg, IntPtr wParam, IntPtr lParam);
        [DllImport("kernel32.dll")]
        static extern uint GetCurrentThreadId();
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        static extern IntPtr GetModuleHandle(string lpModuleName);

        const int WH_KEYBOARD_LL = 13;
        const uint WM_QUIT = 0x0012;
        const uint WM_KEYDOWN = 0x0100, WM_KEYUP = 0x0101, WM_SYSKEYDOWN = 0x0104, WM_SYSKEYUP = 0x0105;
        const int VK_ESCAPE = 0x1B;
        const uint LLKHF_INJECTED = 0x10;

        static readonly object Gate = new object();
        static HookProc proc;
        static IntPtr hook = IntPtr.Zero;
        static uint hookThreadId;
        static Thread thread;
        static volatile bool hookReady;
        static volatile bool running;
        static int[] keys = new int[0];
        static readonly HashSet<int> down = new HashSet<int>();
        static readonly HashSet<int> swallowed = new HashSet<int>();
        static bool active;
        static bool escSwallowed;
        static volatile bool cancelArmed;

        public static bool Available { get { return hook != IntPtr.Zero; } }

        public static void SetKeys(int[] vks)
        {
            lock (Gate)
            {
                keys = vks ?? new int[0];
                down.Clear();
                swallowed.Clear();
                active = false;
            }
        }

        public static void SetCancelArmed(bool on)
        {
            cancelArmed = on;
        }

        public static void Start()
        {
            if (thread != null) return;
            proc = Callback;
            thread = new Thread(Run);
            thread.IsBackground = true;
            thread.Start();
            for (int i = 0; i < 80 && !hookReady; i++) Thread.Sleep(10);
        }

        public static void Stop()
        {
            running = false;
            if (hookThreadId != 0) PostThreadMessage(hookThreadId, WM_QUIT, IntPtr.Zero, IntPtr.Zero);
        }

        static void Run()
        {
            hookThreadId = GetCurrentThreadId();
            hook = SetWindowsHookEx(WH_KEYBOARD_LL, proc, GetModuleHandle(null), 0);
            hookReady = true;
            if (hook == IntPtr.Zero)
            {
                Emitter.Emit("ERROR hook " + Marshal.GetLastWin32Error());
                return;
            }
            running = true;
            MSG msg;
            while (running)
            {
                int r = GetMessage(out msg, IntPtr.Zero, 0, 0);
                if (r == 0 || r == -1) break;
                TranslateMessage(ref msg);
                DispatchMessage(ref msg);
            }
            if (hook != IntPtr.Zero)
            {
                UnhookWindowsHookEx(hook);
                hook = IntPtr.Zero;
            }
        }

        static bool IsModifier(int vk)
        {
            return (vk >= 0x10 && vk <= 0x12) || (vk >= 0xA0 && vk <= 0xA5) || vk == 0x5B || vk == 0x5C;
        }

        static bool InChord(int[] chord, int vk)
        {
            for (int i = 0; i < chord.Length; i++) if (chord[i] == vk) return true;
            return false;
        }

        static bool AllHeld(int[] chord)
        {
            for (int i = 0; i < chord.Length; i++) if (!down.Contains(chord[i])) return false;
            return true;
        }

        static IntPtr Callback(int nCode, IntPtr wParam, IntPtr lParam)
        {
            try
            {
                if (nCode >= 0)
                {
                    KBDLLHOOKSTRUCT k = (KBDLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(KBDLLHOOKSTRUCT));
                    if ((k.flags & LLKHF_INJECTED) == 0)
                    {
                        uint msg = unchecked((uint)wParam.ToInt64());
                        bool isDown = msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN;
                        bool isUp = msg == WM_KEYUP || msg == WM_SYSKEYUP;
                        if (isDown || isUp)
                        {
                            bool swallow = false;
                            int vk = (int)k.vkCode;
                            lock (Gate)
                            {
                                int[] chord = keys;
                                if (chord.Length > 0 && InChord(chord, vk))
                                {
                                    if (isDown)
                                    {
                                        down.Add(vk);
                                        // Swallow printable keys so the talk key never types into the focused app.
                                        if (!IsModifier(vk))
                                        {
                                            bool othersHeld = true;
                                            for (int i = 0; i < chord.Length; i++)
                                            {
                                                if (chord[i] != vk && !down.Contains(chord[i])) { othersHeld = false; break; }
                                            }
                                            if (othersHeld)
                                            {
                                                swallowed.Add(vk);
                                                swallow = true;
                                            }
                                        }
                                        if (AllHeld(chord) && !active)
                                        {
                                            active = true;
                                            Emitter.Emit("DOWN");
                                        }
                                    }
                                    else
                                    {
                                        down.Remove(vk);
                                        if (swallowed.Remove(vk)) swallow = true;
                                        if (active)
                                        {
                                            active = false;
                                            Emitter.Emit("UP");
                                        }
                                    }
                                }
                                else if (vk == VK_ESCAPE && cancelArmed && isDown)
                                {
                                    escSwallowed = true;
                                    swallow = true;
                                    Emitter.Emit("CANCEL");
                                }
                                else if (vk == VK_ESCAPE && escSwallowed && isUp)
                                {
                                    escSwallowed = false;
                                    swallow = true;
                                }
                            }
                            if (swallow) return (IntPtr)1;
                        }
                    }
                }
            }
            catch { }
            return CallNextHookEx(hook, nCode, wParam, lParam);
        }
    }

    static class Recorder
    {
        [StructLayout(LayoutKind.Sequential)]
        struct WAVEFORMATEX
        {
            public ushort wFormatTag, nChannels;
            public uint nSamplesPerSec, nAvgBytesPerSec;
            public ushort nBlockAlign, wBitsPerSample, cbSize;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct WAVEHDR
        {
            public IntPtr lpData;
            public uint dwBufferLength, dwBytesRecorded;
            public IntPtr dwUser;
            public uint dwFlags, dwLoops;
            public IntPtr lpNext, reserved;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        struct WAVEINCAPS
        {
            public ushort wMid, wPid;
            public uint vDriverVersion;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)]
            public string szPname;
            public uint dwFormats;
            public ushort wChannels, wReserved1;
        }

        [DllImport("winmm.dll")]
        static extern uint waveInGetNumDevs();
        [DllImport("winmm.dll", CharSet = CharSet.Unicode)]
        static extern uint waveInGetDevCapsW(UIntPtr uDeviceID, ref WAVEINCAPS lpCaps, uint cbCaps);
        [DllImport("winmm.dll")]
        static extern uint waveInOpen(out IntPtr hwi, UIntPtr uDeviceID, ref WAVEFORMATEX pwfx, IntPtr dwCallback, IntPtr dwInstance, uint fdwOpen);
        [DllImport("winmm.dll")]
        static extern uint waveInPrepareHeader(IntPtr hwi, IntPtr pwh, uint cbwh);
        [DllImport("winmm.dll")]
        static extern uint waveInUnprepareHeader(IntPtr hwi, IntPtr pwh, uint cbwh);
        [DllImport("winmm.dll")]
        static extern uint waveInAddBuffer(IntPtr hwi, IntPtr pwh, uint cbwh);
        [DllImport("winmm.dll")]
        static extern uint waveInStart(IntPtr hwi);
        [DllImport("winmm.dll")]
        static extern uint waveInStop(IntPtr hwi);
        [DllImport("winmm.dll")]
        static extern uint waveInReset(IntPtr hwi);
        [DllImport("winmm.dll")]
        static extern uint waveInClose(IntPtr hwi);

        const int RATE = 16000;
        const int CHANNELS = 1;
        const int BLOCK_ALIGN = 2;
        const int AVG_BYTES = RATE * BLOCK_ALIGN;
        const int BUFFERS = 4;
        const int BUFFER_MS = 100;
        const int BYTES_PER_BUFFER = AVG_BYTES * BUFFER_MS / 1000;
        const uint CALLBACK_EVENT = 0x00050000;
        const uint WHDR_DONE = 0x00000001;

        static readonly UIntPtr WAVE_MAPPER = IntPtr.Size == 8 ? new UIntPtr(ulong.MaxValue) : new UIntPtr(uint.MaxValue);
        static readonly object Gate = new object();

        static IntPtr devHandle = IntPtr.Zero;
        static AutoResetEvent bufferEvent;
        static int devIndex = -1;
        static IntPtr hwi = IntPtr.Zero;
        static IntPtr[] hdrs;
        static IntPtr[] datas;
        static Thread captureThread;
        static FileStream file;
        static volatile bool stopRequested;
        static volatile bool resetDone;
        static long dataBytes;
        static long lastLevelTick;
        static int peakWindow;
        static int startedAt;
        static volatile bool watchdogFired;

        public static void EmitDevices()
        {
            Emitter.Emit("MICS_BEGIN");
            uint count = waveInGetNumDevs();
            uint size = (uint)Marshal.SizeOf(typeof(WAVEINCAPS));
            for (uint i = 0; i < count; i++)
            {
                WAVEINCAPS caps = new WAVEINCAPS();
                if (waveInGetDevCapsW(new UIntPtr(i), ref caps, size) == 0)
                {
                    string name = (caps.szPname ?? "").Trim();
                    Emitter.Emit("MIC " + i + " " + Convert.ToBase64String(Encoding.UTF8.GetBytes(name)));
                }
            }
            Emitter.Emit("MICS_END");
        }

        // Opening a waveIn device costs several hundred milliseconds on many
        // PCs, so keep the device open between dictations (like a warm mic)
        // and only start/stop the stream per recording.
        static bool EnsureDeviceOpen(int wanted)
        {
            if (devHandle != IntPtr.Zero && devIndex == wanted) return true;
            CloseDevice();

            WAVEFORMATEX wfx = new WAVEFORMATEX();
            wfx.wFormatTag = 1;
            wfx.nChannels = CHANNELS;
            wfx.nSamplesPerSec = RATE;
            wfx.nAvgBytesPerSec = AVG_BYTES;
            wfx.nBlockAlign = BLOCK_ALIGN;
            wfx.wBitsPerSample = 16;
            wfx.cbSize = 0;

            AutoResetEvent ev = new AutoResetEvent(false);
            IntPtr handle;
            UIntPtr dev = wanted >= 0 ? new UIntPtr((uint)wanted) : WAVE_MAPPER;
            uint rc = waveInOpen(out handle, dev, ref wfx, ev.SafeWaitHandle.DangerousGetHandle(), IntPtr.Zero, CALLBACK_EVENT);
            if (rc != 0)
            {
                ev.Close();
                throw new Exception("Microphone unavailable (" + ErrorName(rc) + ")");
            }
            devHandle = handle;
            bufferEvent = ev;
            devIndex = wanted;
            return true;
        }

        static void CloseDevice()
        {
            if (devHandle != IntPtr.Zero)
            {
                try { waveInClose(devHandle); } catch { }
                devHandle = IntPtr.Zero;
            }
            if (bufferEvent != null)
            {
                try { bufferEvent.Close(); } catch { }
                bufferEvent = null;
            }
            devIndex = -1;
        }

        public static void Warm(int wanted)
        {
            lock (Gate)
            {
                if (hwi != IntPtr.Zero) return;
                try
                {
                    EnsureDeviceOpen(wanted);
                    Emitter.Emit("WARMED " + wanted);
                }
                catch (Exception ex)
                {
                    CloseDevice();
                    Emitter.Emit("ERROR warm " + ex.Message);
                }
            }
        }

        public static void Start(string path, int deviceIndex)
        {
            lock (Gate)
            {
                if (hwi != IntPtr.Zero) StopLocked(false);
                Exception lastError = null;
                int[] attempts = deviceIndex >= 0 ? new int[] { deviceIndex, -1 } : new int[] { -1 };
                for (int a = 0; a < attempts.Length; a++)
                {
                    try
                    {
                        EnsureDeviceOpen(attempts[a]);
                        StartLocked(path);
                        Emitter.Emit("RECSTARTED");
                        return;
                    }
                    catch (Exception ex)
                    {
                        lastError = ex;
                        CloseDevice();
                        if (attempts[a] >= 0) Emitter.Emit("ERROR device " + attempts[a] + " failed, using default: " + ex.Message);
                    }
                }
                Emitter.Emit("RECERROR " + (lastError != null ? lastError.Message : "microphone unavailable"));
            }
        }

        public static void Stop()
        {
            lock (Gate)
            {
                if (hwi == IntPtr.Zero)
                {
                    Emitter.Emit("RECSTOPPED");
                    return;
                }
                StopLocked(true);
            }
        }

        public static void Shutdown()
        {
            lock (Gate)
            {
                if (hwi != IntPtr.Zero) StopLocked(false);
                CloseDevice();
            }
        }

        static void StartLocked(string path)
        {
            int hdrSize = Marshal.SizeOf(typeof(WAVEHDR));
            IntPtr[] headerPtrs = new IntPtr[BUFFERS];
            IntPtr[] dataPtrs = new IntPtr[BUFFERS];
            FileStream fs = null;
            int prepared = 0;
            try
            {
                bufferEvent.Reset();
                for (int i = 0; i < BUFFERS; i++)
                {
                    dataPtrs[i] = Marshal.AllocHGlobal(BYTES_PER_BUFFER);
                    WAVEHDR h = new WAVEHDR();
                    h.lpData = dataPtrs[i];
                    h.dwBufferLength = (uint)BYTES_PER_BUFFER;
                    headerPtrs[i] = Marshal.AllocHGlobal(hdrSize);
                    Marshal.StructureToPtr(h, headerPtrs[i], false);
                    uint rc = waveInPrepareHeader(devHandle, headerPtrs[i], (uint)hdrSize);
                    if (rc != 0) throw new Exception("Could not prepare audio buffer (" + ErrorName(rc) + ")");
                    prepared++;
                    rc = waveInAddBuffer(devHandle, headerPtrs[i], (uint)hdrSize);
                    if (rc != 0) throw new Exception("Microphone unavailable (" + ErrorName(rc) + ")");
                }

                fs = new FileStream(path, FileMode.Create, FileAccess.ReadWrite, FileShare.Read);
                fs.Write(new byte[44], 0, 44);
                fs.Flush();

                hwi = devHandle;
                hdrs = headerPtrs;
                datas = dataPtrs;
                file = fs;
                dataBytes = 0;
                lastLevelTick = 0;
                peakWindow = 0;
                stopRequested = false;
                resetDone = false;
                watchdogFired = false;
                startedAt = Environment.TickCount;

                uint startRc = waveInStart(devHandle);
                if (startRc != 0) throw new Exception("Could not start recording (" + ErrorName(startRc) + ")");

                captureThread = new Thread(CaptureLoop);
                captureThread.IsBackground = true;
                captureThread.Start();
            }
            catch
            {
                try { waveInReset(devHandle); } catch { }
                for (int i = 0; i < prepared; i++)
                {
                    try { waveInUnprepareHeader(devHandle, headerPtrs[i], (uint)hdrSize); } catch { }
                }
                for (int i = 0; i < BUFFERS; i++)
                {
                    if (headerPtrs[i] != IntPtr.Zero) Marshal.FreeHGlobal(headerPtrs[i]);
                    if (dataPtrs[i] != IntPtr.Zero) Marshal.FreeHGlobal(dataPtrs[i]);
                }
                if (fs != null) { try { fs.Close(); } catch { } }
                try { if (File.Exists(path)) File.Delete(path); } catch { }
                hwi = IntPtr.Zero;
                hdrs = null;
                datas = null;
                file = null;
                throw;
            }
        }

        static void CaptureLoop()
        {
            AutoResetEvent ev = bufferEvent;
            IntPtr[] hp = hdrs;
            IntPtr[] dp = datas;
            int hdrSize = Marshal.SizeOf(typeof(WAVEHDR));
            // WinMM owns the header flags (WHDR_PREPARED / WHDR_DONE / WHDR_INQUEUE),
            // so never rewrite them. Track locally which buffers we already drained.
            bool[] drained = new bool[hp.Length];
            try
            {
                while (true)
                {
                    ev.WaitOne(60);
                    for (int i = 0; i < hp.Length; i++)
                    {
                        if (drained[i]) continue;
                        WAVEHDR h = (WAVEHDR)Marshal.PtrToStructure(hp[i], typeof(WAVEHDR));
                        if ((h.dwFlags & WHDR_DONE) == 0) continue;
                        int bytes = (int)Math.Min(h.dwBytesRecorded, h.dwBufferLength);
                        if (bytes > 0 && file != null)
                        {
                            byte[] chunk = new byte[bytes];
                            Marshal.Copy(dp[i], chunk, 0, bytes);
                            file.Write(chunk, 0, bytes);
                            dataBytes += bytes;
                            TrackPeak(chunk, bytes);
                        }
                        drained[i] = true;
                        if (!stopRequested)
                        {
                            uint rearm = waveInAddBuffer(hwi, hp[i], (uint)hdrSize);
                            if (rearm == 0) drained[i] = false;
                            else Emitter.Emit("ERROR rearm " + ErrorName(rearm));
                        }
                    }
                    if (!watchdogFired && dataBytes == 0 && unchecked(Environment.TickCount - startedAt) > 4000)
                    {
                        watchdogFired = true;
                        Emitter.Emit("RECERROR No audio from the microphone. Check that it is muted or in use.");
                        ThreadPool.QueueUserWorkItem(delegate { try { Stop(); } catch { } });
                    }
                    if (stopRequested && resetDone) break;
                }
            }
            catch (Exception ex)
            {
                Emitter.Emit("ERROR capture " + ex.Message);
            }
        }

        static void StopLocked(bool emit)
        {
            stopRequested = true;
            try { waveInStop(hwi); } catch { }
            try { waveInReset(hwi); } catch { }
            resetDone = true;
            try { if (bufferEvent != null) bufferEvent.Set(); } catch { }
            if (captureThread != null && captureThread.IsAlive) captureThread.Join(2000);

            int hdrSize = Marshal.SizeOf(typeof(WAVEHDR));
            if (hdrs != null)
            {
                for (int i = 0; i < hdrs.Length; i++)
                {
                    try { waveInUnprepareHeader(hwi, hdrs[i], (uint)hdrSize); } catch { }
                    if (hdrs[i] != IntPtr.Zero) Marshal.FreeHGlobal(hdrs[i]);
                    if (datas[i] != IntPtr.Zero) Marshal.FreeHGlobal(datas[i]);
                }
            }
            FinishWav();
            // Keep devHandle / bufferEvent open so the next recording starts instantly.
            hwi = IntPtr.Zero;
            hdrs = null;
            datas = null;
            file = null;
            captureThread = null;
            stopRequested = false;
            resetDone = false;
            if (emit) Emitter.Emit("RECSTOPPED");
        }

        static void FinishWav()
        {
            if (file == null) return;
            try
            {
                file.Seek(0, SeekOrigin.Begin);
                using (BinaryWriter w = new BinaryWriter(file, Encoding.ASCII, true))
                {
                    w.Write(Encoding.ASCII.GetBytes("RIFF"));
                    w.Write((uint)(36 + dataBytes));
                    w.Write(Encoding.ASCII.GetBytes("WAVE"));
                    w.Write(Encoding.ASCII.GetBytes("fmt "));
                    w.Write((uint)16);
                    w.Write((ushort)1);
                    w.Write((ushort)CHANNELS);
                    w.Write((uint)RATE);
                    w.Write((uint)AVG_BYTES);
                    w.Write((ushort)BLOCK_ALIGN);
                    w.Write((ushort)16);
                    w.Write(Encoding.ASCII.GetBytes("data"));
                    w.Write((uint)dataBytes);
                    w.Flush();
                }
                file.Flush();
            }
            catch (Exception ex)
            {
                Emitter.Emit("ERROR wav " + ex.Message);
            }
            finally
            {
                try { file.Close(); } catch { }
            }
        }

        static void TrackPeak(byte[] data, int bytes)
        {
            int peak = 0;
            for (int i = 0; i + 1 < bytes; i += 2)
            {
                short sample = (short)(data[i] | (data[i + 1] << 8));
                int abs = sample < 0 ? -(int)sample : (int)sample;
                if (abs > peak) peak = abs;
            }
            if (peak > peakWindow) peakWindow = peak;
            long now = Environment.TickCount;
            if (unchecked(now - lastLevelTick) >= 45)
            {
                lastLevelTick = now;
                int level = (int)Math.Min(1000, Math.Round(peakWindow / 32768.0 * 1000.0));
                peakWindow = 0;
                Emitter.Emit("LEVEL " + level);
            }
        }

        static string ErrorName(uint code)
        {
            switch (code)
            {
                case 2: return "unknown device";
                case 4:
                case 5: return "no audio device";
                case 6: return "out of memory";
                case 7: return "not supported";
                case 11: return "device busy";
                case 32: return "unsupported format";
                default: return "error " + code;
            }
        }
    }

    static class ForegroundTracker
    {
        [DllImport("user32.dll")]
        static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")]
        static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int max);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        static extern int GetWindowTextLength(IntPtr hWnd);

        static int ownPid;
        static volatile bool running;
        static Thread thread;
        static string last = "";

        public static void SetOwnPid(int pid) { ownPid = pid; }

        public static void Start()
        {
            if (thread != null) return;
            running = true;
            thread = new Thread(Poll);
            thread.IsBackground = true;
            thread.Start();
        }

        public static void Stop() { running = false; }

        static void Poll()
        {
            while (running)
            {
                try
                {
                    IntPtr hwnd = GetForegroundWindow();
                    if (hwnd != IntPtr.Zero)
                    {
                        uint pid;
                        GetWindowThreadProcessId(hwnd, out pid);
                        if (pid != 0 && (int)pid != ownPid)
                        {
                            string name = "";
                            try
                            {
                                using (Process p = Process.GetProcessById((int)pid)) name = p.ProcessName;
                            }
                            catch { }
                            if (name.Length > 0)
                            {
                                int len = GetWindowTextLength(hwnd);
                                StringBuilder sb = new StringBuilder(Math.Min(Math.Max(len, 0), 300) + 2);
                                try { GetWindowText(hwnd, sb, sb.Capacity); } catch { }
                                string title = sb.ToString().Replace("\r", " ").Replace("\n", " ").Trim();
                                if (title.Length > 200) title = title.Substring(0, 200);
                                string exe = name + ".exe";
                                string info = exe + "\t" + name + "\t" + title;
                                if (info != last)
                                {
                                    last = info;
                                    Emitter.Emit("FOREGROUND " + Convert.ToBase64String(Encoding.UTF8.GetBytes(info)));
                                }
                            }
                        }
                    }
                }
                catch { }
                Thread.Sleep(180);
            }
        }
    }

    static class InputSender
    {
        [StructLayout(LayoutKind.Sequential)]
        struct MOUSEINPUT { public int dx, dy; public uint mouseData, dwFlags, time; public IntPtr dwExtraInfo; }

        [StructLayout(LayoutKind.Sequential)]
        struct KEYBDINPUT { public ushort wVk, wScan; public uint dwFlags, time; public IntPtr dwExtraInfo; }

        [StructLayout(LayoutKind.Explicit)]
        struct INPUTUNION
        {
            [FieldOffset(0)] public MOUSEINPUT mi;
            [FieldOffset(0)] public KEYBDINPUT ki;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct INPUT { public uint type; public INPUTUNION u; }

        [DllImport("user32.dll", SetLastError = true)]
        static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);

        const uint INPUT_KEYBOARD = 1;
        const uint KEYEVENTF_KEYUP = 0x0002;
        const ushort VK_CONTROL = 0x11, VK_V = 0x56, VK_RETURN = 0x0D, VK_TAB = 0x09;
        static readonly IntPtr Marker = new IntPtr(0x59415050);

        public static string GetClipboardText()
        {
            string result = null;
            Thread t = new Thread(delegate()
            {
                try
                {
                    result = Clipboard.ContainsText(TextDataFormat.UnicodeText)
                        ? Clipboard.GetText(TextDataFormat.UnicodeText)
                        : "";
                }
                catch { result = null; }
            });
            t.SetApartmentState(ApartmentState.STA);
            t.IsBackground = true;
            t.Start();
            if (!t.Join(1200)) return null;
            return result;
        }

        // Ctrl+C is the only selection API that works across most Windows apps.
        // Restore the old clipboard when nothing was copied so an empty selection
        // never turns into unrelated clipboard data.
        public static string CopySelection()
        {
            string before = GetClipboardText();
            Send(new INPUT[] { Key(VK_CONTROL, false), Key(0x43, false), Key(0x43, true), Key(VK_CONTROL, true) });
            Thread.Sleep(140);
            string after = GetClipboardText();
            if (after == null || after.Length == 0 || after == before)
            {
                if (after == null || after != before)
                {
                    if (before != null && before.Length > 0) SetClipboard(before);
                }
                return null;
            }
            if (after.IndexOf('\0') >= 0) after = after.Replace("\0", "");
            if (after.Trim().Length == 0)
            {
                if (before != null && before.Length > 0) SetClipboard(before);
                return null;
            }
            return after;
        }

        public static bool SetClipboard(string text)
        {
            bool ok = false;
            for (int attempt = 0; attempt < 8 && !ok; attempt++)
            {
                Exception error = null;
                Thread t = new Thread(delegate()
                {
                    try { Clipboard.SetText(text, TextDataFormat.UnicodeText); }
                    catch (Exception ex) { error = ex; }
                });
                t.SetApartmentState(ApartmentState.STA);
                t.IsBackground = true;
                t.Start();
                bool finished = t.Join(1500);
                if (finished && error == null) ok = true;
                else Thread.Sleep(35);
            }
            return ok;
        }

        static INPUT Key(ushort vk, bool up)
        {
            INPUT input = new INPUT();
            input.type = INPUT_KEYBOARD;
            input.u.ki.wVk = vk;
            input.u.ki.wScan = 0;
            input.u.ki.dwFlags = up ? KEYEVENTF_KEYUP : 0;
            input.u.ki.time = 0;
            input.u.ki.dwExtraInfo = Marker;
            return input;
        }

        static void Send(INPUT[] inputs)
        {
            SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT)));
        }

        public static void Tap(ushort vk)
        {
            Send(new INPUT[] { Key(vk, false), Key(vk, true) });
        }

        public static bool Paste(string text)
        {
            if (!SetClipboard(text)) return false;
            Thread.Sleep(45);
            Send(new INPUT[] { Key(VK_CONTROL, false), Key(VK_V, false), Key(VK_V, true), Key(VK_CONTROL, true) });
            return true;
        }
    }

    static class Program
    {
        static volatile bool quitting;

        static int Main(string[] args)
        {
            try { Console.OutputEncoding = new UTF8Encoding(false); } catch { }
            try { Console.InputEncoding = new UTF8Encoding(false); } catch { }

            int ownPid = 0;
            if (args != null && args.Length > 0) int.TryParse(args[0], out ownPid);
            ForegroundTracker.SetOwnPid(ownPid);
            Emitter.Start();
            KeyboardHook.Start();
            ForegroundTracker.Start();
            Emitter.Emit("READY " + (KeyboardHook.Available ? "1" : "0"));

            Thread warm = new Thread(delegate() { Recorder.Warm(-1); });
            warm.IsBackground = true;
            warm.Start();

            try
            {
                string line;
                while (!quitting && (line = Console.In.ReadLine()) != null)
                {
                    line = line.Trim();
                    if (line.Length > 0) HandleLine(line);
                }
            }
            catch { }

            try { ForegroundTracker.Stop(); } catch { }
            try { KeyboardHook.Stop(); } catch { }
            try { Recorder.Shutdown(); } catch { }
            Emitter.Stop();
            Thread.Sleep(80);
            return 0;
        }

        static string DecodeBase64(string value)
        {
            return Encoding.UTF8.GetString(Convert.FromBase64String(value));
        }

        static void HandleLine(string line)
        {
            try
            {
                if (line.StartsWith("SETKEY "))
                {
                    string[] parts = line.Substring(7).Split(new char[] { ',' }, StringSplitOptions.RemoveEmptyEntries);
                    List<int> vks = new List<int>();
                    for (int i = 0; i < parts.Length; i++)
                    {
                        int vk;
                        if (int.TryParse(parts[i].Trim(), out vk) && vk > 0 && vk < 256) vks.Add(vk);
                    }
                    KeyboardHook.SetKeys(vks.ToArray());
                }
                else if (line == "MICS")
                {
                    Recorder.EmitDevices();
                }
                else if (line.StartsWith("WARM "))
                {
                    int device = -1;
                    int.TryParse(line.Substring(5).Trim(), out device);
                    Thread warm = new Thread(delegate() { Recorder.Warm(device); });
                    warm.IsBackground = true;
                    warm.Start();
                }
                else if (line.StartsWith("RECSTART "))
                {
                    string[] parts = line.Substring(8).Trim().Split(new char[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
                    if (parts.Length == 0) return;
                    string path = DecodeBase64(parts[0]);
                    int device = -1;
                    if (parts.Length > 1) int.TryParse(parts[1], out device);
                    Recorder.Start(path, device);
                }
                else if (line == "RECSTOP")
                {
                    Recorder.Stop();
                }
                else if (line.StartsWith("CANCELARM "))
                {
                    KeyboardHook.SetCancelArmed(line.EndsWith("1"));
                }
                else if (line.StartsWith("PASTE "))
                {
                    string text = DecodeBase64(line.Substring(6));
                    Emitter.Emit(InputSender.Paste(text) ? "PASTED" : "PASTEERR clipboard busy");
                }
                else if (line.StartsWith("COPY "))
                {
                    string text = DecodeBase64(line.Substring(5));
                    Emitter.Emit(InputSender.SetClipboard(text) ? "COPIED" : "COPYERR clipboard busy");
                }
                else if (line == "GETSELECTION")
                {
                    string selected = InputSender.CopySelection();
                    if (selected == null) Emitter.Emit("SELECTION_EMPTY");
                    else Emitter.Emit("SELECTION " + Convert.ToBase64String(Encoding.UTF8.GetBytes(selected)));
                }
                else if (line == "ENTER")
                {
                    InputSender.Tap(0x0D);
                }
                else if (line == "TAB")
                {
                    InputSender.Tap(0x09);
                }
                else if (line == "QUIT")
                {
                    quitting = true;
                }
            }
            catch (Exception ex)
            {
                Emitter.Emit("ERROR " + ex.Message);
            }
        }
    }
}
