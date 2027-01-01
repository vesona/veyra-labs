using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

using VeyraLabs.Api.Learning;

namespace VeyraLabs.Api.Exercises;

/// <summary>
/// The shared exercise format. Built-in, seeded and (later) AI-generated exercises all use it.
/// It carries no scripts: operations and checks name entries in the approved catalogs.
/// </summary>
public sealed record ExerciseDefinition
{
    public required string Id { get; init; }
    /// <summary>The operating system it is for. See OperatingSystems.</summary>
    public string Os { get; init; } = OperatingSystems.Linux;
    public required int Version { get; init; }
    public required string Title { get; init; }
    public required string Category { get; init; }
    public required int Difficulty { get; init; }
    public required string Ticket { get; init; }
    public required string[] LearningObjectives { get; init; }
    /// <summary>Topics it counts toward. Each is a row under Progress, so use a name listed in SkillAreas.</summary>
    public required string[] Skills { get; init; }
    /// <summary>Narrower words to find it by that are not topics of their own, such as "cron" or "umask".</summary>
    public string[] Keywords { get; init; } = [];
    public string[] Prerequisites { get; init; } = [];
    public int EstimatedMinutes { get; init; } = 15;
    /// <summary>For faults a container cannot hold (boot, kernel, disks): the whole VM is used instead.</summary>
    public bool WholeVm { get; init; }
    /// <summary>Also runs on the built-in simulated server, though its operating system mostly does not.</summary>
    public bool Simulated { get; init; }
    /// <summary>"vm" for a virtual machine only, "ai" for AI only, or nothing. Read it through <see cref="Exercises.Needs.Of"/>.</summary>
    public string? Needs { get; init; }
    /// <summary>A project: the learner builds something, and its checks are the requirements, shown from the start.</summary>
    public bool Project { get; init; }
    public string[] Deliverables { get; init; } = [];
    public string[] Constraints { get; init; } = [];
    /// <summary>
    /// Parameter name to the values a seed may pick from. Values that must change together share one entry: the name
    /// "size|low|high" with values "512|500|540" fills {size}, {low} and {high}.
    /// </summary>
    public Dictionary<string, string[]> Variables { get; init; } = [];
    public required StepSpec[] Operations { get; init; }
    public required CheckSpec[] Checks { get; init; }
    public required string[] Hints { get; init; }
    public required string RootCause { get; init; }
    /// <summary>What is worth remembering, shown only after submission.</summary>
    public string[] Takeaways { get; init; } = [];
    /// <summary>Lessons to read after a miss, for a task that no lesson lists as its own practice.</summary>
    public string[] Lessons { get; init; } = [];
    /// <summary>A file in Exercises/Bases that supplies what problems of a kind share. See ExerciseBases.</summary>
    public string? Extends { get; init; }
    /// <summary>Commands that solve it, so one test can prove every problem starts broken and can be fixed.</summary>
    public string[] Solution { get; init; } = [];
    /// <summary>Shown below the commands of "Show answer", where they alone explain too little: an answer to a question, a key to press.</summary>
    public string AnswerNote { get; init; } = "";
    /// <summary>One sentence naming what was wrong, asked back later. Needed only for a fault the question bank does not know.</summary>
    public string Cause { get; init; } = "";
    /// <summary>Three believable causes that are not the one, for asking about <see cref="Cause"/>.</summary>
    public string[] CauseOthers { get; init; } = [];
    /// <summary>The sound ways to fix it, shown after submitting. Only for problems that really have more than one.</summary>
    public Approach[] Approaches { get; init; } = [];
    /// <summary>Ways that look right and fall short, and why. Shown after submitting.</summary>
    public Pitfall[] Pitfalls { get; init; } = [];
    /// <summary>Decisions a good technician makes around the fix, asked after submitting and never scored.</summary>
    public Judgment[] Judgment { get; init; } = [];
    /// <summary>Its own questions and answers for the people behind the ticket, when general ones would not do.</summary>
    public Interview? Interview { get; init; }
    /// <summary>Set when the write-up is a ticket note, to say afterwards what it may be missing.</summary>
    public TicketNote? TicketNote { get; init; }
    /// <summary>The page then calls the write-up a ticket note too, with or without the feedback above.</summary>
    [JsonIgnore]
    public bool AsksForNote => TicketNote is not null || Ticket.Contains("ticket note", StringComparison.OrdinalIgnoreCase);
    /// <summary>A network fault: afterwards, say which of the five steps were looked at. See NetworkLayers.</summary>
    public bool Layers { get; init; }
    /// <summary>A first task with nothing to diagnose: no written guess or explanation is asked for.</summary>
    // An RHCSA task says what to set up, as the exam does, so there is no cause to guess or explain.
    public bool WritingOptional { get => writingOptional || Category == "RHCSA"; init => writingOptional = value; }
    private readonly bool writingOptional;
    /// <summary>Shown as coming soon, and left out of the study plan until it is ready.</summary>
    public bool ComingSoon { get; init; }
    /// <summary>A scripting task: the learner writes a script, and its cases are the requirements.</summary>
    public ScriptTask? Script { get; init; }
    /// <summary>A timed mock exam: many tasks on one server, with no help until it is handed in. See ExamSpec.</summary>
    public ExamSpec? Exam { get; init; }
}

