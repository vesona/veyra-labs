using VeyraLabs.Api.Labs.Provisioning;
using VeyraLabs.Api.Labs.Vmware;

namespace VeyraLabs.Api.RealTools;

/// <summary>One thing to practice on the machines of an exercise.</summary>
public sealed record RealTask(string Id, string Title, string Area, int Minutes, bool Restart);

/// <summary>A requirement the machine was checked for.</summary>
public sealed record RealCheck(string Label, bool Passed);

/// <summary>What the machine said: the task's text, or its checks.</summary>
public sealed record RealResult(string Text, RealCheck[] Checks, bool Passed);

/// <summary>
/// What one real exercise needs that no other shares: what is on the install discs, what the machines look like,
/// and how a task is started and checked. The check must read the state of the real thing, never what was typed.
/// </summary>
public interface IRealKit
{
    string Id { get; }
    RealTask[] Tasks { get; }
    /// <summary>The system's own install image.</summary>
    OsImage System { get; }
    /// <summary>VMware's name for the kind of system.</summary>
    string GuestOs { get; }
    /// <summary>The machine the learner works on, where tasks are started and checked.</summary>
    string WorkOn { get; }
    /// <summary>The disc that installs one machine by itself and lets the app's key sign in.</summary>
    byte[] Disc(string machine, string publicKey);
    /// <summary>The account the app signs in as.</summary>
    string User { get; }
    /// <summary>That account's password, for what only root may do.</summary>
    string Password { get; }
    /// <summary>A command that succeeds once a new machine has finished setting itself up.</summary>
    string Ready { get; }
    Task PowerOffAsync(ISshConnection machine, CancellationToken cancel);
    Task<RealResult> StartAsync(ISshConnection machine, string task, CancellationToken cancel);
    Task<RealResult> CheckAsync(ISshConnection machine, string task, CancellationToken cancel);
    Task RestartAsync(ISshConnection machine, CancellationToken cancel);
}

public static class RealKits
{
    /// <summary>Runs a script as root. The password and the script go in as input, never on the command line.</summary>
    public static Task<SshResult> RootAsync(this IRealKit kit, ISshConnection machine, string script, CancellationToken cancel) =>
        machine.RunAsync("sudo -k -S -p '' bash -s", cancel, $"{kit.Password}\n{script}");
}
