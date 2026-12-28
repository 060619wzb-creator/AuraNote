using System.Diagnostics;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Threading;

namespace AuraNote;

public partial class BubbleWindow : Window
{
    private enum BotMood
    {
        Calm, Happy, Shy, Sad, Crying, Curious, Confused, Angry,
        Sleepy, Sleeping, Sunny, Energetic, Striving, WorkingHard
    }

    private static readonly BotMood[] RandomMoods =
    [
        BotMood.Happy,
        BotMood.Shy,
        BotMood.Sad,
        BotMood.Crying,
        BotMood.Curious,
        BotMood.Confused,
        BotMood.Angry,
        BotMood.Sleepy,
        BotMood.Sleeping,
        BotMood.Sunny,
        BotMood.Energetic,
        BotMood.Striving,
        BotMood.WorkingHard,
    ];

    private readonly StorageService _storage;
    private readonly DispatcherTimer _moodTimer;
    private readonly DispatcherTimer _blinkTimer;
    private readonly DispatcherTimer _eyeTrackTimer;
    private readonly Random _rng = new();
    private readonly Stopwatch _eyeTrackWatch = Stopwatch.StartNew();
    private BotMood _lastRandomMood = BotMood.Calm;
    private BotMood _currentMood = BotMood.Calm;
    private double _eyeOffsetX;
    private double _eyeOffsetY;
    private double _visorOffsetX;
    private double _visorOffsetY;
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
            var hoverMood = _rng.Next(100) < 30 ? BotMood.Shy : BotMood.Happy;
            SetMood(hoverMood, playMotion: false);
            AnimateScale(1.10, 180);
            AnimateTilt(hoverMood == BotMood.Shy ? -6 : 6, 200);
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
        RootGrid.LostMouseCapture += (_, _) =>
        {
            _isDragging = false;
            _eyeTrackWatch.Restart();
        };