/// <summary>
/// The script a learner is asked to write. A Bash task runs only on the simulated server. A PowerShell or Python
/// task runs the real program on this computer, in a temporary folder, and only after the learner has allowed it.
/// </summary>
/// <param name="File">Where the editor keeps the script, on the simulated server.</param>
/// <param name="Starter">What the editor holds at the start.</param>
/// <param name="Command">A command that runs it, ready to try.</param>
/// <param name="Setup">Bash that makes the starting files of a Bash task, as root.</param>
/// <param name="Cases">Each runs the script on a new server, or in a new folder.</param>
/// <param name="Solution">One script that passes, so a test can prove the task can be done.</param>
public sealed record ScriptTask(string File, string Starter, string Command, string Setup, ScriptCase[] Cases, string Solution)
{
    public const string PowerShell = "powershell", Python = "python";

    /// <summary>"powershell", "python", or nothing for Bash.</summary>
    public string? Language { get; init; }

    public bool OnThisComputer() => Language is PowerShell or Python;
}

/// <summary>
/// One thing the script must get right. A Bash case is a test that runs as root, fails with a non-zero exit and says
/// what differed. A case on this computer is data: what is in the folder, how the script is run and what must come of it.
/// </summary>
public sealed record ScriptCase(string Id, string Label, string Test = "", string Setup = "")
{
    public ScriptInput[]? Files { get; init; }
    /// <summary>The arguments of each run, one after another in the same folder.</summary>
    public string[][]? Runs { get; init; }
    /// <summary>What the runs print, taken together.</summary>
    public string? Output { get; init; }
    /// <summary>
    /// Files put in place of others first. With them the same runs must end with exit code 0, so that a learner's test which
    /// always fails catches nothing. They are also what the learner sees and tries.
    /// </summary>
    public ScriptInput[]? PassesWith { get; init; }
    /// <summary>The runs end with an error. Otherwise each ends with exit code 0.</summary>
    public bool Fails { get; init; }
    /// <summary>The exit code every run ends with, for a task that gives each code a meaning.</summary>
    public int? ExitCode { get; init; }
    public ScriptTable? Table { get; init; }
    /// <summary>Every file each folder holds afterwards.</summary>
    public Dictionary<string, ScriptHeld[]>? Holds { get; init; }
    public string[]? Absent { get; init; }
    /// <summary>The practice API that answers during this case. See PracticeApi.</summary>
    public ApiSpec? Api { get; init; }
    /// <summary>The script is a web service: it is started once, asked these, and stopped. It takes the place of the runs.</summary>
    public ServiceCall[]? Calls { get; init; }
    /// <summary>What to look into when the case fails. A fact about the situation, never the answer.</summary>
    public string? Tip { get; init; }
}

