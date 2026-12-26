using Veyra.Labs.Simulated;
using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Api.Services;

/// <summary>
/// Grades a script by what it does. Each case gets a new server with the task's starting files and the learner's script,
/// so nothing done at the terminal can stand in for the script, and the script's text is never read.
/// </summary>
public static class ScriptGrading
{
    private const string Errors = "/tmp/script.err";

    public static CheckOutcome[] Run(SimMachine learners, ScriptTask task, CheckSpec[] checks)
    {
        SimFile? script;
        lock (learners.Gate) script = learners.Files.GetValueOrDefault(task.File);
        return [.. checks.Select(check =>
        {
            var one = task.Cases.First(c => c.Id == check.Id);
            if (script is null || script.IsDirectory) return new CheckOutcome(check.Id, check.Label, false, false, $"There is no {task.File}.");
            var machine = Prepare(new SimMachine(learners.Clock), task);
            var shell = new SimCommands(machine) { Interactive = false };
            shell.RunSource(one.Setup);
            machine.Put(task.File, script.Content, SimMachine.Learner, SimMachine.Learner, "755");
            var result = shell.RunSource(one.Test);
            var said = (result.Output + result.Error).Trim();
            // A test keeps the script's error messages here. Without them, a command that is not there looks like a wrong answer.
            if (result.Code != 0 && machine.Files.GetValueOrDefault(Errors)?.Content.Trim() is { Length: > 0 } own)
                said = $"{(said.Length > 300 ? said[..300] + " …" : said)}\nYour script said:\n{string.Join('\n', own.Split('\n').Take(3))}";
            return new CheckOutcome(check.Id, check.Label, result.Code == 0, false,
                result.Code == 0 ? "" : said.Length > 600 ? said[..600] + " …" : said);
        })];
    }

    /// <summary>The starting files of a task, on a new server.</summary>
    public static SimMachine Prepare(SimMachine machine, ScriptTask task)
    {
        var made = new SimCommands(machine) { Interactive = false }.RunSource("set -e\n" + task.Setup);
        if (made.Code != 0) throw new InvalidOperationException($"The task's starting files could not be made: {made.Error}");
        return machine;
    }
}
