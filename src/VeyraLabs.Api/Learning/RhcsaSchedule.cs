namespace VeyraLabs.Api.Learning;

/// <summary>
/// How the plan stands against the learner's own dates and time. Left is the days of the plan still open, as it is shown.
/// Available is the plan days the learner's time holds before the exam, or null with no exam date ahead. Needs is the
/// calendar days the open plan days take at the learner's pace, or null when no pace is set. DayHours is what one plan
/// day is sized for.
/// State: "" for the plan as written, "shorter" when extra tasks are left out or days are joined, "short" when even that
/// does not fit, "late" when the plan starts on or after the exam date, "review" on a review day, "today" on the exam
/// day and "passed" after it.
/// Joined is how many days of the full plan were joined to others, which makes the plan's total that much smaller.
/// Review is the calendar days kept free of new work before the exam, 0 for none. ReviewDay counts from 1 on those days.
/// </summary>
public sealed record Pace(int Left, int? Available, string State, string? Starts, int? Needs, int DayHours, int Review = 0, int ReviewDay = 0, int Joined = 0);

/// <summary>
/// Fits the study plan to a start date, an exam date, hours a day, days a week and review days. All may be left unset.
/// </summary>
public static class RhcsaSchedule
{
    public static (PlanDay[] Days, Pace Pace) Fit(RhcsaPlan plan, Func<PlanDay, bool> done, DateOnly today,
        DateOnly? start, DateOnly? exam, double hours, int daysAWeek = 7, int reviewDays = 0)
    {
        var full = plan.Days.Select(d => d with { Extra = null }).ToArray();
        var starts = start > today ? start.Value.ToString("yyyy-MM-dd") : null;
        var open = full.Count(d => !done(d));
        // Plan days that one calendar day holds: fewer hours than a plan day is sized for, or days off, make it less than one.
        var studied = Math.Clamp(daysAWeek, 1, 7);
        var perDay = studied / 7.0 * (hours > 0 ? hours / Math.Max(1, plan.Hours) : 1);
        int? Needs(int left) => hours > 0 || studied < 7 ? (int)Math.Ceiling(left / perDay - 1e-9) : null;
        // Review days are counted back from the exam, so without an exam date there are none.
        var review = exam is null ? 0 : Math.Max(0, reviewDays);
        Pace Says(int left, int? available, string state) => new(left, available, state, starts, Needs(left), plan.Hours, review);

        if (exam is not { } day) return (full, Says(open, null, ""));
        if (day <= today) return (full, Says(open, null, day == today ? "today" : "passed"));
        if (start >= day) return (full, Says(open, null, "late"));

        var daysToExam = day.DayNumber - today.DayNumber;
        if (starts is null && daysToExam <= review)
            return (full, Says(open, null, "review") with { ReviewDay = review - daysToExam + 1 });

        // Neither the exam day nor a review day is a day for new work. The small addition keeps a whole number from
        // rounding down to one less.
        var from = start > today ? start.Value : today;
        var available = (int)(Math.Max(0, day.DayNumber - from.DayNumber - review) * perDay + 1e-9);
        if (open <= available) return (full, Says(open, available, ""));

        // Extra tasks go first. Every objective stays covered by the lessons and the other tasks.
        var shown = plan.Days.Select(d => d with { Tasks = [.. (d.Tasks ?? []).Except(d.Extra ?? [])], Extra = null }).ToList();
        Join(shown, done, available);
        var left = shown.Count(d => !done(d));
        return ([.. shown], Says(left, available, left <= available ? "shorter" : "short") with { Joined = full.Length - shown.Count });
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
