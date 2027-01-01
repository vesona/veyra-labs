using System.Text.Json;
using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Soc;

namespace VeyraLabs.Api.Logs;

public sealed record LogColumn(string Name, string Type);
/// <summary>Kind is "search" or "rule".</summary>
public sealed record LogTask(string Id, string Kind, string Title, string Task, bool Solved);
public sealed record LogList(bool Available, string Table, LogColumn[] Columns, LogTask[] Tasks);
/// <summary>Exercise is empty to search the lesson's table freely.</summary>
public sealed record RunLogQuery(string Query, string? Exercise = null);
public sealed record RuleResult(string Organization, int Days, int Alerts, int Attacks, int Caught, int FalseAlarms, bool BreakInsOnly, TuningOutcome[] Episodes);
/// <summary>Passed and Message are empty without an exercise. OneWay is given only once the exercise is passed.</summary>
public sealed record LogQueryResult(string[] Columns, string[][] Rows, int Total, int Records, bool? Passed, string Message, string? OneWay, RuleResult? Rule);

/// <summary>Runs a learner's query and says whether its result does what the exercise asks. The query itself is not looked at.</summary>
public sealed class LogService(string dataDirectory, IInvestigationSource source)
{
    private const int RowsShown = 200;
    // The searches and the rules have days of their own: a rule's result names what happened, which would answer a search.
    // The last days are never shown, and a rule must work on them too.
    private const int SearchSeed = 4127, RuleSeed = 6011, UnseenSeed = 9583;

    private readonly object _gate = new();
    private readonly Dictionary<int, (TuningDays Days, LogTable Table)> _days = [];

    private string ProgressFile => Path.Combine(dataDirectory, "logsearch.json");

    private (TuningDays Days, LogTable Table) Days(int seed)
    {
        lock (_gate)
        {
            if (_days.TryGetValue(seed, out var made)) return made;
            var days = source.GenerateDays("failed-logons", seed);
            return _days[seed] = (days, LogTables.From(days.Events));
        }
    }

    public LogList List()
    {
        var solved = Progress();
        return new(source.Available, LogTables.SecurityEvent, [.. LogTables.Columns.Select(c => new LogColumn(c.Name, c.Type))],
        [
            .. LogExercises.Searches.Select(e => new LogTask(e.Id, "search", e.Title, e.Task, solved.ContainsKey(e.Id))),
            .. LogExercises.Rules.Select(e => new LogTask(e.Id, "rule", e.Title, e.Task, solved.ContainsKey(e.Id))),
        ]);
    }

    public LogQueryResult Run(RunLogQuery request)
    {
        try
        {
            if (string.IsNullOrEmpty(request.Exercise)) return Shown(Kql.Run(request.Query, LogTables.Lesson), LogTables.Lesson.Rows.Length);
            var search = LogExercises.Searches.FirstOrDefault(e => e.Id == request.Exercise);
            var rule = LogExercises.Rules.FirstOrDefault(e => e.Id == request.Exercise);
            if (search is null && rule is null) throw new LabException("Unknown exercise.", 404);
            return search is not null ? Search(search, request.Query) : Alert(rule!, request.Query);
        }
        catch (KqlException e)
        {
            throw new LabException(e.Message);
        }
    }

    private static LogQueryResult Shown(KqlResult result, int records, bool? passed = null, string message = "", string? oneWay = null, RuleResult? rule = null) =>
        new(result.Columns, [.. result.Rows.Take(RowsShown).Select(r => r.Values.Select(Kql.Text).ToArray())], result.Rows.Length, records,
            passed, message, oneWay, rule);

    private LogQueryResult Search(LogSearch exercise, string query)
    {
        var table = Days(SearchSeed).Table;
        var result = Kql.Run(query, table);
        var (passed, message) = Compare(exercise, result, Kql.Run(exercise.OneWay, table));
        if (passed) Save(exercise.Id);
        return Shown(result, table.Rows.Length, passed, message, passed ? exercise.OneWay : null);
    }

    public static (bool Passed, string Message) Compare(LogSearch exercise, KqlResult got, KqlResult wanted)
    {
        if (got.Rows.Length != wanted.Rows.Length)
            return (false, $"Not yet. Your result has {Rows(got.Rows.Length)}, and the answer has a different number.");
        if (exercise.SameRecords)
        {
            var same = got.Rows.All(r => r.Records.Length == 1)
                && got.Rows.Select(r => r.Records[0]).Order().SequenceEqual(wanted.Rows.Select(r => r.Records[0]).Order());
            return same ? (true, "Passed. That is the answer.") : (false, "Not yet. The number of rows is right, but these are not the records asked for.");
        }

        var chosen = Match(got, wanted, []);
        if (chosen is null) return (false, "Not yet. The number of rows is right, but the values asked for are not all there.");
        if (exercise.BusiestFirst is { } name)
        {
            var at = chosen[Array.IndexOf(wanted.Columns, name)];
            var values = got.Rows.Select(r => r.Values[at] as long? ?? 0).ToArray();
            if (values.Zip(values.Skip(1)).Any(p => p.First < p.Second)) return (false, "The numbers are right. The order is not what was asked.");
        }
        return (true, "Passed. That is the answer.");
    }

