using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Labs.Vmware;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

/// <summary>Asking somebody on a ticket to try again: what they say follows the server, not what was typed.</summary>
public sealed class TryItTests : IDisposable
{
    private readonly string _directory = Directory.CreateTempSubdirectory("veyralabs-try-").FullName;
    private readonly Store _store;
    private readonly AttemptService _attempts;
    private readonly People _people;

    public TryItTests()
    {
        _store = new Store(Path.Combine(_directory, "try.sqlite"));
        _attempts = new AttemptService(_store, new ExerciseLibrary(), new VmwareLabs(null!, null!, _store, _ => false));
        // A pressed button names its question, so no model is ever asked.
        _people = new People(_attempts, _store, null!);
    }

    public void Dispose() => Directory.Delete(_directory, true);

    private async Task<string> Try(string id) => (await _people.AskAsync(id, new AskPerson("user", "try"), CancellationToken.None))[0].Asked[^1].Answer;

    private async Task Type(string id, string command)
    {
        using var terminal = await _attempts.Terminal(id).OpenTerminalAsync(120, 30, _ => { }, () => { }, CancellationToken.None);
        terminal.Write(command + "\r");
    }

    [Fact]
    public async Task What_they_say_follows_each_thing_put_right()
    {
        var id = (await _attempts.StartAsync("support-says-hacked", null, 1, false)).Id;
        Assert.Contains("account has expired", await Try(id));
        await Type(id, "sudo chage -E -1 labuser");
        Assert.Contains("Permission denied", await Try(id));
        await Type(id, "sudo usermod -aG labops labuser");
        Assert.Contains("team files open", await Try(id));
        // It stays on offer, and "it works" counts as heard when the note is read.
        Assert.Contains(_people.List(id)[0].Questions, q => q.Id == "try" && q.Again);
        var note = (await _attempts.SubmitAsync(id, "The account had expired and was out of the team group. Fixed both.")).Debrief!.Note!;
        Assert.DoesNotContain(note.Missed, q => q.Id == "try");
    }

    [Fact]
    public async Task A_shop_with_room_for_one_more_order_is_not_working_yet()
    {
        var id = (await _attempts.StartAsync("support-broke-the-shop", null, 1, false)).Id;
        Assert.Contains("Same gray words", await Try(id));
        await Type(id, "sudo rm /var/lib/shop/sessions/sess_1");
        Assert.Contains("Then the next one stopped", await Try(id));
        await Type(id, "sudo find /var/lib/shop/sessions -name 'sess_*' -delete");
        Assert.Contains("so did the next one", await Try(id));
    }
}
