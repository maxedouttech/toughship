using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: System.Reflection.AssemblyTitle("ToughShip Counter")]
[assembly: System.Reflection.AssemblyProduct("ToughShip Counter")]
[assembly: System.Reflection.AssemblyVersion(ToughShipTray.Program.TrayVersion + ".0")]
[assembly: System.Reflection.AssemblyFileVersion(ToughShipTray.Program.TrayVersion + ".0")]
[assembly: System.Reflection.AssemblyInformationalVersion(ToughShipTray.Program.PublicReleaseVersion)]

namespace ToughShipTray
{
    internal static class NativeMethods
    {
        internal const uint JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE = 0x00002000;
        internal const int JobObjectExtendedLimitInformation = 9;

        [StructLayout(LayoutKind.Sequential)]
        internal struct JOBOBJECT_BASIC_LIMIT_INFORMATION
        {
            public long PerProcessUserTimeLimit;
            public long PerJobUserTimeLimit;
            public uint LimitFlags;
            public UIntPtr MinimumWorkingSetSize;
            public UIntPtr MaximumWorkingSetSize;
            public uint ActiveProcessLimit;
            public IntPtr Affinity;
            public uint PriorityClass;
            public uint SchedulingClass;
        }

        [StructLayout(LayoutKind.Sequential)]
        internal struct IO_COUNTERS
        {
            public ulong ReadOperationCount;
            public ulong WriteOperationCount;
            public ulong OtherOperationCount;
            public ulong ReadTransferCount;
            public ulong WriteTransferCount;
            public ulong OtherTransferCount;
        }

        [StructLayout(LayoutKind.Sequential)]
        internal struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
        {
            public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
            public IO_COUNTERS IoInfo;
            public UIntPtr ProcessMemoryLimit;
            public UIntPtr JobMemoryLimit;
            public UIntPtr PeakProcessMemoryUsed;
            public UIntPtr PeakJobMemoryUsed;
        }

        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        internal static extern bool DestroyIcon(IntPtr handle);

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        internal static extern IntPtr CreateJobObject(IntPtr lpJobAttributes, string lpName);

        [DllImport("kernel32.dll", SetLastError = true)]
        internal static extern bool SetInformationJobObject(
            IntPtr hJob,
            int infoType,
            ref JOBOBJECT_EXTENDED_LIMIT_INFORMATION lpJobObjectInfo,
            uint cbJobObjectInfoLength);

        [DllImport("kernel32.dll", SetLastError = true)]
        internal static extern bool AssignProcessToJobObject(IntPtr hJob, IntPtr hProcess);

        [DllImport("kernel32.dll", SetLastError = true)]
        internal static extern bool CloseHandle(IntPtr hObject);
    }

    internal sealed class ChildProcessJob : IDisposable
    {
        private IntPtr _handle;

        public ChildProcessJob()
        {
            _handle = NativeMethods.CreateJobObject(IntPtr.Zero, null);
            if (_handle == IntPtr.Zero) return;

            NativeMethods.JOBOBJECT_EXTENDED_LIMIT_INFORMATION info = new NativeMethods.JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
            info.BasicLimitInformation.LimitFlags = NativeMethods.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            uint length = (uint)Marshal.SizeOf(typeof(NativeMethods.JOBOBJECT_EXTENDED_LIMIT_INFORMATION));

            if (!NativeMethods.SetInformationJobObject(_handle, NativeMethods.JobObjectExtendedLimitInformation, ref info, length))
            {
                NativeMethods.CloseHandle(_handle);
                _handle = IntPtr.Zero;
            }
        }

        public bool IsValid
        {
            get { return _handle != IntPtr.Zero; }
        }

        public bool Assign(Process process)
        {
            if (_handle == IntPtr.Zero || process == null) return false;
            try
            {
                return NativeMethods.AssignProcessToJobObject(_handle, process.Handle);
            }
            catch
            {
                return false;
            }
        }

        public void Dispose()
        {
            if (_handle != IntPtr.Zero)
            {
                NativeMethods.CloseHandle(_handle);
                _handle = IntPtr.Zero;
            }
        }
    }

    internal static class Program
    {
        private const string RunRegistryPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string RunValueName = "ToughShip";
        private const string PreviousRunValueName = "ShipSimple";
        private const string PrefRegistryPath = @"Software\ToughShip";
        private const string KeepInTrayValueName = "KeepInTray";
        internal const string TrayVersion = "3.7.3";
        internal const string PublicReleaseVersion = "1.0.3";

