using System.Collections.Concurrent;
using System.Runtime.CompilerServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Channels;
using Microsoft.AspNetCore.SignalR;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Labs;
using VeyraLabs.Api.Labs.Vmware;
using VeyraLabs.Api.OpenBench;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Api;

/// <summary>Owns live terminals, one per browser connection, and sends their output in order.</summary>
public sealed class TerminalRegistry(IHubContext<TerminalHub> hub)
{
    private readonly ConcurrentDictionary<string, (ITerminalSession Session, ChannelWriter<string?> Output, string? LabId, string AttemptId, Screen Screen)> _sessions = new();

    /// <summary>What a session is showing, watched so that a command typed for the learner can be read back.</summary>
    private sealed class Screen
    {
        public volatile bool Editing;
        public StringBuilder? Capture;
    }

    /// <summary>Whether a live terminal is on this VM.</summary>
    public bool InUse(string labId) => _sessions.Values.Any(s => s.LabId == labId);

    public async Task OpenAsync(string connectionId, ILab lab, int columns, int rows, CancellationToken cancel, string? labId = null,
        string attemptId = "", string realName = "", bool used = false)
    {
        Close(connectionId);
        var channel = Channel.CreateUnbounded<string?>(new UnboundedChannelOptions { SingleReader = true });
        // A new terminal starts with an empty screen, which after a reload looks like a new server.
        if (used) channel.Writer.TryWrite("Your server is as you left it.\r\nOnly the screen is new.\r\n\r\n");
        var screen = new Screen();
        var session = await lab.OpenTerminalAsync(columns, rows, text =>
        {
            // The editor takes the whole screen with these, and gives it back.
            if (text.Contains("\x1b[?1049h", StringComparison.Ordinal)) screen.Editing = true;
            if (text.Contains("\x1b[?1049l", StringComparison.Ordinal)) screen.Editing = false;
            screen.Capture?.Append(text);
            channel.Writer.TryWrite(text);
        }, () => channel.Writer.TryWrite(null), cancel);
        _sessions[connectionId] = (session, channel.Writer, labId, attemptId, screen);
        _ = Task.Run(async () =>
        {
            // The page says which machine the terminal is on. A real one is named once; a simulated one is followed, as ssh moves.
            var simulated = session as Veyra.Labs.Simulated.SimTerminal;
            var told = default((string Name, string System));
            if (simulated is null) await hub.Clients.Client(connectionId).SendAsync("machine", realName, "a real virtual machine");
            await foreach (var text in channel.Reader.ReadAllAsync())
            {
                if (text is null)
                {
                    // An ended shell no longer keeps its VM in use.
                    if (_sessions.TryGetValue(connectionId, out var ended) && ended.Session == session)
                        _sessions.TryUpdate(connectionId, ended with { LabId = null }, ended);
                    await hub.Clients.Client(connectionId).SendAsync("closed");
                }
                else await hub.Clients.Client(connectionId).SendAsync("output", text);
                if (simulated is not null && simulated.Where is var now && now != told)
                {
                    told = now;
                    await hub.Clients.Client(connectionId).SendAsync("machine", now.Name, $"simulated {now.System}");
                }
            }
        });
        // The page can leave while a VM's shell is still opening, and then nothing else would ever close it.
        if (cancel.IsCancellationRequested) Close(connectionId);
    }

    /// <summary>
    /// Types a command into the learner's open simulated terminal, replacing whatever was half typed, and returns what it
    /// printed. The simulated shell answers before Write returns, which a real one would not.
    /// </summary>
    public string Type(string attemptId, string command)
    {
        var found = _sessions.Values.LastOrDefault(s => s.AttemptId == attemptId);
        if (found.Session is not Veyra.Labs.Simulated.SimTerminal terminal)
            throw new LabException("The terminal is not connected. Wait for it, or reconnect it, then run the step.", 409);
        if (found.Screen.Editing) throw new LabException("An editor is open in the terminal. Close it (Ctrl+X), then run the step.", 409);
        terminal.Write("\x05\x15" + command);
        var printed = new StringBuilder();
        found.Screen.Capture = printed;
        try { terminal.Write("\r"); }
        finally { found.Screen.Capture = null; }
        var text = printed.ToString();
        // What follows the output is the next prompt.
        if (terminal.ShellPrompt is { Length: > 0 } prompt && text.LastIndexOf(prompt, StringComparison.Ordinal) is >= 0 and var end) text = text[..end];
        return Regex.Replace(text, "\x1b\\[[0-9;?]*[A-Za-z]", "").Replace("\r", "").Trim('\n');
    }