    private static string Rows(int count) => count == 1 ? "1 row" : $"{count} rows";

    // Finds, for each column of the answer, a column of the learner's that holds the same values row for row.
    private static int[]? Match(KqlResult got, KqlResult wanted, List<int> chosen)
    {
        if (chosen.Count == wanted.Columns.Length) return [.. chosen];
        for (var i = 0; i < got.Columns.Length; i++)
        {
            if (chosen.Contains(i)) continue;
            chosen.Add(i);
            var mine = got.Rows.Select(r => string.Join('\u001f', chosen.Select(c => Kql.Text(r.Values[c])))).Order(StringComparer.Ordinal);
            var answer = wanted.Rows.Select(r => string.Join('\u001f', r.Values.Take(chosen.Count).Select(Kql.Text))).Order(StringComparer.Ordinal);
            if (mine.SequenceEqual(answer) && Match(got, wanted, chosen) is { } full) return full;
            chosen.RemoveAt(chosen.Count - 1);
        }
        return null;
    }

    private LogQueryResult Alert(LogRule exercise, string query)
    {
        var (days, table) = Days(RuleSeed);
        var result = Kql.Run(query, table);
        var judged = Judge(exercise, result, table, days);
        var passed = Meets(exercise, judged);
        var message = passed ? "" : "Not yet.";
        if (passed)
        {
            var (otherDays, otherTable) = Days(UnseenSeed);
            passed = Meets(exercise, Judge(exercise, Kql.Run(query, otherTable), otherTable, otherDays));
            message = passed
                ? "Passed. Your rule works on these days and on days you have not seen."
                : "It passes on these days, but not on days you have not seen. Look for what stays true of an attack when the details change.";
        }
        if (passed) Save(exercise.Id);
        return Shown(result, table.Rows.Length, passed, message, passed ? exercise.OneWay : null, judged);
    }

    private static bool Meets(LogRule goal, RuleResult r) => r.Attacks - r.Caught <= goal.MaxMissed && r.FalseAlarms <= goal.MaxFalse && r.Alerts <= goal.MaxAlerts;

    /// <summary>
    /// Every row is one alert about one address, as a rule in a real tool names what it is about. Without that, a row made
    /// from all the records at once would count as catching everything.
    /// </summary>
    public static RuleResult Judge(LogRule exercise, KqlResult result, LogTable table, TuningDays days)
    {
        var column = Array.IndexOf(result.Columns, "IpAddress");
        if (column < 0) throw new KqlException("A rule has to say who each alert is about. Keep the IpAddress column in your result.");
        var address = Array.IndexOf(table.Columns, "IpAddress");
        foreach (var row in result.Rows)
        {
            if (row.Records.Any(i => !Equals(table.Rows[i][address], row.Values[column])))
                throw new KqlException("One row of your result is made from records of several addresses. Each alert is about one: group with \"by IpAddress\".");
        }

        var ids = days.Events.Select(e => e.Id).ToArray();
        var alerts = result.Rows.Select(r => r.Records.Select(i => ids[i]).ToHashSet()).ToArray();
        var flagged = alerts.SelectMany(a => a).ToHashSet();
        var byId = days.Events.ToDictionary(e => e.Id);
        bool Target(TuningEpisode e) => e.Attack && (!exercise.BreakInsOnly || e.Records.Any(r => byId[r].EventId == 4624));
        var targets = days.Episodes.Where(Target).SelectMany(e => e.Records).ToHashSet();

        var episodes = days.Episodes.Select(e => new TuningOutcome(e.Id, e.Day, byId[e.Records[0]].Time, Target(e), e.Title,
            e.Records.Any(flagged.Contains), "", e.Records.Length, [.. e.Records.Take(4).Select(r => byId[r])])).ToArray();
        return new(days.Organization, days.Days, alerts.Length, episodes.Count(e => e.Attack), episodes.Count(e => e.Attack && e.Flagged),
            alerts.Count(a => !a.Overlaps(targets)), exercise.BreakInsOnly, episodes);
    }

    private Dictionary<string, string[]> Progress()
    {
        lock (_gate)
        {
            try
            {
                return File.Exists(ProgressFile)
                    ? JsonSerializer.Deserialize(File.ReadAllBytes(ProgressFile), AppJson.Default.DictionaryStringStringArray) ?? []
                    : [];
            }
            catch (JsonException) { return []; }
        }
    }

    private void Save(string id)
    {
        lock (_gate)
        {
            var all = Progress();
            if (!all.TryAdd(id, ["passed"])) return;
            Directory.CreateDirectory(dataDirectory);
            File.WriteAllBytes(ProgressFile, JsonSerializer.SerializeToUtf8Bytes(all, AppJson.Default.DictionaryStringStringArray));
        }
    }
}
