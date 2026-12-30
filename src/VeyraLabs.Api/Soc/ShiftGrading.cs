using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Api.Soc;

/// <summary>
/// The truth about one case, taken from Veyra: which alerts are real, and what a report on them has to say. Where Veyra
/// marks the malicious records they decide it. Otherwise the answers to the case's questions about the intruder do.
/// </summary>
public sealed class CaseFacts
{
    public string[] Addresses { get; }
    /// <summary>The accounts whose password the intruder had. None when every guess was wrong.</summary>
    public string[] Accounts { get; }
    /// <summary>The accounts the intruder tried to sign in to and did not have the password for.</summary>
    public string[] Tried { get; }
    public SocAlert[] Real { get; }
    /// <summary>Wrong passwords the intruder typed.</summary>
    public LogEvent[] Guesses { get; }
    /// <summary>The computers the intruder reached or tried to reach.</summary>
    public string[] Hosts { get; }

    public CaseFacts(InvestigationKind kind, CaseFile file, LogEvent[] events, SocAlert[] alerts)
    {
        var intruder = file.Questions.Where(q => kind.Intruder?.Contains(q.Id) == true).ToArray();
        var marked = file.MaliciousRecords is { Length: > 0 } ids ? ids.ToHashSet() : null;
        var bad = marked is null ? [] : events.Where(e => marked.Contains(e.Id)).ToArray();

        Addresses = marked is null
            ? [.. intruder.Where(q => q.Type == "ipAddress").Select(q => q.Answer)]
            : [.. bad.Select(e => DetectionRules.Value(e, "IpAddress")).OfType<string>().Where(DetectionRules.IsExternal).Distinct()];
        Accounts = marked is null
            ? [.. intruder.Where(q => q.Type == "account").Select(q => q.Answer)]
            // In the cloud a password was also right when only the second step stopped it.
            : [.. bad.Where(e => e.EventId == 4624).Select(e => DetectionRules.Value(e, "TargetUserName"))
                .Concat(bad.Where(e => e.Source == CloudCases.SignIn && DetectionRules.Value(e, "ResultType") is "0" or "50074" or "500121").Select(CaseReplay.Person))
                .OfType<string>().Distinct()];
        Tried = [.. bad.Where(e => e.EventId == 4625 || e.Source == CloudCases.SignIn).Select(CaseReplay.Person).OfType<string>()
            .Distinct(StringComparer.OrdinalIgnoreCase).Except(Accounts, StringComparer.OrdinalIgnoreCase)];

        var byId = events.ToDictionary(e => e.Id);
        Real = marked is not null
            ? [.. alerts.Where(a => a.Records.Any(marked.Contains))]
            : [.. alerts.Where(a => a.Records.Select(byId.GetValueOrDefault).OfType<LogEvent>().Any(Intruders))];

        // The network sensor writes a DNS record, and the domain controller a ticket request (4769) and a lockout (4740).
        // None of them is the computer the intruder was at. For a lockout, the wrong passwords (4625) name it. A cloud
        // service is not a computer anyone can name.
        Guesses = [.. events.Where(e => e.EventId == 4625 && DetectionRules.Value(e, "IpAddress") is { } ip && Addresses.Any(a => Matches("ipAddress", a, ip)))];
        Hosts = [.. Real.Where(a => a.Rule is not ("regular-lookups" or "ticket-burst"))
            .SelectMany(a => a.Rule == "repeated-lockouts" && Guesses.Length > 0 ? Guesses.Select(e => e.Host) : [a.Host]).Where(h => h != CloudCases.Tenant).Distinct()];
    }

    private bool Intruders(LogEvent e) =>
        DetectionRules.Value(e, "IpAddress") is { } ip && Addresses.Any(a => Matches("ipAddress", a, ip))
        || DetectionRules.AccountOf(e) is { } user && Accounts.Any(a => Matches("account", a, user));

    public static bool Matches(string type, string answer, string given) =>
        Grading.Correct(new("fact", "", type, [], [], answer, "", []), given);
}

public static class ShiftGrading
{
    public const string Escalate = "escalate";
    public const string Close = "close";

    private static string Said(string verdict) => verdict == Escalate ? "Escalated" : "Closed as a false alarm";

