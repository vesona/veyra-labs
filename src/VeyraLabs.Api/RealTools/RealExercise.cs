using System.Text.Json;
using System.Text.Json.Serialization;
using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Api.RealTools;

/// <summary>One virtual machine an exercise runs on. The disks grow as they fill, up to the sizes given.</summary>
public sealed record RealMachine(string Name, string Note, int Cpus, int MemoryMb, int[] DisksGb);

/// <summary>What is fetched from the internet before the machines can be made.</summary>
public sealed record RealDownload(string Name, int SizeMb, string From);

/// <summary>One step of doing the setup by hand.</summary>
public sealed record SetupStep(string Title, string Text, string? Link = null);

/// <summary>
/// Practice on real tools, for what cannot be simulated or graded well. It says what it needs, how to set that up by
/// hand, and which kit (<see cref="IRealKit"/>) sets it up for the learner and checks the result.
/// Written as a file in RealTools/Content: see docs/agents/real-exercise.md.
/// </summary>
/// <param name="Tools">The programs the computer must have, by their names in <see cref="PcCheck"/>.</param>
/// <param name="Software">The programs the machine to work on must have, by their names in RealTools/Software.</param>
/// <param name="SignIn">What the learner is told about the accounts of the machines.</param>
public sealed record RealExercise(string Id, string Title, string Summary, string Os, int Difficulty, string[] Skills,
    string Kit, string[] Tools, RealMachine[] Machines, RealDownload? Download, SetupStep[] Steps, string[]? Software = null,
    string? SignIn = null)
{
    [JsonIgnore] public int MemoryMb => Machines.Sum(m => m.MemoryMb);
    [JsonIgnore] public GuestSoftware[] Programs => [.. (Software ?? []).Select(GuestSoftware.Get)];
    /// <summary>What the disks can grow to together.</summary>
    [JsonIgnore] public int DiskGb => Machines.Sum(m => m.DisksGb.Sum());

    public static IReadOnlyList<RealExercise> All { get; } = Load();

    public static RealExercise Get(string id) => All.FirstOrDefault(e => e.Id == id) ?? throw new LabException("Unknown exercise.", 404);

    private static RealExercise[] Load()
    {
        var assembly = typeof(RealExercise).Assembly;
        return assembly.GetManifestResourceNames().Where(n => n.EndsWith(".real.json", StringComparison.Ordinal)).Order(StringComparer.Ordinal)
            .Select(name =>
            {
                using var stream = assembly.GetManifestResourceStream(name)!;
                var exercise = JsonSerializer.Deserialize(stream, RealToolsJson.Default.RealExercise)!;
                return Valid(exercise) ? exercise : throw new InvalidDataException($"{name} is not a usable exercise.");
            }).ToArray();
    }

    private static bool Valid(RealExercise e) =>
        e.Id.Length > 0 && e.Title.Length > 0 && e.Difficulty is >= 1 and <= 4 && e.Steps.Length > 0 && e.Tools.All(PcCheck.Knows)
        && (e.Software ?? []).All(s => GuestSoftware.All.Any(p => p.Id == s))
        && e.Machines.Length > 0 && e.Machines.All(m => m.Cpus > 0 && m.MemoryMb > 0 && m.DisksGb.Length > 0);
}
