using System.Collections.Concurrent;
using System.Text.RegularExpressions;
using Veyra.Labs;
using Veyra.Labs.Environments;
using Veyra.Labs.Simulated;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Api.Learning;

/// <summary>What a lesson's practice machine needs before it is opened, on top of a healthy server of the lesson's system.</summary>
/// <param name="Setup">Commands run as root while it is made, such as <c>useradd ana</c>. Files a lesson only shows with
/// <c>cat</c> are put there by themselves.</param>
/// <param name="Operations">The same steps a problem uses, for what no command can set up, such as an NFS server.</param>
/// <param name="Names">What the lesson calls something, and its name on this machine: <c>"/dev/vdd": "/dev/vdb"</c>.</param>
/// <param name="Root">The lesson works in a root shell, so the learner is told to open one first.</param>
/// <param name="None">There is nothing to practice on a simulated server.</param>
public sealed record LessonMachine(string[]? Setup = null, StepSpec[]? Operations = null, Dictionary<string, string>? Names = null,
    bool Root = false, bool None = false);

/// <summary>A lesson's practice machine as its page needs it. <c>Works</c> says for each command of each part whether it
/// answers there as the lesson says, so that no other is offered. <c>Passwords</c>: the lesson has commands that ask for one.</summary>
public sealed record MachineView(bool[][] Works, Dictionary<string, string> Names, bool Root, bool Passwords);

/// <summary>
/// The practice machines beside lessons. One is made when a learner opens it and never before, it is not graded, and it is
/// kept in memory only: until it is asked for afresh, or the app closes.
/// </summary>
public static partial class LessonMachines
{
    /// <summary>The newest are kept. An older one starts afresh when its lesson is opened again.</summary>
    private const int Most = 6;
    private const string Student = SimMachine.Learner;

    private static readonly ConcurrentDictionary<string, (SimulatedLab Lab, DateTimeOffset Used)> Running = new();
    private static readonly ConcurrentDictionary<string, MachineView?> Views = new();

    /// <summary>Null where too little of the lesson would work to be worth a machine.</summary>
    public static MachineView? View(Lesson lesson) => Views.GetOrAdd(lesson.Id, _ => Rehearse(lesson));

    public static SimulatedLab Open(string id)
    {
        if (LessonLibrary.Find(id) is not { } lesson || View(lesson) is null) throw new LabException("This lesson has no practice machine.", 404);
        var (lab, _) = Running.AddOrUpdate(id, _ => (Make(lesson), DateTimeOffset.UtcNow), (_, old) => (old.Lab, DateTimeOffset.UtcNow));
        foreach (var old in Running.OrderByDescending(r => r.Value.Used).Skip(Most)) Running.TryRemove(old.Key, out _);
        return lab;
    }

    /// <summary>The next one opened is new.</summary>
    public static void Forget(string id) => Running.TryRemove(id, out _);

    private static SimulatedLab Make(Lesson lesson)
    {
        var lab = new SimulatedLab();
        // The RHCSA practice server, which the Rocky lessons are about. The other lessons use the plain Ubuntu one.
        if (lesson.Os == OperatingSystems.Rocky) lab.Machine.Apply(new StepSpec { Op = "rhcsa_server" });
        foreach (var step in lesson.Machine?.Operations ?? []) lab.Machine.Apply(step);
        var root = new SimCommands(lab.Machine) { Interactive = false };
        foreach (var line in lesson.Machine?.Setup ?? [])
            if (root.Run(line, "root") is { Code: not 0 } bad) throw new InvalidOperationException($"{lesson.Id}: {line}: {bad.Error}");
        foreach (var (path, text) in Shown(lesson))
        {
            var full = path.StartsWith("~/", StringComparison.Ordinal) ? $"/home/{Student}/{path[2..]}" : path.StartsWith('/') ? path : $"/home/{Student}/{path}";
            var mine = full.StartsWith($"/home/{Student}/", StringComparison.Ordinal);
            if (!lab.Machine.Files.ContainsKey(full)) lab.Machine.Put(full, text + "\n", mine ? Student : "root", mine ? Student : "root", Runs(lesson, path) ? "755" : "644");
        }
        return lab;
    }

    /// <summary>Files whose first mention is a <c>cat</c> that prints them whole. One the lesson has the learner write comes from the learner.</summary>
    private static IEnumerable<(string Path, string Text)> Shown(Lesson lesson)
    {
        var said = "";
        // In the order of the page: the examples of a part come before its questions.
        var typed = lesson.Parts.SelectMany(p => (p.Steps ?? []).Where(d => d.Type is not null).Select(d => (Command: d.Type!, Output: d.Output ?? ""))
            .Concat((p.Walk ?? []).Select(w => (w.Command, w.Output))));
        foreach (var (command, output) in typed)
        {
            if (Cat().Match(command) is { Success: true } cat && !said.Contains(cat.Groups[1].Value, StringComparison.Ordinal))
                yield return (cat.Groups[1].Value, output);
            said += command + "\n";
        }
    }

    /// <summary>A script the lesson runs by its name and never makes executable is made so from the start.</summary>
    private static bool Runs(Lesson lesson, string path) =>
        Steps(lesson).Any(s => s.Command.Contains($"./{path}", StringComparison.Ordinal)) && !Steps(lesson).Any(s => s.Command.Contains($"chmod +x {path}", StringComparison.Ordinal));

    private static IEnumerable<WalkStep> Steps(Lesson lesson) => lesson.Parts.SelectMany(p => p.Walk ?? []);

