using System.Globalization;
using System.Windows.Threading;

namespace AuraNote;

public sealed class ReminderEngine : IDisposable
{
    private readonly DispatcherTimer _timer;
    private readonly Dictionary<string, string> _lastFiredMinute = new();
    private readonly List<(DateTime FireAt, ReminderSchedule Reminder)> _snoozed = new();
    private List<ReminderSchedule> _reminders = new();

    public event Action<ReminderSchedule>? ReminderTriggered;
    /// <summary>Fired when reminders are automatically deleted or advanced after triggering/expiring.</summary>
    public event Action<List<ReminderSchedule>>? RemindersMutated;

    public ReminderEngine()
    {
        _timer = new DispatcherTimer(DispatcherPriority.Background)
        {
            Interval = TimeSpan.FromSeconds(1),
        };
        _timer.Tick += OnTick;
    }

    public void Start() => _timer.Start();

    public void UpdateReminders(List<ReminderSchedule> reminders)
    {
        _reminders = reminders.ToList();
    }

    public void Snooze(ReminderSchedule reminder, TimeSpan delay)
    {
        _snoozed.Add((DateTime.Now.Add(delay), reminder));
    }

    private void OnTick(object? sender, EventArgs e)
    {
        var now = DateTime.Now;
        var today = now.Date;
        var minuteKey = now.ToString("yyyy-MM-dd HH:mm");

        // 1. Check snoozed alerts
        for (int i = _snoozed.Count - 1; i >= 0; i--)
        {
            if (now >= _snoozed[i].FireAt)
            {
                var rem = _snoozed[i].Reminder;
                _snoozed.RemoveAt(i);
                ReminderTriggered?.Invoke(rem);
            }
        }

        // 2. Check due AND missed reminders — always alert once, then delete or advance by 1 day
        bool mutated = false;
        var toRemove = new HashSet<string>();

        foreach (var r in _reminders.ToList())
        {
            if (!r.Enabled) continue;
            if (!TryParseTime(r.Time, out int targetHour, out int targetMinute)) continue;
            if (_lastFiredMinute.TryGetValue(r.Id, out var lastKey) && lastKey == minuteKey)
                continue;

            switch (r.Frequency)
            {
                case "once":
                {
                    if (!TryParseDate(r.Date, out var targetDate)) break;
                    var scheduledAt = targetDate.AddHours(targetHour).AddMinutes(targetMinute);
                    if (now >= scheduledAt)
                    {
                        _lastFiredMinute[r.Id] = minuteKey;
                        bool isMissed = (now - scheduledAt).TotalMinutes >= 2;
                        TriggerWithOptionalMissedLabel(r, isMissed);
                        toRemove.Add(r.Id);
                        mutated = true;
                    }
                    break;
                }

                case "daily":
                {
                    var startDate = TryParseDate(r.StartDate, out var s) ? s : today;
                    bool hasEnd = TryParseDate(r.EndDate, out var endDate);

                    // Case A: entire range already passed while app was closed -> notify once & delete!
                    if (hasEnd && endDate < today)
                    {
                        _lastFiredMinute[r.Id] = minuteKey;
                        TriggerWithOptionalMissedLabel(r, isMissed: true);
                        toRemove.Add(r.Id);
                        mutated = true;
                        break;
                    }

                    // Case B: startDate is before today -> missed earlier day(s), check today's schedule
                    var effectiveDate = startDate < today ? today : startDate;
                    if (effectiveDate > today) break;

                    var scheduledToday = today.AddHours(targetHour).AddMinutes(targetMinute);
                    if (now >= scheduledToday || startDate < today)
                    {
                        _lastFiredMinute[r.Id] = minuteKey;
                        bool isMissed = startDate < today || (now - scheduledToday).TotalMinutes >= 2;
                        TriggerWithOptionalMissedLabel(r, isMissed);

                        var nextStart = now >= scheduledToday ? today.AddDays(1) : today;
                        if (hasEnd && nextStart > endDate)
                        {
                            toRemove.Add(r.Id);
                        }
                        else
                        {
                            r.StartDate = nextStart.ToString("yyyy-MM-dd");
                        }
                        mutated = true;
                    }
                    break;
                }

                case "weekly":
                {
                    var startDate = TryParseDate(r.StartDate, out var s) ? s : today;
                    bool hasEnd = TryParseDate(r.EndDate, out var endDate);

                    if (hasEnd && endDate < today)
                    {
                        _lastFiredMinute[r.Id] = minuteKey;
                        TriggerWithOptionalMissedLabel(r, isMissed: true);
                        toRemove.Add(r.Id);
                        mutated = true;
                        break;
                    }

                    if (startDate > today) break;

                    int isoWeekday = now.DayOfWeek == DayOfWeek.Sunday ? 7 : (int)now.DayOfWeek;
                    bool matchesToday = r.DaysOfWeek is { Count: > 0 } && r.DaysOfWeek.Contains(isoWeekday);
                    var scheduledToday = today.AddHours(targetHour).AddMinutes(targetMinute);

                    if (matchesToday && now >= scheduledToday)
                    {
                        _lastFiredMinute[r.Id] = minuteKey;
                        bool isMissed = (now - scheduledToday).TotalMinutes >= 2;
                        TriggerWithOptionalMissedLabel(r, isMissed);

                        var tomorrow = today.AddDays(1);
                        if (hasEnd && tomorrow > endDate)
                        {
                            toRemove.Add(r.Id);
                        }
                        else
                        {
                            r.StartDate = tomorrow.ToString("yyyy-MM-dd");
                        }
                        mutated = true;
                    }
                    break;
                }
            }
        }

        if (mutated)
        {
            if (toRemove.Count > 0)
            {
                _reminders.RemoveAll(r => toRemove.Contains(r.Id));
            }
            RemindersMutated?.Invoke(_reminders.ToList());
        }
    }

    private void TriggerWithOptionalMissedLabel(ReminderSchedule r, bool isMissed)
    {
        if (!isMissed)
        {
            ReminderTriggered?.Invoke(r);
            return;
        }

        var copy = new ReminderSchedule
        {
            Id = r.Id,
            Title = $"[错过补提醒] {r.Title}",
            NoteId = r.NoteId,
            Frequency = r.Frequency,
            Time = r.Time,
            Date = r.Date,
            StartDate = r.StartDate,
            EndDate = r.EndDate,
            DaysOfWeek = r.DaysOfWeek,
            Enabled = r.Enabled,
            CreatedAt = r.CreatedAt,
        };
        ReminderTriggered?.Invoke(copy);
    }

    private static bool TryParseDate(string? dateStr, out DateTime date)
    {
        date = default;
        if (string.IsNullOrWhiteSpace(dateStr)) return false;
        return DateTime.TryParseExact(dateStr, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out date);
    }

    private static bool TryParseTime(string time, out int hour, out int minute)
    {
        hour = 0;
        minute = 0;
        if (string.IsNullOrWhiteSpace(time)) return false;
        var parts = time.Split(':');
        if (parts.Length != 2) return false;
        return int.TryParse(parts[0], out hour) && int.TryParse(parts[1], out minute);
    }

    public void Dispose()
    {
        _timer.Stop();
    }
}