/// <summary>
/// The practice API of a case: one collection, such as /devices, that only this run of the script can reach. The script
/// gets its address in API_URL and its token in API_TOKEN.
/// </summary>
public sealed record ApiSpec(string Collection, JsonObject[] Items)
{
    public int PageSize { get; init; } = 50;
    /// <summary>The script may add and change items. Otherwise the API only reads.</summary>
    public bool Writes { get; init; }
    /// <summary>Fields the API fills in itself when an item is added without them.</summary>
    public JsonObject? New { get; init; }
    /// <summary>What goes wrong, by the number of the request that meets it.</summary>
    public ApiTrouble[] Troubles { get; init; } = [];
    /// <summary>The items there must be afterwards, without their ids and in any order.</summary>
    public JsonObject[]? Left { get; init; }
    /// <summary>How many changes the script may make, all runs together.</summary>
    public int? MostChanges { get; init; }
    /// <summary>How many requests the script may send, all runs together.</summary>
    public int? MostRequests { get; init; }
}

/// <param name="Request">The number of the request, from 1. Only requests with a good token count.</param>
/// <param name="Status">What it answers, or 0 for no answer at all.</param>
/// <param name="After">With 429 or 503: the seconds to wait that the answer names.</param>
/// <param name="Writes">Count only requests that change something.</param>
/// <param name="Done">The change is made all the same, and only its answer is lost.</param>
/// <param name="Always">Every request from this one on.</param>
public sealed record ApiTrouble(int Request, int Status, int After = 0, bool Writes = false, bool Done = false, bool Always = false);

/// <summary>One request to the learner's service and what it must answer.</summary>
/// <param name="Path">Sent exactly as written, so it can hold what a browser would tidy up.</param>
/// <param name="Status">The status code it must answer with.</param>
/// <param name="Json">What the answer must hold: every field named here, with this value. Other fields may be there too.</param>
public sealed record ServiceCall(string Method, string Path, int Status, JsonNode? Json = null)
{
    public string? Body { get; init; }
    /// <summary>Send it this many times at the same moment.</summary>
    public int Times { get; init; } = 1;
    /// <summary>Something the answer must not hold.</summary>
    public string? Without { get; init; }
    /// <summary>While this is asked, another caller has connected and says nothing.</summary>
    public bool BesideSilentCaller { get; init; }
    /// <summary>Before asking, put this file in the folder. An empty text deletes it.</summary>
    public ScriptInput? First { get; init; }
}

/// <summary>A file in the folder before a run. Days old is counted back from 10 March 2026.</summary>
public sealed record ScriptInput(string Path, string Text = "", int Bytes = 0, bool Hidden = false, int DaysOld = 0);

/// <summary>A CSV file the script must write. Rows may come in any order.</summary>
public sealed record ScriptTable(string File, string[] Columns, string[][] Rows);

/// <summary>A file that must be there. A name of * accepts any name.</summary>
public sealed record ScriptHeld(string Name, string Text = "");

/// <summary>A decision about risk, order or what to tell people: the best answer, three others and why.</summary>
public sealed record Judgment(string Question, string Best, string[] Others, string Why);

/// <summary>One way to fix a problem and when to prefer it. Its solution, if any, is tested like the main one.</summary>
public sealed record Approach(string How, string When, string[]? Solution = null);

/// <summary>A way that looks right, and what goes wrong with it.</summary>
public sealed record Pitfall(string Tried, string Why);

public sealed record CheckSpec
{
    public required string Id { get; init; }
    public required string Type { get; init; }
    public required string Label { get; init; }
    public Dictionary<string, string> Args { get; init; } = [];
    /// <summary>A side-effect check: failing it means the learner introduced a new problem.</summary>
    public bool Collateral { get; init; }
    /// <summary>Shown in the review under a check that failed: how to see what is wrong, never the answer.</summary>
    public string? IfNotMet { get; init; }
    /// <summary>The fact to test. Whether it counts, and what it is called, is the exercise's business.</summary>
    [JsonIgnore]
    public ConditionSpec Condition => new() { Type = Type, Args = Args };
}