    /// <summary>The typed steps of a part as the shell gets them: the lines of a here document run together, and an editor
    /// is left out.</summary>
    public static IEnumerable<string> TypedLines(LessonPart part) =>
        Lines((part.Steps ?? []).Select(s => s.Type).OfType<string>());

    public static IEnumerable<string> Lines(IEnumerable<string> typed)
    {
        var document = new List<string>();
        foreach (var next in typed)
        {
            var line = next;
            // Three signs, <<<, hand over one text and wait for nothing.
            if (document.Count > 0 || line.Contains("<<", StringComparison.Ordinal) && !line.Contains("<<<", StringComparison.Ordinal))
            {
                document.Add(line);
                if (document.Count == 1 || line != document[0].Split("<<")[1].Trim(' ', '\'', '-')) continue;
                line = string.Join('\n', document);
                document.Clear();
            }
            if (line.StartsWith("nano ", StringComparison.Ordinal) || line.StartsWith("vim ", StringComparison.Ordinal) || line.Contains("visudo -f", StringComparison.Ordinal)) continue;
            yield return line;
        }
    }

    /// <summary>Goes through the lesson on a machine nobody sees, and notes which commands answer as the lesson says.</summary>
    private static MachineView? Rehearse(Lesson lesson)
    {
        if (lesson.Os == OperatingSystems.Windows || lesson.LogSearch || lesson.Machine?.None == true
            || !Steps(lesson).Any() && !Typed(lesson)) return null;
        var names = lesson.Machine?.Names ?? [];
        var shell = new SimCommands(Make(lesson).Machine) { Interactive = false };
        if (lesson.Machine?.Root == true) shell.Run("sudo -i");
        var works = lesson.Parts.Select(p =>
        {
            // The examples of a part come before its questions, and may make what those ask about.
            foreach (var line in TypedLines(p)) shell.Run(line);
            return (p.Walk ?? []).Select(s => s.Where is null
                // An editor takes the whole screen, which only the real terminal has.
                && (Editor().IsMatch(s.Command) || Answers(shell, s, names))).ToArray();
        }).ToArray();
        // A lesson that describes its machine always has one.
        // One with examples to run or goals to reach always has one too.
        return lesson.Machine is not null || Typed(lesson)
            || works.Sum(p => p.Count(w => w)) * 2 >= works.Sum(p => p.Length)
            ? new(works, names, lesson.Machine?.Root == true, lesson.Os == OperatingSystems.Rocky && Steps(lesson).Any(s => s.Output.Contains("assword:", StringComparison.Ordinal))) : null;
    }

    /// <summary>It has an example to run or a goal to reach at the prompt. Records to read and judgments are neither.</summary>
    public static bool Typed(Lesson lesson) => lesson.Parts.Any(p => (p.Steps ?? []).Any(s => s.Type is not null) || (p.Goals ?? []).Any(g => g.Command is not null));

    private static bool Answers(SimCommands shell, WalkStep step, Dictionary<string, string> names)
    {
        string Here(string text) => names.Aggregate(text, (t, n) => t.Replace(n.Key, n.Value, StringComparison.Ordinal));
        var said = "";
        foreach (var line in Lines(Here(step.Command)))
        {
            var result = shell.Run(line);
            said += result.Output + result.Error;
        }
        // What only a person at the keyboard can answer, such as a password, works in the terminal.
        if (Asks().IsMatch(said)) return true;
        var expected = Here(step.Output);
        // "ls -i" puts a number before each line. Without it the command has not been answered.
        if (InodeLine().IsMatch(expected) && !InodeLine().IsMatch(said)) return false;
        var wanted = Words(expected);
        // Times, sizes and process numbers differ, words do not.
        return wanted.Count == 0 ? !Failed().IsMatch(said) : wanted.Count(Words(said).Contains) >= wanted.Count * 0.6;
    }

    /// <summary>Each line at the prompt is a command of its own, except a script or a line that goes on.</summary>
    private static string[] Lines(string command) =>
        Longer().IsMatch(command) || command.Count(c => c == '\'') % 2 == 1 ? [command] : command.Split('\n');

    // The names of days and months are left out: a lesson was written on another date than the one it is read on.
    private static HashSet<string> Words(string text) => [.. Word().Matches(Number().Replace(DateName().Replace(text, " ").ToLowerInvariant(), "0")).Select(m => m.Value)];

    [GeneratedRegex(@"\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b")]
    private static partial Regex DateName();

    [GeneratedRegex(@"^\s*\d+ [-dl][rwx-]{9}", RegexOptions.Multiline)]
    private static partial Regex InodeLine();

    [GeneratedRegex(@"\d+")]
    private static partial Regex Number();

    [GeneratedRegex(@"[a-z][a-z0-9_./-]+")]
    private static partial Regex Word();

    [GeneratedRegex(@"\A(?:sudo )?cat ([\w./~-]+)\z")]
    private static partial Regex Cat();

    [GeneratedRegex(@"\A(?:sudo )?(?:nano|vim?) \S+\z")]
    private static partial Regex Editor();

    [GeneratedRegex(@"<<|\\\n|\n\s|^(?:for|while|if|case) ", RegexOptions.Multiline)]
    private static partial Regex Longer();

    [GeneratedRegex(@"\A(?:Host key verification failed|ssh-keygen: the practice server cannot ask|\S+: ERROR: No identities found)")]
    private static partial Regex Asks();

    [GeneratedRegex(@"not found|No such file|does not exist|Permission denied|not simulated|cannot |Unable to|unknown command", RegexOptions.IgnoreCase)]
    private static partial Regex Failed();
}
