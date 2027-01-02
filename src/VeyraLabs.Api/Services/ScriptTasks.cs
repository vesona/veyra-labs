using System.Collections.Concurrent;
using Veyra.Labs.Simulated;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Api.Services;

/// <param name="Language">"bash", "powershell" or "python".</param>
/// <param name="Samples">The files a run on this computer finds in its folder, to read beside the script.</param>
/// <param name="Available">Whether this copy of the app may run scripts on this computer at all.</param>
/// <param name="Allowed">Whether the learner has allowed it for this task.</param>
/// <param name="Unlocked">Whether this request carried the code.</param>
/// <param name="CodeFile">Where the code is, for the learner to open.</param>
/// <param name="Missing">What to say when the program that runs the script is not installed.</param>
public sealed record ScriptFile(string Path, string Text, string Command, string Language = "bash",
    RunFile[]? Samples = null, bool Available = true, bool Allowed = true, bool Unlocked = true, string? CodeFile = null, string? Missing = null);
public sealed record ScriptRequest(string? Text, string Command = "");
public sealed record ScriptRun(string Text, string Output, string Error, int Code, RunFile[]? Files = null);

// The editor beside the terminal: it reads and saves the script on the simulated server, and runs it there. A
// PowerShell or Python script is kept the same way, and runs on this computer.
public sealed partial class AttemptService
{
    /// <summary>The code for running scripts on this computer. Without one, none runs.</summary>
    public ScriptKey? Key { get; set; }

    // Held in memory only: a restart, or history brought from elsewhere, asks again.
    private readonly ConcurrentDictionary<string, bool> _allowed = new();

    // The script as it last went to or came from someone with the code. Only that one is graded, because
    // the saved file can be changed by anyone who can reach the app.
    private readonly ConcurrentDictionary<string, string> _seen = new();

    private void Seen(string id, ScriptTask task, SimulatedLab sim, string? code)
    {
        if (task.OnThisComputer() && Key?.Matches(code) == true) _seen[id] = TextOf(sim, task);
    }

    private void RequireSeen(string id, ExerciseDefinition exercise, SimulatedLab sim)
    {
        if (exercise.Script is { } task && task.OnThisComputer() && _seen.GetValueOrDefault(id) != TextOf(sim, task))
            throw new LabException("The script changed outside the editor. Click in the editor to read it, then check again.", 409);
    }

    public async Task<ScriptFile> ReadScriptAsync(string id, string? code = null)
    {
        var (exercise, sim, gate) = await ScriptAsync(id);
        try
        {
            Seen(id, exercise.Script!, sim, code);
            return FileOf(id, exercise.Script!, sim, code);
        }
        finally { gate.Release(); }
    }

    /// <summary>The learner's yes to running this task's script on this computer.</summary>
    public async Task<ScriptFile> AllowScriptsAsync(string id, string? code)
    {
        var (exercise, sim, gate) = await ScriptAsync(id);
        try
        {
            if (!exercise.Script!.OnThisComputer()) throw new LabException("This script runs on the simulated server.", 409);
            RequireCode(code);
            _allowed[id] = true;
            store.AddEvent(id, "Allowed scripts", $"{ScriptProgram.Of(exercise.Script).Name} may run on this computer for this task, until the app closes.");
            return FileOf(id, exercise.Script, sim, code);
        }
        finally { gate.Release(); }
    }

    /// <summary>Saves a practice server and waits for the disk, for what the learner wrote in an editor.</summary>
    public void Keep(string id, SimulatedLab lab) => store.SaveSim(id, lab.Machine.Export());

    /// <summary>Saves what the editor holds, unless it holds nothing new, and runs the command if there is one.</summary>
    public async Task<ScriptRun> RunScriptAsync(string id, ScriptRequest request, string? code = null)
    {
        var command = request.Command.Trim();
        if (command.Length > 500) throw new LabException("That command is too long.");
        if (request.Text?.Length > 20_000) throw new LabException("The script is longer than 20,000 characters.");
        var (exercise, sim, gate) = await ScriptAsync(id);
        try
        {
            var task = exercise.Script!;
            var shell = new SimCommands(sim.Machine) { Interactive = false };
            if (request.Text is { } text && shell.Write(task.File, text.Replace("\r\n", "\n"), SimMachine.Learner) is { } refused)
                throw new LabException($"The script could not be saved: {refused}.", 409);
            if (request.Text is not null) Seen(id, task, sim, code);
            var (output, error, exit) = ("", "", 0);
            RunFile[]? files = null;
            if (command.Length > 0 && task.OnThisComputer())
            {
                RequireAllowed(id, exercise, code);
                // Only what is on screen runs.
                if (request.Text is null) throw new LabException("Send the script with the command.");
                (output, error, exit, files) = await OwnComputerGrading.TryAsync(TextOf(sim, task), task, command);
            }
            else if (command.Length > 0)
            {
                var result = shell.Run(command);
                (output, error, exit) = (result.Output, result.Error, result.Code);
            }
            Keep(id, sim);
            return new ScriptRun(TextOf(sim, task), output, error, exit, files);
        }
        finally { gate.Release(); }
    }

    private const string SwitchedOff = "Running scripts on this computer is switched off, because this copy of Veyra Labs can be reached from other computers. " +
        "Start it the usual way, so only this computer can reach it.";

    private void RequireCode(string? code)
    {
        if (Key is null) throw new LabException(SwitchedOff, 403);
        if (!Key.Matches(code)) throw new LabException($"That is not the code. It is in {Key.Path}", 403);
    }

    // Asked wherever a script could run: Run, Check progress and Submit. Each must carry the code, because an attempt
    // that one person allowed can be reached by anyone who can reach the app.
    private void RequireAllowed(string id, ExerciseDefinition exercise, string? code)
    {
        if (exercise.Script?.OnThisComputer() != true) return;
        if (Key is null) throw new LabException(SwitchedOff, 403);
        if (!_allowed.ContainsKey(id) || !Key.Matches(code)) throw new LabException(AllowFirst(exercise.Script), 409);
    }

    private static string AllowFirst(ScriptTask task) => $"Allow {ScriptProgram.Of(task).Name} for this task first, under the editor.";

    private ScriptFile FileOf(string id, ScriptTask task, SimulatedLab sim, string? code)
    {
        if (!task.OnThisComputer()) return new ScriptFile(task.File, TextOf(sim, task), task.Command);
        // Made now, so the file is there when the page says where to find it.
        Key?.Read();
        return new ScriptFile(task.File, TextOf(sim, task), task.Command, task.Language!,
            [.. (OwnComputerGrading.Sample(task).Files ?? []).Where(f => f.Bytes == 0).Select(f => new RunFile(f.Path, f.Text))], Key is not null, _allowed.ContainsKey(id), Key?.Matches(code) == true, Key?.Path,
            Key is not null && ScriptProgram.Of(task) is var program && program.Find() is null ? program.Missing : null);
    }

    private async Task<(ExerciseDefinition Exercise, SimulatedLab Sim, SemaphoreSlim Gate)> ScriptAsync(string id)
    {
        var gate = GateOf(id);
        await gate.WaitAsync();
        try
        {
            var attempt = Active(id);
            var exercise = Exercise(attempt);
            if (exercise.Script is null) throw new LabException("This is not a scripting task.", 404);
            return (exercise, (SimulatedLab)Environment(attempt), gate);
        }
        catch
        {
            gate.Release();
            throw;
        }
    }

    private static string TextOf(SimulatedLab sim, ScriptTask task)
    {
        lock (sim.Machine.Gate) return sim.Machine.Files.GetValueOrDefault(task.File)?.Content ?? "";
    }
}