        [STAThread]
        private static int Main(string[] args)
        {
            bool noBrowser = false;
            bool selfCheck = false;
            bool shutdown = false;
            string initialRoute = "/";
            int port = ResolveDefaultPort();

            for (int i = 0; i < args.Length; i++)
            {
                string arg = (args[i] ?? "").Trim();
                if (string.Equals(arg, "--no-browser", StringComparison.OrdinalIgnoreCase))
                {
                    noBrowser = true;
                }
                else if (string.Equals(arg, "--check", StringComparison.OrdinalIgnoreCase) ||
                         string.Equals(arg, "--version", StringComparison.OrdinalIgnoreCase))
                {
                    selfCheck = true;
                }
                else if (string.Equals(arg, "--shutdown", StringComparison.OrdinalIgnoreCase) ||
                         string.Equals(arg, "--exit", StringComparison.OrdinalIgnoreCase))
                {
                    shutdown = true;
                }
                else if (string.Equals(arg, "--check-updates", StringComparison.OrdinalIgnoreCase))
                {
                    initialRoute = "/#software-updates";
                }
                else if (string.Equals(arg, "--port", StringComparison.OrdinalIgnoreCase) && i + 1 < args.Length)
                {
                    int parsed;
                    if (int.TryParse(args[i + 1], out parsed) && parsed >= 1024 && parsed <= 65535)
                    {
                        port = parsed;
                    }
                    i++;
                }
            }

            if (selfCheck)
            {
                using (ChildProcessJob job = new ChildProcessJob())
                {
                    return job.IsValid ? 0 : 2;
                }
            }

            string mutexName = "Local\\ShipSimple-Counter-Tray-" + port;
            string shutdownEventName = "Local\\ShipSimple-Counter-Shutdown-" + port;

            if (shutdown)
            {
                return SignalRunningInstanceShutdown(mutexName, shutdownEventName);
            }

            bool createdNew;
            using (Mutex mutex = new Mutex(true, mutexName, out createdNew))
            {
                string baseUrl = "http://127.0.0.1:" + port;
                if (!createdNew)
                {
                    if (!noBrowser)
                    {
                        OpenAppWindow(baseUrl + initialRoute);
                    }
                    return 0;
                }

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                using (TrayApplicationContext context = new TrayApplicationContext(port, noBrowser, initialRoute, shutdownEventName))
                {
                    Application.Run(context);
                }
            }

            return 0;
        }

        private static int SignalRunningInstanceShutdown(string mutexName, string shutdownEventName)
        {
            try
            {
                EventWaitHandle existingEvent;
                if (EventWaitHandle.TryOpenExisting(shutdownEventName, out existingEvent))
                {
                    using (existingEvent)
                    {
                        existingEvent.Set();
                    }
                }
            }
            catch
            {
                // Ignore if no shutdown event exists yet.
            }

            // Wait up to 6 seconds for the running tray host (and its Job-bound node.exe) to exit cleanly.
            DateTime deadline = DateTime.UtcNow.AddSeconds(6);
            while (DateTime.UtcNow < deadline)
            {
                bool acquired = false;
                try
                {
                    bool createdNew;
                    using (Mutex probe = new Mutex(true, mutexName, out createdNew))
                    {
                        if (createdNew)
                        {
                            acquired = true;
                            probe.ReleaseMutex();
                        }
                    }
                }
                catch (AbandonedMutexException)
                {
                    acquired = true;
                }
                catch
                {
                    // Retry until deadline.
                }

                if (acquired)
                {
                    return 0;
                }
                Thread.Sleep(150);
            }

            return 0;
        }

        private static int ResolveDefaultPort()
        {
            string envPort = Environment.GetEnvironmentVariable("SHIPSIMPLE_PORT");
            int parsed;
            if (!string.IsNullOrWhiteSpace(envPort) && int.TryParse(envPort, out parsed) && parsed >= 1024 && parsed <= 65535)
            {
                return parsed;
            }
            return 4173;
        }

        internal static string GenerateTrayToken()
        {
            byte[] bytes = new byte[32];
            using (RNGCryptoServiceProvider rng = new RNGCryptoServiceProvider())
            {
                rng.GetBytes(bytes);
            }
            StringBuilder sb = new StringBuilder(bytes.Length * 2);
            for (int i = 0; i < bytes.Length; i++)
            {
                sb.Append(bytes[i].ToString("x2"));
            }
            return sb.ToString();
        }

        internal static void OpenAppWindow(string url)
        {
            string[] candidates = new[]
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Google\Chrome\Application\chrome.exe")
            };

            foreach (string browser in candidates)
            {
                if (!string.IsNullOrEmpty(browser) && File.Exists(browser))
                {
                    try
                    {
                        Process.Start(new ProcessStartInfo
                        {
                            FileName = browser,
                            Arguments = "--app=\"" + url + "\"",
                            UseShellExecute = false
                        });
                        return;
                    }
                    catch
                    {
                        // Fall through to next candidate or system default.
                    }
                }
            }

