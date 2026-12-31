using System.Text.Json;
using System.Text.Json.Serialization;

namespace VeyraLabs.Api.Learning
{
    /// <summary>
    /// One day of the RHCSA study plan: what to read, what to do, and perhaps a mock exam. A shorter plan may skip the
    /// tasks also named in Extra, and may join a day marked Joins to the day before.
    /// </summary>
    public sealed record PlanDay(string Title, string[]? Lessons = null, string[]? Tasks = null, string? Exam = null, string? Note = null,
        string[]? Extra = null, bool Joins = false);

    /// <summary>Hours is the hours a day that one plan day is sized for. It is only compared with the learner's own.</summary>
    public sealed record RhcsaPlan(PlanDay[] Days, int Hours = 5);

    /// <summary>How a solved task stands: "help" with hints or the tutor, "alone", or "later": alone again on a later day.</summary>
    public sealed record TaskMark(string Id, string Mark);

    /// <summary>
    /// The plan fitted to the learner, the tasks whose next go is blind, the solved tasks due again, how each solved task
    /// stands and one task for each area the last mock exam found weak. Other progress comes from the lessons and exercises.
    /// </summary>
    public sealed record RhcsaTrack(PlanDay[] Days, string[] Retries, string[] Due, TaskMark[] Marks, string[] Weak, Pace Pace);

    [JsonSerializable(typeof(RhcsaPlan))]
    [JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase, UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow)]
    internal sealed partial class PlanJson : JsonSerializerContext;

    public static class RhcsaStudy
    {
        /// <summary>Content/rhcsa.plan.json, its days in study order. No days while there is no plan.</summary>
        public static readonly RhcsaPlan Plan = Load();

        private static RhcsaPlan Load()
        {
            var assembly = typeof(RhcsaStudy).Assembly;
            var name = assembly.GetManifestResourceNames().FirstOrDefault(n => n.EndsWith("rhcsa.plan.json", StringComparison.Ordinal));
            if (name is null) return new([]);
            using var stream = assembly.GetManifestResourceStream(name)!;
            return JsonSerializer.Deserialize(stream, PlanJson.Default.RhcsaPlan)!;
        }

        public static void MapRhcsaStudy(this IEndpointRouteBuilder api) =>
            api.MapGet("/rhcsa", (Services.AttemptService attempts) => attempts.Track(DateTimeOffset.Now));
    }
}

namespace VeyraLabs.Api.Services
{
    using VeyraLabs.Api.Data;
    using VeyraLabs.Api.Exercises;
    using VeyraLabs.Api.Learning;
    using VeyraLabs.Api.Questions;

    public sealed partial class AttemptService
    {
        /// <summary>The most solved tasks asked for again on one day, so that they never pile up. Each one done counts.</summary>
        private const int DueADay = 2;
        /// <summary>A review day has nothing new, so it asks for more of them, the ones due soonest first.</summary>
        private const int DueAReviewDay = 6;
        /// <summary>Review days when they are switched on and no number is saved, and the most there can be.</summary>
        private const int ReviewDaysUnset = 2, MostReviewDays = 14;
        private const int WeakADay = 3;

        public RhcsaTrack Track(DateTimeOffset now)
        {
            var attempts = store.Attempts().OrderBy(a => a.StartedAt).ToArray();
            var passed = store.LessonRuns().Where(r => r.Passed).Select(r => r.LessonId).ToHashSet();
            var solved = attempts.Where(a => a.Status == "completed" && a.Resolved).Select(a => a.ExerciseId).ToHashSet();
            var sat = attempts.Where(a => a.Status == "completed").Select(a => a.ExerciseId).ToHashSet();
            bool Done(PlanDay d) => (d.Lessons ?? []).All(passed.Contains) && (d.Tasks ?? []).All(solved.Contains) && (d.Exam is null || sat.Contains(d.Exam) || library.Find(d.Exam)?.ComingSoon == true);

            var (days, pace) = RhcsaSchedule.Fit(RhcsaStudy.Plan, Done, DateOnly.FromDateTime(now.LocalDateTime),
                Date("studyStart"), Date("examDate"), Number("studyHours", 0), (int)Number("studyDays", 7), ReviewDays());
            var reviewing = pace.ReviewDay > 0;

            var helped = new Helped(store.AttemptsWithEvent(Walkthroughs.Started), store.AttemptsWithTutor());
            var retries = attempts.GroupBy(a => a.ExerciseId).Where(goes => MissedLast(goes.Key, goes, helped)).Select(goes => goes.Key).ToArray();
            var marks = new List<TaskMark>();
            var due = new List<(string Id, DateTimeOffset Since)>();
            foreach (var goes in attempts.GroupBy(a => a.ExerciseId))
            {
                if (library.Find(goes.Key) is not { } exercise || !IsRhcsaTask(exercise)) continue;
                if (MarkOf(exercise, [.. goes], helped) is { } mark) marks.Add(new(goes.Key, mark));
                // On a review day a solved task need not be due yet, but one already done today is not asked for again.
                if (!retries.Contains(goes.Key) && !goes.Any(Open) && Remembered(exercise, goes, helped) is { Missed: false } memory
                    && (memory.Due <= now || reviewing && !goes.Any(a => DoneOn(a, now))))
                    due.Add((goes.Key, memory.Due));
            }
            var room = Math.Max(0, (reviewing ? DueAReviewDay : DueADay) - BroughtBack(attempts, now));
            return new(days, retries, [.. due.OrderBy(d => d.Since).Take(room).Select(d => d.Id)], [.. marks], Weak(attempts), pace);
        }

