using System.IO;
using System.Text.Json;
using Microsoft.Win32;

namespace AuraNote;

public sealed class StorageService
{
    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        WriteIndented = true,
        PropertyNameCaseInsensitive = true,
    };

    private readonly string _dataDir;
    private readonly string _dataPath;
    private readonly string _posPath;
    private readonly string _webViewCacheDir;
    private readonly object _lock = new();

    public StorageService()
    {
        var localAppDir = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "AuraNote");
        _webViewCacheDir = Path.Combine(localAppDir, "WebView2");

        // Store user data cleanly in sibling `data\` folder next to `app\` (portable & easy to locate)
        var baseDir = AppContext.BaseDirectory.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
        var parentDir = Directory.GetParent(baseDir)?.FullName;
        var preferredDataDir = parentDir is not null &&
                               string.Equals(Path.GetFileName(baseDir), "app", StringComparison.OrdinalIgnoreCase)
            ? Path.Combine(parentDir, "data")
            : Path.Combine(baseDir, "data");

        try
        {
            Directory.CreateDirectory(preferredDataDir);
            _dataDir = preferredDataDir;
        }
        catch
        {
            Directory.CreateDirectory(localAppDir);
            _dataDir = localAppDir;
        }

        _dataPath = Path.Combine(_dataDir, "data.json");
        _posPath = Path.Combine(_dataDir, "window_state.json");

        MigrateLegacyDataIfNeeded(localAppDir);
    }

    private void MigrateLegacyDataIfNeeded(string legacyDir)
    {
        try
        {
            if (string.Equals(_dataDir, legacyDir, StringComparison.OrdinalIgnoreCase)) return;

            var legacyData = Path.Combine(legacyDir, "data.json");
            if (!File.Exists(_dataPath) && File.Exists(legacyData))
            {
                File.Copy(legacyData, _dataPath, overwrite: false);
            }

            var legacyPos = Path.Combine(legacyDir, "bubble_pos.json");
            if (!File.Exists(_posPath) && File.Exists(legacyPos))
            {
                File.Copy(legacyPos, _posPath, overwrite: false);
            }
        }
        catch
        {
            // Ignore migration errors
        }
    }

    public string DataDirectory => _dataDir;
    public string WebViewUserDataDir => _webViewCacheDir;

    public AppData LoadData()
    {
        lock (_lock)
        {
            try
            {
                if (File.Exists(_dataPath))
                {
                    var json = File.ReadAllText(_dataPath);
                    var data = JsonSerializer.Deserialize<AppData>(json, JsonOptions);
                    if (data is not null)
                    {
                        bool autoStart = IsAutoStartEnabled();
                        if (autoStart)
                        {
                            // Self-heal registry path if app folder moved
                            SetAutoStart(true);
                        }
                        data.Settings.AutoStart = autoStart;
                        return data;
                    }
                }
            }
            catch
            {
                // Fallback to fresh data
            }

            return new AppData
            {
                Settings = new AppSettings
                {
                    AutoStart = IsAutoStartEnabled(),
                    SoundEnabled = true,
                    GameModeAutoHide = true,
                    Theme = "auto",
                    BotColor = "auto",
                }
            };
        }
    }

    public void SaveData(AppData data)
    {
        lock (_lock)
        {
            try
            {
                var tmp = _dataPath + ".tmp";
                var json = JsonSerializer.Serialize(data, JsonOptions);
                File.WriteAllText(tmp, json);
                File.Move(tmp, _dataPath, overwrite: true);
            }
            catch
            {
                // Ignore transient IO failures
            }
        }
    }

    public BubblePosition LoadBubblePosition()
    {
        try
        {
            if (File.Exists(_posPath))
            {
                var json = File.ReadAllText(_posPath);
                return JsonSerializer.Deserialize<BubblePosition>(json, JsonOptions) ?? new BubblePosition();
            }
        }
        catch
        {
            // ignore
        }
        return new BubblePosition();
    }

    public void SaveBubblePosition(double left, double top)
    {
        try
        {
            var current = LoadBubblePosition();
            current.Left = left;
            current.Top = top;
            var json = JsonSerializer.Serialize(current, JsonOptions);
            File.WriteAllText(_posPath, json);
        }
        catch
        {
            // ignore
        }
    }

    public void SavePanelSize(int width, int height)
    {
        try
        {
            var current = LoadBubblePosition();
            current.PanelWidth = width;
            current.PanelHeight = height;
            var json = JsonSerializer.Serialize(current, JsonOptions);
            File.WriteAllText(_posPath, json);
        }
        catch
        {
            // ignore
        }
    }

    private const string RunKeyPath = @"SOFTWARE\Microsoft\Windows\CurrentVersion\Run";
    private const string AppName = "AuraNote";

    public bool IsAutoStartEnabled()
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(RunKeyPath, false);
            return key?.GetValue(AppName) is string val && !string.IsNullOrWhiteSpace(val);
        }
        catch
        {
            return false;
        }
    }

    public void SetAutoStart(bool enabled)
    {
        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(RunKeyPath, true);
            if (key is null) return;
            if (enabled)
            {
                var exePath = Environment.ProcessPath;
                if (!string.IsNullOrWhiteSpace(exePath))
                {
                    key.SetValue(AppName, $"\"{exePath}\"");
                }
                // Ensure Windows StartupApproved does not block AuraNote
                try
                {
                    using var approved = Registry.CurrentUser.OpenSubKey(
                        @"SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run", true);
                    approved?.DeleteValue(AppName, false);
                }
                catch { }
            }
            else
            {
                key.DeleteValue(AppName, false);
            }
        }
        catch
        {
            // ignore registry errors
        }
    }
}
