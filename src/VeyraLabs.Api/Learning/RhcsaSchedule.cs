namespace VeyraLabs.Api.Learning;

/// <summary>
/// How the plan stands against the learner's own dates and hours. Left is the days of the plan still open, as it is shown.
/// Available is the plan days the learner's time holds before the exam, or null with no exam date ahead.
/// State: "" for the plan as written, "shorter" when extra tasks are left out or days are joined, "short" when even that
/// does not fit, "passed" when the exam date has gone by.
/// </summary>
public sealed record Pace(int Left, int? Available, string State, string? Starts);

/// <summary>Fits the study plan to a start date, an exam date and hours a day. All three may be left unset.</summary>
public static class RhcsaSchedule
{
    public static (PlanDay[] Days, Pace Pace) Fit(RhcsaPlan plan, Func<PlanDay, bool> done, DateOnly today,
        DateOnly? start, DateOnly? exam, double hours)
    {
        var full = plan.Days.Select(d => d with { Extra = null }).ToArray();
        var starts = start > today ? start.Value.ToString("yyyy-MM-dd") : null;
        var open = full.Count(d => !done(d));
        if (exam is not { } day) return (full, new(open, null, "", starts));
        if (day <= today) return (full, new(open, null, "passed", null));

        // The exam day itself is not a study day. A learner with fewer hours than a plan day is sized for gets fewer of
        // them; more hours than that means more than one plan day on some days.
        var from = start > today ? start.Value : today;
        var calendar = Math.Max(0, day.DayNumber - from.DayNumber);
        var available = hours > 0 ? (int)(calendar * hours / Math.Max(1, plan.Hours)) : calendar;
        if (open <= available) return (full, new(open, available, "", starts));

        // Extra tasks go first. Every objective stays covered by the lessons and the other tasks.
        var shown = plan.Days.Select(d => d with { Tasks = [.. (d.Tasks ?? []).Except(d.Extra ?? [])], Extra = null }).ToList();
        Join(shown, done, available);
        var left = shown.Count(d => !done(d));
        return ([.. shown], new(left, available, left <= available ? "shorter" : "short", starts));
    }

    // Joins open days that allow it to the open day before, the latest first, until the rest fits.
    private static void Join(List<PlanDay> days, Func<PlanDay, bool> done, int available)
    {
        for (var i = days.Count - 1; i > 0 && days.Count(d => !done(d)) > available; i--)
        {
            var (before, day) = (days[i - 1], days[i]);
            if (!day.Joins || done(day) || done(before) || before.Exam is not null && day.Exam is not null) continue;
            days[i - 1] = before with
            {
                Title = $"{before.Title} · {day.Title}",
                Lessons = [.. before.Lessons ?? [], .. day.Lessons ?? []],
                Tasks = [.. before.Tasks ?? [], .. day.Tasks ?? []],
                Exam = before.Exam ?? day.Exam,
            };
            days.RemoveAt(i);
        }
    }
}
