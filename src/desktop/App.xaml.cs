using System.Drawing;
using System.Drawing.Drawing2D;
using System.Threading;
using System.Windows;
using System.Windows.Forms;

namespace AuraNote;

public partial class App : System.Windows.Application
{
    private const int HotkeyId = 0xA001;

    private Mutex? _singleInstanceMutex;
    private StorageService _storage = null!;
    private ReminderEngine _reminderEngine = null!;
    private BubbleWindow _bubble = null!;
    private PanelForm _panel = null!;
    private NotifyIcon _trayIcon = null!;
    private HotkeyWindow _hotkeyWindow = null!;
    private System.Windows.Threading.DispatcherTimer _autoThemeTimer = null!;
    private System.Windows.Threading.DispatcherTimer _gameModeTimer = null!;
    private bool _inGameHibernate;
    private bool _lastAppliedDark;
    private AppData _currentData = new();

    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);

        _singleInstanceMutex = new Mutex(true, "AuraNote_SingleInstance_Mutex_v1", out bool createdNew);
        if (!createdNew)
        {
            Shutdown();
            return;
        }

        _storage = new StorageService();
        _currentData = _storage.LoadData();

        _reminderEngine = new ReminderEngine();
        _reminderEngine.UpdateReminders(_currentData.Reminders);
        _reminderEngine.ReminderTriggered += OnReminderTriggered;
        _reminderEngine.RemindersMutated += updated =>
        {
            _currentData.Reminders = updated;
            _storage.SaveData(_currentData);
            _panel.PushDataUpdate(_currentData);
        };
        _reminderEngine.Start();

        _bubble = new BubbleWindow(_storage);
        _bubble.ApplyAppearance(_currentData.Settings.Theme, _currentData.Settings.BotColor);
        _bubble.Clicked += async () => await OpenPanelAsync();
        _bubble.RequestExit += ExitApplication;
        _bubble.ToggleAutoStart += enabled => _storage.SetAutoStart(enabled);

        _panel = new PanelForm(_storage);
        _panel.ApplyTheme(_currentData.Settings.Theme);
        _panel.DataSaved += data =>
        {
            _currentData = data;
            _reminderEngine.UpdateReminders(data.Reminders);
        };
        _panel.AppearanceChanged += (theme, botColor) =>
        {
            _currentData.Settings.Theme = theme;
            _currentData.Settings.BotColor = botColor;
            _lastAppliedDark = BubbleWindow.ResolveIsDark(theme);
            _bubble.ApplyAppearance(theme, botColor);
        };
        _panel.CollapseStarted += () => _bubble.PlayInhaleBounce();
        _panel.TestReminderRequested += rem => OnReminderTriggered(rem);

        _lastAppliedDark = BubbleWindow.ResolveIsDark(_currentData.Settings.Theme);
        _autoThemeTimer = new System.Windows.Threading.DispatcherTimer
        {
            Interval = TimeSpan.FromSeconds(30),
        };
        _autoThemeTimer.Tick += (_, _) =>
        {
            if (!string.Equals(_currentData.Settings.Theme, "auto", StringComparison.OrdinalIgnoreCase))
                return;
            bool nowDark = BubbleWindow.ResolveIsDark("auto");
            if (nowDark != _lastAppliedDark)
            {
                _lastAppliedDark = nowDark;
                _bubble.ApplyAppearance("auto", _currentData.Settings.BotColor);
                _panel.ApplyTheme("auto");
            }
        };
        _autoThemeTimer.Start();

        // Low-overhead 2s fullscreen game monitor (~0.00% CPU)
        _gameModeTimer = new System.Windows.Threading.DispatcherTimer(
            System.Windows.Threading.DispatcherPriority.Background)
        {
            Interval = TimeSpan.FromSeconds(2),
        };
        _gameModeTimer.Tick += async (_, _) => await CheckFullscreenGameAsync();
        _gameModeTimer.Start();

        SetupTrayIcon();
        SetupGlobalHotkey();

        // Start cleanly in ultra-lightweight floating Gork-bot mode!
        _bubble.PlayInhaleBounce();

        // Silently pre-warm WebView2 1.2s after startup so the VERY FIRST click is instant!
        _ = Task.Run(async () =>
        {
            await Task.Delay(1200);
            Dispatcher.Invoke(() => { _ = _panel.PrewarmInBackgroundAsync(); });
        });
    }

    private async Task CheckFullscreenGameAsync()
    {
        if (!_currentData.Settings.GameModeAutoHide)
        {
            if (_inGameHibernate)
            {
                _inGameHibernate = false;
                _bubble.ExitGameHibernate();
            }
            return;
        }

        var bubbleHwnd = new System.Windows.Interop.WindowInteropHelper(_bubble).Handle;
        var panelHwnd = _panel.IsHandleCreated ? _panel.Handle : IntPtr.Zero;
        bool fullscreen = NativeMethods.IsFullscreenAppRunning(bubbleHwnd, panelHwnd);

        if (fullscreen && !_inGameHibernate)
        {
            _inGameHibernate = true;
            _bubble.EnterGameHibernate();
            await _panel.HibernateForGameAsync();
        }
        else if (!fullscreen && _inGameHibernate)
        {
            _inGameHibernate = false;
            _bubble.ExitGameHibernate();
        }
    }

    private async Task OpenPanelAsync()
    {
        // Simultaneous cross-morph: bot shrinks out AT THE EXACT SAME TIME panel unfurls in!
        if (_bubble.IsVisible)
        {
            _bubble.PlayExhale();
        }
        await _panel.ShowNearBubbleAsync(_bubble.Left, _bubble.Top, _bubble.Width);
    }

    private async Task TogglePanelAsync()
    {
        if (_panel.Visible)
        {
            _panel.RequestAnimatedCollapse();
        }
        else
        {
            await OpenPanelAsync();
        }
    }

    private void OnReminderTriggered(ReminderSchedule reminder)
    {
        Dispatcher.Invoke(() =>
        {
            if (!_panel.Visible)
            {
                _bubble.SetAlertDot(true);
            }

            var popup = new ReminderPopupWindow(reminder, _currentData.Settings.SoundEnabled);
            popup.SnoozeRequested += rem => _reminderEngine.Snooze(rem, TimeSpan.FromMinutes(5));
            popup.OpenRequested += async _ =>
            {
                await OpenPanelAsync();
                _panel.OpenRemindersTab();
            };
            popup.Show();
        });
    }

    private void SetupTrayIcon()
    {
        _trayIcon = new NotifyIcon
        {
            Icon = CreateMinimalOrbIcon(),
            Text = "AuraNote · 极简桌面记事本 (Alt+Space)",
            Visible = true,
        };

        var menu = new ContextMenuStrip();
        menu.Items.Add("打开 / 收起 AuraNote (Alt+Space)", null, async (_, _) => await TogglePanelAsync());
        menu.Items.Add("显示悬浮气泡", null, (_, _) =>
        {
            if (_panel.Visible) _panel.RequestAnimatedCollapse();
            else _bubble.PlayInhaleBounce();
        });
        menu.Items.Add(new ToolStripSeparator());

        var autoStartItem = new ToolStripMenuItem("开机自动启动")
        {
            Checked = _storage.IsAutoStartEnabled(),
            CheckOnClick = true,
        };
        autoStartItem.Click += (_, _) => _storage.SetAutoStart(autoStartItem.Checked);
        menu.Items.Add(autoStartItem);

        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("退出", null, (_, _) => ExitApplication());

        _trayIcon.ContextMenuStrip = menu;
        _trayIcon.MouseClick += async (_, args) =>
        {
            if (args.Button == MouseButtons.Left)
            {
                await TogglePanelAsync();
            }
        };
    }

    private void SetupGlobalHotkey()
    {
        _hotkeyWindow = new HotkeyWindow(async () => await TogglePanelAsync());
        NativeMethods.RegisterHotKey(
            _hotkeyWindow.Handle,
            HotkeyId,
            NativeMethods.MOD_ALT | NativeMethods.MOD_NOREPEAT,
            NativeMethods.VK_SPACE);
    }

    private static Icon CreateMinimalOrbIcon()
    {
        using var bmp = new Bitmap(32, 32);
        using var g = Graphics.FromImage(bmp);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.Clear(Color.Transparent);

        using var bgBrush = new SolidBrush(Color.White);
        using var outerPen = new Pen(Color.FromArgb(215, 215, 222), 1.4f);
        using var visorBrush = new SolidBrush(Color.FromArgb(20, 20, 22));
        using var eyeBrush = new SolidBrush(Color.White);

        g.FillEllipse(bgBrush, 2, 2, 28, 28);
        g.DrawEllipse(outerPen, 2.5f, 2.5f, 27, 27);
        g.FillRectangle(visorBrush, 7, 11, 18, 10);
        g.FillEllipse(visorBrush, 5, 11, 8, 10);
        g.FillEllipse(visorBrush, 19, 11, 8, 10);
        g.FillEllipse(eyeBrush, 10, 14, 3.5f, 4.5f);
        g.FillEllipse(eyeBrush, 18.5f, 14, 3.5f, 4.5f);

        var hIcon = bmp.GetHicon();
        return Icon.FromHandle(hIcon);
    }

    private void ExitApplication()
    {
        try
        {
            NativeMethods.UnregisterHotKey(_hotkeyWindow.Handle, HotkeyId);
            _hotkeyWindow.DestroyHandle();
        }
        catch { }

        _gameModeTimer.Stop();
        _autoThemeTimer.Stop();
        _reminderEngine.Dispose();
        _trayIcon.Visible = false;
        _trayIcon.Dispose();
        _panel.Dispose();
        _bubble.Close();
        _singleInstanceMutex?.ReleaseMutex();
        _singleInstanceMutex?.Dispose();
        Shutdown();
    }

    private sealed class HotkeyWindow : NativeWindow
    {
        private readonly Func<Task> _onHotkey;

        public HotkeyWindow(Func<Task> onHotkey)
        {
            _onHotkey = onHotkey;
            CreateHandle(new CreateParams());
        }

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == NativeMethods.WM_HOTKEY && m.WParam.ToInt32() == HotkeyId)
            {
                _ = _onHotkey();
            }
            base.WndProc(ref m);
        }
    }
}