    /// <summary>One result for every alert, and for each real incident the report fields and what the timeline shows.</summary>
    public static List<QuestionResult> Case(Shift shift, ShiftCase of, CaseFile file, LogEvent[] events, CaseFacts facts, out bool missed)
    {
        var results = new List<QuestionResult>();
        var byId = events.ToDictionary(e => e.Id);
        LogEvent[] Shown(IEnumerable<string> ids) => [.. ids.Take(5).Select(byId.GetValueOrDefault).OfType<LogEvent>()];
        missed = false;

        foreach (var alert in shift.Alerts.Where(a => a.CaseId == of.Id))
        {
            var real = facts.Real.Contains(alert);
            var verdict = shift.Decisions[alert.Id].Verdict;
            missed |= real && verdict != Escalate;
            // A false alarm in a company with no attack also says what decides it, in the case's own words.
            var decides = facts.Real.Length == 0 ? file.Questions.FirstOrDefault(q => q.Id == "q-verdict")?.Explanation : null;
            var why = string.Join(" ", new[] { Verdict(alert, real, facts, byId), decides, DetectionRules.Limits.GetValueOrDefault(alert.Rule) }.Where(t => !string.IsNullOrEmpty(t)));
            // Repeated work is shown across its days: one ticket request of each.
            var shown = !real && alert.Rule == "ticket-burst"
                ? events.Where(e => e.EventId == 4769 && DetectionRules.Value(e, "TicketEncryptionType") == "0x17" && DetectionRules.AccountOf(e) == DetectionRules.AccountOf(byId[alert.Records[0]]))
                    .GroupBy(e => e.Time[..10]).Select(day => day.First().Id)
                : alert.Records;
            var right = verdict == (real ? Escalate : Close);
            // A wrong verdict also says how it could have been settled. It is the advice a hint would have given.
            var how = DetectionRules.Hints.GetValueOrDefault(alert.Rule) is { } advice ? string.Join(" ", advice) : null;
            results.Add(new($"alert-{alert.Id}", $"Alert {alert.Id}: {alert.Title} at {file.Organization}", right,
                Said(verdict), real ? "Escalate" : "Close as a false alarm", why, Shown(shown)) { Find = right ? null : how });
        }

        if (facts.Real.Length == 0) return results;
        var work = shift.Work.GetValueOrDefault(of.Id) ?? new CaseWork([], "", "", "");

        void Field(string id, string prompt, string type, string[] answers, string given, string why = "")
        {
            if (answers.Length == 0) return;
            // The first record of a real alert, or wrong password, that names each answer, so the answer can be checked.
            var records = facts.Real.SelectMany(a => a.Records).Distinct().Select(byId.GetValueOrDefault).OfType<LogEvent>().Concat(facts.Guesses).ToList();
            var proof = answers.Select(a => records.FirstOrDefault(e => type == "host" ? CaseFacts.Matches(type, a, e.Host)
                : e.Fields.Any(f => CaseFacts.Matches(type, a, f.Value)))).OfType<LogEvent>().Distinct().Take(5).ToArray();
            results.Add(new($"{of.Id}-{id}", $"Report on {file.Organization}: {prompt}", answers.Any(a => CaseFacts.Matches(type, a, given)),
                given, Named(answers), why, proof));
        }
        Field("address", "the intruder's address", "ipAddress", facts.Addresses, work.Address);
        if (facts.Accounts.Length == 0)
            Field("account", "an account the intruder tried", "account", facts.Tried, work.Account, "None of the passwords the intruder tried was right.");
        else
            Field("account", "the account the intruder had the password for", "account", facts.Accounts, work.Account,
                facts.Tried.Any(a => CaseFacts.Matches("account", a, work.Account)) ? "The intruder tried the account you named too, with a wrong password." : "");
        Field("host", "the computer affected", "host", facts.Hosts, work.Host);

        var pinned = work.Timeline.Select(p => p.Record).ToHashSet();
        foreach (var alert in facts.Real)
        {
            var covered = alert.Records.Any(pinned.Contains);
            results.Add(new($"{of.Id}-timeline-{alert.Id}", $"Timeline for {file.Organization}: {alert.Title.ToLowerInvariant()}", covered,
                covered ? "In your timeline" : "Not in your timeline", "One of its records in your timeline", "", covered ? [] : Shown(alert.Records)));
        }
        return results;
    }

    /// <summary>The right answers in one line. A long list of them shows the first few.</summary>
    private static string Named(string[] answers) => answers.Length <= 4 ? string.Join(" or ", answers)
        : $"{string.Join(", ", answers.Take(3))} or another of the {answers.Length}";

    /// <summary>What settles this alert, in the words of its own records.</summary>
    private static string Verdict(SocAlert alert, bool real, CaseFacts facts, Dictionary<string, LogEvent> byId)
    {
        if (!real)
            return facts.Real.Length > 0
                ? "This is not part of the intrusion found in the same logs: none of its records belong to it."
                : "Nothing in this company's logs was an attack. This was ordinary work that looks like one.";
        var records = alert.Records.Select(byId.GetValueOrDefault).OfType<LogEvent>().ToList();
        var shared = facts.Addresses.Where(a => records.Any(e => e.Fields.Any(f => CaseFacts.Matches("ipAddress", a, f.Value))))
            .Concat(facts.Accounts.Where(a => records.Any(e => DetectionRules.AccountOf(e) is { } user && CaseFacts.Matches("account", a, user))))
            .ToArray();
        return shared.Length == 0 ? "This is part of an attack: its records come from what the intruder did."
            : $"This is part of an attack: its records name {string.Join(" and ", shared)}, which the intruder used.";
    }

    /// <summary>The investigation score, and a shift with a real threat closed or missed is never solved.</summary>
    public static ScoreCard Score(int difficulty, QuestionResult[] results, int hints, bool missed, bool solvedBefore)
    {
        var card = Grading.Score(difficulty, results, hints, solvedBefore);
        if (!missed) return card;
        var breakdown = card.Breakdown.ToList();
        if (card.Score > Scoring.UnresolvedCap) breakdown.Add(new($"A real threat was closed: capped at {Scoring.UnresolvedCap}", Scoring.UnresolvedCap - card.Score));
        return card with { Resolved = false, Score = Math.Min(card.Score, Scoring.UnresolvedCap), Xp = 0, Breakdown = [.. breakdown] };
    }
}