        private int ReviewDays() => Setting("studyReview") is { ValueKind: JsonValueKind.True }
            ? Math.Clamp((int)Number("studyReviewDays", ReviewDaysUnset), 1, MostReviewDays)
            : 0;

        private static bool DoneOn(AttemptRecord a, DateTimeOffset now) =>
            a.Status == "completed" && (a.EndedAt ?? a.StartedAt).LocalDateTime.Date == now.LocalDateTime.Date;

        private bool Alone(AttemptRecord a, ExerciseDefinition exercise, Helped helped) =>
            a.Hints == 0 && !AnswerShown(a, exercise, helped) && !helped.ByTutor.Contains(a.Id);

        private string? MarkOf(ExerciseDefinition exercise, AttemptRecord[] goes, Helped helped)
        {
            var solves = goes.Where(a => a.Status == "completed" && a.Resolved).ToArray();
            if (solves.Length == 0) return null;
            var first = solves[0].EndedAt ?? solves[0].StartedAt;
            var alone = solves.Where(a => Alone(a, exercise, helped)).ToArray();
            if (alone.Length == 0) return "help";
            // Another date is not enough: two goes either side of midnight are one sitting.
            return alone.Select(a => a.EndedAt ?? a.StartedAt)
                .Any(at => at.LocalDateTime.Date > first.LocalDateTime.Date && at - first >= NightApart) ? "later" : "alone";
        }

        private static readonly TimeSpan NightApart = TimeSpan.FromHours(8);

        // Tasks finished today that were already solved on an earlier day: the ones that have had their turn.
        private static int BroughtBack(AttemptRecord[] attempts, DateTimeOffset now)
        {
            var today = now.LocalDateTime.Date;
            DateTime Day(AttemptRecord a) => (a.EndedAt ?? a.StartedAt).LocalDateTime.Date;
            var before = attempts.Where(a => a.Status == "completed" && a.Resolved && Day(a) < today).Select(a => a.ExerciseId).ToHashSet();
            return attempts.Where(a => a.Status == "completed" && Day(a) == today && before.Contains(a.ExerciseId))
                .Select(a => a.ExerciseId).Distinct().Count();
        }

        // The same spacing the recall questions use: each go alone on a later day moves the next one further off.
        private Memory? Remembered(ExerciseDefinition exercise, IEnumerable<AttemptRecord> goes, Helped helped)
        {
            Memory? memory = null;
            foreach (var a in goes.Where(a => a.Status is "completed" or "walked" || Missed(a, exercise, helped)))
                memory = ReviewSchedule.After(memory, a.Status == "completed" && a.Resolved && !AnswerShown(a, exercise, helped),
                    !Alone(a, exercise, helped), a.EndedAt ?? a.StartedAt);
            return memory;
        }

        // For each area the latest mock exam found weak, one practice task, until one there has been solved since.
        private string[] Weak(AttemptRecord[] attempts)
        {
            var last = attempts.LastOrDefault(a => a.Status == "completed" && library.Find(a.ExerciseId)?.Exam is not null);
            if (last is null || Get(last.Id).Exam is not { } result) return [];
            var tasks = library.All.Where(IsRhcsaTask).ToArray();
            var solves = attempts.Where(a => a.Status == "completed" && a.Resolved).ToArray();
            var solved = solves.Select(a => a.ExerciseId).ToHashSet();
            var since = solves.Where(a => a.StartedAt > last.StartedAt).Select(a => a.ExerciseId).ToHashSet();
            var picked = new List<string>();
            foreach (var area in result.Tasks.Where(t => t.Passed == false).Select(t => t.Area).Distinct())
            {
                var here = tasks.Where(t => t.Id.Split('-')[1] == area).OrderBy(t => t.Difficulty).ThenBy(t => t.Id, StringComparer.Ordinal).ToArray();
                if (here.Any(t => since.Contains(t.Id))) continue;
                // One not solved yet, at exam level if there is one; otherwise any from the area again.
                var next = here.FirstOrDefault(t => !solved.Contains(t.Id) && t.Difficulty >= 3) ?? here.FirstOrDefault(t => !solved.Contains(t.Id)) ?? here.LastOrDefault();
                if (next is not null) picked.Add(next.Id);
            }
            return [.. picked.Take(WeakADay)];
        }

        private DateOnly? Date(string name) => DateOnly.TryParseExact(Setting(name) is { ValueKind: JsonValueKind.String } v ? v.GetString() : null,
            "yyyy-MM-dd", out var day) ? day : null;

        private double Number(string name, double unset) => Setting(name) is { ValueKind: JsonValueKind.Number } v ? v.GetDouble() : unset;

        private JsonElement? Setting(string name)
        {
            using var saved = JsonDocument.Parse(store.Preferences());
            return saved.RootElement.TryGetProperty(name, out var value) ? value.Clone() : null;
        }
    }
}
