using System.Text;
using Veyra.Labs.Simulated;
using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Api.Services;

/// <summary>
/// Grades a PowerShell or Python script by what it does. Each case gets a new temporary folder with its files, runs the
/// script there with the real program, then looks at what was printed, which files are left and what the practice API saw.
/// </summary>
public static class OwnComputerGrading
{
    /// <summary>The day the ages of files are counted from. Tasks that care pass it to the script.</summary>
    private static readonly DateTime Today = new(2026, 3, 10, 12, 0, 0, DateTimeKind.Local);
    private const int ReadLimit = 100_000, ShowLimit = 4_000;

    public static async Task<CheckOutcome[]> RunAsync(SimMachine learners, ScriptTask task, CheckSpec[] checks)
    {
        SimFile? script;
        lock (learners.Gate) script = learners.Files.GetValueOrDefault(task.File);
        var outcomes = new List<CheckOutcome>();
        foreach (var check in checks)
        {
            var one = task.Cases.First(c => c.Id == check.Id);
            var wrong = script is null || script.IsDirectory ? $"There is no {task.File}." : await CaseAsync(one, task, script.Content);
            outcomes.Add(new CheckOutcome(check.Id, check.Label, wrong.Length == 0, false, wrong.Length > 600 ? wrong[..600] + " …" : wrong));
        }
        return [.. outcomes];
    }

    /// <summary>
    /// One run of a typed command, such as .\Name.ps1 -Path share or python name.py share, on the sample files. A service
    /// is started and asked the questions of the first case instead.
    /// </summary>
    public static async Task<LocalRun> TryAsync(string script, ScriptTask task, string command)
    {
        var words = Words(command);
        var name = Name(task);
        var program = ScriptProgram.Of(task);
        if (words.Count > 0 && program.TypedAs.Contains(words[0], StringComparer.OrdinalIgnoreCase)) words.RemoveAt(0);
        if (words.Count == 0 || words[0].TrimStart('.').TrimStart('/', '\\') != name)
            throw new LabException(program.TypedAs is [var first, ..] ? $"Start the command with {first} {name}" : $"Start the command with ./{name}");
        var sample = Sample(task);
        using var folder = new Folder(sample, name, script, program);
        var before = folder.Texts();
        if (sample.Calls is not null)
        {
            var (answers, said) = await ServeAsync(sample, program, folder, name, keepGoing: true);
            return new(answers, said, 0, folder.Changed(before));
        }
        await using var api = sample.Api is { } spec ? await PracticeApi.StartAsync(spec) : null;
        var (output, error, code) = await ScriptRunner.RunAsync(program, folder.Path, name, words.Skip(1), api?.Variables);
        // Only what it did wrong on the way: what must be there at the end is for the check.
        if (api?.Complaints() is { Length: > 0 } wrong) error = $"{error.TrimEnd()}\nThe practice API noted:\n{wrong}\n".TrimStart();
        return new(output, error, code, folder.Changed(before));
    }

    /// <summary>The case whose files the learner sees and tries.</summary>
    public static ScriptCase Sample(ScriptTask task) => task.Cases[0].PassesWith is { } better ? With(task.Cases[0], better) : task.Cases[0];

    private static ScriptCase With(ScriptCase one, ScriptInput[] files) => one with
    {
        Files = [.. (one.Files ?? []).Where(f => files.All(b => b.Path != f.Path)), .. files], PassesWith = null, Fails = false,
    };

    private static string Name(ScriptTask task) => task.File[(task.File.LastIndexOf('/') + 1)..];

    private static List<string> Words(string line)
    {
        var words = new List<string>();
        var word = new StringBuilder();
        var (quote, any) = ('\0', false);
        foreach (var letter in line)
        {
            if (quote != '\0')
            {
                if (letter == quote) quote = '\0';
                else word.Append(letter);
            }
            else if (letter is '"' or '\'') (quote, any) = (letter, true);
            else if (!char.IsWhiteSpace(letter)) word.Append(letter);
            else if (word.Length > 0 || any)
            {
                words.Add(word.ToString());
                word.Clear();
                any = false;
            }
        }
        if (word.Length > 0 || any) words.Add(word.ToString());
        return words;
    }

