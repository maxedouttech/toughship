using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace ShipSimpleTray
{
    internal static class NativeMethods
    {
        [DllImport("user32.dll", CharSet = CharSet.Auto)]
        internal static extern bool DestroyIcon(IntPtr handle);
    }

    internal static class Program
    {
        private const string RunRegistryPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string RunValueName = "ShipSimple";
        private const string TrayVersion = "3.7.0";

        [STAThread]
        private static int Main(string[] args)
        {
            bool noBrowser = false;
            bool selfCheck = false;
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
                return 0;
            }

            string mutexName = "Local\\ShipSimple-Counter-Tray-" + port;
            bool createdNew;
            using (Mutex mutex = new Mutex(true, mutexName, out createdNew))
            {
                string baseUrl = "http://127.0.0.1:" + port;
                if (!createdNew)
                {
                    if (!noBrowser)
                    {
                        OpenAppWindow(baseUrl + "/");
                    }
                    return 0;
                }

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                using (TrayApplicationContext context = new TrayApplicationContext(port, noBrowser))
                {
                    Application.Run(context);
                }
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
                MessageBox.Show("ShipSimple is ready at " + url, "ShipSimple", MessageBoxButtons.OK, MessageBoxIcon.Information);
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

        internal static bool IsAutoStartEnabled()
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(RunRegistryPath, false))
                {
                    object val = key != null ? key.GetValue(RunValueName) : null;
                    return val != null && !string.IsNullOrWhiteSpace(val.ToString());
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
                    if (enable)
                    {
                        string exePath = Application.ExecutablePath;
                        key.SetValue(RunValueName, "\"" + exePath + "\" --no-browser");
                    }
                    else
                    {
                        if (key.GetValue(RunValueName) != null)
                        {
                            key.DeleteValue(RunValueName, false);
                        }
                    }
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

                // Deep obsidian-teal rounded squircle background (#0F4B53)
                using (GraphicsPath bgPath = RoundedRect(new Rectangle(1, 1, 30, 30), 8))
                using (SolidBrush bgBrush = new SolidBrush(Color.FromArgb(15, 75, 83)))
                {
                    g.FillPath(bgBrush, bgPath);
                }

                // Bridge + amber cargo containers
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

                    // Rugged cargo ship prow hull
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
                    bool isShipSimple = body.Contains("\"app\":\"shipsimple\"") || body.Contains("\"app\": \"shipsimple\"");
                    if ((int)res.StatusCode == 200 && isShipSimple)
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

        internal static string GetTrayVersion()
        {
            return TrayVersion;
        }
    }

    internal sealed class TrayApplicationContext : ApplicationContext
    {
        private readonly int _port;
        private readonly string _baseUrl;
        private readonly string _appRoot;
        private readonly NotifyIcon _notifyIcon;
        private readonly IntPtr _iconHandle;
        private readonly ToolStripMenuItem _statusItem;
        private readonly ToolStripMenuItem _autoStartItem;
        private readonly System.Windows.Forms.Timer _healthTimer;

        private Process _serverProcess;
        private bool _exiting;

        public TrayApplicationContext(int port, bool noBrowser)
        {
            _port = port;
            _baseUrl = "http://127.0.0.1:" + port;
            _appRoot = Program.ResolveAppRoot();

            ContextMenuStrip menu = new ContextMenuStrip();

            _statusItem = new ToolStripMenuItem("ToughShip Counter — Starting…")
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
                Text = "ToughShip Counter (toughship.io)",
                ContextMenuStrip = menu,
                Visible = true
            };
            _notifyIcon.DoubleClick += (s, e) => OpenRoute("/");

            _healthTimer = new System.Windows.Forms.Timer { Interval = 10000 };
            _healthTimer.Tick += (s, e) => RefreshHealthAsync();
            _healthTimer.Start();

            StartServerAsync(!noBrowser);
        }

        private void StartServerAsync(bool openBrowserWhenReady)
        {
            ThreadPool.QueueUserWorkItem(_ =>
            {
                Program.HealthResult initial = Program.ProbeHealth(_port, 900);
                if (initial.Ready)
                {
                    UpdateStatusLabel("ToughShip " + (string.IsNullOrEmpty(initial.Version) ? Program.GetTrayVersion() : initial.Version) + " — Ready (:" + _port + ")");
                    if (openBrowserWhenReady) Program.OpenAppWindow(_baseUrl + "/");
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
                string version = Program.GetTrayVersion();

                while (DateTime.UtcNow < deadline && !_exiting)
                {
                    Program.HealthResult probe = Program.ProbeHealth(_port, 700);
                    if (probe.Ready)
                    {
                        ready = true;
                        if (!string.IsNullOrEmpty(probe.Version)) version = probe.Version;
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
                    UpdateStatusLabel("ToughShip " + version + " — Ready (:" + _port + ")");
                    if (openBrowserWhenReady)
                    {
                        Program.OpenAppWindow(_baseUrl + "/");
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

                _serverProcess = Process.Start(psi);
                return _serverProcess != null;
            }
            catch (Exception ex)
            {
                ShowBalloon("Windows could not start ToughShip: " + ex.Message, ToolTipIcon.Error);
                return false;
            }
        }

        private void RefreshHealthAsync()
        {
            if (_exiting) return;
            ThreadPool.QueueUserWorkItem(_ =>
            {
                Program.HealthResult probe = Program.ProbeHealth(_port, 1200);
                if (probe.Ready)
                {
                    string ver = string.IsNullOrEmpty(probe.Version) ? Program.GetTrayVersion() : probe.Version;
                    UpdateStatusLabel("ToughShip " + ver + " — Ready (:" + _port + ")");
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
                StartServerAsync(true);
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
            StopOwnedServer();
            StartServerAsync(true);
        }

        private void StopOwnedServer()
        {
            try
            {
                if (_serverProcess != null && !_serverProcess.HasExited)
                {
                    _serverProcess.Kill();
                    _serverProcess.WaitForExit(3000);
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
            }
        }

        private void ShutdownAndExit()
        {
            _exiting = true;
            _healthTimer.Stop();
            StopOwnedServer();
            _notifyIcon.Visible = false;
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
                _healthTimer.Dispose();
                StopOwnedServer();
                if (_notifyIcon.Icon != null) _notifyIcon.Icon.Dispose();
                _notifyIcon.Dispose();
                if (_iconHandle != IntPtr.Zero) NativeMethods.DestroyIcon(_iconHandle);
            }
            base.Dispose(disposing);
        }
    }
}
