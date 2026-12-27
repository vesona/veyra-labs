using Veyra.Labs.Simulated;

namespace VeyraLabs.Api.Services;

/// <param name="Look">The window only reads, to show something, so it is not one of the learner's steps.</param>
public sealed record DeskRun(string Command, bool Look = false);
public sealed record DeskRan(string Output, string Error, int Code);
public sealed record DeskSave(string Path, string Text, bool Admin);
/// <summary>Why a file was not saved, or null when it was.</summary>
public sealed record DeskSaved(string? Error);

/// <summary>
/// Addresses for the windows on a simulated server's desktop. They read and change the same machine the terminal is on.
/// A change is a command run as the learner, so the desktop can do nothing the terminal could not.
/// </summary>
public static class DeskApi
{
    public static void MapDesk(this RouteGroupBuilder api)
    {
        api.MapGet("/attempts/{id}/desk", (string id, AttemptService attempts) => Shell(attempts, id).Commands.Desk());
        api.MapGet("/attempts/{id}/desk/files", (string id, bool admin, AttemptService attempts) =>
            Shell(attempts, id).Commands.DeskFiles(User(admin)));
        api.MapGet("/attempts/{id}/desk/file", (string id, string path, bool admin, AttemptService attempts) =>
            Shell(attempts, id).Commands.DeskRead(path, User(admin)));
        api.MapPost("/attempts/{id}/desk/file", (string id, DeskSave r, AttemptService attempts) =>
        {
            var (lab, commands) = Shell(attempts, id);
            string? error = null;
            Watch(lab, $"Saved {r.Path}", () => error = commands.Write(commands.Full(r.Path), r.Text, User(r.Admin)));
            if (error is null) attempts.Keep(id, lab);
            return new DeskSaved(error);
        });
        api.MapPost("/attempts/{id}/desk/run", (string id, DeskRun r, AttemptService attempts) =>
        {
            var (lab, commands) = Shell(attempts, id);
            if (r.Command is not { Length: > 0 and <= 4000 }) throw new LabException("That command cannot be run.");
            SimCommands.Result result = new("");
            if (r.Look) result = commands.Run(r.Command);
            else Watch(lab, r.Command, () => result = commands.Run(r.Command));
            lab.Changed?.Invoke();
            return new DeskRan(result.Output, result.Error, result.Code);
        });
    }

    private static void Watch(SimulatedLab lab, string did, Action work)
    {
        if (lab.Observe is null) work();
        else lab.Observe(did, work);
    }

    private static string User(bool admin) => admin ? "root" : SimMachine.Learner;

    private static (SimulatedLab Lab, SimCommands Commands) Shell(AttemptService attempts, string id) =>
        attempts.Terminal(id) is SimulatedLab lab ? (lab, new SimCommands(lab.Machine) { Interactive = false })
            : throw new LabException("The desktop works on simulated servers only.", 409);
}
