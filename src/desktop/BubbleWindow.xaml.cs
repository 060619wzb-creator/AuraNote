using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Threading;

namespace AuraNote;

public partial class BubbleWindow : Window
{
    private enum BotMood { Calm, Happy, Sad, Curious, Confused, Angry }

    private static readonly BotMood[] MoodCycle =
    [
        BotMood.Calm,
        BotMood.Happy,
        BotMood.Curious,
        BotMood.Calm,
        BotMood.Confused,
        BotMood.Sad,
        BotMood.Calm,
        BotMood.Angry,
    ];

    private readonly StorageService _storage;
    private readonly DispatcherTimer _moodTimer;
    private readonly DispatcherTimer _blinkTimer;
    private int _moodIndex;
    private BotMood _currentMood = BotMood.Calm;
    private bool _isHovering;
    private bool _isDragging;
    private System.Windows.Point _mouseDownScreen;
    private double _windowStartLeft;
    private double _windowStartTop;

    public event Action? Clicked;
    public event Action? RequestExit;
    public event Action<bool>? ToggleAutoStart;

    public BubbleWindow(StorageService storage)
    {
        InitializeComponent();
        _storage = storage;

        RestorePosition();
        BuildContextMenu();

        RootGrid.MouseEnter += (_, _) =>
        {
            _isHovering = true;
            SetMood(BotMood.Happy, playMotion: false);
            AnimateScale(1.10, 180);
            AnimateTilt(6, 200);
        };
        RootGrid.MouseLeave += (_, _) =>
        {
            _isHovering = false;
            SetMood(BotMood.Calm, playMotion: false);
            AnimateScale(1.0, 200);
            AnimateTilt(0, 220);
        };
        RootGrid.MouseLeftButtonDown += OnMouseDown;
        RootGrid.MouseMove += OnMouseMove;
        RootGrid.MouseLeftButtonUp += OnMouseUp;

        // Expressive mood cycle every 5.8s while idle
        _moodTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(5.8) };
        _moodTimer.Tick += (_, _) => AdvanceIdleMood();
        _moodTimer.Start();

