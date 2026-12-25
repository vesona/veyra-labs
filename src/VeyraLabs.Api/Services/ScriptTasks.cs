using Veyra.Labs.Simulated;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Api.Services;

public sealed record ScriptFile(string Path, string Text, string Command);
public sealed record ScriptRequest(string? Text, string Command = "");
public sealed record ScriptRun(string Text, string Output, string Error, int Code);

// The editor beside the terminal: it reads and saves the script on the simulated server, and runs it there.
public sealed partial class AttemptService
{
    public async Task<ScriptFile> ReadScriptAsync(string id)
    {
        var (task, sim, gate) = await ScriptAsync(id);
        try { return new ScriptFile(task.File, TextOf(sim, task), task.Command); }
        finally { gate.Release(); }
    }

    /// <summary>Saves what the editor holds, unless it holds nothing new, and runs the command if there is one.</summary>
    public async Task<ScriptRun> RunScriptAsync(string id, ScriptRequest request)
    {
        var command = request.Command.Trim();
        if (command.Length > 500) throw new LabException("That command is too long.");
        if (request.Text?.Length > 20_000) throw new LabException("The script is longer than 20,000 characters.");
        var (task, sim, gate) = await ScriptAsync(id);
        try
        {
            // Nothing can answer a prompt from here, so nothing asks.
            var shell = new SimCommands(sim.Machine) { Interactive = false };
            if (request.Text is { } text && shell.Write(task.File, text.Replace("\r\n", "\n"), SimMachine.Learner) is { } refused)
                throw new LabException($"The script could not be saved: {refused}.", 409);
            var result = command.Length == 0 ? new SimCommands.Result("") : shell.Run(command);
            sim.Changed?.Invoke();
            return new ScriptRun(TextOf(sim, task), result.Output, result.Error, result.Code);
        }
        finally { gate.Release(); }
    }

    private async Task<(ScriptTask Task, SimulatedLab Sim, SemaphoreSlim Gate)> ScriptAsync(string id)
    {
        var gate = GateOf(id);
        await gate.WaitAsync();
        try
        {
            var attempt = Active(id);
            var task = Exercise(attempt).Script ?? throw new LabException("This is not a scripting task.", 404);
            return (task, (SimulatedLab)Environment(attempt), gate);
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