    /// <summary>What the case found wrong, or nothing when it passed.</summary>
    private static async Task<string> CaseAsync(ScriptCase one, ScriptTask task, string script)
    {
        var wrong = await WrongAsync(one, task, script);
        return wrong.Length == 0 || one.Tip is null ? wrong : $"{wrong}\n{one.Tip}";
    }

    private static async Task<string> WrongAsync(ScriptCase one, ScriptTask task, string script)
    {
        if (one.PassesWith is { } better && await WrongAsync(With(one, better), task, script) is { Length: > 0 } early)
            return $"With a version that is right:\n{early}";
        var (name, program) = (Name(task), ScriptProgram.Of(task));
        using var folder = new Folder(one, name, script, program);
        if (one.Calls is not null)
        {
            var (_, bad) = await ServeAsync(one, program, folder, name, keepGoing: false);
            if (bad.Length > 0) return bad;
            return string.Concat((one.Holds ?? []).Select(h => folder.Compare(h.Key, h.Value))).Trim();
        }

        await using var api = one.Api is { } spec ? await PracticeApi.StartAsync(spec) : null;
        var (printed, errors) = (new StringBuilder(), "");
        var codes = new List<int>();
        foreach (var run in one.Runs!)
        {
            var (output, error, code) = await ScriptRunner.RunAsync(program, folder.Path, name, run, api?.Variables);
            printed.AppendLine(output);
            errors = error;
            codes.Add(code);
        }

        var wrong = new StringBuilder();
        var wanted = one.ExitCode;
        if (wanted is not null && codes.FirstOrDefault(c => c != wanted, wanted.Value) is var other && other != wanted)
            wrong.AppendLine($"It exited with {other}. Expected {wanted}.");
        else if (one.Fails && codes.Any(c => c == 0)) wrong.AppendLine("It ended with exit code 0. Expected an error.");
        if (wanted is null && !one.Fails && codes.FirstOrDefault(c => c != 0) is var failed and not 0) wrong.AppendLine($"It exited with {failed}. Expected 0.");
        if (one.Output is { } expected && Lines(printed.ToString()) != Lines(expected))
            wrong.AppendLine($"It printed:\n{Lines(printed.ToString())}\nExpected:\n{Lines(expected)}");
        if (one.Table is { } table) wrong.Append(folder.Compare(table));
        foreach (var (held, files) in one.Holds ?? []) wrong.Append(folder.Compare(held, files));
        foreach (var path in one.Absent ?? [])
            if (File.Exists(folder.At(path))) wrong.AppendLine($"{path} was written. It should not be there.");
        if (api is not null)
        {
            if (api.Wrong() is { Length: > 0 } seen) wrong.AppendLine(seen);
            if ($"{printed}{errors}".Contains(api.Token, StringComparison.Ordinal) || folder.Texts().Values.Any(t => t.Contains(api.Token, StringComparison.Ordinal)))
                wrong.AppendLine("The token was printed or written to a file. Anyone who reads that can use it.");
        }
        if (wrong.Length == 0) return "";
        if (errors.Trim().Length > 0) wrong.AppendLine(errors.Trim());
        // First, what the script was asked, since the files of a case are not shown.
        var asked = string.Concat(one.Runs!.Select(run => $"Ran: {(program.TypedAs is [var first, ..] ? $"{first} " : "./")}{name} {string.Join(' ', run.Select(Quoted))}\n"));
        return asked + wrong.ToString().Trim();
    }

