using Veyra.Labs.Simulated;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

public sealed class ScriptTaskTests
{
    private static readonly ExerciseLibrary Library = new();

    public static TheoryData<string> Tasks => [.. Library.Projects.Where(d => d.Script is { } script && !script.OnThisComputer()).Select(d => d.Id)];

    [Theory]
    [MemberData(nameof(Tasks))]
    public void Each_task_fails_with_the_first_lines_and_passes_with_its_solution(string id)
    {
        var exercise = ExerciseLibrary.Instantiate(Library.Find(id)!, 1);
        var task = exercise.Script!;

        Assert.All(Grade(exercise, task.Starter), c => Assert.False(c.Passed, c.Id));
        Assert.All(Grade(exercise, task.Solution), c => Assert.True(c.Passed, $"{c.Id}: {c.Detail}"));
    }

    [Theory]
    // Another way of writing it is as good.
    [InlineData("script-service-check", "name=$1\n: \"${name:?}\" 2>/dev/null\n[ \"$(systemctl is-active \"$name\")\" = active ] && { echo \"$name is running\"; exit 0; }\necho \"$name is stopped\"\nexit 1\n", "noname")]
    // "inactive" contains "active".
    [InlineData("script-service-check", "[ -z \"$1\" ] && exit 2\nif systemctl status \"$1\" | grep -q active; then echo \"$1 is running\"; else echo \"$1 is stopped\"; exit 1; fi\n", "down")]
    // Dropping -a takes an account's other groups away.
    [InlineData("script-new-starters", "while IFS=, read -r u g x; do [ \"$u\" = username ] && continue; getent group \"$g\" >/dev/null || groupadd \"$g\"; id \"$u\" >/dev/null 2>&1 || useradd -m \"$u\"; usermod -G \"$g\" \"$u\"; done < \"$1\"\n", "keeps")]
    // Sorting by time instead of by the date in the name.
    [InlineData("script-keep-backups", "[ -d \"$1\" ] || exit 1\nrm -rf \"$2/backup-$3\"\ncp -r \"$1\" \"$2/backup-$3\"\nls -td \"$2\"/backup-2* | tail -n +4 | while read -r old; do rm -rf \"$old\"; done\n", "three")]
    // Splitting the list at every space.
    [InlineData("script-team-folders", "for n in $(grep -v '^#' \"$1\"); do [ -d \"$2/$n\" ] || { mkdir -p \"$2/$n\"; echo \"Team: $n\" > \"$2/$n/README.txt\"; echo \"created $n\"; }; done\n", "made")]
    // uniq without sorting first.
    [InlineData("script-top-addresses", "grep 'Failed password' \"$1\" | sed 's/.* from //; s/ .*//' | uniq -c | sort -k1,1nr -k2,2 | head -n 3\n", "apart")]
    public void Grading_looks_at_what_the_script_does(string id, string script, string failing)
    {
        var graded = Grade(ExerciseLibrary.Instantiate(Library.Find(id)!, 1), script);

        Assert.Contains(graded, c => c.Id == failing && !c.Passed);
    }

    private static CheckOutcome[] Grade(ExerciseDefinition exercise, string script)
    {
        var machine = ScriptGrading.Prepare(new SimulatedLab().Machine, exercise.Script!);
        machine.Put(exercise.Script!.File, script, SimMachine.Learner, SimMachine.Learner, "755");
        return ScriptGrading.Run(machine, exercise.Script!, exercise.Checks);
    }
}