[JsonSerializable(typeof(ExerciseDefinition))]
[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase, ReadCommentHandling = JsonCommentHandling.Skip)]
public sealed partial class DefinitionJson : JsonSerializerContext;

public sealed partial class ExerciseLibrary
{
    private readonly ConcurrentDictionary<string, ExerciseDefinition> _byId = [];
    // Exercises the learner deleted: kept so that history still reads, but no longer offered.
    private readonly ConcurrentDictionary<string, bool> _hidden = [];
    private readonly ConcurrentDictionary<string, bool> _custom = [];

    public ExerciseLibrary() : this(ReadEmbedded())
    {
        foreach (var def in Mine.MyContent.Problems())
        {
            Validate(def);
            if (!_byId.TryAdd(def.Id, def)) throw new InvalidDataException($"Exercise '{def.Id}' is defined twice.");
        }
    }

    public ExerciseLibrary(IEnumerable<string> documents)
    {
        foreach (var json in documents)
        {
            var def = Read(json);
            Validate(def);
            if (!_byId.TryAdd(def.Id, def)) throw new InvalidDataException($"Exercise '{def.Id}' is defined twice.");
        }
    }

    /// <summary>The type of the checks a scripting task's cases become. No catalog holds it.</summary>
    public const string ScriptCheck = "script_case";

    private static ExerciseDefinition Read(string json)
    {
        var id = IdLine().Match(json) is { Success: true } found ? found.Groups[1].Value : "?";
        try
        {
            var def = JsonSerializer.Deserialize(ExerciseBases.Expand(json), DefinitionJson.Default.ExerciseDefinition)
                      ?? throw new InvalidDataException("Empty exercise definition.");
            // An exam's solution is written task by task.
            if (def.Exam is { } exam && def.Solution.Length == 0) def = def with { Solution = [.. exam.Tasks.SelectMany(t => t.Solution)] };
            // A scripting task is checked case by case, so its cases are its checks.
            return def.Script is null ? def
                : def with { Checks = [.. def.Script.Cases.Select(c => new CheckSpec { Id = c.Id, Type = ScriptCheck, Label = c.Label })] };
        }
        catch (JsonException e)
        {
            // A problem's file is named after its id. A line number counts in the file only without "extends".
            var line = e.LineNumber is { } at && !json.Contains("\"extends\"") ? $" line {at + 1}" : "";
            throw new InvalidDataException($"src/VeyraLabs.Api/Exercises/Content/{id}.exercise.json{line}: {e.Message}", e);
        }
    }

    [GeneratedRegex("\"id\"\\s*:\\s*\"([^\"]+)\"")]
    private static partial Regex IdLine();

    /// <summary>The system chosen in the app. Content of other systems stays, for history, but is not offered.</summary>
    public Func<string> Chosen { get; set; } = () => OperatingSystems.Linux;

    /// <summary>The chosen system, or Linux while the chosen one has nothing to show.</summary>
    public string Os => Chosen() is var id && HasContent(id) ? id : OperatingSystems.Linux;

    public bool HasContent(string os) => OperatingSystems.Find(os) is not null
        && (_byId.Values.Any(d => d.Os == os && !_hidden.ContainsKey(d.Id)) || LessonLibrary.All.Any(l => l.Os == os));

    /// <summary>The problems on offer. Projects are listed apart, and so is what is coming soon.</summary>
    public IReadOnlyCollection<ExerciseDefinition> All => Listed(project: false, Os);

    /// <summary>The problems on offer for one system, whichever is chosen. The servers in a 3D place run one system only.</summary>
    public IReadOnlyCollection<ExerciseDefinition> On(string os) => Listed(project: false, os);

