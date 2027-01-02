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

/// <summary>The rule of the job where the learner guesses passwords on a server. It is judged on weeks of that server.</summary>
public static class ServerRules
{
    public static readonly LogRule Guessing = new("ssh-guessing", "Warn us about guessing",
        "Write a rule that raises an alert when somebody guesses passwords on files-1. Catch every attack of the last week "
        + "and what you did from the test box, with no false alarm and no more than 10 alerts.",
        0, 0, 10, false,
        "Syslog\n| where SyslogMessage startswith \"Failed password\"\n| extend IpAddress = extract(@\"from (\\S+) port\", 1, SyslogMessage)\n| summarize Failures = count() by IpAddress, bin(TimeGenerated, 10m)\n| where Failures >= 5");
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