        // Natural eye blink every 3.4s when calm
        _blinkTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(3.4) };
        _blinkTimer.Tick += (_, _) => PlayBlink();
        _blinkTimer.Start();
    }

    public void SetAlertDot(bool visible)
    {
        Dispatcher.Invoke(() =>
        {
            AlertDot.Visibility = visible ? Visibility.Visible : Visibility.Collapsed;
        });
    }

    /// <summary>
    /// Enters ultra-low-power hibernation during fullscreen games (stops all animation timers -> ~0% CPU).
    /// </summary>
    public void EnterGameHibernate()
    {
        Dispatcher.Invoke(() =>
        {
            _moodTimer.Stop();
            _blinkTimer.Stop();
            if (IsVisible) Hide();
        });
    }

    public void ExitGameHibernate()
    {
        Dispatcher.Invoke(() =>
        {
            _moodTimer.Start();
            _blinkTimer.Start();
            PlayInhaleBounce();
        });
    }

    public void ApplyAppearance(string theme, string botColor)
    {
        Dispatcher.Invoke(() =>
        {
            bool isDark = ResolveIsDark(theme);
            System.Windows.Media.Color baseColor;

            if (string.IsNullOrWhiteSpace(botColor) || string.Equals(botColor, "auto", StringComparison.OrdinalIgnoreCase))
            {
                baseColor = isDark
                    ? System.Windows.Media.Color.FromRgb(18, 18, 22)
                    : System.Windows.Media.Color.FromRgb(255, 255, 255);
            }
            else
            {
                try
                {
                    baseColor = (System.Windows.Media.Color)System.Windows.Media.ColorConverter.ConvertFromString(botColor);
                }
                catch
                {
                    baseColor = isDark
                        ? System.Windows.Media.Color.FromRgb(18, 18, 22)
                        : System.Windows.Media.Color.FromRgb(255, 255, 255);
                }
            }

            // Compute luminance to adapt rim & question mark contrast automatically
            double lum = (0.299 * baseColor.R + 0.587 * baseColor.G + 0.114 * baseColor.B) / 255.0;
            bool shellIsDark = lum < 0.35;

            var hi = BlendColor(baseColor, Colors.White, shellIsDark ? 0.14 : 0.35);
            var lo = BlendColor(baseColor, Colors.Black, shellIsDark ? 0.35 : 0.08);

            var brush = new RadialGradientBrush
            {
                GradientOrigin = new System.Windows.Point(0.32, 0.22),
                Center = new System.Windows.Point(0.45, 0.35),
                RadiusX = 0.78,
                RadiusY = 0.78,
            };
            brush.GradientStops.Add(new GradientStop(hi, 0));
            brush.GradientStops.Add(new GradientStop(baseColor, 0.68));
            brush.GradientStops.Add(new GradientStop(lo, 1));

            BotShell.Fill = brush;
            BotShadow.Fill = new SolidColorBrush(baseColor);
            BotShell.Stroke = new SolidColorBrush(
                shellIsDark
                    ? System.Windows.Media.Color.FromArgb(90, 255, 255, 255)
                    : BlendColor(baseColor, Colors.Black, 0.13));

            // Night mode inverts visor & eyes: white visor + obsidian black eyes!
            if (isDark)
            {
                BotVisor.Background = new SolidColorBrush(Colors.White);
                BotVisor.BorderBrush = null;
                BotVisor.BorderThickness = new Thickness(0);
                Resources["EyePrimaryBrush"] = new SolidColorBrush(System.Windows.Media.Color.FromRgb(17, 17, 19));
                Resources["EyeSadBrush"] = new SolidColorBrush(System.Windows.Media.Color.FromRgb(37, 99, 235));
                Resources["EyeAngryBrush"] = new SolidColorBrush(System.Windows.Media.Color.FromRgb(220, 38, 38));
            }
            else
            {
                BotVisor.Background = new SolidColorBrush(System.Windows.Media.Color.FromRgb(20, 20, 22));
                BotVisor.BorderBrush = null;
                BotVisor.BorderThickness = new Thickness(0);
                Resources["EyePrimaryBrush"] = new SolidColorBrush(Colors.White);
                Resources["EyeSadBrush"] = new SolidColorBrush(System.Windows.Media.Color.FromRgb(147, 197, 253));
                Resources["EyeAngryBrush"] = new SolidColorBrush(System.Windows.Media.Color.FromRgb(251, 113, 133));
            }

            QuestionMark.Foreground = new SolidColorBrush(
                isDark ? Colors.White : System.Windows.Media.Color.FromRgb(20, 20, 22));
        });
    }

    public static bool ResolveIsDark(string? theme)
    {
        if (string.Equals(theme, "dark", StringComparison.OrdinalIgnoreCase)) return true;
        if (string.Equals(theme, "light", StringComparison.OrdinalIgnoreCase)) return false;
        int hour = DateTime.Now.Hour;
        return hour >= 18 || hour < 6;
    }

    private static System.Windows.Media.Color BlendColor(
        System.Windows.Media.Color a,
        System.Windows.Media.Color b,
        double t)
    {
        byte r = (byte)Math.Clamp(a.R + (b.R - a.R) * t, 0, 255);
        byte g = (byte)Math.Clamp(a.G + (b.G - a.G) * t, 0, 255);
        byte bl = (byte)Math.Clamp(a.B + (b.B - a.B) * t, 0, 255);
        return System.Windows.Media.Color.FromRgb(r, g, bl);
    }

    /// <summary>
    /// Synchronized elastic pop-in as the panel collapses (runs in parallel with panel fade-out).
    /// </summary>
    public void PlayInhaleBounce()
    {
        Dispatcher.Invoke(() =>
        {
            BotScale.BeginAnimation(ScaleTransform.ScaleXProperty, null);
            BotScale.BeginAnimation(ScaleTransform.ScaleYProperty, null);
            BeginAnimation(OpacityProperty, null);

            SetMood(BotMood.Happy, playMotion: false);
            BotScale.ScaleX = 0.55;
            BotScale.ScaleY = 0.55;
            Opacity = 0;
            Show();

            var scaleAnim = new DoubleAnimation(0.55, 1.0, TimeSpan.FromMilliseconds(260))
            {
                EasingFunction = new BackEase { EasingMode = EasingMode.EaseOut, Amplitude = 0.42 }
            };
            var fadeAnim = new DoubleAnimation(0, 1.0, TimeSpan.FromMilliseconds(150));

            BotScale.BeginAnimation(ScaleTransform.ScaleXProperty, scaleAnim);
            BotScale.BeginAnimation(ScaleTransform.ScaleYProperty, scaleAnim);
            BeginAnimation(OpacityProperty, fadeAnim);

            // Settle back to calm shortly after greeting
            var settle = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(900) };
            settle.Tick += (_, _) =>
            {
                settle.Stop();
                if (!_isHovering && IsVisible) SetMood(BotMood.Calm, playMotion: false);
            };
            settle.Start();
        });
    }

    /// <summary>
    /// Synchronized elastic shrink-out as the panel opens (runs in parallel with panel open).
    /// </summary>
    public void PlayExhale()
    {
        Dispatcher.Invoke(() =>
        {
            if (!IsVisible) return;
            var squish = new DoubleAnimation(1.0, 0.58, TimeSpan.FromMilliseconds(145))
            {
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseIn }
            };
            var fade = new DoubleAnimation(1.0, 0.0, TimeSpan.FromMilliseconds(140));
            fade.Completed += (_, _) =>
            {
                Hide();
                Opacity = 1;
                BotScale.BeginAnimation(ScaleTransform.ScaleXProperty, null);
                BotScale.BeginAnimation(ScaleTransform.ScaleYProperty, null);
                BotScale.ScaleX = 1;
                BotScale.ScaleY = 1;
            };
            BotScale.BeginAnimation(ScaleTransform.ScaleXProperty, squish);
            BotScale.BeginAnimation(ScaleTransform.ScaleYProperty, squish);
            BeginAnimation(OpacityProperty, fade);
        });
    }

    private void AdvanceIdleMood()
    {
        if (!IsVisible || _isHovering || _isDragging) return;
        _moodIndex = (_moodIndex + 1) % MoodCycle.Length;
        SetMood(MoodCycle[_moodIndex], playMotion: true);
    }

    private void SetMood(BotMood mood, bool playMotion)
    {
        _currentMood = mood;

        FaceCalm.Visibility = mood == BotMood.Calm ? Visibility.Visible : Visibility.Collapsed;
        FaceHappy.Visibility = mood == BotMood.Happy ? Visibility.Visible : Visibility.Collapsed;
        FaceSad.Visibility = mood == BotMood.Sad ? Visibility.Visible : Visibility.Collapsed;
        FaceCurious.Visibility = mood == BotMood.Curious ? Visibility.Visible : Visibility.Collapsed;
        FaceConfused.Visibility = mood == BotMood.Confused ? Visibility.Visible : Visibility.Collapsed;
        FaceAngry.Visibility = mood == BotMood.Angry ? Visibility.Visible : Visibility.Collapsed;
        QuestionMark.Visibility = mood == BotMood.Curious ? Visibility.Visible : Visibility.Collapsed;

        if (!playMotion) return;

        switch (mood)
        {
            case BotMood.Happy:
            {
                // Joyful mini hop
                var hop = new DoubleAnimationUsingKeyFrames();
                hop.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.Zero)));
                hop.KeyFrames.Add(new EasingDoubleKeyFrame(-4.5, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(170)), new CubicEase { EasingMode = EasingMode.EaseOut }));
                hop.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(360)), new BounceEase { EasingMode = EasingMode.EaseOut, Bounces = 1, Bounciness = 2 }));
                BotOffset.BeginAnimation(TranslateTransform.YProperty, hop);
                break;
            }
            case BotMood.Sad:
            {
                // Slow downward sigh
                var sigh = new DoubleAnimationUsingKeyFrames();
                sigh.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.Zero)));
                sigh.KeyFrames.Add(new EasingDoubleKeyFrame(3.0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(450)), new SineEase { EasingMode = EasingMode.EaseInOut }));
                sigh.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(1100)), new SineEase { EasingMode = EasingMode.EaseInOut }));
                BotOffset.BeginAnimation(TranslateTransform.YProperty, sigh);
                break;
            }
            case BotMood.Curious:
            {
                // Curious head tilt
                var tilt = new DoubleAnimationUsingKeyFrames();
                tilt.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.Zero)));
                tilt.KeyFrames.Add(new EasingDoubleKeyFrame(-13, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(240)), new CubicEase { EasingMode = EasingMode.EaseOut }));
                tilt.KeyFrames.Add(new EasingDoubleKeyFrame(-13, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(1200))));
                tilt.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(1500)), new CubicEase { EasingMode = EasingMode.EaseInOut }));
                BotTilt.BeginAnimation(RotateTransform.AngleProperty, tilt);
                break;
            }
            case BotMood.Confused:
            {
                // Left-right puzzled wiggle
                var wiggle = new DoubleAnimationUsingKeyFrames();
                wiggle.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.Zero)));
                wiggle.KeyFrames.Add(new EasingDoubleKeyFrame(10, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(180)), new SineEase()));
                wiggle.KeyFrames.Add(new EasingDoubleKeyFrame(-10, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(420)), new SineEase()));
                wiggle.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(680)), new SineEase()));
                BotTilt.BeginAnimation(RotateTransform.AngleProperty, wiggle);
                break;
            }
            case BotMood.Angry:
            {
                // Crisp tiny angry shake
                var shake = new DoubleAnimationUsingKeyFrames();
                shake.KeyFrames.Add(new LinearDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.Zero)));
                shake.KeyFrames.Add(new LinearDoubleKeyFrame(-2.4, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(55))));
                shake.KeyFrames.Add(new LinearDoubleKeyFrame(2.4, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(110))));
                shake.KeyFrames.Add(new LinearDoubleKeyFrame(-1.8, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(165))));
                shake.KeyFrames.Add(new LinearDoubleKeyFrame(1.4, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(220))));
                shake.KeyFrames.Add(new LinearDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(280))));
                BotOffset.BeginAnimation(TranslateTransform.XProperty, shake);
                break;
            }
            case BotMood.Calm:
            {
                // Subtle calm breath
                var breathe = new DoubleAnimationUsingKeyFrames();
                breathe.KeyFrames.Add(new EasingDoubleKeyFrame(1.0, KeyTime.FromTimeSpan(TimeSpan.Zero)));
                breathe.KeyFrames.Add(new EasingDoubleKeyFrame(1.05, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(420)), new SineEase { EasingMode = EasingMode.EaseInOut }));
                breathe.KeyFrames.Add(new EasingDoubleKeyFrame(1.0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(880)), new SineEase { EasingMode = EasingMode.EaseInOut }));
                BotScale.BeginAnimation(ScaleTransform.ScaleXProperty, breathe);
                BotScale.BeginAnimation(ScaleTransform.ScaleYProperty, breathe);
                break;
            }
        }
    }

    private void PlayBlink()
    {
        if (!IsVisible || _currentMood != BotMood.Calm || _isDragging) return;

        var blink = new DoubleAnimationUsingKeyFrames();
        blink.KeyFrames.Add(new LinearDoubleKeyFrame(1.0, KeyTime.FromTimeSpan(TimeSpan.Zero)));
        blink.KeyFrames.Add(new LinearDoubleKeyFrame(0.12, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(75))));
        blink.KeyFrames.Add(new LinearDoubleKeyFrame(1.0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(165))));
        BlinkScaleL.BeginAnimation(ScaleTransform.ScaleYProperty, blink);
        BlinkScaleR.BeginAnimation(ScaleTransform.ScaleYProperty, blink);
    }

    private void AnimateScale(double target, int ms)
    {
        var anim = new DoubleAnimation(target, TimeSpan.FromMilliseconds(ms))
        {
            EasingFunction = new BackEase { EasingMode = EasingMode.EaseOut, Amplitude = 0.25 }
        };
        BotScale.BeginAnimation(ScaleTransform.ScaleXProperty, anim);
        BotScale.BeginAnimation(ScaleTransform.ScaleYProperty, anim);
    }

    private void AnimateTilt(double target, int ms)
    {
        var anim = new DoubleAnimation(target, TimeSpan.FromMilliseconds(ms))
        {
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
        };
        BotTilt.BeginAnimation(RotateTransform.AngleProperty, anim);
    }

    private void OnMouseDown(object sender, MouseButtonEventArgs e)
    {
        _isDragging = false;
        _mouseDownScreen = PointToScreen(e.GetPosition(this));
        _windowStartLeft = Left;
        _windowStartTop = Top;
        RootGrid.CaptureMouse();
        AnimateScale(0.90, 75);
    }

    private void OnMouseMove(object sender, System.Windows.Input.MouseEventArgs e)
    {
        if (!RootGrid.IsMouseCaptured || e.LeftButton != MouseButtonState.Pressed) return;

        var currentScreen = PointToScreen(e.GetPosition(this));
        var dx = currentScreen.X - _mouseDownScreen.X;
        var dy = currentScreen.Y - _mouseDownScreen.Y;

        if (!_isDragging && (Math.Abs(dx) > 5 || Math.Abs(dy) > 5))
        {
            _isDragging = true;
        }

        if (_isDragging)
        {
            var dpi = VisualTreeHelper.GetDpi(this);
            Left = _windowStartLeft + dx / dpi.DpiScaleX;
            Top = _windowStartTop + dy / dpi.DpiScaleY;
        }
    }

    private void OnMouseUp(object sender, MouseButtonEventArgs e)
    {
        if (!RootGrid.IsMouseCaptured) return;
        RootGrid.ReleaseMouseCapture();

        if (_isDragging)
        {
            AnimateScale(1.0, 150);
            ClampToWorkArea();
            _storage.SaveBubblePosition(Left, Top);
        }
        else
        {
            SetAlertDot(false);
            Clicked?.Invoke();
        }
    }

    private void RestorePosition()
    {
        var workArea = SystemParameters.WorkArea;
        var saved = _storage.LoadBubblePosition();
        if (saved.Left >= 0 && saved.Top >= 0)
        {
            Left = saved.Left;
            Top = saved.Top;
            ClampToWorkArea();
        }
        else
        {
            Left = workArea.Right - Width - 20;
            Top = workArea.Bottom - Height - 84;
        }
    }

    private void ClampToWorkArea()
    {
        var wa = SystemParameters.WorkArea;
        if (Left < wa.Left - 8) Left = wa.Left - 8;
        if (Top < wa.Top - 8) Top = wa.Top - 8;
        if (Left > wa.Right - Width + 8) Left = wa.Right - Width + 8;
        if (Top > wa.Bottom - Height + 8) Top = wa.Bottom - Height + 8;
    }

    private void BuildContextMenu()
    {
        var menu = new ContextMenu();

        var openItem = new MenuItem { Header = "打开 AuraNote (Alt+Space)" };
        openItem.Click += (_, _) => Clicked?.Invoke();

        var autoStartItem = new MenuItem
        {
            Header = "开机自动启动",
            IsCheckable = true,
            IsChecked = _storage.IsAutoStartEnabled(),
        };
        autoStartItem.Click += (_, _) =>
        {
            ToggleAutoStart?.Invoke(autoStartItem.IsChecked);
        };

        var exitItem = new MenuItem { Header = "退出 AuraNote" };
        exitItem.Click += (_, _) => RequestExit?.Invoke();

        menu.Items.Add(openItem);
        menu.Items.Add(autoStartItem);
        menu.Items.Add(new Separator());
        menu.Items.Add(exitItem);

        RootGrid.ContextMenu = menu;
    }

    protected override void OnClosed(EventArgs e)
    {
        _moodTimer.Stop();
        _blinkTimer.Stop();
        base.OnClosed(e);
    }
}
