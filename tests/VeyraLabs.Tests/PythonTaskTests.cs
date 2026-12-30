using System.Diagnostics;
using VeyraLabs.Api;
using Veyra.Labs.Simulated;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

// These run real Python, on the task's own files in temporary folders. Without Python they are skipped.
public sealed class PythonTaskTests
{
    private static readonly ExerciseLibrary Library = new();

    public static TheoryData<string> Tasks => [.. Library.Projects.Where(d => d.Script?.Language == ScriptTask.Python).Select(d => d.Id)];

    [Theory]
    [MemberData(nameof(Tasks))]
    public async Task Each_task_starts_unmet_and_passes_with_its_solution(string id)
    {
        if (ScriptProgram.Python.Find() is null) return;
        var exercise = Library.Find(id)!;

        // A task on somebody else's code starts with what works, and those cases are there to keep it working.
        string[] keeps = ["once", "done"];
        Assert.All((await Grade(exercise, exercise.Script!.Starter)).Where(c => id != "script-py-nightly" || !keeps.Contains(c.Id)), c => Assert.False(c.Passed, c.Id));
        Assert.All(await Grade(exercise, exercise.Script.Solution), c => Assert.True(c.Passed, $"{c.Id}: {c.Detail}"));
    }

    // What the review shows as other ways has to work as well as the first one.
    [Theory]
    [MemberData(nameof(Tasks))]
    public async Task Every_other_way_shown_afterwards_passes(string id)
    {
        var exercise = Library.Find(id)!;
        Assert.NotEmpty(exercise.Approaches);
        if (ScriptProgram.Python.Find() is null) return;

        foreach (var approach in exercise.Approaches)
            Assert.All(await Grade(exercise, string.Join('\n', approach.Solution!) + "\n"), c => Assert.True(c.Passed, $"{approach.How} {c.Id}: {c.Detail}"));
    }

