using System.Text.Json;
using VeyraLabs.Api.Ai;
using VeyraLabs.Api.Learning;
using VeyraLabs.Api.Questions;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Api.Data;

// Preferences and other settings, one row each.
public sealed partial class Store
{
    public AiSettings AiSettings() => Query("SELECT value FROM settings WHERE key='ai'",
        r => JsonSerializer.Deserialize(r.GetString(0), AppJson.Default.AiSettings)!)
        .Select(s => s with { ApiKey = KeyVault.Open(s.ApiKey ?? ""), Saved = s.Saved?.Select(o => o with { ApiKey = KeyVault.Open(o.ApiKey ?? "") }).ToArray() })
        .FirstOrDefault() ?? new AiSettings();

    public void SaveAiSettings(AiSettings settings)
    {
        // SQLite leaves what it replaced in the file, and in the log beside it. A key that was removed must be gone from both.
        Execute("PRAGMA secure_delete=ON; INSERT INTO settings VALUES('ai',$v) ON CONFLICT(key) DO UPDATE SET value=$v",
            ("$v", JsonSerializer.Serialize(settings with
            {
                ApiKey = KeyVault.Seal(settings.ApiKey), Saved = settings.Saved?.Select(o => o with { ApiKey = KeyVault.Seal(o.ApiKey) }).ToArray(),
            }, AppJson.Default.AiSettings)));
        Execute("PRAGMA wal_checkpoint(TRUNCATE)");
    }

    /// <summary>How the learner has set up the interface, as the web app wrote it.</summary>
    public string Preferences() => Query("SELECT value FROM settings WHERE key='preferences'", r => r.GetString(0)).FirstOrDefault() ?? "{}";

    /// <summary>The "system" preference: which operating system's content to show.</summary>
    public string ChosenSystem() => Preference("system") ?? OperatingSystems.Linux;

    /// <summary>Whether the written parts are left out. It holds for open work too, so it can be switched where it is asked.</summary>
    public bool WritingOptional() => Preference("writing") == "optional";

    /// <summary>Whether the learner chose, when starting, to have no time recorded.</summary>
    public bool TimingOff() => IsOff("timeProblems");

    /// <summary>Whether the lab partner helps in steps and keeps unanswered answers to itself. On unless turned off.</summary>
    public bool PartnerHolds() => !IsOff("partnerHolds");

    /// <summary>The faint preview of what Tab would fill in, on the simulated server. On unless turned off.</summary>
    public bool TerminalSuggestions() => !IsOff("terminalSuggestions");

    /// <summary>Whether Today on Linux follows the plan from zero. On unless turned off.</summary>
    public bool FollowsLinuxPlan() => !IsOff("linuxPlan");

    /// <summary>A preference that is on unless it was turned off.</summary>
    private bool IsOff(string name)
    {
        using var saved = System.Text.Json.JsonDocument.Parse(Preferences());
        return saved.RootElement.TryGetProperty(name, out var value) && value.ValueKind == System.Text.Json.JsonValueKind.False;
    }

    /// <summary>A preference that is a number, or what it is when none was saved.</summary>
    public int PreferenceNumber(string name, int otherwise)
    {
        using var saved = System.Text.Json.JsonDocument.Parse(Preferences());
        return saved.RootElement.TryGetProperty(name, out var value) && value.ValueKind == System.Text.Json.JsonValueKind.Number
            && value.TryGetInt32(out var number) ? number : otherwise;
    }

    private string? Preference(string name)
    {
        using var saved = System.Text.Json.JsonDocument.Parse(Preferences());
        return saved.RootElement.TryGetProperty(name, out var value) && value.ValueKind == System.Text.Json.JsonValueKind.String
            ? value.GetString() : null;
    }

    /// <summary>The latest mixed test, or nothing.</summary>
    public string? MixedTest() => Query("SELECT value FROM settings WHERE key='mixed-test'", r => r.GetString(0)).FirstOrDefault();

