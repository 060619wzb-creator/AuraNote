using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace AuraNote;

public sealed class TranslationService
{
    private static readonly HttpClient Http = new()
    {
        Timeout = TimeSpan.FromSeconds(5),
    };

    private static readonly Regex ChineseRegex = new(@"[\u4e00-\u9fff]", RegexOptions.Compiled);

    static TranslationService()
    {
        Http.DefaultRequestHeaders.UserAgent.ParseAdd("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36");
    }

    public sealed record TranslationResult(
        bool Success,
        string TranslatedText,
        string Direction,
        string? Error = null);

    public async Task<TranslationResult> TranslateAsync(string text)
    {
        var input = text.Trim();
        if (string.IsNullOrEmpty(input))
            return new TranslationResult(false, string.Empty, string.Empty, "内容为空");

        bool hasChinese = ChineseRegex.IsMatch(input);
        string from = hasChinese ? "zh-CN" : "en";
        string to = hasChinese ? "en" : "zh-CN";
        string direction = hasChinese ? "中 → 英" : "英 → 中";

        // 1. Primary: Google Chrome Dictionary endpoint (fast, natural, verified no-CAPTCHA)
        var chromeDict = await TryClients5Async(input, from, to);
        if (IsValidTranslation(chromeDict, input, expectChinese: !hasChinese))
            return new TranslationResult(true, chromeDict!, direction);

        // 2. Fallback: Google gtx endpoint
        var google = await TryGoogleGtxAsync(input, from, to);
        if (IsValidTranslation(google, input, expectChinese: !hasChinese))
            return new TranslationResult(true, google!, direction);

        // 3. Fallback: MyMemory (filtered against quota warnings)
        var myMemory = await TryMyMemoryAsync(input, from, to);
        if (IsValidTranslation(myMemory, input, expectChinese: !hasChinese))
            return new TranslationResult(true, myMemory!, direction);

        return new TranslationResult(false, string.Empty, direction, "翻译服务暂时繁忙，请稍后再试");
    }

    private static bool IsValidTranslation(string? candidate, string original, bool expectChinese)
    {
        if (string.IsNullOrWhiteSpace(candidate)) return false;
        if (candidate.Contains("MYMEMORY WARNING", StringComparison.OrdinalIgnoreCase)) return false;
        // Prevent English-to-English echo when EN -> ZH was requested
        if (expectChinese && !ChineseRegex.IsMatch(candidate) &&
            string.Equals(candidate.Trim(), original.Trim(), StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }
        return true;
    }

    private static async Task<string?> TryClients5Async(string text, string from, string to)
    {
        try
        {
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(3.5));
            var url = $"https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl={from}&tl={to}&q={Uri.EscapeDataString(text)}";
            using var resp = await Http.GetAsync(url, cts.Token);
            if (!resp.IsSuccessStatusCode) return null;

            var json = await resp.Content.ReadAsStringAsync(cts.Token);
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;

            // Response is typically ["translated text"] or [["translated text", "en"]]
            if (root.ValueKind == JsonValueKind.Array && root.GetArrayLength() > 0)
            {
                var first = root[0];
                if (first.ValueKind == JsonValueKind.String)
                    return first.GetString();
                if (first.ValueKind == JsonValueKind.Array && first.GetArrayLength() > 0 && first[0].ValueKind == JsonValueKind.String)
                    return first[0].GetString();
            }
            if (root.ValueKind == JsonValueKind.String)
                return root.GetString();

            return null;
        }
        catch
        {
            return null;
        }
    }

    private static async Task<string?> TryGoogleGtxAsync(string text, string from, string to)
    {
        try
        {
            using var cts = new CancellationTokenSource(TimeSpan.FromMilliseconds(2200));
            var url = $"https://translate.googleapis.com/translate_a/single?client=gtx&sl={from}&tl={to}&dt=t&q={Uri.EscapeDataString(text)}";
            using var resp = await Http.GetAsync(url, cts.Token);
            if (!resp.IsSuccessStatusCode) return null;

            var json = await resp.Content.ReadAsStringAsync(cts.Token);
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Array || root.GetArrayLength() == 0) return null;

            var sb = new StringBuilder();
            foreach (var seg in root[0].EnumerateArray())
            {
                if (seg.ValueKind == JsonValueKind.Array && seg.GetArrayLength() > 0 && seg[0].ValueKind == JsonValueKind.String)
                {
                    sb.Append(seg[0].GetString());
                }
            }
            return sb.Length > 0 ? sb.ToString() : null;
        }
        catch
        {
            return null;
        }
    }

    private static async Task<string?> TryMyMemoryAsync(string text, string from, string to)
    {
        try
        {
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(3.5));
            var url = $"https://api.mymemory.translated.net/get?q={Uri.EscapeDataString(text.Length > 480 ? text[..480] : text)}&langpair={from}|{to}";
            using var resp = await Http.GetAsync(url, cts.Token);
            if (!resp.IsSuccessStatusCode) return null;

            var json = await resp.Content.ReadAsStringAsync(cts.Token);
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.TryGetProperty("responseData", out var rd) &&
                rd.TryGetProperty("translatedText", out var tt) &&
                tt.ValueKind == JsonValueKind.String)
            {
                return tt.GetString();
            }
            return null;
        }
        catch
        {
            return null;
        }
    }
}