    /// <summary>
    /// Starts the script as a web service on a free port, asks the calls of a case one after another, and stops it.
    /// Gives every answer, and what was wrong with them.
    /// </summary>
    private static async Task<(string Answers, string Wrong)> ServeAsync(ScriptCase one, ScriptProgram program, Folder folder, string name, bool keepGoing)
    {
        var port = ServiceCalls.FreePort();
        using var stop = new CancellationTokenSource();
        var running = ScriptRunner.RunAsync(program, folder.Path, name, [], new Dictionary<string, string> { ["PORT"] = $"{port}" }, stop.Token);
        var (answers, wrong) = (new StringBuilder(), new StringBuilder());
        try
        {
            if (!await ServiceCalls.StartedAsync(port, running)) wrong.AppendLine("The service did not start, or not on the port in PORT.");
            else foreach (var call in one.Calls!)
            {
                if (call.First is { } file) folder.Put(file);
                var (bad, answer) = await ServiceCalls.AskAsync(port, call);
                answers.AppendLine($"{call.Method} {call.Path}\n  {answer}");
                wrong.Append(bad);
                if (bad.Length > 0 && !keepGoing) break;
            }
        }
        finally { await stop.CancelAsync(); }
        var (output, error, code) = await running;
        if (running.IsCompleted && code != 0) wrong.AppendLine($"The service ended by itself with exit code {code}.");
        var said = $"{output}{error}".Trim();
        if (wrong.Length > 0 && said.Length > 0) wrong.AppendLine($"The service said:\n{(said.Length > 400 ? "… " + said[^400..] : said)}");
        return (answers.ToString(), wrong.ToString().Trim());
    }

    private static string Quoted(string word) => word.Contains(' ', StringComparison.Ordinal) ? $"'{word}'" : word;

