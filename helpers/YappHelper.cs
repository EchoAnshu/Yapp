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
    //   stdout: READY <0|1>, DOWN [base64 exe\u001fname\u001ftitle\u001fpid\u001fhwnd],
    //           UP, CANCEL, LEVEL <0-1000>, MICS_BEGIN, MIC <index> <base64 name>,
    //           MICS_END, RECSTARTED, RECSTOPPED, RECERROR <why>, PASTED [id],
    //           PASTEERR [id] <why>, COPIED [id], COPYERR [id] <why>,
    //           TARGET <id> [base64 target], CURRENT <id> [base64 target],
    //           FOCUSED <id>, FOCUSERR <id> <why>, UNDONE <id>,
    //           FOREGROUND <base64 exe\tname\ttitle>, SELECTION <base64 text>,
    //           SELECTION_EMPTY, ERROR <why>
    //   stdin:  SETKEY <vk,vk>, MICS, RECSTART <base64 path> <device>, RECSTOP,
    //           CANCELARM <0|1>, TARGET <id>, CURRENT <id>, FOCUS <id> <base64 target>,
    //           PASTE [-s] [id] <base64 text>, COPY [id] <base64 text>,
    //           GETSELECTION, ENTER, TAB, UNDO [id], CUE <start|stop>, QUIT
    //           (-s pastes with Ctrl+Shift+V for terminals)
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
                                            string target = ForegroundTracker.CaptureEncoded();
                                            Emitter.Emit(target.Length > 0 ? "DOWN " + target : "DOWN");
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
        [DllImport("user32.dll")]
        static extern bool IsWindow(IntPtr hWnd);
        [DllImport("user32.dll")]
        static extern bool IsIconic(IntPtr hWnd);
        [DllImport("user32.dll")]
        static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
        [DllImport("user32.dll")]
        static extern bool BringWindowToTop(IntPtr hWnd);
        [DllImport("user32.dll")]
        static extern bool SetForegroundWindow(IntPtr hWnd);
        [DllImport("user32.dll")]
        static extern void SwitchToThisWindow(IntPtr hWnd, bool fAltTab);
        [DllImport("user32.dll")]
        static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);
        [DllImport("kernel32.dll")]
        static extern uint GetCurrentThreadId();

        public class TargetInfo
        {
            public string Exe = "";
            public string Name = "";
            public string Title = "";
            public int Pid = 0;
            public IntPtr Hwnd = IntPtr.Zero;
        }

        static int ownPid;
        static volatile bool running;
        static Thread thread;
        static string last = "";
        static readonly object CaptureGate = new object();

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

        static string SeparateTitle(string value)
        {
            string title = (value ?? "").Replace("\r", " ").Replace("\n", " ").Replace("\u001f", " ").Trim();
            if (title.Length > 280) title = title.Substring(0, 280);
            return title;
        }

        // Returns the foreground window unless Yapp itself owns it.
        public static TargetInfo Capture()
        {
            try
            {
                IntPtr hwnd = GetForegroundWindow();
                if (hwnd == IntPtr.Zero) return null;
                uint pid;
                GetWindowThreadProcessId(hwnd, out pid);
                if (pid == 0 || (int)pid == ownPid) return null;
                TargetInfo target = new TargetInfo();
                target.Hwnd = hwnd;
                target.Pid = (int)pid;
                try
                {
                    using (Process p = Process.GetProcessById((int)pid))
                    {
                        target.Name = p.ProcessName ?? "";
                        try { target.Exe = p.MainModule.FileName ?? ""; }
                        catch { }
                    }
                }
                catch { }
                if (target.Name.Length == 0)
                {
                    try
                    {
                        using (Process p = Process.GetProcessById((int)pid)) target.Name = p.ProcessName ?? "";
                    }
                    catch { }
                }
                if (target.Name.Length == 0) return null;
                if (target.Exe.Length == 0) target.Exe = target.Name + ".exe";
                int len = GetWindowTextLength(hwnd);
                StringBuilder sb = new StringBuilder(Math.Min(Math.Max(len, 0), 400) + 2);
                try { GetWindowText(hwnd, sb, sb.Capacity); } catch { }
                target.Title = SeparateTitle(sb.ToString());
                return target;
            }
            catch { return null; }
        }

        public static string Encode(TargetInfo target)
        {
            if (target == null) return "";
            string payload = target.Exe + "\u001f" + target.Name + "\u001f" + target.Title
                + "\u001f" + target.Pid.ToString() + "\u001f" + target.Hwnd.ToInt64().ToString();
            return Convert.ToBase64String(Encoding.UTF8.GetBytes(payload));
        }

        public static string CaptureEncoded()
        {
            lock (CaptureGate)
            {
                return Encode(Capture());
            }
        }

        public static TargetInfo Decode(string encoded)
        {
            if (string.IsNullOrEmpty(encoded)) return null;
            try
            {
                string[] parts = Encoding.UTF8.GetString(Convert.FromBase64String(encoded)).Split(new char[] { '\u001f' });
                if (parts.Length < 5) return null;
                int pid;
                long hwnd;
                if (!int.TryParse(parts[3], out pid) || !long.TryParse(parts[4], out hwnd) || hwnd == 0) return null;
                TargetInfo target = new TargetInfo();
                target.Exe = parts[0] ?? "";
                target.Name = parts[1] ?? "";
                target.Title = parts[2] ?? "";
                target.Pid = pid;
                target.Hwnd = new IntPtr(hwnd);
                return target;
            }
            catch { return null; }
        }

        // Returns focus to a still-valid captured target after Yapp steps aside.
        // Only call this when the foreground is not a different external app.
        public static bool Focus(TargetInfo target, int timeoutMs)
        {
            try
            {
                if (target == null || target.Hwnd == IntPtr.Zero || !IsWindow(target.Hwnd)) return false;
                if (GetForegroundWindow() == target.Hwnd) return true;
                uint pid;
                GetWindowThreadProcessId(target.Hwnd, out pid);
                if (pid == 0 || (int)pid == ownPid || (target.Pid > 0 && (int)pid != target.Pid)) return false;
                if (IsIconic(target.Hwnd)) ShowWindow(target.Hwnd, 9);
                IntPtr fg = GetForegroundWindow();
                uint dummy;
                uint fgTid = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out dummy) : 0;
                uint targetTid = GetWindowThreadProcessId(target.Hwnd, out dummy);
                uint curTid = GetCurrentThreadId();
                bool attachedFg = false;
                bool attachedTarget = false;
                try
                {
                    if (fgTid != 0 && fgTid != curTid) attachedFg = AttachThreadInput(curTid, fgTid, true);
                    if (targetTid != 0 && targetTid != curTid && targetTid != fgTid) attachedTarget = AttachThreadInput(curTid, targetTid, true);
                    BringWindowToTop(target.Hwnd);
                    SetForegroundWindow(target.Hwnd);
                }
                finally
                {
                    if (attachedTarget) AttachThreadInput(curTid, targetTid, false);
                    if (attachedFg) AttachThreadInput(curTid, fgTid, false);
                }
                int start = Environment.TickCount;
                int limit = Math.Max(60, timeoutMs);
                while (unchecked(Environment.TickCount - start) < limit)
                {
                    if (GetForegroundWindow() == target.Hwnd) return true;
                    Thread.Sleep(20);
                }
                SwitchToThisWindow(target.Hwnd, true);
                ShowWindow(target.Hwnd, 5);
                BringWindowToTop(target.Hwnd);
                SetForegroundWindow(target.Hwnd);
                start = Environment.TickCount;
                while (unchecked(Environment.TickCount - start) < 250)
                {
                    if (GetForegroundWindow() == target.Hwnd) return true;
                    Thread.Sleep(20);
                }
                return GetForegroundWindow() == target.Hwnd;
            }
            catch { return false; }
        }

        static void Poll()
        {
            while (running)
            {
                try
                {
                    TargetInfo target = Capture();
                    if (target != null)
                    {
                        // Legacy notification kept for older consumers.
                        string legacy = target.Exe + "\t" + target.Name + "\t" + target.Title;
                        if (legacy != last)
                        {
                            last = legacy;
                            Emitter.Emit("FOREGROUND " + Convert.ToBase64String(Encoding.UTF8.GetBytes(legacy)));
                        }
                    }
                }
                catch { }
                Thread.Sleep(180);
            }
        }
    }

    sealed class ClipboardSnapshot
    {
        [DllImport("user32.dll")]
        static extern uint GetClipboardSequenceNumber();

        IDataObject data;
        string text = "";
        bool empty;
        bool valid;

        public string Text { get { return text ?? ""; } }

        public static uint Sequence()
        {
            try { return GetClipboardSequenceNumber(); } catch { return 0; }
        }

        static void OnSta(Action action, int timeoutMs)
        {
            Thread t = new Thread(delegate()
            {
                try { action(); } catch { }
            });
            t.SetApartmentState(ApartmentState.STA);
            t.IsBackground = true;
            t.Start();
            t.Join(timeoutMs);
        }

        // Keeps every available clipboard format so text pasting can put back
        // images, files and rich text too, not just plain text.
        public static ClipboardSnapshot Capture(int timeoutMs)
        {
            ClipboardSnapshot snap = new ClipboardSnapshot();
            OnSta(delegate()
            {
                try
                {
                    snap.text = Clipboard.ContainsText(TextDataFormat.UnicodeText)
                        ? (Clipboard.GetText(TextDataFormat.UnicodeText) ?? "")
                        : "";
                    IDataObject current = Clipboard.GetDataObject();
                    snap.valid = true;
                    if (current == null) { snap.empty = true; return; }
                    string[] formats = current.GetFormats(false);
                    if (formats == null || formats.Length == 0) { snap.empty = true; return; }
                    DataObject copy = new DataObject();
                    int count = 0;
                    for (int i = 0; i < formats.Length; i++)
                    {
                        try
                        {
                            object value = current.GetData(formats[i], false);
                            if (value == null) continue;
                            copy.SetData(formats[i], false, value);
                            count++;
                        }
                        catch { }
                    }
                    if (count == 0) { snap.empty = true; return; }
                    snap.data = copy;
                }
                catch
                {
                    snap.valid = false;
                    snap.empty = false;
                    snap.data = null;
                }
            }, timeoutMs);
            return snap;
        }

        public static ClipboardSnapshot Capture()
        {
            return Capture(1200);
        }

        // Restore only while the clipboard still holds the text Yapp put there
        // and its sequence number has not changed. If the user copied something
        // newer, even the same text, leave their clipboard alone.
        public bool RestoreIfText(string expected, uint expectedSequence)
        {
            if (!valid) return false;
            for (int attempt = 0; attempt < 3; attempt++)
            {
                bool restored = false;
                bool matched = false;
                OnSta(delegate()
                {
                    try
                    {
                        if (expectedSequence != 0 && Sequence() != expectedSequence) return;
                        string current = Clipboard.ContainsText(TextDataFormat.UnicodeText)
                            ? (Clipboard.GetText(TextDataFormat.UnicodeText) ?? "")
                            : "";
                        if (current != expected) return;
                        matched = true;
                        if (empty) Clipboard.Clear();
                        else Clipboard.SetDataObject(data, true);
                        restored = true;
                    }
                    catch { restored = false; }
                }, 700);
                if (restored) return true;
                if (!matched) return false;
                Thread.Sleep(45);
            }
            return false;
        }
    }

    // Short non-blocking tones for recording feedback. A tiny queue keeps the
    // console input loop responsive even if cues arrive close together.
    static class SoundCues
    {
        static readonly object Gate = new object();
        static readonly Queue<string> Pending = new Queue<string>();
        static readonly AutoResetEvent Signal = new AutoResetEvent(false);
        static Thread worker;
        static volatile bool running;

        public static void Start()
        {
            if (worker != null) return;
            running = true;
            worker = new Thread(Loop);
            worker.IsBackground = true;
            worker.Start();
        }

        public static void Stop()
        {
            running = false;
            try { Signal.Set(); } catch { }
        }

        public static void Play(string kind)
        {
            if (kind != "start" && kind != "stop") return;
            lock (Gate)
            {
                Pending.Enqueue(kind);
                if (Pending.Count > 4) Pending.Dequeue();
            }
            try { Signal.Set(); } catch { }
        }

        static void Loop()
        {
            while (running)
            {
                string next = null;
                lock (Gate)
                {
                    if (Pending.Count > 0) next = Pending.Dequeue();
                }
                if (next == null)
                {
                    try { Signal.WaitOne(500); } catch { }
                    continue;
                }
                try
                {
                    if (next == "start")
                    {
                        Console.Beep(740, 70);
                        Console.Beep(988, 85);
                    }
                    else
                    {
                        Console.Beep(740, 65);
                        Console.Beep(554, 95);
                    }
                }
                catch { }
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
        [DllImport("user32.dll")]
        static extern uint MapVirtualKey(uint uCode, uint uMapType);
        [DllImport("user32.dll")]
        static extern short GetAsyncKeyState(int vKey);

        const uint INPUT_KEYBOARD = 1;
        const uint KEYEVENTF_KEYUP = 0x0002;
        const ushort VK_CONTROL = 0x11, VK_SHIFT = 0x10, VK_MENU = 0x12;
        const ushort VK_LSHIFT = 0xA0, VK_RSHIFT = 0xA1, VK_LWIN = 0x5B, VK_RWIN = 0x5C;
        const ushort VK_LMENU = 0xA4, VK_RMENU = 0xA5;
        const ushort VK_V = 0x56, VK_Z = 0x5A, VK_RETURN = 0x0D, VK_TAB = 0x09;
        static readonly IntPtr Marker = new IntPtr(0x59415050);
        static int pasteGeneration;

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
            ClipboardSnapshot snapshot = ClipboardSnapshot.Capture();
            string before = snapshot.Text;
            Send(new INPUT[] { Key(VK_CONTROL, false), Key(0x43, false), Key(0x43, true), Key(VK_CONTROL, true) });
            Thread.Sleep(140);
            uint copiedSequence = ClipboardSnapshot.Sequence();
            string after = GetClipboardText();
            if (after == null || after.Length == 0 || after == before)
            {
                if (after != null) snapshot.RestoreIfText(after, copiedSequence);
                return null;
            }
            if (after.IndexOf('\0') >= 0) after = after.Replace("\0", "");
            if (after.Trim().Length == 0)
            {
                snapshot.RestoreIfText(after, copiedSequence);
                return null;
            }
            // Put the original clipboard back now; the selected text is returned
            // separately and does not need to sit on the clipboard while we think.
            snapshot.RestoreIfText(after, copiedSequence);
            return after;
        }

        public static bool SetClipboard(string text)
        {
            bool ok = false;
            for (int attempt = 0; attempt < 6 && !ok; attempt++)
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
                bool finished = t.Join(800);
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
            input.u.ki.wScan = (ushort)MapVirtualKey(vk, 0);
            input.u.ki.dwFlags = up ? KEYEVENTF_KEYUP : 0;
            input.u.ki.time = 0;
            input.u.ki.dwExtraInfo = Marker;
            return input;
        }

        static bool IsDown(ushort vk)
        {
            return (GetAsyncKeyState(vk) & 0x8000) != 0;
        }

        static bool Send(INPUT[] inputs)
        {
            if (inputs == null || inputs.Length == 0) return false;
            uint sent = SendInput((uint)inputs.Length, inputs, Marshal.SizeOf(typeof(INPUT)));
            return sent == (uint)inputs.Length;
        }

        static void ReleaseConflictingModifiers(bool keepShift)
        {
            List<INPUT> ups = new List<INPUT>();
            ushort[] mods = keepShift
                ? new ushort[] { VK_MENU, VK_LMENU, VK_RMENU, VK_LWIN, VK_RWIN }
                : new ushort[] { VK_SHIFT, VK_LSHIFT, VK_RSHIFT, VK_MENU, VK_LMENU, VK_RMENU, VK_LWIN, VK_RWIN };
            for (int i = 0; i < mods.Length; i++)
            {
                if (IsDown(mods[i])) ups.Add(Key(mods[i], true));
            }
            if (ups.Count > 0) Send(ups.ToArray());
        }

        public static void Tap(ushort vk)
        {
            Send(new INPUT[] { Key(vk, false), Key(vk, true) });
        }

        public static bool Paste(string text, bool shiftV, out string error)
        {
            error = null;
            int myGen = Interlocked.Increment(ref pasteGeneration);
            ClipboardSnapshot snapshot = ClipboardSnapshot.Capture(500);
            if (!SetClipboard(text))
            {
                error = "clipboard busy";
                return false;
            }
            uint yappSequence = ClipboardSnapshot.Sequence();
            Thread.Sleep(60);
            ReleaseConflictingModifiers(shiftV);
            bool sent;
            if (shiftV)
            {
                sent = Send(new INPUT[] { Key(VK_CONTROL, false), Key(VK_SHIFT, false) });
                Thread.Sleep(12);
                sent = Send(new INPUT[] { Key(VK_V, false) }) && sent;
                Thread.Sleep(12);
                sent = Send(new INPUT[] { Key(VK_V, true) }) && sent;
                Thread.Sleep(12);
                sent = Send(new INPUT[] { Key(VK_SHIFT, true), Key(VK_CONTROL, true) }) && sent;
            }
            else
            {
                sent = Send(new INPUT[] { Key(VK_CONTROL, false) });
                Thread.Sleep(12);
                sent = Send(new INPUT[] { Key(VK_V, false) }) && sent;
                Thread.Sleep(12);
                sent = Send(new INPUT[] { Key(VK_V, true) }) && sent;
                Thread.Sleep(12);
                sent = Send(new INPUT[] { Key(VK_CONTROL, true) }) && sent;
            }
            if (!sent)
            {
                int winErr = Marshal.GetLastWin32Error();
                error = winErr != 0 ? "SendInput failed (" + winErr + ")" : "SendInput blocked";
                return false;
            }
            // Restore the previous clipboard asynchronously after the target app has
            // read the pasted text so pasteAndWait never times out during restore.
            ThreadPool.QueueUserWorkItem(delegate
            {
                Thread.Sleep(450);
                if (Thread.VolatileRead(ref pasteGeneration) == myGen)
                {
                    snapshot.RestoreIfText(text, yappSequence);
                }
            });
            return true;
        }

        public static void Undo()
        {
            Send(new INPUT[] { Key(VK_CONTROL, false), Key(VK_Z, false), Key(VK_Z, true), Key(VK_CONTROL, true) });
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
            SoundCues.Start();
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
            SoundCues.Stop();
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
                else if (line.StartsWith("TARGET "))
                {
                    string id = line.Substring(7).Trim();
                    if (id.Length > 0)
                    {
                        string target = ForegroundTracker.CaptureEncoded();
                        Emitter.Emit(target.Length > 0 ? "TARGET " + id + " " + target : "TARGET " + id);
                    }
                }
                else if (line.StartsWith("CURRENT "))
                {
                    string id = line.Substring(8).Trim();
                    if (id.Length > 0)
                    {
                        string target = ForegroundTracker.CaptureEncoded();
                        Emitter.Emit(target.Length > 0 ? "CURRENT " + id + " " + target : "CURRENT " + id);
                    }
                }
                else if (line.StartsWith("FOCUS "))
                {
                    string rest = line.Substring(6).Trim();
                    int gap = rest.IndexOf(' ');
                    string id = gap > 0 ? rest.Substring(0, gap) : rest;
                    string encoded = gap > 0 ? rest.Substring(gap + 1).Trim() : "";
                    if (id.Length > 0)
                    {
                        ForegroundTracker.TargetInfo target = ForegroundTracker.Decode(encoded);
                        bool focused = ForegroundTracker.Focus(target, 400);
                        Emitter.Emit(focused ? "FOCUSED " + id : "FOCUSERR " + id + " unavailable");
                    }
                }
                else if (line.StartsWith("PASTE "))
                {
                    string rest = line.Substring(6).Trim();
                    bool shiftV = false;
                    if (rest.StartsWith("-s "))
                    {
                        shiftV = true;
                        rest = rest.Substring(3).Trim();
                    }
                    string id = null;
                    int gap = rest.IndexOf(' ');
                    if (gap > 0)
                    {
                        id = rest.Substring(0, gap);
                        rest = rest.Substring(gap + 1).Trim();
                    }
                    string text = DecodeBase64(rest);
                    bool pasted = false;
                    string pasteErr = null;
                    try { pasted = InputSender.Paste(text, shiftV, out pasteErr); } catch (Exception ex) { pasted = false; pasteErr = ex.Message; }
                    if (string.IsNullOrEmpty(pasteErr)) pasteErr = "clipboard busy";
                    if (id != null) Emitter.Emit(pasted ? "PASTED " + id : "PASTEERR " + id + " " + pasteErr);
                    else Emitter.Emit(pasted ? "PASTED" : "PASTEERR " + pasteErr);
                }
                else if (line.StartsWith("COPY "))
                {
                    string rest = line.Substring(5).Trim();
                    string id = null;
                    int gap = rest.IndexOf(' ');
                    if (gap > 0)
                    {
                        id = rest.Substring(0, gap);
                        rest = rest.Substring(gap + 1).Trim();
                    }
                    string text = DecodeBase64(rest);
                    bool copied = false;
                    try { copied = InputSender.SetClipboard(text); } catch { copied = false; }
                    if (id != null) Emitter.Emit(copied ? "COPIED " + id : "COPYERR " + id + " clipboard busy");
                    else Emitter.Emit(copied ? "COPIED" : "COPYERR clipboard busy");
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
                else if (line == "UNDO" || line.StartsWith("UNDO "))
                {
                    string undoId = line.Length > 5 ? line.Substring(5).Trim() : "";
                    InputSender.Undo();
                    if (undoId.Length > 0)
                    {
                        Thread.Sleep(150);
                        Emitter.Emit("UNDONE " + undoId);
                    }
                }
                else if (line == "CUE start" || line == "CUE stop")
                {
                    SoundCues.Play(line.Substring(4));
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