            try
            {
                Process.Start(new ProcessStartInfo
                {
                    FileName = url,
                    UseShellExecute = true
                });
            }
            catch
            {
                MessageBox.Show("ToughShip is ready at " + url, "ToughShip", MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
        }

        internal static void OpenAppWindowOnSecondaryMonitor(string url)
        {
            Screen target = Screen.PrimaryScreen;
            foreach (Screen scr in Screen.AllScreens)
            {
                if (!scr.Primary)
                {
                    target = scr;
                    break;
                }
            }

            Rectangle area = target != null ? target.WorkingArea : new Rectangle(0, 0, 1280, 800);
            string[] candidates = new[]
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Microsoft\Edge\Application\msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), @"Google\Chrome\Application\chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Google\Chrome\Application\chrome.exe")
            };

            string extraArgs = string.Format(
                "--app=\"{0}\" --new-window --window-position={1},{2} --window-size={3},{4}",
                url, area.X, area.Y, Math.Max(800, area.Width), Math.Max(600, area.Height)
            );

            foreach (string browser in candidates)
            {
                if (!string.IsNullOrEmpty(browser) && File.Exists(browser))
                {
                    try
                    {
                        Process.Start(new ProcessStartInfo
                        {
                            FileName = browser,
                            Arguments = extraArgs,
                            UseShellExecute = false
                        });
                        return;
                    }
                    catch
                    {
                        // Fall through to next candidate.
                    }
                }
            }

