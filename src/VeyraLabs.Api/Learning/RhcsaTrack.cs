using System.Text.Json;
using System.Text.Json.Serialization;

namespace VeyraLabs.Api.Learning
{
    /// <summary>One day of the RHCSA study plan: what to read, what to do, and perhaps a mock exam.</summary>
    public sealed record PlanDay(string Title, string[]? Lessons = null, string[]? Tasks = null, string? Exam = null, string? Note = null);

    public sealed record RhcsaPlan(PlanDay[] Days);

    /// <summary>The plan, and the tasks whose next go is a blind retry. Progress comes from the lessons and exercises.</summary>
    public sealed record RhcsaTrack(PlanDay[] Days, string[] Retries);

    [JsonSerializable(typeof(RhcsaPlan))]
    [JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase, UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow)]
    internal sealed partial class PlanJson : JsonSerializerContext;

    public static class RhcsaStudy
    {
        /// <summary>The days in Content/rhcsa.plan.json, in study order. Empty while there is no plan.</summary>
        public static readonly PlanDay[] Plan = Load();

        private static PlanDay[] Load()
        {
            var assembly = typeof(RhcsaStudy).Assembly;
            var name = assembly.GetManifestResourceNames().FirstOrDefault(n => n.EndsWith("rhcsa.plan.json", StringComparison.Ordinal));
            if (name is null) return [];
            using var stream = assembly.GetManifestResourceStream(name)!;
            return JsonSerializer.Deserialize(stream, PlanJson.Default.RhcsaPlan)!.Days;
        }

        public static void MapRhcsaStudy(this IEndpointRouteBuilder api) =>
            api.MapGet("/rhcsa", (Services.AttemptService attempts) => new RhcsaTrack(Plan, attempts.RetriesDue()));
    }
}

namespace VeyraLabs.Api.Services
{
    public sealed partial class AttemptService
    {
        /// <summary>The tasks whose next go is a blind retry, by the same rule that locks the AI.</summary>
        public string[] RetriesDue() => store.Attempts().Select(a => a.ExerciseId).Distinct().Where(NextGoIsBlind).ToArray();
    }
}