    /// <summary>What is shown as coming soon. It can not be taken yet, so nothing may suggest or count it.</summary>
    public IReadOnlyCollection<ExerciseDefinition> ComingSoon => [.. _byId.Values.Where(d => d.ComingSoon && d.Os == Os && !_hidden.ContainsKey(d.Id)).OrderBy(d => d.Id, StringComparer.Ordinal)];

    public IReadOnlyCollection<ExerciseDefinition> Projects => Listed(project: true, Os);

    /// <summary>Every problem that came with the app and was not deleted, for every system. What is coming soon is in it.</summary>
    public ExerciseDefinition[] BuiltIn => _byId.Values.Where(d => !d.Project && !_hidden.ContainsKey(d.Id) && !_custom.ContainsKey(d.Id))
        .OrderBy(d => d.Id, StringComparer.Ordinal).ToArray();

    private ExerciseDefinition[] Listed(bool project, string os) =>
        _byId.Values.Where(d => d.Project == project && d.Os == os && !d.ComingSoon && !_hidden.ContainsKey(d.Id))
            .OrderBy(d => d.Difficulty).ThenBy(d => d.Id).ToArray();

    public bool IsCustom(string id) => _custom.ContainsKey(id);

    /// <summary>Every problem and project on offer, of every system.</summary>
    public ExerciseDefinition[] Offering => _byId.Values.Where(d => !d.ComingSoon && !_hidden.ContainsKey(d.Id)).ToArray();

    public ExerciseDefinition[] Removed => _byId.Values.Where(d => _hidden.ContainsKey(d.Id)).OrderBy(d => d.Title).ToArray();

    /// <summary>The exercise, unless the learner deleted it or it is not ready yet. Use this wherever it would be suggested.</summary>
    public ExerciseDefinition? Offered(string id) => !_hidden.ContainsKey(id) && Find(id) is { ComingSoon: false } found ? found : null;

    /// <summary>Adds an exercise made in the studio. It passes the same catalog checks as a built-in one.</summary>
    public void AddCustom(ExerciseDefinition def, bool hidden = false)
    {
        def = def with { Skills = SkillNames.Now(def.Skills) }; // it may have been made when a topic had another name
        Validate(def);
        _byId[def.Id] = def;
        _custom[def.Id] = true;
        SetHidden(def.Id, hidden);
    }

    /// <summary>Drops a made exercise whose stored copy is deleted.</summary>
    public void Forget(string id)
    {
        if (!_custom.TryRemove(id, out _)) return;
        _byId.TryRemove(id, out _);
        _hidden.TryRemove(id, out _);
    }

    public void SetHidden(string id, bool hidden)
    {
        if (hidden) _hidden[id] = true;
        else _hidden.TryRemove(id, out _);
    }

    public ExerciseDefinition? Find(string? id) => id is null ? null : _byId.GetValueOrDefault(id);