            OpenAppWindow(url);
        }

        private static bool IsOurStartupCommand(string command)
        {
            string root = ResolveAppRoot();
            foreach (string relative in new[] { "ToughShip.exe", @"windows\ToughShip.exe", @"windows\ShipSimple.exe" })
            {
                string expected = "\"" + Path.Combine(root, relative) + "\" --no-browser";
                if (string.Equals(command, expected, StringComparison.OrdinalIgnoreCase)) return true;
            }
            return false;
        }

        private static string StartupValueName(RegistryKey key)
        {
            // Windows tracks startup approval by value name. Preserve it for an upgrade.
            if (IsOurStartupCommand(key.GetValue(PreviousRunValueName) as string)) return PreviousRunValueName;
            object current = key.GetValue(RunValueName);
            return current == null || IsOurStartupCommand(current as string) ? RunValueName : null;
        }

        internal static bool IsAutoStartEnabled()
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(RunRegistryPath, false))
                {
                    if (key == null) return false;
                    string name = StartupValueName(key);
                    return name != null && key.GetValue(name) != null;
                }
            }
            catch
            {
                return false;
            }
        }

        internal static bool SetAutoStartEnabled(bool enable)
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.CreateSubKey(RunRegistryPath))
                {
                    if (key == null) return false;
                    string name = StartupValueName(key);
                    if (name == null) return false;
                    if (enable)
                    {
                        string exePath = Application.ExecutablePath;
                        key.SetValue(name, "\"" + exePath + "\" --no-browser");
                    }
                    else
                    {
                        key.DeleteValue(name, false);
                    }
                }
                return true;
            }
            catch
            {
                return false;
            }
        }

        internal static bool IsKeepInTrayEnabled()
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(PrefRegistryPath, false))
                {
                    object val = key != null ? key.GetValue(KeepInTrayValueName) : null;
                    if (val == null) return false;
                    return Convert.ToInt32(val) != 0;
                }
            }
            catch
            {
                return false;
            }
        }

        internal static bool SetKeepInTrayEnabled(bool enable)
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.CreateSubKey(PrefRegistryPath))
                {
                    if (key == null) return false;
                    key.SetValue(KeepInTrayValueName, enable ? 1 : 0, RegistryValueKind.DWord);
                }
                return true;
            }
            catch
            {
                return false;
            }
        }

        internal static string ResolveAppRoot()
        {
            string exeDir = Path.GetDirectoryName(Application.ExecutablePath) ?? AppDomain.CurrentDomain.BaseDirectory;
            if (File.Exists(Path.Combine(exeDir, "server.mjs")))
            {
                return exeDir;
            }
            DirectoryInfo parent = Directory.GetParent(exeDir);
            if (parent != null && File.Exists(Path.Combine(parent.FullName, "server.mjs")))
            {
                return parent.FullName;
            }
            return exeDir;
        }

        internal static string ResolveDataFolder()
        {
            string overrideDir = Environment.GetEnvironmentVariable("SHIPSIMPLE_DATA_DIR");
            if (!string.IsNullOrWhiteSpace(overrideDir))
            {
                return overrideDir;
            }
            return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ShipSimple");
        }

        internal static Icon CreateBrandIcon(out IntPtr hIcon)
        {
            using (Bitmap bmp = new Bitmap(32, 32))
            using (Graphics g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.Clear(Color.Transparent);

                using (GraphicsPath bgPath = RoundedRect(new Rectangle(1, 1, 30, 30), 8))
                using (SolidBrush bgBrush = new SolidBrush(Color.FromArgb(15, 75, 83)))
                {
                    g.FillPath(bgBrush, bgPath);
                }

                using (SolidBrush whiteBrush = new SolidBrush(Color.White))
                using (SolidBrush goldBrush = new SolidBrush(Color.FromArgb(243, 193, 101)))
                using (SolidBrush hullBrush = new SolidBrush(Color.FromArgb(232, 244, 245)))
                using (Pen keelPen = new Pen(Color.FromArgb(14, 69, 77), 1.4f))
                using (Pen wavePen = new Pen(Color.FromArgb(110, 231, 216), 1.8f))
                {
                    wavePen.StartCap = LineCap.Round;
                    wavePen.EndCap = LineCap.Round;
                    g.FillRectangle(whiteBrush, 12.5f, 8.5f, 7f, 4.5f);
                    g.FillRectangle(goldBrush, 14.5f, 6f, 3f, 2.5f);
                    g.FillRectangle(goldBrush, 9.5f, 12.5f, 5.2f, 3.6f);
                    g.FillRectangle(goldBrush, 17.3f, 12.5f, 5.2f, 3.6f);

                    PointF[] hull = new[]
                    {
                        new PointF(6f, 17.2f),
                        new PointF(16f, 14.6f),
                        new PointF(26f, 17.2f),
                        new PointF(23.2f, 24f),
                        new PointF(16f, 26f),
                        new PointF(8.8f, 24f)
                    };
                    g.FillPolygon(hullBrush, hull);
                    g.DrawLine(keelPen, 16f, 14.8f, 16f, 25.8f);
                    g.DrawLine(wavePen, 6f, 27.4f, 26f, 27.4f);
                }

                hIcon = bmp.GetHicon();
                return (Icon)Icon.FromHandle(hIcon).Clone();
            }
        }

        private static GraphicsPath RoundedRect(Rectangle bounds, int radius)
        {
            int d = radius * 2;
            GraphicsPath path = new GraphicsPath();
            path.AddArc(bounds.X, bounds.Y, d, d, 180, 90);
            path.AddArc(bounds.Right - d, bounds.Y, d, d, 270, 90);
            path.AddArc(bounds.Right - d, bounds.Bottom - d, d, d, 0, 90);
            path.AddArc(bounds.X, bounds.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }

        internal sealed class HealthResult
        {
            public bool Ready;
            public bool Maintenance;
            public bool Occupied;
            public string Version = "";
        }

        internal sealed class LifecycleStatus
        {
            public bool Reachable;
            public int ActiveClients;
            public bool HadClient;
            public long IdleMs;
            public bool AutoExitEligible;
            public string OtaState = "";
            public string OtaLatestTag = "";
            public bool KeepAliveHost;
        }

        internal static HealthResult ProbeHealth(int port, int timeoutMs)
        {
            HealthResult result = new HealthResult();
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/api/health");
                req.Method = "GET";
                req.Timeout = timeoutMs;
                req.ReadWriteTimeout = timeoutMs;
                req.Proxy = null;

                using (HttpWebResponse res = (HttpWebResponse)req.GetResponse())
                using (Stream stream = res.GetResponseStream())
                using (StreamReader reader = new StreamReader(stream))
                {
                    string body = reader.ReadToEnd();
                    bool isToughShip = body.Contains("\"app\":\"shipsimple\"") || body.Contains("\"app\": \"shipsimple\"");
                    if ((int)res.StatusCode == 200 && isToughShip)
                    {
                        Match m = Regex.Match(body, "\"version\"\\s*:\\s*\"([^\"]+)\"");
                        if (m.Success) result.Version = m.Groups[1].Value;
                        if (body.Contains("\"status\":\"maintenance\"") || body.Contains("\"status\": \"maintenance\""))
                        {
                            result.Maintenance = true;
                        }
                        else if (body.Contains("\"status\":\"ok\"") || body.Contains("\"status\": \"ok\""))
                        {
                            result.Ready = true;
                        }
                    }
                    else
                    {
                        result.Occupied = true;
                    }
                }
            }
            catch (WebException ex)
            {
                if (ex.Response != null)
                {
                    result.Occupied = true;
                }
            }
            catch
            {
                // Server not listening yet.
            }
            return result;
        }

        internal static LifecycleStatus ProbeLifecycle(int port, string trayToken, int timeoutMs)
        {
            LifecycleStatus status = new LifecycleStatus();
            if (string.IsNullOrEmpty(trayToken)) return status;
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/api/lifecycle/status");
                req.Method = "GET";
                req.Timeout = timeoutMs;
                req.ReadWriteTimeout = timeoutMs;
                req.Proxy = null;
                req.Headers["X-ToughShip-Tray-Token"] = trayToken;

                using (HttpWebResponse res = (HttpWebResponse)req.GetResponse())
                using (Stream stream = res.GetResponseStream())
                using (StreamReader reader = new StreamReader(stream))
                {
                    if ((int)res.StatusCode != 200) return status;
                    string body = reader.ReadToEnd();
                    status.Reachable = true;
                    status.ActiveClients = ReadJsonInt(body, "activeClients", 0);
                    status.HadClient = ReadJsonBool(body, "hadClient", false);
                    status.IdleMs = ReadJsonLong(body, "idleMs", 0);
                    status.AutoExitEligible = ReadJsonBool(body, "autoExitEligible", false);
                    status.KeepAliveHost = ReadJsonBool(body, "keepAliveHost", false);
                    status.OtaState = ReadJsonString(body, "otaState");
                    status.OtaLatestTag = ReadJsonString(body, "otaLatestTag");
                }
            }
            catch
            {
                // Server unavailable or restarting.
            }
            return status;
        }

        internal static bool RequestGracefulShutdown(int port, string trayToken, int timeoutMs)
        {
            if (string.IsNullOrEmpty(trayToken)) return false;
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/api/lifecycle/shutdown");
                req.Method = "POST";
                req.Timeout = timeoutMs;
                req.ReadWriteTimeout = timeoutMs;
                req.Proxy = null;
                req.ContentLength = 0;
                req.Headers["X-ToughShip-Tray-Token"] = trayToken;

                using (HttpWebResponse res = (HttpWebResponse)req.GetResponse())
                {
                    return (int)res.StatusCode == 200;
                }
            }
            catch
            {
                return false;
            }
        }

        private static int ReadJsonInt(string json, string key, int fallback)
        {
            Match m = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*(-?\\d+)");
            int val;
            if (m.Success && int.TryParse(m.Groups[1].Value, out val)) return val;
            return fallback;
        }

        private static long ReadJsonLong(string json, string key, long fallback)
        {
            Match m = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*(-?\\d+)");
            long val;
            if (m.Success && long.TryParse(m.Groups[1].Value, out val)) return val;
            return fallback;
        }

        private static bool ReadJsonBool(string json, string key, bool fallback)
        {
            Match m = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*(true|false)");
            if (m.Success) return string.Equals(m.Groups[1].Value, "true", StringComparison.OrdinalIgnoreCase);
            return fallback;
        }

        private static string ReadJsonString(string json, string key)
        {
            Match m = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*\"([^\"]*)\"");
            return m.Success ? m.Groups[1].Value : "";
        }

        internal static string GetTrayVersion()
        {
            return TrayVersion;
        }

        internal static string GetPublicReleaseVersion()
        {
            return PublicReleaseVersion;
        }
    }

    internal sealed class TrayApplicationContext : ApplicationContext
    {
        private readonly int _port;
        private readonly string _baseUrl;
        private readonly string _appRoot;
        private readonly bool _launchedHeadless;
        private readonly string _initialRoute;
        private readonly string _trayToken;
        private readonly NotifyIcon _notifyIcon;
        private readonly IntPtr _iconHandle;
        private readonly ToolStripMenuItem _statusItem;
        private readonly ToolStripMenuItem _updateItem;
        private readonly ToolStripMenuItem _keepInTrayItem;
        private readonly ToolStripMenuItem _autoStartItem;
        private readonly System.Windows.Forms.Timer _healthTimer;
        private readonly System.Windows.Forms.Timer _lifecycleTimer;
        private readonly EventWaitHandle _shutdownEvent;
        private readonly RegisteredWaitHandle _shutdownWait;

        private ChildProcessJob _processJob;
        private Process _serverProcess;
        private volatile bool _exiting;
        private volatile bool _keepInTray;
        private volatile bool _serverReadyOnce;
        private volatile bool _otaInstalling;
        private bool _announcedHostKeepAlive;
        private string _announcedUpdateTag = "";

        public TrayApplicationContext(int port, bool noBrowser, string initialRoute, string shutdownEventName)
        {
            _port = port;
            _baseUrl = "http://127.0.0.1:" + port;
            _appRoot = Program.ResolveAppRoot();
            _launchedHeadless = noBrowser;
            _initialRoute = string.IsNullOrEmpty(initialRoute) ? "/" : initialRoute;
            _trayToken = Program.GenerateTrayToken();

            ContextMenuStrip menu = new ContextMenuStrip();

            _statusItem = new ToolStripMenuItem("ToughShip v" + Program.GetPublicReleaseVersion() + " — Starting…")
            {
                Enabled = false
            };
            menu.Items.Add(_statusItem);
            menu.Items.Add(new ToolStripSeparator());

            ToolStripMenuItem openCounter = new ToolStripMenuItem("Open ToughShip Counter", null, (s, e) => OpenRoute("/"));
            openCounter.Font = new Font(openCounter.Font, FontStyle.Bold);
            menu.Items.Add(openCounter);

            menu.Items.Add(new ToolStripMenuItem("Open Shipment Hub", null, (s, e) => OpenRoute("/#shipment-hub")));
            menu.Items.Add(new ToolStripMenuItem("Open Customer Display (Monitor 2)", null, (s, e) => Program.OpenAppWindowOnSecondaryMonitor(_baseUrl + "/customer-display.html")));
            menu.Items.Add(new ToolStripMenuItem("Open Customer Kiosk (Tablet / QR)", null, (s, e) => OpenRoute("/kiosk.html")));
            menu.Items.Add(new ToolStripSeparator());

            _updateItem = new ToolStripMenuItem("Check for Updates…", null, (s, e) => OpenRoute("/#software-updates"));
            menu.Items.Add(_updateItem);

            _keepInTray = Program.IsKeepInTrayEnabled();
            _keepInTrayItem = new ToolStripMenuItem("Keep running in tray when window closes")
            {
                CheckOnClick = true,
                Checked = _keepInTray
            };
            _keepInTrayItem.Click += (s, e) =>
            {
                bool desired = _keepInTrayItem.Checked;
                if (!Program.SetKeepInTrayEnabled(desired))
                {
                    _keepInTrayItem.Checked = !desired;
                    MessageBox.Show("Windows could not save the ToughShip tray preference.", "ToughShip", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
                else
                {
                    _keepInTray = desired;
                }
            };
            menu.Items.Add(_keepInTrayItem);

            _autoStartItem = new ToolStripMenuItem("Start with Windows")
            {
                CheckOnClick = true,
                Checked = Program.IsAutoStartEnabled()
            };
            _autoStartItem.Click += (s, e) =>
            {
                bool desired = _autoStartItem.Checked;
                if (!Program.SetAutoStartEnabled(desired))
                {
                    _autoStartItem.Checked = !desired;
                    MessageBox.Show("Windows could not update startup settings for this account.", "ToughShip", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
            };
            menu.Items.Add(_autoStartItem);

            menu.Items.Add(new ToolStripMenuItem("Open Store Data Folder", null, (s, e) => OpenDataFolder()));
            menu.Items.Add(new ToolStripSeparator());

            menu.Items.Add(new ToolStripMenuItem("Restart Counter", null, (s, e) => RestartServer()));
            menu.Items.Add(new ToolStripMenuItem("Exit ToughShip", null, (s, e) => ShutdownAndExit()));

            Icon icon = Program.CreateBrandIcon(out _iconHandle);
            _notifyIcon = new NotifyIcon
            {
                Icon = icon,
                Text = "ToughShip Counter (v" + Program.GetPublicReleaseVersion() + ")",
                ContextMenuStrip = menu,
                Visible = true
            };
            _notifyIcon.DoubleClick += (s, e) => OpenRoute("/");

            _shutdownEvent = new EventWaitHandle(false, EventResetMode.ManualReset, shutdownEventName);
            _shutdownWait = ThreadPool.RegisterWaitForSingleObject(
                _shutdownEvent,
                (state, timedOut) => BeginShutdownOnUiThread(),
                null,
                Timeout.Infinite,
                true
            );

            SystemEvents.SessionEnding += OnSessionEnding;

            _healthTimer = new System.Windows.Forms.Timer { Interval = 10000 };
            _healthTimer.Tick += (s, e) => RefreshHealthAsync();
            _healthTimer.Start();

            _lifecycleTimer = new System.Windows.Forms.Timer { Interval = 2000 };
            _lifecycleTimer.Tick += (s, e) => PollLifecycleAsync();
            _lifecycleTimer.Start();

            StartServerAsync(!noBrowser, _initialRoute);
        }

        private void OnSessionEnding(object sender, SessionEndingEventArgs e)
        {
            ShutdownAndExit();
        }

        private void BeginShutdownOnUiThread()
        {
            if (_exiting) return;
            try
            {
                if (_notifyIcon != null && _notifyIcon.ContextMenuStrip != null && _notifyIcon.ContextMenuStrip.InvokeRequired)
                {
                    _notifyIcon.ContextMenuStrip.BeginInvoke((Action)(() => ShutdownAndExit()));
                }
                else
                {
                    ShutdownAndExit();
                }
            }
            catch
            {
                ShutdownAndExit();
            }
        }

        private void StartServerAsync(bool openBrowserWhenReady, string route)
        {
            ThreadPool.QueueUserWorkItem(_ =>
            {
                Program.HealthResult initial = Program.ProbeHealth(_port, 900);
                if (initial.Ready)
                {
                    UpdateStatusLabel("ToughShip v" + Program.GetPublicReleaseVersion() + " — Ready (:" + _port + ")");
                    if (openBrowserWhenReady) Program.OpenAppWindow(_baseUrl + route);
                    return;
                }
                if (initial.Maintenance)
                {
                    UpdateStatusLabel("ToughShip — Maintenance pause");
                    ShowBalloon("ToughShip is paused for an update. Keep this PC running.", ToolTipIcon.Info);
                    return;
                }
                if (initial.Occupied)
                {
                    UpdateStatusLabel("Port " + _port + " is in use by another app");
                    ShowBalloon("Another program is using port " + _port + ". Close it or check settings.", ToolTipIcon.Warning);
                    return;
                }

                if (!LaunchNodeServer())
                {
                    UpdateStatusLabel("Could not start ToughShip");
                    return;
                }

                DateTime deadline = DateTime.UtcNow.AddSeconds(45);
                bool ready = false;

                while (DateTime.UtcNow < deadline && !_exiting)
                {
                    Program.HealthResult probe = Program.ProbeHealth(_port, 700);
                    if (probe.Ready)
                    {
                        ready = true;
                        break;
                    }
                    if (_serverProcess != null && _serverProcess.HasExited)
                    {
                        break;
                    }
                    Thread.Sleep(250);
                }

                if (ready)
                {
                    _serverReadyOnce = true;
                    UpdateStatusLabel("ToughShip v" + Program.GetPublicReleaseVersion() + " — Ready (:" + _port + ")");
                    if (openBrowserWhenReady)
                    {
                        Program.OpenAppWindow(_baseUrl + route);
                    }
                }
                else if (!_exiting)
                {
                    UpdateStatusLabel("ToughShip did not respond — click Restart");
                    ShowBalloon("ToughShip could not start within 45 seconds. Click the tray icon to restart.", ToolTipIcon.Error);
                }
            });
        }

        private bool LaunchNodeServer()
        {
            string serverScript = Path.Combine(_appRoot, "server.mjs");
            if (!File.Exists(serverScript))
            {
                ShowBalloon("server.mjs was not found next to ToughShip. Extract the full ToughShip folder.", ToolTipIcon.Error);
                return false;
            }

            string bundledNode = Path.Combine(_appRoot, "runtime", "node.exe");
            string nodeExe = File.Exists(bundledNode) ? bundledNode : "node.exe";

            try
            {
                if (_processJob != null)
                {
                    _processJob.Dispose();
                    _processJob = null;
                }
                _processJob = new ChildProcessJob();

                ProcessStartInfo psi = new ProcessStartInfo
                {
                    FileName = nodeExe,
                    Arguments = "\"" + serverScript + "\"",
                    WorkingDirectory = _appRoot,
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    WindowStyle = ProcessWindowStyle.Hidden
                };
                if (_port != 4173)
                {
                    psi.EnvironmentVariables["SHIPSIMPLE_PORT"] = _port.ToString();
                }
                psi.EnvironmentVariables["SHIPSIMPLE_TRAY_TOKEN"] = _trayToken;
                psi.EnvironmentVariables["SHIPSIMPLE_TRAY_EXE"] = Application.ExecutablePath;
                psi.EnvironmentVariables["SHIPSIMPLE_TRAY_PID"] = Process.GetCurrentProcess().Id.ToString();

                _serverProcess = Process.Start(psi);
                if (_serverProcess != null && _processJob != null && _processJob.IsValid)
                {
                    _processJob.Assign(_serverProcess);
                }
                return _serverProcess != null;
            }
            catch (Exception ex)
            {
                ShowBalloon("Windows could not start ToughShip: " + ex.Message, ToolTipIcon.Error);
                return false;
            }
        }

        private void PollLifecycleAsync()
        {
            if (_exiting || _serverProcess == null) return;
            ThreadPool.QueueUserWorkItem(_ =>
            {
                if (_exiting) return;

                // If the server cleanly exited after running (e.g. during an OTA upgrade handoff), exit tray cleanly too.
                if (_serverProcess != null && _serverProcess.HasExited)
                {
                    if (!_exiting && (_otaInstalling || (_serverReadyOnce && _serverProcess.ExitCode == 0)))
                    {
                        BeginShutdownOnUiThread();
                    }
                    return;
                }

                Program.LifecycleStatus status = Program.ProbeLifecycle(_port, _trayToken, 900);
                if (!status.Reachable) return;

                if (string.Equals(status.OtaState, "installing", StringComparison.OrdinalIgnoreCase))
                {
                    _otaInstalling = true;
                }

                if (string.Equals(status.OtaState, "available", StringComparison.OrdinalIgnoreCase) &&
                    !string.IsNullOrEmpty(status.OtaLatestTag) &&
                    !string.Equals(_announcedUpdateTag, status.OtaLatestTag, StringComparison.OrdinalIgnoreCase))
                {
                    _announcedUpdateTag = status.OtaLatestTag;
                    UpdateMenuLabel(_updateItem, "Install Update (" + status.OtaLatestTag + ")…");
                    ShowBalloon("ToughShip " + status.OtaLatestTag + " is ready to install. Click Check for Updates in the app or tray menu.", ToolTipIcon.Info);
                }

                // Auto-exit when the last ToughShip window is closed unless tray-stay mode or shared store host is active.
                bool keepInTray = _launchedHeadless || _keepInTray;
                if (status.HadClient && status.ActiveClients == 0 && status.IdleMs >= 5000)
                {
                    if (!keepInTray && status.AutoExitEligible)
                    {
                        BeginShutdownOnUiThread();
                        return;
                    }
                    if (!keepInTray && status.KeepAliveHost && !_announcedHostKeepAlive)
                    {
                        _announcedHostKeepAlive = true;
                        ShowBalloon("ToughShip is staying running in the system tray to serve your connected store registers.", ToolTipIcon.Info);
                    }
                }
                else if (status.ActiveClients > 0)
                {
                    _announcedHostKeepAlive = false;
                }
            });
        }

        private void RefreshHealthAsync()
        {
            if (_exiting) return;
            ThreadPool.QueueUserWorkItem(_ =>
            {
                Program.HealthResult probe = Program.ProbeHealth(_port, 1200);
                if (probe.Ready)
                {
                    UpdateStatusLabel("ToughShip v" + Program.GetPublicReleaseVersion() + " — Ready (:" + _port + ")");
                }
                else if (probe.Maintenance)
                {
                    UpdateStatusLabel("ToughShip — Maintenance pause");
                }
                else
                {
                    UpdateStatusLabel("ToughShip — Offline (click Restart)");
                }
            });
        }

        private void OpenRoute(string route)
        {
            Program.HealthResult probe = Program.ProbeHealth(_port, 800);
            if (!probe.Ready)
            {
                StartServerAsync(true, route);
                return;
            }
            Program.OpenAppWindow(_baseUrl + route);
        }

        private void OpenDataFolder()
        {
            string folder = Program.ResolveDataFolder();
            try
            {
                Directory.CreateDirectory(folder);
                Process.Start(new ProcessStartInfo
                {
                    FileName = "explorer.exe",
                    Arguments = "\"" + folder + "\"",
                    UseShellExecute = false
                });
            }
            catch
            {
                ShowBalloon("Store data folder: " + folder, ToolTipIcon.Info);
            }
        }

        private void RestartServer()
        {
            UpdateStatusLabel("Restarting ToughShip…");
            _serverReadyOnce = false;
            _otaInstalling = false;
            StopOwnedServer();
            StartServerAsync(true, "/");
        }

        private void StopOwnedServer()
        {
            try
            {
                if (_serverProcess != null && !_serverProcess.HasExited)
                {
                    Program.RequestGracefulShutdown(_port, _trayToken, 1200);
                    if (!_serverProcess.WaitForExit(2500))
                    {
                        _serverProcess.Kill();
                        _serverProcess.WaitForExit(3000);
                    }
                }
            }
            catch
            {
                // Process already exited.
            }
            finally
            {
                if (_serverProcess != null)
                {
                    _serverProcess.Dispose();
                    _serverProcess = null;
                }
                if (_processJob != null)
                {
                    _processJob.Dispose();
                    _processJob = null;
                }
            }
        }

        private void ShutdownAndExit()
        {
            if (_exiting) return;
            _exiting = true;
            try { _healthTimer.Stop(); } catch { }
            try { _lifecycleTimer.Stop(); } catch { }
            StopOwnedServer();
            try { _notifyIcon.Visible = false; } catch { }
            ExitThread();
        }

        private void UpdateStatusLabel(string text)
        {
            if (_exiting || _notifyIcon == null || _notifyIcon.ContextMenuStrip == null) return;
            try
            {
                if (_notifyIcon.ContextMenuStrip.InvokeRequired)
                {
                    _notifyIcon.ContextMenuStrip.BeginInvoke((Action)(() =>
                    {
                        _statusItem.Text = text;
                        _notifyIcon.Text = text.Length > 63 ? text.Substring(0, 63) : text;
                    }));
                }
                else
                {
                    _statusItem.Text = text;
                    _notifyIcon.Text = text.Length > 63 ? text.Substring(0, 63) : text;
                }
            }
            catch
            {
                // Control disposed during shutdown.
            }
        }

        private void UpdateMenuLabel(ToolStripMenuItem item, string text)
        {
            if (_exiting || item == null || _notifyIcon == null || _notifyIcon.ContextMenuStrip == null) return;
            try
            {
                if (_notifyIcon.ContextMenuStrip.InvokeRequired)
                {
                    _notifyIcon.ContextMenuStrip.BeginInvoke((Action)(() => item.Text = text));
                }
                else
                {
                    item.Text = text;
                }
            }
            catch
            {
                // Control disposed during shutdown.
            }
        }

        private void ShowBalloon(string text, ToolTipIcon icon)
        {
            if (_exiting || _notifyIcon == null) return;
            try
            {
                _notifyIcon.ShowBalloonTip(4000, "ToughShip", text, icon);
            }
            catch
            {
                // Ignore balloon failures.
            }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                SystemEvents.SessionEnding -= OnSessionEnding;
                try { if (_shutdownWait != null) _shutdownWait.Unregister(null); } catch { }
                try { if (_shutdownEvent != null) _shutdownEvent.Dispose(); } catch { }
                _healthTimer.Dispose();
                _lifecycleTimer.Dispose();
                StopOwnedServer();
                if (_notifyIcon.Icon != null) _notifyIcon.Icon.Dispose();
                _notifyIcon.Dispose();
                if (_iconHandle != IntPtr.Zero) NativeMethods.DestroyIcon(_iconHandle);
            }
            base.Dispose(disposing);
        }
    }
}
