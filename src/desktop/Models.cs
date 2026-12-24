using System.Text.Json;
using System.Text.Json.Serialization;

namespace AuraNote;

public sealed class AppData
{
    [JsonPropertyName("notes")]
    public List<NoteItem> Notes { get; set; } = new();

    [JsonPropertyName("reminders")]
    public List<ReminderSchedule> Reminders { get; set; } = new();

    [JsonPropertyName("calendarEmojis")]
    public Dictionary<string, string> CalendarEmojis { get; set; } = new();

    [JsonPropertyName("settings")]
    public AppSettings Settings { get; set; } = new();
}

public sealed class NoteItem
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = string.Empty;

    [JsonPropertyName("title")]
    public string? Title { get; set; }

    [JsonPropertyName("content")]
    public string Content { get; set; } = string.Empty;

    [JsonPropertyName("richHtml")]
    public string? RichHtml { get; set; }

    [JsonPropertyName("images")]
    public List<JsonElement>? Images { get; set; }

    [JsonPropertyName("category")]
    public string Category { get; set; } = "short";

    [JsonPropertyName("starred")]
    public bool Starred { get; set; }

    [JsonPropertyName("ttlDays")]
    public int? TtlDays { get; set; }

    [JsonPropertyName("createdAt")]
    public string CreatedAt { get; set; } = string.Empty;

    [JsonPropertyName("updatedAt")]
    public string UpdatedAt { get; set; } = string.Empty;
}

public sealed class ReminderSchedule
{
    [JsonPropertyName("id")]
    public string Id { get; set; } = string.Empty;

    [JsonPropertyName("title")]
    public string Title { get; set; } = string.Empty;

    [JsonPropertyName("noteId")]
    public string? NoteId { get; set; }

    /// <summary>once | daily | weekly</summary>
    [JsonPropertyName("frequency")]
    public string Frequency { get; set; } = "once";

    /// <summary>HH:mm (24h)</summary>
    [JsonPropertyName("time")]
    public string Time { get; set; } = "09:00";

    /// <summary>YYYY-MM-DD for 'once'</summary>
    [JsonPropertyName("date")]
    public string? Date { get; set; }

    /// <summary>YYYY-MM-DD start date for 'daily' / 'weekly' range</summary>
    [JsonPropertyName("startDate")]
    public string? StartDate { get; set; }

    /// <summary>YYYY-MM-DD end date for 'daily' / 'weekly' range</summary>
    [JsonPropertyName("endDate")]
    public string? EndDate { get; set; }

    /// <summary>1 (Mon) .. 7 (Sun) for 'weekly'</summary>
    [JsonPropertyName("daysOfWeek")]
    public List<int>? DaysOfWeek { get; set; }

    [JsonPropertyName("enabled")]
    public bool Enabled { get; set; } = true;

    [JsonPropertyName("lastTriggeredAt")]
    public string? LastTriggeredAt { get; set; }

    [JsonPropertyName("createdAt")]
    public string CreatedAt { get; set; } = string.Empty;
}

public sealed class AppSettings
{
    [JsonPropertyName("autoStart")]
    public bool AutoStart { get; set; }

    [JsonPropertyName("soundEnabled")]
    public bool SoundEnabled { get; set; } = true;

    [JsonPropertyName("gameModeAutoHide")]
    public bool GameModeAutoHide { get; set; } = true;

    [JsonPropertyName("theme")]
    public string Theme { get; set; } = "auto";

    [JsonPropertyName("botColor")]
    public string BotColor { get; set; } = "auto";
}

public sealed class BubblePosition
{
    public double Left { get; set; } = -1;
    public double Top { get; set; } = -1;
    public int PanelWidth { get; set; } = 390;
    public int PanelHeight { get; set; } = 540;
}
