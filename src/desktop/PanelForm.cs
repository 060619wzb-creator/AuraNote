using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text.Json;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace AuraNote;

public sealed class PanelForm : Form
{
    private const int ResizeGrip = 6;

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNameCaseInsensitive = true,
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
    };

    private readonly StorageService _storage;
    private readonly TranslationService _translator = new();
    private readonly WebView2 _webView;
    private readonly System.Windows.Forms.Timer _suspendTimer;
    private readonly System.Windows.Forms.Timer _morphTimer;
    private readonly Stopwatch _morphWatch = new();

    private Rectangle _morphStartBounds;
    private Rectangle _morphEndBounds;
    private double _morphStartOpacity;
    private double _morphEndOpacity;
    private double _morphDurationMs = 210;
    private bool _morphIsOpening;
    private Action? _onMorphDone;

    private Size _preferredSize;
    private bool _isDarkTheme;
    private bool _webViewReady;
    private bool _initializing;
    private bool _isSuspended;
    private bool _isCollapsing;
    private bool _modalLock;
    private DateTime _shownAtUtc = DateTime.MinValue;

    public event Action<AppData>? DataSaved;
    public event Action? CollapseStarted;
    public event Action<ReminderSchedule>? TestReminderRequested;
    public event Action<string, string>? AppearanceChanged;

    public PanelForm(StorageService storage)
    {
        _storage = storage;

        var saved = _storage.LoadBubblePosition();
        int initialW = Math.Max(260, saved.PanelWidth);
        int initialH = Math.Max(280, saved.PanelHeight);
        _preferredSize = new Size(initialW, initialH);

        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        ShowInTaskbar = false;
        TopMost = true;
        BackColor = Color.White;
        Padding = new Padding(ResizeGrip);
        Size = _preferredSize;
        MinimumSize = new Size(140, 140);
        // Unconstrained max size so user can expand across the entire desktop!
        MaximumSize = Size.Empty;

        _webView = new WebView2
        {
            Dock = DockStyle.Fill,
            DefaultBackgroundColor = Color.White,
        };
        Controls.Add(_webView);

        _suspendTimer = new System.Windows.Forms.Timer { Interval = 4500 };
        _suspendTimer.Tick += async (_, _) =>
        {
            _suspendTimer.Stop();
            await TrySuspendWebViewAsync();
        };

        _morphTimer = new System.Windows.Forms.Timer { Interval = 12 };
        _morphTimer.Tick += OnMorphTick;

        HandleCreated += (_, _) => NativeMethods.ApplyWindows11RoundedStyle(Handle, _isDarkTheme);
        ResizeEnd += OnResizeEnded;
        Deactivate += (_, _) =>
        {
            if (_modalLock || _isCollapsing || !Visible) return;
            if ((DateTime.UtcNow - _shownAtUtc).TotalMilliseconds < 300) return;
            RequestAnimatedCollapse();
        };
        FormClosing += (_, e) =>
        {
            if (e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                RequestAnimatedCollapse();
            }
        };
    }

    public void ApplyTheme(string theme)
    {
        bool dark = BubbleWindow.ResolveIsDark(theme);
        _isDarkTheme = dark;
        var bg = dark ? Color.Black : Color.White;
        BackColor = bg;
        _webView.DefaultBackgroundColor = bg;
        if (IsHandleCreated)
        {
            NativeMethods.ApplyWindows11RoundedStyle(Handle, dark);
        }
    }

    private void OnResizeEnded(object? sender, EventArgs e)
    {
        if (_morphTimer.Enabled || _isCollapsing) return;

        // If user shrinks the notepad down very small, auto-collapse back into the Gork-bot!
        if (Width <= 205 || Height <= 215)
        {
            RequestAnimatedCollapse();
            return;
        }

        _preferredSize = Size;
        _storage.SavePanelSize(Width, Height);
    }

    /// <summary>
    /// Elastic OS-level window bounds + opacity animation so the entire white/black frame
    /// physically breathes out of and back into the Gork-bot icon!
    /// </summary>
    private void StartWindowMorph(
        Rectangle fromBounds,
        Rectangle toBounds,
        double fromOpacity,
        double toOpacity,
        double durationMs,
        bool isOpening,
        Action? onDone = null)
    {
        _morphStartBounds = fromBounds;
        _morphEndBounds = toBounds;
        _morphStartOpacity = fromOpacity;
        _morphEndOpacity = toOpacity;
        _morphDurationMs = durationMs;
        _morphIsOpening = isOpening;
        _onMorphDone = onDone;

        Bounds = fromBounds;
        Opacity = fromOpacity;
        _morphWatch.Restart();
        _morphTimer.Start();
    }

    private void OnMorphTick(object? sender, EventArgs e)
    {
        double t = Math.Clamp(_morphWatch.Elapsed.TotalMilliseconds / _morphDurationMs, 0.0, 1.0);

        // Elastic BackEase-Out on open (gentle playful overshoot), smooth Cubic-In on close
        double eased;
        if (_morphIsOpening)
        {
            const double c1 = 1.45;
            const double c3 = c1 + 1.0;
            double u = t - 1.0;
            eased = 1.0 + c3 * u * u * u + c1 * u * u;
        }
        else
        {
            eased = t * t * (2.2 - 1.2 * t);
        }

        int x = (int)Math.Round(_morphStartBounds.X + (_morphEndBounds.X - _morphStartBounds.X) * eased);
        int y = (int)Math.Round(_morphStartBounds.Y + (_morphEndBounds.Y - _morphStartBounds.Y) * eased);
        int w = Math.Max(140, (int)Math.Round(_morphStartBounds.Width + (_morphEndBounds.Width - _morphStartBounds.Width) * eased));
        int h = Math.Max(140, (int)Math.Round(_morphStartBounds.Height + (_morphEndBounds.Height - _morphStartBounds.Height) * eased));

        Bounds = new Rectangle(x, y, w, h);

        double opT = _morphIsOpening ? Math.Min(1.0, t * 1.45) : t;
        Opacity = Math.Clamp(_morphStartOpacity + (_morphEndOpacity - _morphStartOpacity) * opT, 0.0, 1.0);

        if (t >= 1.0)
        {
            _morphTimer.Stop();
            Bounds = _morphEndBounds;
            Opacity = _morphEndOpacity;
            var cb = _onMorphDone;
            _onMorphDone = null;
            cb?.Invoke();
        }
    }

    protected override void WndProc(ref Message m)
    {
        if (m.Msg == NativeMethods.WM_NCHITTEST)
        {
            base.WndProc(ref m);
            var pt = PointToClient(new Point(m.LParam.ToInt32()));
            int grip = ResizeGrip + 3;

            bool left = pt.X <= grip;
            bool right = pt.X >= ClientSize.Width - grip;
            bool top = pt.Y <= grip;
            bool bottom = pt.Y >= ClientSize.Height - grip;

            if (top && left) { m.Result = (IntPtr)NativeMethods.HTTOPLEFT; return; }
            if (top && right) { m.Result = (IntPtr)NativeMethods.HTTOPRIGHT; return; }
            if (bottom && left) { m.Result = (IntPtr)NativeMethods.HTBOTTOMLEFT; return; }
            if (bottom && right) { m.Result = (IntPtr)NativeMethods.HTBOTTOMRIGHT; return; }
            if (left) { m.Result = (IntPtr)NativeMethods.HTLEFT; return; }
            if (right) { m.Result = (IntPtr)NativeMethods.HTRIGHT; return; }
            if (top) { m.Result = (IntPtr)NativeMethods.HTTOP; return; }
            if (bottom) { m.Result = (IntPtr)NativeMethods.HTBOTTOM; return; }
            return;
        }

        base.WndProc(ref m);
    }

    private Rectangle _lastBubbleAnchorRect;

    /// <summary>
    /// Silently pre-warms WebView2 shortly after startup and immediately suspends it,
    /// eliminating the cold-boot hitch on the user's very first click while keeping idle CPU ~0%.
    /// </summary>
    public async Task PrewarmInBackgroundAsync()
    {
        if (_webViewReady || _initializing || Visible) return;
        try
        {
            // Create the Win32 handle silently without showing the window
            if (!IsHandleCreated) CreateHandle();
            await EnsureWebViewAsync();
            // Once loaded in background and still hidden, suspend after a brief settle
            await Task.Delay(1200);
            if (!Visible)
            {
                await TrySuspendWebViewAsync();
            }
        }
        catch
        {
            // Ignore background prewarm failures
        }
    }

    public async Task ShowNearBubbleAsync(double bubbleLeftDip, double bubbleTopDip, double bubbleSizeDip)
    {
        _suspendTimer.Stop();
        _morphTimer.Stop();
        _isCollapsing = false;
        _shownAtUtc = DateTime.UtcNow;

        var targetBounds = ComputeTargetBounds(bubbleLeftDip, bubbleTopDip, bubbleSizeDip, out var compactAnchor);
        _lastBubbleAnchorRect = compactAnchor;

        if (!Visible)
        {
            Bounds = compactAnchor;
            Opacity = 0.0;
            Show();
        }
        Activate();
        BringToFront();

        // Elastic OS-window exhale from the bot's exact position!
        StartWindowMorph(compactAnchor, targetBounds, 0.0, 1.0, 225, isOpening: true);

        await EnsureWebViewAsync();

        if (_webViewReady)
        {
            if (_isSuspended)
            {
                try
                {
                    _webView.CoreWebView2.Resume();
                    _isSuspended = false;
                }
                catch
                {
                    _isSuspended = false;
                }
            }
            PostToWeb("panel:open", null);
        }
    }

    public void RequestAnimatedCollapse()
    {
        if (!Visible || _isCollapsing) return;
        _isCollapsing = true;

        // Trigger bot pop-in AT THE EXACT SAME INSTANT as the panel elastically inhales!
        CollapseStarted?.Invoke();

        if (_webViewReady)
        {
            PostToWeb("panel:requestClose", null);
        }

        var currentBounds = Bounds;
        // Shrink elastically toward the bubble anchor
        int targetW = Math.Max(145, (int)(currentBounds.Width * 0.72));
        int targetH = Math.Max(145, (int)(currentBounds.Height * 0.72));
        int cx = _lastBubbleAnchorRect.Width > 0
            ? _lastBubbleAnchorRect.X + (_lastBubbleAnchorRect.Width - targetW) / 2
            : currentBounds.X + (currentBounds.Width - targetW) / 2;
        int cy = _lastBubbleAnchorRect.Height > 0
            ? _lastBubbleAnchorRect.Y + (_lastBubbleAnchorRect.Height - targetH) / 2
            : currentBounds.Y + (currentBounds.Height - targetH) / 2;

        // Blend gently toward bubble side
        int endX = (currentBounds.X + cx) / 2;
        int endY = (currentBounds.Y + cy) / 2;

        StartWindowMorph(
            currentBounds,
            new Rectangle(endX, endY, targetW, targetH),
            Opacity,
            0.0,
            175,
            isOpening: false,
            onDone: FinalizeCollapse);
    }

    private void FinalizeCollapse()
    {
        if (Visible)
        {
            Hide();
            Opacity = 1.0;
        }
        _isCollapsing = false;
        _suspendTimer.Stop();
        _suspendTimer.Start();
    }

    public async Task HibernateForGameAsync()
    {
        _morphTimer.Stop();
        _suspendTimer.Stop();
        if (Visible)
        {
            Hide();
            Opacity = 1.0;
        }
        _isCollapsing = false;
        await TrySuspendWebViewAsync();
    }

    public void PushDataUpdate(AppData data)
    {
        if (IsDisposed || !_webViewReady) return;
        try
        {
            BeginInvoke(() => PostToWeb("data:loaded", data));
        }
        catch { }
    }

    public void OpenRemindersTab()
    {
        if (_webViewReady)
        {
            PostToWeb("reminder:openNote", "reminders");
        }
    }

    private Rectangle ComputeTargetBounds(
        double bubbleLeftDip,
        double bubbleTopDip,
        double bubbleSizeDip,
        out Rectangle compactStart)
    {
        float dpiScale = DeviceDpi / 96f;
        int bx = (int)Math.Round(bubbleLeftDip * dpiScale);
        int by = (int)Math.Round(bubbleTopDip * dpiScale);
        int bSize = (int)Math.Round(bubbleSizeDip * dpiScale);

        var screen = Screen.FromPoint(new Point(bx + bSize / 2, by + bSize / 2));
        var wa = screen.WorkingArea;

        int panelW = Math.Clamp(_preferredSize.Width, 260, wa.Width - 16);
        int panelH = Math.Clamp(_preferredSize.Height, 280, wa.Height - 16);
        int gap = (int)(12 * dpiScale);

        bool bubbleOnRight = bx + bSize / 2 > wa.Left + wa.Width / 2;

        int x = bubbleOnRight
            ? bx - panelW - gap
            : bx + bSize + gap;

        int y = by - panelH / 2 + bSize / 2;

        if (x < wa.Left + 8) x = wa.Left + 8;
        if (x + panelW > wa.Right - 8) x = wa.Right - panelW - 8;
        if (y < wa.Top + 8) y = wa.Top + 8;
        if (y + panelH > wa.Bottom - 8) y = wa.Bottom - panelH - 8;

        int startW = Math.Max(150, (int)(panelW * 0.76));
        int startH = Math.Max(150, (int)(panelH * 0.76));
        int startX = bubbleOnRight ? (x + panelW - startW + 18) : (x - 18);
        int startY = y + (panelH - startH) / 2;

        compactStart = new Rectangle(startX, startY, startW, startH);
        return new Rectangle(x, y, panelW, panelH);
    }

    private async Task EnsureWebViewAsync()
    {
        if (_webViewReady || _initializing) return;
        _initializing = true;

        try
        {
            var envOptions = new CoreWebView2EnvironmentOptions
            {
                AdditionalBrowserArguments = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --disable-background-networking"
            };

            var env = await CoreWebView2Environment.CreateAsync(
                browserExecutableFolder: null,
                userDataFolder: _storage.WebViewUserDataDir,
                options: envOptions);

            await _webView.EnsureCoreWebView2Async(env);

            var core = _webView.CoreWebView2;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsZoomControlEnabled = false;
            core.Settings.IsBuiltInErrorPageEnabled = false;

            var wwwroot = Path.Combine(AppContext.BaseDirectory, "wwwroot");
            core.SetVirtualHostNameToFolderMapping(
                "app.auranote.local",
                wwwroot,
                CoreWebView2HostResourceAccessKind.Allow);

            core.WebMessageReceived += OnWebMessageReceived;
            core.NavigationCompleted += (_, _) =>
            {
                _webViewReady = true;
                var data = _storage.LoadData();
                ApplyTheme(data.Settings.Theme);
                PostToWeb("data:loaded", data);
                PostToWeb("panel:open", null);
            };

            core.Navigate("https://app.auranote.local/index.html");
        }
        catch (Exception ex)
        {
            MessageBox.Show(
                $"无法初始化 WebView2 渲染引擎：{ex.Message}",
                "AuraNote",
                MessageBoxButtons.OK,
                MessageBoxIcon.Error);
        }
        finally
        {
            _initializing = false;
        }
    }

    private void OnWebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        try
        {
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            var root = doc.RootElement;
            if (!root.TryGetProperty("type", out var typeProp)) return;
            var type = typeProp.GetString();

            switch (type)
            {
                case "data:load":
                {
                    var data = _storage.LoadData();
                    ApplyTheme(data.Settings.Theme);
                    PostToWeb("data:loaded", data);
                    break;
                }
                case "data:save":
                {
                    if (root.TryGetProperty("payload", out var payloadEl))
                    {
                        var data = JsonSerializer.Deserialize<AppData>(payloadEl.GetRawText(), JsonOptions);
                        if (data is not null)
                        {
                            _storage.SaveData(data);
                            DataSaved?.Invoke(data);
                        }
                    }
                    break;
                }
                case "window:drag":
                {
                    NativeMethods.ReleaseCapture();
                    NativeMethods.SendMessage(Handle, NativeMethods.WM_NCLBUTTONDOWN, (IntPtr)NativeMethods.HTCAPTION, IntPtr.Zero);
                    break;
                }
                case "window:collapse":
                case "window:collapse:done":
                {
                    RequestAnimatedCollapse();
                    break;
                }
                case "window:modalLock":
                {
                    if (root.TryGetProperty("payload", out var payloadEl) &&
                        payloadEl.TryGetProperty("locked", out var lockProp))
                    {
                        _modalLock = lockProp.GetBoolean();
                    }
                    break;
                }
                case "settings:autoStart":
                {
                    if (root.TryGetProperty("payload", out var payloadEl) &&
                        payloadEl.TryGetProperty("enabled", out var enProp))
                    {
                        _storage.SetAutoStart(enProp.GetBoolean());
                    }
                    break;
                }
                case "appearance:update":
                {
                    if (root.TryGetProperty("payload", out var payloadEl))
                    {
                        string theme = payloadEl.TryGetProperty("theme", out var tp) ? tp.GetString() ?? "light" : "light";
                        string botColor = payloadEl.TryGetProperty("botColor", out var bc) ? bc.GetString() ?? "auto" : "auto";
                        ApplyTheme(theme);
                        AppearanceChanged?.Invoke(theme, botColor);
                    }
                    break;
                }
                case "translate:request":
                {
                    if (root.TryGetProperty("payload", out var payloadEl))
                    {
                        string reqId = payloadEl.TryGetProperty("id", out var idP) ? idP.GetString() ?? "" : "";
                        string text = payloadEl.TryGetProperty("text", out var txtP) ? txtP.GetString() ?? "" : "";
                        _ = Task.Run(async () =>
                        {
                            var res = await _translator.TranslateAsync(text);
                            if (!IsDisposed)
                            {
                                BeginInvoke(() => PostToWeb("translate:result", new
                                {
                                    id = reqId,
                                    success = res.Success,
                                    translatedText = res.TranslatedText,
                                    direction = res.Direction,
                                    error = res.Error,
                                }));
                            }
                        });
                    }
                    break;
                }
                case "reminder:test":
                {
                    ReminderSchedule? rem = null;
                    if (root.TryGetProperty("payload", out var payloadEl))
                    {
                        rem = JsonSerializer.Deserialize<ReminderSchedule>(payloadEl.GetRawText(), JsonOptions);
                    }
                    rem ??= new ReminderSchedule
                    {
                        Id = "test",
                        Title = "AuraNote 定时提醒测试",
                        Frequency = "once",
                        Time = DateTime.Now.ToString("HH:mm"),
                        Enabled = true,
                    };
                    TestReminderRequested?.Invoke(rem);
                    break;
                }
            }
        }
        catch
        {
            // Ignore malformed messages
        }
    }

    private void PostToWeb(string type, object? payload)
    {
        if (!_webViewReady || _webView.CoreWebView2 is null) return;
        try
        {
            var json = JsonSerializer.Serialize(new { type, payload }, JsonOptions);
            _webView.CoreWebView2.PostWebMessageAsJson(json);
        }
        catch
        {
            // Ignore
        }
    }

    private async Task TrySuspendWebViewAsync()
    {
        if (Visible || !_webViewReady || _isSuspended || _webView.CoreWebView2 is null)
            return;

        try
        {
            _isSuspended = await _webView.CoreWebView2.TrySuspendAsync();
        }
        catch
        {
            // Ignore
        }
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            _morphTimer.Dispose();
            _suspendTimer.Dispose();
            _webView.Dispose();
        }
        base.Dispose(disposing);
    }
}