    // The solution with one thing done wrong, as it is easily done, and the case that must notice.
    [Theory]
    // The written times are compared, not the moments.
    [InlineData("script-py-slow-service", "if name in goals and start <= at < end:", "if name in goals and start.isoformat()[:19] <= row[\"time\"][:19] < end.isoformat()[:19]:", "zones")]
    // The wrong end belongs to the period.
    [InlineData("script-py-slow-service", "start <= at < end", "start < at <= end", "window")]
    // A silent service is not thought of.
    [InlineData("script-py-slow-service", "if not taken:", "if not taken and False:", "silent")]
    // Only lines that are no JSON are skipped.
    [InlineData("script-py-slow-service", "except (ValueError, KeyError, TypeError)", "except ValueError", "broken")]
    // The slowest request is taken.
    [InlineData("script-py-slow-service", "math.ceil(len(taken) * 95 / 100) - 1", "-1", "rank")]
    // A caller's mistake counts as an error.
    [InlineData("script-py-slow-service", "status >= 500", "status >= 400", "good")]
    // It always ends with 0.
    [InlineData("script-py-slow-service", "return 0 if all_good else 1", "return 0", "verdicts")]
    // Only the first page is read.
    [InlineData("script-py-device-list", "path = page[\"next\"]", "path = None", "all")]
    // The token is printed.
    [InlineData("script-py-device-list", "\"\"\"One page, tried again when it is worth it.\"\"\"", "print(os.environ[\"API_TOKEN\"])", "all")]
    // It asks again before the time.
    [InlineData("script-py-device-list", "float(error.headers.get(\"Retry-After\") or 0.2 * attempt)", "0.2 * attempt", "limit")]
    // Nothing is tried again.
    [InlineData("script-py-device-list", "TRIES = 4", "TRIES = 1", "hiccup")]
    // It waits far too long for an answer.
    [InlineData("script-py-device-list", "timeout=TIMEOUT", "timeout=60", "silent")]
    // It never gives up.
    [InlineData("script-py-device-list", "TRIES = 4", "TRIES = 20", "down")]
    // A refusal is tried again.
    [InlineData("script-py-device-list", "if error.code != 429 and error.code < 500:", "if False:", "refused")]
    // The old file is emptied first.
    [InlineData("script-py-device-list", "    devices = {}", "    devices = {}\n    open(\"devices.csv\", \"w\").close()", "down")]
    // A device is listed twice.
    [InlineData("script-py-device-list", "devices[device[\"serial\"]] = device", "devices[len(devices)] = device", "twice")]
    // It changes things without being told to.
    [InlineData("script-py-accounts", "if \"--apply\" in sys.argv:", "if True:", "plan")]
    // A lost answer makes a second account.
    [InlineData("script-py-accounts", "if email not in accounts():", "if True:", "lost")]
    // An account it must not touch is switched off.
    [InlineData("script-py-accounts", "elif not account[\"managed\"]:", "elif False:", "apply")]
    // Capitals make somebody new.
    [InlineData("script-py-accounts", "account[\"email\"].lower()", "account[\"email\"]", "capitals")]
    // Only an empty list is suspicious.
    [InlineData("script-py-accounts", "if leaving * 4 > active:", "if leaving == active:", "quarter")]
    // Accounts that do not count are counted.
    [InlineData("script-py-accounts", "sum(1 for a in present.values() if a[\"managed\"] and a[\"active\"])", "len(present) + 1", "quarter")]
    // An account that is off is not noticed.
    [InlineData("script-py-accounts", "FIELDS = (\"name\", \"department\", \"active\")", "FIELDS = (\"name\", \"department\")", "back")]
    // A failed change is left undone.
    [InlineData("script-py-accounts", "tries=4", "tries=1", "failed")]
    // What the ledger already has is not recognized.
    [InlineData("script-py-nightly", "(row[\"shop\"], row[\"order\"]) for row", "(\"\", row[\"order\"]) for row", "once")]
    // Orders are still told apart by number alone.
    [InlineData("script-py-nightly", "key = (row[\"shop\"], row[\"order\"])", "key = row[\"order\"]", "sample")]
    // The rows after a bad one are still lost.
    [InlineData("script-py-nightly", "rejected.append([os.path.basename(path), table.line_num])\n                continue", "rejected.append([os.path.basename(path), table.line_num])\n                break", "bad")]
    // A file from Excel is still not read.
    [InlineData("script-py-nightly", "utf-8-sig", "utf-8", "mark")]
    // The line number is wrong.
    [InlineData("script-py-nightly", "rejected.append([os.path.basename(path), table.line_num])", "rejected.append([os.path.basename(path), len(orders) + 1])", "rejects")]
    // The file is put away unread.
    [InlineData("script-py-nightly", "            trouble = True\n            continue", "            trouble = True\n            put_away(path)\n            continue", "columns")]
    // The job still says that all is well.
    [InlineData("script-py-nightly", "return 1 if trouble else 0", "return 0", "bad")]
    // The test expects something wrong.
    [InlineData("script-py-test", "date(2026, 3, 11), date(2026, 3, 12), date(2026, 3, 13)])", "date(2026, 3, 11), date(2026, 3, 12)])", "faulty-1")]
    // One rule is not tested.
    [InlineData("script-py-test", "test_no_backups", "no_backups", "faulty-5")]
    // One rule is not tested.
    [InlineData("script-py-test", "test_the_newest", "the_newest", "faulty-4")]
    // The health check always says ok.
    [InlineData("script-py-service", "except (OSError, ValueError):\n                self.answer(503", "except (OSError, ValueError):\n                self.answer(200", "unhealthy")]
    // JSON of another shape still ends in an error.
    [InlineData("script-py-service", "if not isinstance(run, dict) or run.get(\"result\")", "if run is None or run[\"result\"]", "body")]
    // The path can still lead out of the folder.
    [InlineData("script-py-service", "if parts[1] not in os.listdir(LOGS) or not os.path.isfile(path)", "if parts[1].startswith(\"/\") or not os.path.isfile(path)", "logs")]
    // One silent caller stops everybody.
    [InlineData("script-py-service", "    ThreadingHTTPServer((", "    from http.server import HTTPServer\n    HTTPServer((", "silent")]
    // Reports that arrive together are lost.
    [InlineData("script-py-service", "        with CHANGING:\n            jobs = load()", "        if True:\n            jobs = load()", "together")]
    // An old answer has changed.
    [InlineData("script-py-service", "{\"jobs\": names}", "{\"names\": names}", "health")]
    public async Task A_half_right_script_is_caught(string id, string right, string wrong, string failing)
    {
        if (ScriptProgram.Python.Find() is null) return;
        var exercise = Library.Find(id)!;
        Assert.Contains(right, exercise.Script!.Solution);
        var only = exercise.Checks.Where(c => c.Id == failing).ToArray();

        Assert.False(Assert.Single(await Grade(exercise with { Checks = only }, exercise.Script.Solution.Replace(right, wrong))).Passed);
    }

    private static Task<CheckOutcome[]> Grade(ExerciseDefinition exercise, string script)
    {
        var machine = new SimulatedLab().Machine;
        machine.Put(exercise.Script!.File, script, SimMachine.Learner, SimMachine.Learner, "755");
        return OwnComputerGrading.RunAsync(machine, exercise.Script, exercise.Checks);
    }
}
