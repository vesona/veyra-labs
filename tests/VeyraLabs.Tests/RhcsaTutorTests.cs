using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.Extensions.DependencyInjection;
using VeyraLabs.Api.Ai;
using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Tests;

public sealed class RhcsaTutorTests(AppFactory factory) : IClassFixture<AppFactory>
{
    private static readonly ExerciseDefinition Task = ExerciseLibrary.Instantiate(new ExerciseLibrary().Find("rhcsa-storage-lvm")!, 0);
    private static readonly string Group = Task.Variables["group"].First(Task.Ticket.Contains);

    [Fact]
    public void The_solution_does_not_pass_at_an_early_step()
    {
        foreach (var line in new[] { $"Run `sudo vgcreate -s 16M {Group} /dev/vdb` first.", $"vgcreate -s 16M {Group} /dev/vdb" })
        {
            Assert.True(RhcsaTutor.GivesAway(line, Task, 1), line);
            Assert.True(RhcsaTutor.GivesAway(line, Task, 2), line);
            Assert.False(RhcsaTutor.GivesAway(line, Task, 3), line);
        }
        foreach (var line in Task.Solution.Take(3)) Assert.True(RhcsaTutor.GivesAway(line, Task, 2), line);
    }

    [Fact]
    public void A_nudge_and_a_named_command_pass_where_they_should()
    {
        const string nudge = "Extent size is chosen when the group is made. Read man vgcreate, or vgcreate --help.";
        Assert.False(RhcsaTutor.GivesAway(nudge, Task, 1));
        const string named = "Use vgcreate -s SIZE NAME DEVICE, then lvcreate -l NUMBER. Check with mount -a and findmnt --verify.";
        Assert.False(RhcsaTutor.GivesAway(named, Task, 2));
        Assert.True(RhcsaTutor.GivesAway(named, Task, 1));
    }

    [Fact]
    public void Secrets_are_never_among_the_files_sent()
    {
        var steps = new[] { new VeyraLabs.Api.Services.JobStep(DateTimeOffset.UtcNow, "edit",
            ["Changed /etc/fstab", "Changed /etc/shadow", "New file /etc/ssh/ssh_host_ed25519_key"], [], []) };
        var sent = RhcsaTutor.ChangedFiles(steps, path => "content of " + path);
        Assert.Contains("content of /etc/fstab", sent);
        Assert.DoesNotContain("shadow", sent);
        Assert.DoesNotContain("ssh_host", sent);
    }

    [Fact]
    public void An_answer_that_needs_it_comes_with_a_note_between_the_commands_and_the_proof()
    {
        var task = ExerciseLibrary.Instantiate(new ExerciseLibrary().Find("rhcsa-users-switch")!, 0);
        var parts = VeyraLabs.Api.Services.AttemptService.VerifiedAnswer(task).Split("\n\n");
        Assert.Equal(3, parts.Length);
        Assert.Equal(string.Join('\n', task.Solution), parts[0]);
        Assert.Contains($"`su - {task.Variables["user"][0]}`", parts[1]);
        Assert.StartsWith("Prove it", parts[2]);
        Assert.Equal(2, VeyraLabs.Api.Services.AttemptService.VerifiedAnswer(Task).Split("\n\n").Length);
    }

    [Fact]
    public async System.Threading.Tasks.Task Help_opens_in_steps_and_a_missed_task_is_retried_without_it()
    {
        var client = factory.CreateClient();
        async System.Threading.Tasks.Task<JsonElement> Send(HttpMethod method, string path, object? body = null)
        {
            var response = await client.SendAsync(new HttpRequestMessage(method, path) { Content = body is null ? null : JsonContent.Create(body) });
            var text = await response.Content.ReadAsStringAsync();
            Assert.True(response.IsSuccessStatusCode, text);
            return JsonDocument.Parse(text).RootElement;
        }
        async System.Threading.Tasks.Task<string> Start() => (await Send(HttpMethod.Post, "/api/attempts", new { exerciseId = "rhcsa-storage-lvm", seed = 0 })).GetProperty("id").GetString()!;
        async System.Threading.Tasks.Task<string> Badge(string id) => (await Send(HttpMethod.Get, $"/api/attempts/{id}/ai-mode")).GetProperty("badge").GetString()!;
        System.Threading.Tasks.Task<HttpResponseMessage> Ask(string? id) => client.PostAsJsonAsync("/api/helper/chat", new { mode = "ask", question = "Help?", attemptId = id });

        var first = await Start();
        Assert.Equal("AI: Locked (try first)", await Badge(first));
        Assert.Equal(HttpStatusCode.Conflict, (await Ask(first)).StatusCode);

        await Type(first, "lsblk", "sudo vgs");
        Assert.Equal("AI: Hints (Tier 1 of 3)", await Badge(first));
        var hinted = await Send(HttpMethod.Post, $"/api/attempts/{first}/hints", new { });
        Assert.Equal("AI: Hints (Tier 2 of 3)", await Badge(first));
        while (hinted.GetProperty("hints").GetArrayLength() < hinted.GetProperty("hintCount").GetInt32())
            hinted = await Send(HttpMethod.Post, $"/api/attempts/{first}/hints", new { });
        Assert.Equal("AI: Hints (Tier 3 of 3)", await Badge(first));
        // "Show answer" is the tested commands themselves, not the written sentence.
        var answer = hinted.GetProperty("hints").EnumerateArray().Last().GetProperty("text").GetString()!;
        Assert.Contains(Task.Solution[0], answer);

        await Send(HttpMethod.Post, $"/api/attempts/{first}/submit", new { text = "" });
        Assert.Equal("AI: Debrief", await Badge(first));

        var attempts = factory.Services.GetRequiredService<VeyraLabs.Api.Services.AttemptService>();
        Assert.Equal(["rhcsa-storage-lvm"], attempts.Track(DateTimeOffset.Now).Retries);

        var again = await Start();
        Assert.Equal("AI: Locked (Blind Retry)", await Badge(again));
        Assert.Equal("AI: Locked (Blind Retry)", await Badge(first));
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync($"/api/attempts/{again}/hints", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync($"/api/attempts/{again}/walk", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Ask(again)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await Ask(null)).StatusCode);
    }

    private async System.Threading.Tasks.Task Type(string attemptId, params string[] lines)
    {
        await using var connection = new HubConnectionBuilder()
            .WithUrl("http://localhost/hubs/terminal", o =>
            {
                o.HttpMessageHandlerFactory = _ => factory.Server.CreateHandler();
                o.Transports = Microsoft.AspNetCore.Http.Connections.HttpTransportType.LongPolling;
            })
            .Build();
        var output = new System.Text.StringBuilder();
        var arrived = new SemaphoreSlim(0);
        connection.On<string>("output", text => { lock (output) output.Append(text); arrived.Release(); });
        await connection.StartAsync();
        await connection.InvokeAsync("Open", attemptId, 100, 30);
        foreach (var line in lines) await connection.InvokeAsync("Input", line + "\r");
    }
}
