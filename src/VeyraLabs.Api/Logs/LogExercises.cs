using System.Text.RegularExpressions;

namespace VeyraLabs.Api.Logs;

/// <summary>
/// A search: the learner's result must hold the same answer as <see cref="OneWay"/> does. With <see cref="SameRecords"/>
/// the answer is which records were found. Otherwise it is the values in the columns of OneWay, under any names, beside
/// any others. <see cref="BusiestFirst"/> names a column whose values must go from high to low.
/// </summary>
public sealed record LogSearch(string Id, string Title, string Task, string OneWay, bool SameRecords = false, string? BusiestFirst = null);

/// <summary>
/// An alert rule: every row the query returns is one alert. It is judged by which of the things that happened its rows
/// were made from, on the days shown and on days the learner has not seen.
/// </summary>
public sealed record LogRule(string Id, string Title, string Task, int MaxMissed, int MaxFalse, int MaxAlerts, bool BreakInsOnly, string OneWay);

/// <summary>
/// A rule written in a security job, against the records of the job's own server. Each alert is about one value of
/// <see cref="Column"/>, which <see cref="Who"/> finds in a line. <see cref="Mine"/> finds who the learner's own test was:
/// the rule has to name them all. <see cref="Week"/> makes a week of such a server's records to judge it on.
/// </summary>
public sealed record ServerRule(LogRule Rule, string Server, string Column, string Several, Func<string, string?> Who,
    Func<string[], string[]> Mine, string NothingDone, Func<int, (Soc.TuningDays Days, SshLine[] Lines)> Week);

/// <summary>The rules of the security jobs. This file holds answers.</summary>
public static class ServerRules
{
    // How many failed sign-ins from one address count as guessing on the learner's own server.
    private const int OwnGuesses = 5;
    private static readonly string[] Administrators = ["you", "marta"];
    private static readonly string[] Changing = ["useradd", "usermod", "chpasswd", "passwd", "gpasswd", "bash"];

    public static readonly ServerRule Guessing = new(
        new("ssh-guessing", "Warn us about guessing",
            "Write a rule that raises an alert when somebody guesses passwords on files-1. Catch every attack of the last week "
            + "and what you did from the test box, with no false alarm and no more than 10 alerts.",
            0, 0, 10, false,
            "Syslog\n| where SyslogMessage startswith \"Failed password\"\n| extend IpAddress = extract(@\"from (\\S+) port\", 1, SyslogMessage)\n| summarize Failures = count() by IpAddress, bin(TimeGenerated, 10m)\n| where Failures >= 5"),
        "files-1", "IpAddress", "addresses", From,
        messages => [.. messages.Where(m => m.StartsWith("Failed password", StringComparison.Ordinal))
            .GroupBy(From).Where(g => g.Count() >= OwnGuesses).Select(g => g.Key!)],
        $"files-1 has fewer than {OwnGuesses} failed guesses from any one address, so your own attempt cannot be judged. Try more passwords from the test box.",
        SshDays.Make);

    public static readonly ServerRule Accounts = new(
        new("account-changes", "Warn us about taken rights",
            "Write a rule that raises an alert when somebody who is not an administrator uses sudo to change accounts or passwords, "
            + "or to open a root shell. The administrators are you and marta. Catch every case of the last week and what you did "
            + "from the test box, with no false alarm and no more than 6 alerts.",
            0, 0, 6, false,
            "Syslog\n| where ProcessName == \"sudo\"\n| extend User = extract(@\"^\\s*(\\S+) :\", 1, SyslogMessage), Command = extract(@\"COMMAND=(\\S+)\", 1, SyslogMessage)\n| where User !in (\"you\", \"marta\")\n| where Command has \"useradd\" or Command has \"usermod\" or Command has \"chpasswd\" or Command has \"passwd\" or Command has \"gpasswd\" or Command has \"bash\"\n| summarize Commands = count() by User"),
        "app-1", "User", "people", SudoUser,
        messages => [.. messages.Where(TakesRights).Select(m => SudoUser(m)!).Distinct()],
        "app-1 has no account change by anybody but the administrators, so your own test cannot be judged. Do the test from the test box first.",
        AccountDays.Make);

    public static readonly ServerRule[] All = [Guessing, Accounts];

    private static string? From(string message) => Found(message, @" from (\S+) port ");
    private static string? SudoUser(string message) => Found(message, @"^\s*(\S+) : .*COMMAND=");
    private static bool TakesRights(string message) => SudoUser(message) is { } user && !Administrators.Contains(user)
        && Changing.Contains(Found(message, @"COMMAND=\S*/([^/\s]+)"));
    private static string? Found(string text, string pattern) =>
        Regex.Match(text, pattern, RegexOptions.NonBacktracking) is { Success: true } found ? found.Groups[1].Value : null;
}

/// <summary>Add an exercise here: one entry, from easy to hard. LogSearchTests then checks that OneWay passes.</summary>
public static class LogExercises
{
    public static readonly LogSearch[] Searches =
    [
        new("failed", "Find the failures", "Show every failed sign-in (event 4625).",
            "SecurityEvent\n| where EventID == 4625", SameRecords: true),
        new("outside", "From outside",
            "Show the failed sign-ins that came from outside the network. Addresses inside it start with 10.",
            "SecurityEvent\n| where EventID == 4625 and IpAddress !startswith \"10.\"", SameRecords: true),
        new("per-address", "Who fails most",
            "Count the failed sign-ins from each address, with the busiest address first.",
            "SecurityEvent\n| where EventID == 4625\n| summarize Failures = count() by IpAddress\n| sort by Failures", BusiestFirst: "Failures"),
        new("many-names", "Many names, one source",
            "Which addresses failed to sign in with 5 or more different account names?",
            "SecurityEvent\n| where EventID == 4625\n| summarize Names = dcount(TargetUserName) by IpAddress\n| where Names >= 5\n| project IpAddress"),
        new("got-in", "Did anyone get in?",
            "Which addresses had at least 10 failed sign-ins and also a successful one (event 4624)?",
            "SecurityEvent\n| summarize Failures = countif(EventID == 4625), Successes = countif(EventID == 4624) by IpAddress\n| where Failures >= 10 and Successes > 0\n| project IpAddress"),
        new("worst-hour", "The worst hour",
            "Which one hour had the most failed sign-ins, and how many were there? Give one row.",
            "SecurityEvent\n| where EventID == 4625\n| summarize Failures = count() by bin(TimeGenerated, 1h)\n| top 1 by Failures"),
    ];

    public static readonly LogRule[] Rules =
    [
        new("first-rule", "A first rule",
            "Write a rule for password guessing. Catch at least 3 of the 4 attacks, with no more than 3 false alarms and 12 alerts in all.",
            1, 3, 12, false,
            "SecurityEvent\n| where EventID == 4625\n| summarize Failures = count(), Names = dcount(TargetUserName) by IpAddress\n| where Names >= 8"),
        new("all-four", "All four attacks",
            "Catch all 4 password attacks, with no more than 1 false alarm and 12 alerts in all.",
            0, 1, 12, false,
            "SecurityEvent\n| where EventID == 4625\n| summarize Failures = count(), Names = dcount(TargetUserName) by IpAddress\n| where Names >= 8 or Failures >= 45"),
        new("break-ins", "Only when they got in",
            "Alert only when guessing ended in a successful sign-in. Catch every such break-in and raise no other alert.",
            0, 0, 4, true,
            "SecurityEvent\n| summarize Failures = countif(EventID == 4625), Successes = countif(EventID == 4624) by IpAddress, bin(TimeGenerated, 1d)\n| where Failures >= 10 and Successes > 0"),
    ];
}