    public ITerminalSession? Get(string connectionId) => _sessions.TryGetValue(connectionId, out var s) ? s.Session : null;

    public void Close(string connectionId)
    {
        if (!_sessions.TryRemove(connectionId, out var s)) return;
        s.Session.Dispose();
        s.Output.TryComplete();
    }
}

public sealed class TerminalHub(TerminalRegistry terminals, AttemptService attempts, Store store, VmwareLabs labs, BenchService bench) : Hub
{
    private static int Clamp(int value, int low, int high) => Math.Clamp(value, low, high);

    /// <summary>The simulated servers something has been run on since the app started. A fresh one is a new object.</summary>
    private static readonly ConditionalWeakTable<ILab, object> Used = [];

    /// <summary>Sets what a simulated server calls itself, before its terminal opens. A real one keeps its own name.</summary>
    public void Rename(string attemptId, string name)
    {
        if (attemptId.StartsWith("lab:", StringComparison.Ordinal) || attemptId.StartsWith("lesson:", StringComparison.Ordinal) || attemptId.StartsWith("bench:", StringComparison.Ordinal) || !Regex.IsMatch(name, @"\A[a-z][a-z0-9-]{0,30}\z")) return;
        try
        {
            // The practice server keeps the name the tasks call it by.
            if (attempts.Terminal(attemptId) is Veyra.Labs.Simulated.SimulatedLab { Machine.IsRhcsa: false } lab) lab.Machine.Rename(name);
        }
        catch (LabException e) { throw new HubException(e.Message); }
    }

    public async Task Open(string attemptId, int columns, int rows)
    {
        try
        {
            // "lab:<id>" is a free terminal on a VM, "lesson:<id>" one on a lesson's practice machine and "bench:<name>" one on a
            // machine of the open bench, all outside any problem.
            var vm = attemptId.StartsWith("lab:", StringComparison.Ordinal);
            var lesson = attemptId.StartsWith("lesson:", StringComparison.Ordinal);
            var rack = attemptId.StartsWith("bench:", StringComparison.Ordinal);
            var free = vm || lesson || rack;
            var target = vm ? new SandboxLab(labs, VmApi.Find(store, attemptId[4..]))
                : lesson ? Learning.LessonMachines.Open(attemptId[7..])
                : rack ? bench.Machine(attemptId[6..]) ?? throw new LabException("That machine is not in the rack.", 404)
                : attempts.Terminal(attemptId);
            var labId = vm ? attemptId[4..] : lesson || rack ? null : store.FindAttempt(attemptId)?.LabId;
            var realName = labId is null ? "" : store.Labs().FirstOrDefault(l => l.Id == labId)?.Name ?? "";
            await terminals.OpenAsync(Context.ConnectionId, target,
                Clamp(columns, 20, 500), Clamp(rows, 5, 200), Context.ConnectionAborted, labId, free ? "" : attemptId, realName,
                // A problem's server is saved with what changed it, so work from before the app was last closed counts too.
                target is Veyra.Labs.Simulated.SimulatedLab && (Used.TryGetValue(target, out _) || !free && store.Steps(attemptId).Any()));
            Context.Items["server"] = target is Veyra.Labs.Simulated.SimulatedLab ? target : null;
            // A mock exam's terminal stops listening when its time is up, so late work cannot count.
            Context.Items["ends"] = free ? null : attempts.ExamEnds(attemptId);
            // Read once for each terminal, not on every key.
            if (terminals.Get(Context.ConnectionId) is Veyra.Labs.Simulated.SimTerminal simulated)
            {
                var suggest = store.TerminalSuggestions();
                simulated.Suggest = () => suggest;
            }
        }
        catch (LabException e) { throw new HubException(e.Message); }
    }

    public void Input(string data)
    {
        if (Context.Items.TryGetValue("ends", out var ends) && ends is DateTimeOffset end && DateTimeOffset.UtcNow > end) return;
        if (data.Contains('\r') && Context.Items.TryGetValue("server", out var server) && server is ILab used) Used.AddOrUpdate(used, true);
        terminals.Get(Context.ConnectionId)?.Write(data);
    }

    public void Resize(int columns, int rows) => terminals.Get(Context.ConnectionId)?.Resize(Clamp(columns, 20, 500), Clamp(rows, 5, 200));

    public override Task OnDisconnectedAsync(Exception? exception)
    {
        terminals.Close(Context.ConnectionId);
        return base.OnDisconnectedAsync(exception);
    }
}
