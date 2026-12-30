namespace VeyraLabs.Api.Exercises;

/// <summary>
/// What an exercise cannot do without, beyond the app itself. Content says it in its "needs" field, and every list shows
/// it with the same label (web/src/components/Needs.tsx). Use it only for what cannot be simulated or graded well.
/// </summary>
public static class Needs
{
    /// <summary>A real virtual machine: the built-in simulation cannot hold it.</summary>
    public const string Vm = "vm";
    /// <summary>A loaded AI model.</summary>
    public const string Ai = "ai";

    public static bool Known(string? needs) => needs is null or Vm or Ai;

    /// <summary>What the content says, or a virtual machine when its system has no simulation and it brings none.</summary>
    public static string? Of(ExerciseDefinition definition) => definition.Needs
        ?? (definition.Simulated || OperatingSystems.Find(definition.Os)?.Simulated == true ? null : Vm);
}
