using VeyraLabs.Api;
using Veyra.Labs.Simulated;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

// These run real PowerShell, on the task's own files in temporary folders. Without PowerShell they are skipped.
public sealed class PowerShellTaskTests
{
    private static readonly ExerciseLibrary Library = new();

    public static TheoryData<string> Tasks => [.. Library.Projects.Where(d => d.Script?.Language == ScriptTask.PowerShell).Select(d => d.Id)];

    [Theory]
    [MemberData(nameof(Tasks))]
    public async Task Each_task_fails_with_no_script_and_passes_with_its_solution(string id)
    {
        if (ScriptProgram.PowerShell.Find() is null) return;
        var exercise = ExerciseLibrary.Instantiate(Library.Find(id)!, 1);

        Assert.All(await Grade(exercise, exercise.Script!.Starter), c => Assert.False(c.Passed, c.Id));
        Assert.All(await Grade(exercise, exercise.Script.Solution), c => Assert.True(c.Passed, $"{c.Id}: {c.Detail}"));
    }

    [Theory]
    // No -Force, so hidden files are missed.
    [InlineData("script-big-files", "param($Path, [int]$MinKB)\nGet-ChildItem -LiteralPath $Path -File -Recurse | ? Length -ge ($MinKB*1KB) | Sort-Object @{e='Length';desc=$true}, Name | % { \"$($_.Length) $($_.Name)\" }\n", "hidden")]
    // Every row is counted.
    [InlineData("script-noisy-accounts", "param($Csv, [int]$Limit)\nImport-Csv $Csv | group { $_.User.ToLower() } | ? Count -ge $Limit | Sort-Object @{e='Count';desc=$true}, Name | % { \"$($_.Name) $($_.Count)\" }\n", "success")]
    // Nothing checks for an empty staff list.
    [InlineData("script-leaver-accounts", "param($Staff, $Accounts, $Out)\n$c=@{}; Import-Csv $Staff | % { $c[$_.Email.Trim()]=1 }\nImport-Csv $Accounts | ? { $_.Enabled -eq 'True' -and $_.Username -notlike 'svc-*' -and -not $c.ContainsKey($_.Email.Trim()) } | select Username,Email | Export-Csv $Out -NoTypeInformation\n", "empty")]
    // -Force overwrites what is already archived.
    [InlineData("script-old-logs", "param($Path, $Archive, [int]$Days, [datetime]$Now=(Get-Date))\nNew-Item -ItemType Directory $Archive -Force | Out-Null\nGet-ChildItem $Path -File -Filter *.log | ? LastWriteTime -lt $Now.AddDays(-$Days) | % { Move-Item -LiteralPath $_.FullName $Archive -Force }\n", "clash")]
    // The percents are compared as text.
    [InlineData("script-full-disks", "param($Servers, $Usage, $Percent)\n$o=@{}; Import-Csv $Servers | % { $o[$_.Name]=$_.Owner }\nImport-Csv $Usage | % { $p = \"$([math]::Floor(100*[double]$_.UsedGB/[double]$_.SizeGB))\"; if ($p -ge \"$Percent\") { [pscustomobject]@{n=$_.Server.ToLower();p=$p;o=$(if($o[$_.Server]){$o[$_.Server]}else{'unknown'})} } } | Sort-Object @{e='p';desc=$true}, n | % { \"$($_.n) $($_.p) $($_.o)\" }\n", "order")]
    // [int] rounds to the nearest, so 89.99 counts as 90.
    [InlineData("script-full-disks", "param($Servers, $Usage, [int]$Percent)\n$o=@{}; Import-Csv $Servers | % { $o[$_.Name]=$_.Owner }\nImport-Csv $Usage | % { $p = [int](100*[double]$_.UsedGB/[double]$_.SizeGB); if ($p -ge $Percent) { [pscustomobject]@{n=$_.Server.ToLower();p=$p;o=$(if($o[$_.Server]){$o[$_.Server]}else{'unknown'})} } } | Sort-Object @{e='p';desc=$true}, n | % { \"$($_.n) $($_.p) $($_.o)\" }\n", "round")]
    public async Task A_careless_script_is_caught(string id, string script, string failing)
    {
        if (ScriptProgram.PowerShell.Find() is null) return;

        var graded = await Grade(ExerciseLibrary.Instantiate(Library.Find(id)!, 1), script);

        Assert.Contains(graded, c => c.Id == failing && !c.Passed);
    }

    // What the review shows as other ways has to work as well as the first one.
    [Theory]
    [MemberData(nameof(Tasks))]
    public async Task Every_other_way_shown_afterwards_passes(string id)
    {
        var exercise = ExerciseLibrary.Instantiate(Library.Find(id)!, 1);
        Assert.NotEmpty(exercise.Approaches);
        if (ScriptProgram.PowerShell.Find() is null) return;

        foreach (var approach in exercise.Approaches)
            Assert.All(await Grade(exercise, string.Join('\n', approach.Solution!) + "\n"), c => Assert.True(c.Passed, $"{approach.How} {c.Id}: {c.Detail}"));
    }

    [Fact]
    public async Task Another_way_of_spacing_the_output_is_as_good()
    {
        if (ScriptProgram.PowerShell.Find() is null) return;

        var graded = await Grade(ExerciseLibrary.Instantiate(Library.Find("script-noisy-accounts")!, 1),
            "param($Csv, [int]$Limit)\nImport-Csv $Csv | ? Result -eq 'Failure' | group { $_.User.ToLower() } | ? Count -ge $Limit | Sort-Object @{e='Count';desc=$true}, Name | % { \"  $($_.Name)`t  $($_.Count)\" }\n");

        Assert.All(graded, c => Assert.True(c.Passed, $"{c.Id}: {c.Detail}"));
    }

    [Fact]
    public async Task A_typed_command_runs_the_script_and_nothing_else()
    {
        var task = ExerciseLibrary.Instantiate(Library.Find("script-big-files")!, 1).Script!;
        await Assert.ThrowsAsync<LabException>(() => OwnComputerGrading.TryAsync("", task, "Remove-Item x"));
        if (ScriptProgram.PowerShell.Find() is null) return;

        var (output, error, code, _) = await OwnComputerGrading.TryAsync("param($Say)\n\"$Say|$env:USERNAME$env:USER\"\n", task, "./Get-BigFiles.ps1 -Say 'a; b'");

        Assert.Equal(("a; b|\n", "", 0), (output, error, code));
    }

    private static Task<CheckOutcome[]> Grade(ExerciseDefinition exercise, string script)
    {
        var machine = new SimulatedLab().Machine;
        machine.Put(exercise.Script!.File, script, SimMachine.Learner, SimMachine.Learner, "755");
        return OwnComputerGrading.RunAsync(machine, exercise.Script, exercise.Checks);
    }
}
