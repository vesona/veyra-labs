using System.Text;
using Veyra.Labs.Simulated;
using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Api.Services;

/// <summary>
/// Grades a PowerShell script by what it does. Each case gets a new temporary folder with its files, runs the script
/// there with real PowerShell, then looks at what was printed and which files are left.
/// </summary>
public static class PowerShellGrading
{
    /// <summary>The day the ages of files are counted from. Tasks that care pass it to the script.</summary>
    private static readonly DateTime Today = new(2026, 3, 10, 12, 0, 0, DateTimeKind.Local);
    private const int ReadLimit = 100_000;

    public static async Task<CheckOutcome[]> RunAsync(SimMachine learners, ScriptTask task, CheckSpec[] checks)
    {
        SimFile? script;
        lock (learners.Gate) script = learners.Files.GetValueOrDefault(task.File);
        var outcomes = new List<CheckOutcome>();
        foreach (var check in checks)
        {
            var one = task.Cases.First(c => c.Id == check.Id);
            var wrong = script is null || script.IsDirectory ? $"There is no {task.File}." : await CaseAsync(one, Name(task), script.Content);
            outcomes.Add(new CheckOutcome(check.Id, check.Label, wrong.Length == 0, false, wrong.Length > 600 ? wrong[..600] + " …" : wrong));
        }
        return [.. outcomes];
    }

    /// <summary>One run of a typed command, such as .\Name.ps1 -Path share, on the sample files.</summary>
    public static async Task<(string Output, string Error, int Code)> TryAsync(string script, ScriptTask task, string command)
    {
        var words = Words(command);
        var name = Name(task);
        if (words.Count == 0 || words[0].TrimStart('.').TrimStart('/', '\\') != name)
            throw new LabException($"Start the command with ./{name}");
        using var folder = new Folder(task.Cases[0], name, script);
        return await PowerShellRunner.RunAsync(folder.Path, name, words.Skip(1));
    }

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
    private static async Task<string> CaseAsync(ScriptCase one, string name, string script)
    {
        using var folder = new Folder(one, name, script);
        var (printed, errors) = (new StringBuilder(), "");
        var codes = new List<int>();
        foreach (var run in one.Runs!)
        {
            var (output, error, code) = await PowerShellRunner.RunAsync(folder.Path, name, run);
            printed.AppendLine(output);
            errors = error;
            codes.Add(code);
        }

        var wrong = new StringBuilder();
        if (one.Fails && codes.Any(c => c == 0)) wrong.AppendLine("It ended with exit code 0. Expected an error.");
        if (!one.Fails && codes.FirstOrDefault(c => c != 0) is var failed and not 0) wrong.AppendLine($"It exited with {failed}. Expected 0.");
        if (one.Output is { } expected && Lines(printed.ToString()) != Lines(expected))
            wrong.AppendLine($"It printed:\n{Lines(printed.ToString())}\nExpected:\n{Lines(expected)}");
        if (one.Table is { } table) wrong.Append(folder.Compare(table));
        foreach (var (held, files) in one.Holds ?? []) wrong.Append(folder.Compare(held, files));
        foreach (var path in one.Absent ?? [])
            if (File.Exists(folder.At(path))) wrong.AppendLine($"{path} was written. It should not be there.");
        if (wrong.Length == 0) return "";
        if (!one.Fails && errors.Trim().Length > 0) wrong.AppendLine(errors.Trim());
        // First, what the script was asked, since the files of a case are not shown.
        var asked = string.Concat(one.Runs!.Select(run => $"Ran: ./{name} {string.Join(' ', run.Select(Quoted))}\n"));
        return asked + wrong.ToString().Trim();
    }

    private static string Quoted(string word) => word.Contains(' ', StringComparison.Ordinal) ? $"'{word}'" : word;

    // How words are spaced and blank lines never count, so a tab or a padded column is as good as one space.
    private static string Lines(string text) => string.Join('\n', text.Split('\n')
        .Select(l => string.Join(' ', l.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries))).Where(l => l.Length > 0));

    /// <summary>A case's own temporary folder, gone again when it has been looked at.</summary>
    private sealed class Folder : IDisposable
    {
        public string Path { get; } = Directory.CreateTempSubdirectory("veyralabs-script-").FullName;

        public Folder(ScriptCase one, string name, string script)
        {
            foreach (var file in one.Files ?? [])
            {
                var path = At(file.Path);
                Directory.CreateDirectory(System.IO.Path.GetDirectoryName(path)!);
                if (file.Bytes > 0) File.WriteAllBytes(path, new byte[file.Bytes]);
                else File.WriteAllText(path, file.Text);
                File.SetLastWriteTime(path, Today.AddDays(-file.DaysOld));
                if (file.Hidden && OperatingSystem.IsWindows()) File.SetAttributes(path, FileAttributes.Hidden);
            }
            // Windows PowerShell reads a script without this mark in the computer's old code page.
            File.WriteAllText(At(name), script, new UTF8Encoding(true));
        }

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
        private static List<string[]> Csv(string text)
        {
            var rows = new List<string[]>();
            foreach (var line in text.Replace("\r", "").Split('\n').Where(l => l.Length > 0 && !l.StartsWith("#TYPE", StringComparison.Ordinal)))
                rows.Add([.. line.Split(',').Select(v => v.Trim().Trim('"'))]);
            return rows;
        }

        public string Compare(string held, ScriptHeld[] expected)
        {
            var folder = At(held);
            var left = Directory.Exists(folder)
                ? Directory.EnumerateFiles(folder, "*", new EnumerationOptions { RecurseSubdirectories = true, AttributesToSkip = FileAttributes.ReparsePoint })
                    .Select(p => (Name: System.IO.Path.GetRelativePath(folder, p).Replace('\\', '/'), Text: Read(p).TrimEnd())).ToList()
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
