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
    // Adding the line again instead of changing it, and matching inside a longer name.
    [InlineData("script-set-option", "echo \"$2=$3\" >> \"$1\"\necho \"added $2\"\n", "change")]
    [InlineData("script-set-option", "sed -i \"s|$2=.*|$2=$3|\" \"$1\"\necho \"changed $2\"\n", "change")]
    // Starting a new one every time fails as soon as the name is taken.
    [InlineData("script-serve-folder", "docker run -d --name \"$1\" -p \"$3:80\" -v \"$PWD/$2:/usr/share/nginx/html\" nginx > /dev/null && echo started\n", "rerun")]
    // "commit -a" leaves new files out.
    [InlineData("script-record-changes", "cd \"$1\" || exit 1\n[ -d .git ] || { git init -b main; git add -A; }\ngit commit -am \"$2\" > /dev/null && echo recorded\n", "change")]
    [InlineData("script-top-addresses", "grep 'Failed password' \"$1\" | sed 's/.* from //; s/ .*//' | uniq -c | sort -k1,1nr -k2,2 | head -n 3\n", "apart")]
    // The list is split at spaces.
    [InlineData("script-safe-cleanup", "[ -d \"$1\" ] || exit 2\nfor f in $(find \"$1\" -type f \\( -name '*.tmp' -o -name '*.bak' \\)); do echo \"$f\"; [ \"$2\" = --dry-run ] || rm -f $f; done\n", "spaces")]
    // rm -rf takes folders with matching names too.
    [InlineData("script-safe-cleanup", "[ -d \"$1\" ] || exit 2\nfind \"$1\" \\( -name '*.tmp' -o -name '*.bak' \\) -print -exec rm -rf {} +\n", "old")]
    // Moving straight in replaces reports with the same name.
    [InlineData("script-collect-reports", "mkdir -p \"$2\"\nfind \"$1\" -name \"*.csv\" -exec mv {} \"$2\" \\;\n", "clash")]
    // Any line that mentions ERROR is counted.
    [InlineData("script-error-summary", "[ -d \"$1\" ] || exit 2\nr=$(cat \"$1\"/*.log 2>/dev/null | grep ERROR | awk '{print $3}' | sort | uniq -c | sort -k1,1nr -k2,2 | awk '{print $2, $1}')\necho \"${r:-no errors}\"\n", "count")]
    // uniq without sorting first.
    [InlineData("script-error-summary", "r=$(cat \"$1\"/*.log 2>/dev/null | awk '$4==\"ERROR\"{print $3}' | uniq -c | sort -k1,1nr -k2,2 | awk '{print $2, $1}')\necho \"${r:-no errors}\"\n", "count")]
    public void Grading_looks_at_what_the_script_does(string id, string script, string failing)
    {
        var graded = Grade(ExerciseLibrary.Instantiate(Library.Find(id)!, 1), script);

        Assert.Contains(graded, c => c.Id == failing && !c.Passed);
    }

    [Theory]
    // Messages about what went wrong may go to the error output.
    [InlineData("script-new-starters", "n=0; bad=0; while IFS=, read -r u g x || [ -n \"$u\" ]; do n=$((n+1)); g=${g%$'\\r'}; [ $n = 1 ] && continue; if ! [[ $u =~ ^[a-z][a-z0-9_-]{0,31}$ && $g =~ ^[a-z][a-z0-9_-]{0,31}$ && -z $x ]]; then echo \"bad row: $n\" >&2; bad=1; continue; fi; getent group \"$g\" >/dev/null || groupadd \"$g\"; id \"$u\" >/dev/null 2>&1 || useradd -m \"$u\"; usermod -aG \"$g\" \"$u\"; done < \"$1\"; exit $bad\n")]
    [InlineData("script-team-folders", "while read -r n || [ -n \"$n\" ]; do case $n in ''|'#'*) continue;; */*|.*) echo \"skipped $n\" >&2; continue;; esac; [ -d \"$2/$n\" ] || { mkdir -p \"$2/$n\"; echo \"created $n\"; }; [ -e \"$2/$n/README.txt\" ] || echo \"Team: $n\" > \"$2/$n/README.txt\"; done < \"$1\"\n")]
    // Common ways of writing it that the simulated server once could not run.
    [InlineData("script-service-check", "[ $# -eq 0 ] && exit 2\nif [ \"$(systemctl show -p ActiveState --value \"$1\")\" = active ]; then echo \"$1 is running\"; else echo \"$1 is stopped\"; exit 1; fi\n")]
    [InlineData("script-service-check", "[[ $# -ge 1 ]] || exit 2\nsystemctl is-active --quiet -- \"$1\" && { echo \"$1 is running\"; exit 0; }\necho \"$1 is stopped\"; exit 1\n")]
    [InlineData("script-team-folders", "while read -r n; do case $n in */*|.*) echo \"skipped $n\"; continue;; esac; [ -d \"$2/$n\" ] || { mkdir -p \"$2/$n\"; echo \"created $n\"; }; [ -e \"$2/$n/README.txt\" ] || echo \"Team: $n\" > \"$2/$n/README.txt\"; done < <(sed 's/^[[:space:]]*//; s/[[:space:]]*$//' \"$1\" | awk '{ sub(/\\r$/, \"\") } $0 != \"\" && !/^#/')\n")]
    [InlineData("script-top-addresses", "grep 'Failed password' \"$1\" | rev | cut -d' ' -f4 | rev | sort -s | uniq -c | sort -k1,1nr -k2,2 | head -n 3\n")]
    // A tab between the two columns.
    [InlineData("script-top-addresses", "awk '/Failed password/ { for (i = 1; i < NF; i++) if ($i == \"from\") a = $(i + 1); n[a]++ } END { for (a in n) print n[a] \"\\t\" a }' \"$1\" | sort -k1,1nr -k2,2 | head -n 3\n")]
    // A glob instead of find.
    [InlineData("script-safe-cleanup", "dir=$1\n[[ -n $dir && -d $dir ]] || exit 2\ncd -- \"$dir\" || exit 2\nshopt -s globstar nullglob dotglob\nfor f in **/*.tmp **/*.bak; do\n  [[ -f $f ]] || continue\n  printf \"%s\\n\" \"$f\"\n  [[ $2 == --dry-run ]] || rm -f -- \"$f\"\ndone\nexit 0\n")]
    // A glob, and a counter for names that are taken.
    [InlineData("script-collect-reports", "[ -d \"$1\" ] || exit 1\nmkdir -p \"$2\"\nshopt -s globstar nullglob\nfor f in \"$1\"/**/*.csv; do\n  b=${f##*/}; t=\"$2/$b\"; i=0\n  while [[ -e $t ]]; do ((i++)); t=\"$2/${b%.csv}-$i.csv\"; done\n  mv \"$f\" \"$t\"\ndone\n")]
    // awk counts, sort orders.
    [InlineData("script-error-summary", "cd -- \"$1\" 2>/dev/null || exit 2\nawk '$4 == \"ERROR\" { n[$3]++ } END { for (s in n) print s, n[s] }' *.log /dev/null 2>/dev/null | sort -k2,2nr -k1,1 > /tmp/r.$$\nif [ -s /tmp/r.$$ ]; then cat /tmp/r.$$; else echo \"no errors\"; fi\nrm -f /tmp/r.$$\n")]
    public void Another_way_of_reporting_is_as_good(string id, string script)
    {
        var graded = Grade(ExerciseLibrary.Instantiate(Library.Find(id)!, 1), script);

        Assert.All(graded, c => Assert.True(c.Passed, $"{c.Id}: {c.Detail}"));
    }

    // What the review shows as other ways has to work as well as the first one.
    [Theory]
    [MemberData(nameof(Tasks))]
    public void Every_other_way_shown_afterwards_passes(string id)
    {
        var exercise = ExerciseLibrary.Instantiate(Library.Find(id)!, 1);

        Assert.NotEmpty(exercise.Approaches);
        foreach (var approach in exercise.Approaches)
            Assert.All(Grade(exercise, string.Join('\n', approach.Solution!) + "\n"), c => Assert.True(c.Passed, $"{approach.How} {c.Id}: {c.Detail}"));
    }

    private static CheckOutcome[] Grade(ExerciseDefinition exercise, string script)
    {
        var machine = ScriptGrading.Prepare(new SimulatedLab().Machine, exercise.Script!);
        machine.Put(exercise.Script!.File, script, SimMachine.Learner, SimMachine.Learner, "755");
        return ScriptGrading.Run(machine, exercise.Script!, exercise.Checks);
    }
}