    /// <summary>
    /// Picks variable values from the seed and substitutes {name} everywhere the learner or lab sees it. In the result,
    /// each variable holds only the value picked. An RHCSA task's first try (seed 0) gets the first value of every list,
    /// the one that was checked on a real server.
    /// </summary>
    public static ExerciseDefinition Instantiate(ExerciseDefinition def, int seed)
    {
        var values = new Dictionary<string, string>();
        var state = (uint)seed;
        var asWritten = seed == 0 && def.Category == "RHCSA";
        foreach (var (name, options) in def.Variables.OrderBy(v => v.Key, StringComparer.Ordinal))
        {
            // Own generator so a seed means the same thing on every runtime version.
            state = unchecked(state * 1664525u + 1013904223u);
            var picked = options[asWritten ? 0 : (int)((state >> 16) % (uint)options.Length)];
            var names = name.Split('|');
            var parts = names.Length == 1 ? [picked] : picked.Split('|');
            for (var i = 0; i < names.Length; i++) values[names[i]] = parts[i];
        }

        string Fill(string text) => Placeholder().Replace(text, m => values.GetValueOrDefault(m.Groups[1].Value, m.Value));
        ScriptedPerson FillPerson(ScriptedPerson person) => person with
        {
            Name = Fill(person.Name),
            Role = Fill(person.Role),
            Unknown = Fill(person.Unknown),
            Questions = person.Questions.Select(q => q with
            {
                Text = Fill(q.Text), Answer = Fill(q.Answer), Learned = Fill(q.Learned),
                NotYet = q.NotYet.Select(n => n with { Answer = Fill(n.Answer) }).ToArray(),
            }).ToArray(),
        };
        Dictionary<string, string> FillArgs(Dictionary<string, string> args) => args.ToDictionary(a => a.Key, a => Fill(a.Value));

        return def with
        {
            Ticket = Fill(def.Ticket),
            Interview = def.Interview is not { } talk ? null : new(FillPerson(talk.User), FillPerson(talk.Manager)),
            TicketNote = def.TicketNote is not { } note ? null : new(note.Points.Select(p => p with { Words = p.Words.Select(Fill).ToArray() }).ToArray(), Fill(note.Example)),
            Variables = values.ToDictionary(v => v.Key, v => new[] { v.Value }),
            Judgment = def.Judgment.Select(j => new Judgment(Fill(j.Question), Fill(j.Best), j.Others.Select(Fill).ToArray(), Fill(j.Why))).ToArray(),
            RootCause = Fill(def.RootCause),
            Cause = Fill(def.Cause),
            CauseOthers = def.CauseOthers.Select(Fill).ToArray(),
            Takeaways = def.Takeaways.Select(Fill).ToArray(),
            LearningObjectives = def.LearningObjectives.Select(Fill).ToArray(),
            Exam = def.Exam is not { } paper ? null : paper with
            {
                Tasks = [.. paper.Tasks.Select(t => t with { Text = Fill(t.Text), Solution = [.. t.Solution.Select(Fill)], AnswerNote = Fill(t.AnswerNote) })],
            },
            Hints = def.Hints.Select(Fill).ToArray(),
            Solution = def.Solution.Select(Fill).ToArray(),
            AnswerNote = Fill(def.AnswerNote),
            Approaches = def.Approaches.Select(a => new Approach(Fill(a.How), Fill(a.When), a.Solution?.Select(Fill).ToArray())).ToArray(),
            Pitfalls = def.Pitfalls.Select(p => new Pitfall(Fill(p.Tried), Fill(p.Why))).ToArray(),
            Deliverables = def.Deliverables.Select(Fill).ToArray(),
            Constraints = def.Constraints.Select(Fill).ToArray(),
            Operations = def.Operations.Select(o => o with { Args = FillArgs(o.Args) }).ToArray(),
            Checks = def.Checks.Select(c => c with { Label = Fill(c.Label), Args = FillArgs(c.Args), IfNotMet = c.IfNotMet is { } why ? Fill(why) : null }).ToArray(),
        };
    }

    /// <summary>A seed for another try that changes as many of the last try's values as it can.</summary>
    public static int NewSeed(ExerciseDefinition def, int last)
    {
        var before = Instantiate(def, last).Variables;
        var (best, changed) = (0, -1);
        for (var tries = 0; tries < 100 && changed < before.Count; tries++)
        {
            var seed = Random.Shared.Next(1, 1_000_000);
            var count = Instantiate(def, seed).Variables.Count(v => v.Value[0] != before[v.Key][0]);
            if (count > changed) (best, changed) = (seed, count);
        }
        return best;
    }

