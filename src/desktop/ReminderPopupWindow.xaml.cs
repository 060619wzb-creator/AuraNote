using System.Media;
using System.Windows;
using System.Windows.Media.Animation;
using System.Windows.Threading;

namespace AuraNote;

public partial class ReminderPopupWindow : Window
{
    private readonly ReminderSchedule _reminder;
    private readonly DispatcherTimer _autoCloseTimer;

    public event Action<ReminderSchedule>? SnoozeRequested;
    public event Action<ReminderSchedule>? OpenRequested;

    public ReminderPopupWindow(ReminderSchedule reminder, bool playSound)
    {
        InitializeComponent();
        _reminder = reminder;

        ReminderTitleText.Text = string.IsNullOrWhiteSpace(reminder.Title) ? "定时提醒时间到了" : reminder.Title;
        TimeBadge.Text = DateTime.Now.ToString("HH:mm");

        var wa = SystemParameters.WorkArea;
        Left = wa.Right - Width - 16;
        Top = wa.Bottom - Height - 16;

        Loaded += (_, _) =>
        {
            PlaySlideIn();
            if (playSound)
            {
                try { SystemSounds.Asterisk.Play(); } catch { }
            }
        };

        _autoCloseTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(18) };
        _autoCloseTimer.Tick += (_, _) => CloseGracefully();
        _autoCloseTimer.Start();
    }

    private void PlaySlideIn()
    {
        Opacity = 0;
        var slide = new DoubleAnimation(40, 0, TimeSpan.FromMilliseconds(260))
        {
            EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
        };
        var fade = new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(200));
        CardSlide.BeginAnimation(System.Windows.Media.TranslateTransform.XProperty, slide);
        BeginAnimation(OpacityProperty, fade);
    }

    private void CloseGracefully()
    {
        _autoCloseTimer.Stop();
        var fade = new DoubleAnimation(Opacity, 0, TimeSpan.FromMilliseconds(160));
        fade.Completed += (_, _) => Close();
        BeginAnimation(OpacityProperty, fade);
    }

    private void OnSnoozeClick(object sender, RoutedEventArgs e)
    {
        SnoozeRequested?.Invoke(_reminder);
        CloseGracefully();
    }

    private void OnOpenClick(object sender, RoutedEventArgs e)
    {
        OpenRequested?.Invoke(_reminder);
        CloseGracefully();
    }

    private void OnDismissClick(object sender, RoutedEventArgs e)
    {
        CloseGracefully();
    }
}