    public void SaveMixedTest(string json) => Execute(
        "INSERT INTO settings VALUES('mixed-test',$v) ON CONFLICT(key) DO UPDATE SET value=$v", ("$v", json));

    /// <summary>Questions the lab partner has helped with and that are still to be answered.</summary>
    public string[] HelpedQuestions() => Query("SELECT value FROM settings WHERE key='helped-questions'",
        r => r.GetString(0).Split('\n', StringSplitOptions.RemoveEmptyEntries)).FirstOrDefault() ?? [];

    public void SaveHelpedQuestions(string[] ids) => Execute(
        "INSERT INTO settings VALUES('helped-questions',$v) ON CONFLICT(key) DO UPDATE SET value=$v", ("$v", string.Join('\n', ids)));

    public void SavePreferences(string json) => Execute(
        "INSERT INTO settings VALUES('preferences',$v) ON CONFLICT(key) DO UPDATE SET value=$v", ("$v", json));

    public VeyraLabs.Api.Services.UpdateState UpdateState() => Query("SELECT value FROM settings WHERE key='updates'",
        r => JsonSerializer.Deserialize(r.GetString(0), VeyraLabs.Api.Services.UpdateJson.Default.UpdateState)!).FirstOrDefault() ?? new();

    public void SaveUpdateState(VeyraLabs.Api.Services.UpdateState state) => Execute(
        "INSERT INTO settings VALUES('updates',$v) ON CONFLICT(key) DO UPDATE SET value=$v",
        ("$v", JsonSerializer.Serialize(state, VeyraLabs.Api.Services.UpdateJson.Default.UpdateState)));

    public VeyraLabs.Api.Labs.Vmware.VmIdleSettings VmIdle() => Query("SELECT value FROM settings WHERE key='vm-idle'",
        r => JsonSerializer.Deserialize(r.GetString(0), VeyraLabs.Api.Labs.Vmware.VmJson.Default.VmIdleSettings)!).FirstOrDefault() ?? new();

    public void SaveVmIdle(VeyraLabs.Api.Labs.Vmware.VmIdleSettings settings) => Execute(
        "INSERT INTO settings VALUES('vm-idle',$v) ON CONFLICT(key) DO UPDATE SET value=$v",
        ("$v", JsonSerializer.Serialize(settings, VeyraLabs.Api.Labs.Vmware.VmJson.Default.VmIdleSettings)));

    /// <summary>The night office's consequences. On unless turned off.</summary>
    public bool Consequences() => Preference("consequences") != "off";

    public SkillSummary? SkillSummary() => Query("SELECT value FROM settings WHERE key='skill-summary'",
        r => JsonSerializer.Deserialize(r.GetString(0), SummaryJson.Default.SkillSummary)).FirstOrDefault();

    public void SaveSkillSummary(SkillSummary summary) => Execute(
        "INSERT INTO settings VALUES('skill-summary',$v) ON CONFLICT(key) DO UPDATE SET value=$v",
        ("$v", JsonSerializer.Serialize(summary, SummaryJson.Default.SkillSummary)));

    /// <summary>
    /// Whether the loaded model may add questions by itself, off until the learner switches it on, and how often.
    /// Kept as "on 60"; "on" alone, from before there was a choice, means the default.
    /// </summary>
    public WritingSetting QuestionWriting()
    {
        var parts = (Query("SELECT value FROM settings WHERE key='question-writing'", r => r.GetString(0)).FirstOrDefault() ?? "off").Split(' ');
        return new(parts[0] == "on", parts.Length > 1 && int.TryParse(parts[1], out var minutes) ? minutes : WritingSetting.Default);
    }

    public void SaveQuestionWriting(WritingSetting setting) => Execute(
        "INSERT INTO settings VALUES('question-writing',$v) ON CONFLICT(key) DO UPDATE SET value=$v",
        ("$v", $"{(setting.Automatic ? "on" : "off")} {setting.Minutes}"));
}