    /// <summary>Rejects definitions that use anything outside the approved catalogs, for every variable value.</summary>
    public static void Validate(ExerciseDefinition def)
    {
        void Require(bool ok, string message)
        {
            if (!ok) throw new InvalidDataException($"Exercise '{def.Id}': {message}");
        }

        Require(def.Difficulty is >= 1 and <= 4, "difficulty must be 1 to 4.");
        Require(def.Operations.Length > 0 || def.Script is not null, "needs at least one operation.");
        Require(def.Checks.Any(c => !c.Collateral), "needs at least one success condition.");
        Require(def.Exam is null ? def.Hints.Length > 0 : def.Hints.Length == 0, "needs a hint ladder, and an exam has none.");
        if (def.Exam is { } exam) ExamSpec.Validate(def, exam, Require);
        Require(def.Skills.Length > 0, "needs at least one skill.");
        Require(Exercises.Needs.Known(def.Needs), "\"needs\" is \"vm\", \"ai\" or left out.");
        Require(def.Needs != Exercises.Needs.Vm || !def.Simulated, "it cannot need a virtual machine and also be simulated.");
        Require(!def.Project || def.Deliverables.Length > 0, "a project needs deliverables.");
        Require(def.Variables.Values.All(v => v.Length > 0), "a variable has no values.");
        Require(def.Variables.All(v => !v.Key.Contains('|') || v.Value.All(value => value.Split('|').Length == v.Key.Split('|').Length)),
            "a shared variable needs one value per name.");

        if (def.Script is { } script)
        {
            Require(def.Project && def.Simulated, "a scripting task is a project that runs on the simulated server.");
            Require(script.Cases.Select(c => c.Id).Distinct().Count() == script.Cases.Length, "two cases share an id.");
            Require(def.Checks.All(c => c.Type == ScriptCheck), "a scripting task is checked by its cases.");
            Require(script.Language is null || script.OnThisComputer(), "a script is Bash, PowerShell or Python.");
            if (script.OnThisComputer())
            {
                // These are made and read on the real disk, so none may point out of its temporary folder.
                var paths = script.Cases.SelectMany(c => (c.Files ?? []).Concat(c.PassesWith ?? []).Select(f => f.Path).Concat(c.Holds?.Keys.AsEnumerable() ?? [])
                    .Concat(c.Absent ?? []).Concat(c.Table is { } table ? [table.File] : [])
                    .Concat((c.Calls ?? []).Select(call => call.First?.Path).OfType<string>())).Append(Path.GetFileName(script.File));
                Require(paths.All(p => p.Length > 0 && !Path.IsPathRooted(p) && !p.Split('/', '\\').Contains("..") && !p.Contains(':')),
                    "a script on this computer names only files inside its folder.");
                Require(script.Cases.All(c => c.Runs is { Length: > 0 } != c.Calls is { Length: > 0 }), "each case on this computer needs runs or calls.");
            }
        }

        var catalog = OperatingSystems.Find(def.Os)?.Catalog;
        Require(catalog is not null, $"the app does not support the system '{def.Os}'.");

        // Substitute each variable value in turn so an unsafe value cannot hide behind an unlucky seed.
        var width = def.Variables.Count == 0 ? 1 : def.Variables.Values.Max(v => v.Length);
        for (var i = 0; i < width; i++)
        {
            var pick = def.Variables.ToDictionary(v => v.Key, v => new[] { v.Value[i % v.Value.Length] });
            var concrete = Instantiate(def with { Variables = pick }, 0);
            foreach (var step in concrete.Operations) catalog!.ValidateOperation(step);
            foreach (var check in concrete.Checks.Where(c => c.Type != ScriptCheck)) catalog!.Probe(check.Condition);
        }
    }

    private static IEnumerable<string> ReadEmbedded()
    {
        var assembly = typeof(ExerciseLibrary).Assembly;
        foreach (var name in assembly.GetManifestResourceNames().Where(n => n.EndsWith(".exercise.json", StringComparison.Ordinal)).Order())
        {
            using var reader = new StreamReader(assembly.GetManifestResourceStream(name)!);
            yield return reader.ReadToEnd();
        }
    }

    [GeneratedRegex(@"\{([a-zA-Z][a-zA-Z0-9]*)\}")]
    private static partial Regex Placeholder();
}