    // How words are spaced and blank lines never count, so a tab or a padded column is as good as one space.
    private static string Lines(string text) => string.Join('\n', text.Split('\n')
        .Select(l => string.Join(' ', l.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries))).Where(l => l.Length > 0));

    /// <summary>A case's own temporary folder, gone again when it has been looked at.</summary>
    private sealed class Folder : IDisposable
    {
        public string Path { get; } = Directory.CreateTempSubdirectory("veyralabs-script-").FullName;

        public Folder(ScriptCase one, string name, string script, ScriptProgram program)
        {
            foreach (var file in one.Files ?? []) Put(file);
            // Windows PowerShell reads a script without this mark in the computer's old code page.
            File.WriteAllText(At(name), script, new UTF8Encoding(program == ScriptProgram.PowerShell));
        }

        /// <summary>Writes one file of the exercise. No text and no bytes for a file that is there deletes it.</summary>
        public void Put(ScriptInput file)
        {
            var path = At(file.Path);
            Directory.CreateDirectory(System.IO.Path.GetDirectoryName(path)!);
            if (file.Bytes > 0) File.WriteAllBytes(path, new byte[file.Bytes]);
            else if (file.Text.Length == 0 && File.Exists(path)) { File.Delete(path); return; }
            else File.WriteAllText(path, file.Text);
            File.SetLastWriteTime(path, Today.AddDays(-file.DaysOld));
            if (file.Hidden && OperatingSystem.IsWindows()) File.SetAttributes(path, FileAttributes.Hidden);
        }

        /// <summary>Every file in the folder and what it holds.</summary>
        public Dictionary<string, string> Texts() => Inside(Path).ToDictionary(p => System.IO.Path.GetRelativePath(Path, p).Replace('\\', '/'), Read);

        /// <summary>What a run did to the files, so the learner can see it before the folder is gone. What it wrote comes first.</summary>
        public RunFile[] Changed(Dictionary<string, string> before)
        {
            var after = Texts();
            var gone = before.Where(f => !after.ContainsKey(f.Key)).ToList();
            var changes = new List<RunFile>();
            foreach (var (path, text) in after.Where(f => before.GetValueOrDefault(f.Key) != f.Value).OrderBy(f => f.Key, StringComparer.Ordinal))
            {
                // A file with a new name says enough in one line.
                var from = before.ContainsKey(path) ? -1 : gone.FindIndex(f => f.Value == text);
                changes.Add(from < 0 ? new(path, text.Length > ShowLimit ? text[..ShowLimit] + "\n…" : text) : new(path, null, gone[from].Key));
                if (from >= 0) gone.RemoveAt(from);
            }
            return [.. changes.Concat(gone.Select(f => new RunFile(f.Key, null))).OrderBy(f => f.Text is null).Take(20)];
        }

        private static IEnumerable<string> Inside(string folder) =>
            Directory.EnumerateFiles(folder, "*", new EnumerationOptions { RecurseSubdirectories = true, AttributesToSkip = FileAttributes.ReparsePoint });

        /// <summary>A file the exercise names, which must be inside this folder.</summary>
        public string At(string relative)
        {
            var full = System.IO.Path.GetFullPath(System.IO.Path.Combine(Path, relative.Replace('/', System.IO.Path.DirectorySeparatorChar)));
            return full.StartsWith(Path + System.IO.Path.DirectorySeparatorChar, StringComparison.Ordinal)
                ? full : throw new InvalidOperationException($"'{relative}' is outside the folder of its case.");
        }

        private static string Read(string path) => new FileInfo(path).Length > ReadLimit ? "(too large)" : File.ReadAllText(path);

        public string Compare(ScriptTable table)
        {
            if (!File.Exists(At(table.File))) return $"There is no {table.File}.\n";
            var rows = Csv(Read(At(table.File)));
            if (rows.Count == 0) return $"{table.File} is empty. It needs the header line.\n";
            var columns = table.Columns.Select(c => Array.FindIndex(rows[0], h => h.Equals(c, StringComparison.OrdinalIgnoreCase))).ToArray();
            if (rows[0].Length != table.Columns.Length || columns.Contains(-1))
                return $"{table.File} has the columns {string.Join(", ", rows[0])}. Expected {string.Join(", ", table.Columns)}.\n";
            var found = rows.Skip(1).Select(r => string.Join(", ", columns.Select(i => i < r.Length ? r[i] : ""))).Order(StringComparer.Ordinal);
            var expected = table.Rows.Select(r => string.Join(", ", r)).Order(StringComparer.Ordinal);
            var (got, want) = (string.Join('\n', found), string.Join('\n', expected));
            return got == want ? "" : $"{table.File} lists:\n{got}\nExpected:\n{want}\n";
        }

        // Quoted or not, and with or without the type line that Windows PowerShell adds on top.
        private static List<string[]> Csv(string text) =>
            [.. text.Replace("\r", "").Split('\n').Where(l => l.Length > 0 && !l.StartsWith("#TYPE", StringComparison.Ordinal)).Select(Fields)];

        // A comma inside quotes belongs to the value, and two quotes there stand for one.
        private static string[] Fields(string line)
        {
            var fields = new List<string>();
            var (field, quoted) = (new StringBuilder(), false);
            for (var i = 0; i < line.Length; i++)
            {
                if (line[i] == '"' && quoted && i + 1 < line.Length && line[i + 1] == '"') field.Append(line[i++]);
                else if (line[i] == '"') quoted = !quoted;
                else if (line[i] == ',' && !quoted) { fields.Add(field.ToString().Trim()); field.Clear(); }
                else field.Append(line[i]);
            }
            fields.Add(field.ToString().Trim());
            return [.. fields];
        }

        public string Compare(string held, ScriptHeld[] expected)
        {
            var folder = At(held);
            var left = Directory.Exists(folder)
                ? Inside(folder).Select(p => (Name: System.IO.Path.GetRelativePath(folder, p).Replace('\\', '/'), Text: Read(p).TrimEnd())).ToList()
                : [];
            var all = string.Join(", ", left.Select(f => $"{f.Name} ({f.Text})").Order(StringComparer.Ordinal));
            var missing = false;
            // Named files first, so that a file with any name cannot take the place of one of them.
            foreach (var file in expected.OrderBy(f => f.Name == "*"))
            {
                var at = left.FindIndex(f => (file.Name == "*" || f.Name == file.Name) && f.Text == file.Text.TrimEnd());
                if (at < 0) missing = true;
                else left.RemoveAt(at);
            }
            if (!missing && left.Count == 0) return "";
            var wanted = string.Join(", ", expected.Select(f => $"{(f.Name == "*" ? "a new name" : f.Name)} ({f.Text})"));
            return $"{held} holds: {(all.Length == 0 ? "nothing" : all)}\nExpected: {(wanted.Length == 0 ? "nothing" : wanted)}\n";
        }

        public void Dispose()
        {
            try { Directory.Delete(Path, recursive: true); }
            catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
        }
    }
}

/// <summary>A file a run made or changed. Without a text it is gone, or it was moved here from <paramref name="From"/>.</summary>
public sealed record RunFile(string Path, string? Text, string? From = null);

public sealed record LocalRun(string Output, string Error, int Code, RunFile[] Files);