        // Spontaneous random mood timer: alternates between Calm (cursor-tracking) and random cute moods
        _moodTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(6.0) };
        _moodTimer.Tick += (_, _) => AdvanceIdleMood();
        _moodTimer.Start();

        // Natural eye blink every 3.4s when calm
        _blinkTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(3.4) };
        _blinkTimer.Tick += (_, _) => PlayBlink();
        _blinkTimer.Start();

        // Ultra-smooth 60fps frame-rate-independent 3D eye & head-parallax tracking
        _eyeTrackTimer = new DispatcherTimer(DispatcherPriority.Render)
        {
            Interval = TimeSpan.FromMilliseconds(16),
        };
        _eyeTrackTimer.Tick += (_, _) => UpdateEyeTracking();
        _eyeTrackTimer.Start();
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
            _eyeTrackTimer.Stop();
            StopMoodLoopAnimations();
            if (IsVisible) Hide();
        });
    }

    public void ExitGameHibernate()
    {
        Dispatcher.Invoke(() =>
        {
            _moodTimer.Start();
            _blinkTimer.Start();
            _eyeTrackTimer.Start();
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

            // Compute luminance to adapt 3D spherical shading, Fresnel rim & specular contrast
            double lum = (0.299 * baseColor.R + 0.587 * baseColor.G + 0.114 * baseColor.B) / 255.0;
            bool shellIsDark = lum < 0.35;

            var specCore = BlendColor(baseColor, Colors.White, shellIsDark ? 0.28 : 0.60);
            var midLit = BlendColor(baseColor, Colors.White, shellIsDark ? 0.08 : 0.12);
            var shade = BlendColor(baseColor, Colors.Black, shellIsDark ? 0.34 : 0.14);
            var deepAo = BlendColor(baseColor, Colors.Black, shellIsDark ? 0.62 : 0.27);
            var bounceRim = shellIsDark
                ? BlendColor(baseColor, Colors.White, 0.12)
                : BlendColor(baseColor, Colors.Black, 0.16);

            var brush = new RadialGradientBrush
            {
                GradientOrigin = new System.Windows.Point(0.30, 0.20),
                Center = new System.Windows.Point(0.44, 0.34),
                RadiusX = 0.72,
                RadiusY = 0.72,
            };
            brush.GradientStops.Add(new GradientStop(specCore, 0.00));
            brush.GradientStops.Add(new GradientStop(midLit, 0.38));
            brush.GradientStops.Add(new GradientStop(shade, 0.72));
            brush.GradientStops.Add(new GradientStop(deepAo, 0.91));
            brush.GradientStops.Add(new GradientStop(bounceRim, 1.00));

            BotShell.Fill = brush;
            BotShadow.Fill = new SolidColorBrush(baseColor);
            BotShell.Stroke = new SolidColorBrush(
                shellIsDark
                    ? System.Windows.Media.Color.FromArgb(85, 255, 255, 255)
                    : BlendColor(baseColor, Colors.Black, 0.18));

            // Adjust glossy specular & Fresnel rim intensity for dark vs light spheres
            ShellSpecular.Opacity = shellIsDark ? 0.42 : 0.88;
            BotRimOverlay.Opacity = shellIsDark ? 0.52 : 0.85;

            // Night mode inverts visor & eyes: curved porcelain white glass visor + obsidian black eyes
            if (isDark)
            {
                var visorBg = new LinearGradientBrush
                {
                    StartPoint = new System.Windows.Point(0.5, 0),
                    EndPoint = new System.Windows.Point(0.5, 1),
                };
                visorBg.GradientStops.Add(new GradientStop(System.Windows.Media.Color.FromRgb(234, 236, 242), 0.0));
                visorBg.GradientStops.Add(new GradientStop(System.Windows.Media.Color.FromRgb(255, 255, 255), 0.55));
                visorBg.GradientStops.Add(new GradientStop(System.Windows.Media.Color.FromRgb(218, 222, 232), 1.0));
                BotVisor.Background = visorBg;

                var visorBorder = new LinearGradientBrush
                {
                    StartPoint = new System.Windows.Point(0.5, 0),
                    EndPoint = new System.Windows.Point(0.5, 1),
                };
                visorBorder.GradientStops.Add(new GradientStop(System.Windows.Media.Color.FromArgb(140, 0, 0, 0), 0.0));
                visorBorder.GradientStops.Add(new GradientStop(System.Windows.Media.Color.FromArgb(70, 255, 255, 255), 1.0));
                BotVisor.BorderBrush = visorBorder;
                BotVisor.BorderThickness = new Thickness(0.9);
                VisorGlare.Opacity = 0.65;

                Resources["EyePrimaryBrush"] = new SolidColorBrush(System.Windows.Media.Color.FromRgb(17, 17, 19));
                Resources["EyeSadBrush"] = new SolidColorBrush(System.Windows.Media.Color.FromRgb(37, 99, 235));
                Resources["EyeTearBrush"] = new SolidColorBrush(System.Windows.Media.Color.FromRgb(2, 132, 199));
                Resources["EyeAngryBrush"] = new SolidColorBrush(System.Windows.Media.Color.FromRgb(220, 38, 38));
                Resources["BlushBrush"] = new SolidColorBrush(System.Windows.Media.Color.FromRgb(244, 63, 94));
                Resources["EyeSunnyBrush"] = new SolidColorBrush(System.Windows.Media.Color.FromRgb(217, 119, 6));
                Resources["EyeFireBrush"] = new SolidColorBrush(System.Windows.Media.Color.FromRgb(234, 88, 12));
            }
            else
            {
                var visorBg = new LinearGradientBrush
                {
                    StartPoint = new System.Windows.Point(0.5, 0),
                    EndPoint = new System.Windows.Point(0.5, 1),
                };
                visorBg.GradientStops.Add(new GradientStop(System.Windows.Media.Color.FromRgb(11, 11, 14), 0.0));
                visorBg.GradientStops.Add(new GradientStop(System.Windows.Media.Color.FromRgb(22, 22, 27), 0.62));
                visorBg.GradientStops.Add(new GradientStop(System.Windows.Media.Color.FromRgb(39, 39, 48), 1.0));
                BotVisor.Background = visorBg;

                var visorBorder = new LinearGradientBrush
                {
                    StartPoint = new System.Windows.Point(0.5, 0),
                    EndPoint = new System.Windows.Point(0.5, 1),
                };
                visorBorder.GradientStops.Add(new GradientStop(System.Windows.Media.Color.FromArgb(95, 0, 0, 0), 0.0));
                visorBorder.GradientStops.Add(new GradientStop(System.Windows.Media.Color.FromArgb(20, 0, 0, 0), 0.5));
                visorBorder.GradientStops.Add(new GradientStop(System.Windows.Media.Color.FromArgb(135, 255, 255, 255), 1.0));
                BotVisor.BorderBrush = visorBorder;
                BotVisor.BorderThickness = new Thickness(0.9);
                VisorGlare.Opacity = 1.0;

                Resources["EyePrimaryBrush"] = new SolidColorBrush(Colors.White);
                Resources["EyeSadBrush"] = new SolidColorBrush(System.Windows.Media.Color.FromRgb(147, 197, 253));
                Resources["EyeTearBrush"] = new SolidColorBrush(System.Windows.Media.Color.FromRgb(125, 211, 252));
                Resources["EyeAngryBrush"] = new SolidColorBrush(System.Windows.Media.Color.FromRgb(251, 113, 133));
                Resources["BlushBrush"] = new SolidColorBrush(System.Windows.Media.Color.FromRgb(244, 114, 182));
                Resources["EyeSunnyBrush"] = new SolidColorBrush(System.Windows.Media.Color.FromRgb(251, 191, 36));
                Resources["EyeFireBrush"] = new SolidColorBrush(System.Windows.Media.Color.FromRgb(251, 146, 60));
            }

            QuestionMark.Foreground = new SolidColorBrush(
                isDark ? Colors.White : System.Windows.Media.Color.FromRgb(20, 20, 22));
            SleepZzz.Foreground = new SolidColorBrush(
                isDark ? System.Windows.Media.Color.FromRgb(212, 212, 216) : System.Windows.Media.Color.FromRgb(82, 82, 91));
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
                StopMoodLoopAnimations();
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

        if (_currentMood == BotMood.Calm)
        {
            // Pick a random expression (never the same one twice in a row)
            BotMood next;
            do
            {
                next = RandomMoods[_rng.Next(RandomMoods.Length)];
            } while (next == _lastRandomMood);

            _lastRandomMood = next;
            SetMood(next, playMotion: true);
            // Hold expression for 3.2 ~ 4.4s, then return to Calm (cursor tracking)
            _moodTimer.Interval = TimeSpan.FromMilliseconds(_rng.Next(3200, 4400));
        }
        else
        {
            // Return to Calm and smoothly track the mouse cursor for 5.0 ~ 8.5s
            SetMood(BotMood.Calm, playMotion: false);
            _moodTimer.Interval = TimeSpan.FromMilliseconds(_rng.Next(5000, 8500));
        }
    }

    private void UpdateEyeTracking()
    {
        double dt = Math.Clamp(_eyeTrackWatch.Elapsed.TotalSeconds, 0.004, 0.05);
        _eyeTrackWatch.Restart();

        if (!IsVisible) return;

        double targetEyeX = 0;
        double targetEyeY = 0;
        double targetVisorX = 0;
        double targetVisorY = 0;

        if (_currentMood == BotMood.Calm && !_isDragging && NativeMethods.GetCursorPos(out var pt))
        {
            var dpi = VisualTreeHelper.GetDpi(this);
            double centerX = (Left + Width / 2.0) * dpi.DpiScaleX;
            double centerY = (Top + Height / 2.0) * dpi.DpiScaleY;

            double dx = pt.X - centerX;
            double dy = pt.Y - centerY;
            double dist = Math.Sqrt(dx * dx + dy * dy);

            if (dist > 0.5)
            {
                // Continuous smooth hyperbolic falloff: organic tracking at any distance with zero snap
                double factor = Math.Tanh(dist / 145.0);
                double nx = dx / dist;
                double ny = dy / dist;

                targetEyeX = nx * 4.2 * factor;
                targetEyeY = ny * 2.6 * factor;

                // Subtle 3D spherical head-turn parallax on visor & counter-parallax on specular highlight
                targetVisorX = nx * 1.55 * factor;
                targetVisorY = ny * 1.05 * factor;
            }
        }

        // Skip visual updates once converged to keep idle CPU near 0%
        if (Math.Abs(targetEyeX - _eyeOffsetX) < 0.006 &&
            Math.Abs(targetEyeY - _eyeOffsetY) < 0.006 &&
            Math.Abs(targetVisorX - _visorOffsetX) < 0.006 &&
            Math.Abs(targetVisorY - _visorOffsetY) < 0.006)
        {
            return;
        }

        // Frame-rate-independent exponential damping (eyes lead, 3D visor follows with gentle inertia)
        double eyeAlpha = 1.0 - Math.Exp(-16.0 * dt);
        double visorAlpha = 1.0 - Math.Exp(-10.5 * dt);

        _eyeOffsetX += (targetEyeX - _eyeOffsetX) * eyeAlpha;
        _eyeOffsetY += (targetEyeY - _eyeOffsetY) * eyeAlpha;
        _visorOffsetX += (targetVisorX - _visorOffsetX) * visorAlpha;
        _visorOffsetY += (targetVisorY - _visorOffsetY) * visorAlpha;

        CalmEyesShift.X = _eyeOffsetX;
        CalmEyesShift.Y = _eyeOffsetY;
        VisorShift.X = _visorOffsetX;
        VisorShift.Y = _visorOffsetY;
        SpecularShift.X = -_visorOffsetX * 0.45;
        SpecularShift.Y = -_visorOffsetY * 0.45;
    }

    private void SetMood(BotMood mood, bool playMotion)
    {
        bool changed = _currentMood != mood;
        _currentMood = mood;

        StopMoodLoopAnimations();

        FaceCalm.Visibility = mood == BotMood.Calm ? Visibility.Visible : Visibility.Collapsed;
        FaceHappy.Visibility = mood == BotMood.Happy ? Visibility.Visible : Visibility.Collapsed;
        FaceShy.Visibility = mood == BotMood.Shy ? Visibility.Visible : Visibility.Collapsed;
        FaceSad.Visibility = mood == BotMood.Sad ? Visibility.Visible : Visibility.Collapsed;
        FaceCrying.Visibility = mood == BotMood.Crying ? Visibility.Visible : Visibility.Collapsed;
        FaceCurious.Visibility = mood == BotMood.Curious ? Visibility.Visible : Visibility.Collapsed;
        FaceConfused.Visibility = mood == BotMood.Confused ? Visibility.Visible : Visibility.Collapsed;
        FaceAngry.Visibility = mood == BotMood.Angry ? Visibility.Visible : Visibility.Collapsed;
        FaceSleepy.Visibility = mood == BotMood.Sleepy ? Visibility.Visible : Visibility.Collapsed;
        FaceSleeping.Visibility = mood == BotMood.Sleeping ? Visibility.Visible : Visibility.Collapsed;
        FaceSunny.Visibility = mood == BotMood.Sunny ? Visibility.Visible : Visibility.Collapsed;
        FaceEnergetic.Visibility = mood == BotMood.Energetic ? Visibility.Visible : Visibility.Collapsed;
        FaceStriving.Visibility = mood == BotMood.Striving ? Visibility.Visible : Visibility.Collapsed;
        FaceWorkingHard.Visibility = mood == BotMood.WorkingHard ? Visibility.Visible : Visibility.Collapsed;
        QuestionMark.Visibility = mood == BotMood.Curious ? Visibility.Visible : Visibility.Collapsed;
        SleepZzz.Visibility = mood == BotMood.Sleeping ? Visibility.Visible : Visibility.Collapsed;

        if (changed)
        {
            var faceFade = new DoubleAnimation(0.35, 1.0, TimeSpan.FromMilliseconds(130))
            {
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
            };
            FaceCanvas.BeginAnimation(OpacityProperty, faceFade);
        }

        // Start face-internal ambient loops for Shy & Crying
        if (mood == BotMood.Shy)
        {
            StartShyFaceAnimations();
        }
        else if (mood == BotMood.Crying)
        {
            StartCryingFaceAnimations();
        }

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
            case BotMood.Shy:
            {
                // Bashful gentle sway & slight shy duck
                var sway = new DoubleAnimationUsingKeyFrames();
                sway.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.Zero)));
                sway.KeyFrames.Add(new EasingDoubleKeyFrame(-8, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(280)), new SineEase { EasingMode = EasingMode.EaseInOut }));
                sway.KeyFrames.Add(new EasingDoubleKeyFrame(6, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(680)), new SineEase { EasingMode = EasingMode.EaseInOut }));
                sway.KeyFrames.Add(new EasingDoubleKeyFrame(-4, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(1050)), new SineEase { EasingMode = EasingMode.EaseInOut }));
                sway.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(1400)), new SineEase { EasingMode = EasingMode.EaseInOut }));
                BotTilt.BeginAnimation(RotateTransform.AngleProperty, sway);

                var duck = new DoubleAnimationUsingKeyFrames();
                duck.KeyFrames.Add(new EasingDoubleKeyFrame(1.0, KeyTime.FromTimeSpan(TimeSpan.Zero)));
                duck.KeyFrames.Add(new EasingDoubleKeyFrame(0.95, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(260)), new SineEase { EasingMode = EasingMode.EaseOut }));
                duck.KeyFrames.Add(new EasingDoubleKeyFrame(1.0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(1200)), new SineEase { EasingMode = EasingMode.EaseInOut }));
                BotScale.BeginAnimation(ScaleTransform.ScaleXProperty, duck);
                BotScale.BeginAnimation(ScaleTransform.ScaleYProperty, duck);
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
            case BotMood.Crying:
            {
                // Cute sobbing quiver + slight slump
                var slump = new DoubleAnimationUsingKeyFrames();
                slump.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.Zero)));
                slump.KeyFrames.Add(new EasingDoubleKeyFrame(2.6, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(240)), new SineEase { EasingMode = EasingMode.EaseOut }));
                slump.KeyFrames.Add(new EasingDoubleKeyFrame(1.4, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(420)), new SineEase { EasingMode = EasingMode.EaseInOut }));
                slump.KeyFrames.Add(new EasingDoubleKeyFrame(2.8, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(620)), new SineEase { EasingMode = EasingMode.EaseInOut }));
                slump.KeyFrames.Add(new EasingDoubleKeyFrame(1.5, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(820)), new SineEase { EasingMode = EasingMode.EaseInOut }));
                slump.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(1350)), new SineEase { EasingMode = EasingMode.EaseInOut }));
                BotOffset.BeginAnimation(TranslateTransform.YProperty, slump);

                var quiver = new DoubleAnimationUsingKeyFrames();
                quiver.KeyFrames.Add(new LinearDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.Zero)));
                quiver.KeyFrames.Add(new LinearDoubleKeyFrame(-1.2, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(90))));
                quiver.KeyFrames.Add(new LinearDoubleKeyFrame(1.2, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(180))));
                quiver.KeyFrames.Add(new LinearDoubleKeyFrame(-1.0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(270))));
                quiver.KeyFrames.Add(new LinearDoubleKeyFrame(1.0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(360))));
                quiver.KeyFrames.Add(new LinearDoubleKeyFrame(-0.7, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(450))));
                quiver.KeyFrames.Add(new LinearDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(540))));
                BotOffset.BeginAnimation(TranslateTransform.XProperty, quiver);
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
            case BotMood.Sleepy:
            {
                // Drowsy slow nod-off
                var nod = new DoubleAnimationUsingKeyFrames();
                nod.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.Zero)));
                nod.KeyFrames.Add(new EasingDoubleKeyFrame(2.8, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(600)), new SineEase { EasingMode = EasingMode.EaseIn }));
                nod.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(850)), new CubicEase { EasingMode = EasingMode.EaseOut }));
                BotOffset.BeginAnimation(TranslateTransform.YProperty, nod);
                break;
            }
            case BotMood.Sleeping:
            {
                // Deep slow rhythmic sleeping breath
                var zzz = new DoubleAnimationUsingKeyFrames();
                zzz.KeyFrames.Add(new EasingDoubleKeyFrame(1.0, KeyTime.FromTimeSpan(TimeSpan.Zero)));
                zzz.KeyFrames.Add(new EasingDoubleKeyFrame(1.07, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(900)), new SineEase { EasingMode = EasingMode.EaseInOut }));
                zzz.KeyFrames.Add(new EasingDoubleKeyFrame(0.98, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(1800)), new SineEase { EasingMode = EasingMode.EaseInOut }));
                zzz.KeyFrames.Add(new EasingDoubleKeyFrame(1.0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(2200)), new SineEase { EasingMode = EasingMode.EaseInOut }));
                BotScale.BeginAnimation(ScaleTransform.ScaleXProperty, zzz);
                BotScale.BeginAnimation(ScaleTransform.ScaleYProperty, zzz);
                break;
            }
            case BotMood.Sunny:
            case BotMood.Energetic:
            {
                // Cheerful bright perk-up bounce
                var perk = new DoubleAnimationUsingKeyFrames();
                perk.KeyFrames.Add(new EasingDoubleKeyFrame(1.0, KeyTime.FromTimeSpan(TimeSpan.Zero)));
                perk.KeyFrames.Add(new EasingDoubleKeyFrame(1.11, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(170)), new BackEase { EasingMode = EasingMode.EaseOut, Amplitude = 0.35 }));
                perk.KeyFrames.Add(new EasingDoubleKeyFrame(1.0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(420)), new CubicEase { EasingMode = EasingMode.EaseOut }));
                BotScale.BeginAnimation(ScaleTransform.ScaleXProperty, perk);
                BotScale.BeginAnimation(ScaleTransform.ScaleYProperty, perk);
                break;
            }
            case BotMood.Striving:
            {
                // Energetic determined double-hop
                var pump = new DoubleAnimationUsingKeyFrames();
                pump.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.Zero)));
                pump.KeyFrames.Add(new EasingDoubleKeyFrame(-4.0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(120)), new CubicEase { EasingMode = EasingMode.EaseOut }));
                pump.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(240)), new CubicEase { EasingMode = EasingMode.EaseIn }));
                pump.KeyFrames.Add(new EasingDoubleKeyFrame(-3.5, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(360)), new CubicEase { EasingMode = EasingMode.EaseOut }));
                pump.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(480)), new CubicEase { EasingMode = EasingMode.EaseIn }));
                BotOffset.BeginAnimation(TranslateTransform.YProperty, pump);
                break;
            }
            case BotMood.WorkingHard:
            {
                // Focused rhythmic micro-nods
                var focus = new DoubleAnimationUsingKeyFrames();
                focus.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.Zero)));
                focus.KeyFrames.Add(new EasingDoubleKeyFrame(-6, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(160)), new SineEase()));
                focus.KeyFrames.Add(new EasingDoubleKeyFrame(6, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(340)), new SineEase()));
                focus.KeyFrames.Add(new EasingDoubleKeyFrame(0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(520)), new SineEase()));
                BotTilt.BeginAnimation(RotateTransform.AngleProperty, focus);
                break;
            }
        }
    }

    private void StartShyFaceAnimations()
    {
        // Soft pulsing rosy cheeks
        var blushPulse = new DoubleAnimation(0.58, 0.96, TimeSpan.FromMilliseconds(750))
        {
            AutoReverse = true,
            RepeatBehavior = RepeatBehavior.Forever,
            EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut }
        };
        ShyBlushL.BeginAnimation(OpacityProperty, blushPulse);
        ShyBlushR.BeginAnimation(OpacityProperty, blushPulse);

        // Subtle bashful averted eye glance
        var glanceX = new DoubleAnimationUsingKeyFrames { RepeatBehavior = RepeatBehavior.Forever };
        glanceX.KeyFrames.Add(new EasingDoubleKeyFrame(0.8, KeyTime.FromTimeSpan(TimeSpan.Zero)));
        glanceX.KeyFrames.Add(new EasingDoubleKeyFrame(0.8, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(700))));
        glanceX.KeyFrames.Add(new EasingDoubleKeyFrame(-1.2, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(1150)), new SineEase { EasingMode = EasingMode.EaseInOut }));
        glanceX.KeyFrames.Add(new EasingDoubleKeyFrame(-1.2, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(1900))));
        glanceX.KeyFrames.Add(new EasingDoubleKeyFrame(0.8, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(2350)), new SineEase { EasingMode = EasingMode.EaseInOut }));
        ShyEyeShift.BeginAnimation(TranslateTransform.XProperty, glanceX);
    }

    private void StartCryingFaceAnimations()
    {
        // Alternating falling teardrops for lively crying effect
        var dropL = new DoubleAnimation(0, 5.2, TimeSpan.FromMilliseconds(680))
        {
            RepeatBehavior = RepeatBehavior.Forever,
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseIn }
        };
        var fadeL = new DoubleAnimationUsingKeyFrames { RepeatBehavior = RepeatBehavior.Forever };
        fadeL.KeyFrames.Add(new LinearDoubleKeyFrame(0.0, KeyTime.FromTimeSpan(TimeSpan.Zero)));
        fadeL.KeyFrames.Add(new LinearDoubleKeyFrame(0.95, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(120))));
        fadeL.KeyFrames.Add(new LinearDoubleKeyFrame(0.85, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(460))));
        fadeL.KeyFrames.Add(new LinearDoubleKeyFrame(0.0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(680))));

        TearShiftL.BeginAnimation(TranslateTransform.YProperty, dropL);
        TearDropL.BeginAnimation(OpacityProperty, fadeL);

        var dropR = new DoubleAnimation(0, 5.2, TimeSpan.FromMilliseconds(680))
        {
            BeginTime = TimeSpan.FromMilliseconds(320),
            RepeatBehavior = RepeatBehavior.Forever,
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseIn }
        };
        var fadeR = new DoubleAnimationUsingKeyFrames
        {
            BeginTime = TimeSpan.FromMilliseconds(320),
            RepeatBehavior = RepeatBehavior.Forever
        };
        fadeR.KeyFrames.Add(new LinearDoubleKeyFrame(0.0, KeyTime.FromTimeSpan(TimeSpan.Zero)));
        fadeR.KeyFrames.Add(new LinearDoubleKeyFrame(0.95, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(120))));
        fadeR.KeyFrames.Add(new LinearDoubleKeyFrame(0.85, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(460))));
        fadeR.KeyFrames.Add(new LinearDoubleKeyFrame(0.0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(680))));

        TearShiftR.BeginAnimation(TranslateTransform.YProperty, dropR);
        TearDropR.BeginAnimation(OpacityProperty, fadeR);
    }

    private void StopMoodLoopAnimations()
    {
        ShyBlushL.BeginAnimation(OpacityProperty, null);
        ShyBlushR.BeginAnimation(OpacityProperty, null);
        ShyEyeShift.BeginAnimation(TranslateTransform.XProperty, null);
        ShyEyeShift.X = 0;

        TearShiftL.BeginAnimation(TranslateTransform.YProperty, null);
        TearDropL.BeginAnimation(OpacityProperty, null);
        TearShiftL.Y = 0;
        TearDropL.Opacity = 1;

        TearShiftR.BeginAnimation(TranslateTransform.YProperty, null);
        TearDropR.BeginAnimation(OpacityProperty, null);
        TearShiftR.Y = 0;
        TearDropR.Opacity = 1;
    }

    private void PlayBlink()
    {
        if (!IsVisible || _currentMood != BotMood.Calm || _isDragging) return;

        var blink = new DoubleAnimationUsingKeyFrames();
        blink.KeyFrames.Add(new LinearDoubleKeyFrame(1.0, KeyTime.FromTimeSpan(TimeSpan.Zero)));
        blink.KeyFrames.Add(new LinearDoubleKeyFrame(0.12, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(75))));
        blink.KeyFrames.Add(new LinearDoubleKeyFrame(1.0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(165))));

        if (_rng.Next(100) < 25)
        {
            blink.KeyFrames.Add(new LinearDoubleKeyFrame(1.0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(260))));
            blink.KeyFrames.Add(new LinearDoubleKeyFrame(0.12, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(335))));
            blink.KeyFrames.Add(new LinearDoubleKeyFrame(1.0, KeyTime.FromTimeSpan(TimeSpan.FromMilliseconds(425))));
        }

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

        bool wasDragging = _isDragging;
        _isDragging = false;
        RootGrid.ReleaseMouseCapture();
        _eyeTrackWatch.Restart();

        if (wasDragging)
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
        _eyeTrackTimer.Stop();
        StopMoodLoopAnimations();
        base.OnClosed(e);
    }
}
