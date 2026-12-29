using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Learning;
using Xunit;

namespace VeyraLabs.Tests;

/// <summary>What has to hold for the real plan, whatever the learner's dates, time and progress.</summary>
public class RhcsaAnyScheduleTests
{
    private static readonly DateOnly Today = new(2030, 3, 1);
    private static readonly RhcsaPlan Plan = RhcsaStudy.Plan;

    private static readonly int?[] ExamIn = [null, -30, 0, 1, 2, 3, 7, 12, 14, 15, 16, 30, 90, 200, 1000];
    private static readonly int[] StartIn = [-10, 0, 5, 100];
    private static readonly double[] Hours = [0, 0.5, 1, 2.5, 5, 8, 16];
    private static readonly int[] DaysAWeek = [1, 2, 5, 7];

    // Nothing solved, the first days, half of each day (a learner who left tasks behind), all but the last day, everything.
    private static readonly Func<int, int, bool>[] Progress =
        [(_, _) => false, (day, _) => day < 3, (_, task) => task % 2 == 0, (day, _) => day < Plan.Days.Length - 1, (_, _) => true];

    private static IEnumerable<string> Tasks(IEnumerable<PlanDay> days) => days.SelectMany(d => d.Tasks ?? []);
    private static IEnumerable<string> Lessons(IEnumerable<PlanDay> days) => days.SelectMany(d => d.Lessons ?? []);

    [Fact]
    public void Every_schedule_keeps_the_lessons_exams_and_core_tasks_in_order_and_tells_the_truth()
    {
        var core = Plan.Days.SelectMany(d => (d.Tasks ?? []).Except(d.Extra ?? [])).ToArray();
        var exams = Plan.Days.Select(d => d.Exam).OfType<string>().ToArray();
        foreach (var progress in Progress)
        {
            var solved = Plan.Days.SelectMany((d, day) => (d.Tasks ?? []).Select((t, i) => (t, day, i)))
                .Where(x => progress(x.day, x.i)).Select(x => x.t).ToHashSet();
            bool Done(PlanDay d) => (d.Tasks ?? []).All(solved.Contains);
            foreach (var examIn in ExamIn)
            foreach (var startIn in StartIn)
            foreach (var hours in Hours)
            foreach (var daysAWeek in DaysAWeek)
            {
                var where = $"exam {examIn}, start {startIn}, {hours} h, {daysAWeek} days, {solved.Count} solved";
                var exam = examIn is { } n ? Today.AddDays(n) : (DateOnly?)null;
                var (days, pace) = RhcsaSchedule.Fit(Plan, Done, Today, Today.AddDays(startIn), exam, hours, daysAWeek);

                Assert.True(Lessons(Plan.Days).SequenceEqual(Lessons(days)), where);
                Assert.True(exams.SequenceEqual(days.Select(d => d.Exam).OfType<string>()), where);
                Assert.True(!core.Except(Tasks(days)).Any(), where);
                // Order is kept: what is shown is the plan with only extra tasks missing.
                Assert.True(Tasks(Plan.Days).Where(Tasks(days).ToHashSet().Contains).SequenceEqual(Tasks(days)), where);
                Assert.True(days.All(d => (d.Tasks ?? []).Distinct().Count() == (d.Tasks ?? []).Length), where);
                Assert.True(pace.Left == days.Count(d => !Done(d)), where);

                var ahead = exam > Today && !(Today.AddDays(startIn) >= exam);
                Assert.True(ahead == (pace.Available is not null), where);
                if (pace.State == "short") Assert.True(pace.Left > pace.Available, where);
                if (pace.State is "shorter" or "" && pace.Available is { } room) Assert.True(pace.Left <= room, where);
                // More days than the calendar and the learner's own time hold are never promised.
                if (pace.Available is { } available)
                {
                    var calendar = examIn!.Value - Math.Max(0, startIn);
                    var time = calendar * daysAWeek / 7.0 * (hours > 0 ? hours / Plan.Hours : 1);
                    Assert.True(available <= time + 1e-6, where);
                }
            }
        }
    }

    [Theory]
    [InlineData(null, 0, 1.0, 7, "")]      // No exam date, an hour a day.
    [InlineData(0, 0, 0.0, 7, "today")]
    [InlineData(-1, 0, 0.0, 7, "passed")]
    [InlineData(10, 20, 0.0, 7, "late")]   // The plan starts after the exam.
    [InlineData(3, 0, 5.0, 7, "short")]
    [InlineData(60, 0, 5.0, 2, "")]        // Weekends for two months: 17 plan days of room.
    [InlineData(40, 0, 5.0, 2, "short")]   // Weekends for under six weeks: 11, and even joined days need 12.
    [InlineData(45, 0, 5.0, 2, "shorter")]
    [InlineData(180, 0, 1.0, 7, "")]       // An hour a day for six months.
    public void The_time_there_is_gets_the_right_word(int? examIn, int startIn, double hours, int daysAWeek, string state)
    {
        var (_, pace) = RhcsaSchedule.Fit(Plan, _ => false, Today, Today.AddDays(startIn),
            examIn is { } n ? Today.AddDays(n) : null, hours, daysAWeek);
        Assert.Equal(state, pace.State);
    }

    [Fact]
    public void A_pace_says_how_many_days_the_plan_takes()
    {
        Pace At(double hours, int daysAWeek) => RhcsaSchedule.Fit(Plan, _ => false, Today, null, null, hours, daysAWeek).Pace;
        Assert.Null(At(0, 7).Needs);
        Assert.Equal(Plan.Days.Length * 5, At(1, 7).Needs);
        Assert.Equal((int)Math.Ceiling(Plan.Days.Length * 7 / 2.0), At(5, 2).Needs);
    }

    // Objectives of the exam (EX200, RHEL 10) that only a few tasks practise: a shortened plan must keep one of each.
    [Theory]
    [InlineData("Delete partitions, volume groups and volumes", "rhcsa-storage-remove")]
    [InlineData("Transfer files between systems", "rhcsa-security-ssh-copy")]
    [InlineData("Delete local users", "rhcsa-users-leavers rhcsa-users-rename")]
    [InlineData("Remove Flatpak apps", "rhcsa-software-flatpak-cleanup")]
    [InlineData("Extend logical volumes", "rhcsa-storage-extend rhcsa-storage-grow-group")]
    [InlineData("SELinux port labels", "rhcsa-security-selinux-ssh-port rhcsa-security-selinux-web-port")]
    [InlineData("Restore file contexts", "rhcsa-security-selinux-restore rhcsa-security-selinux-docroot")]
    [InlineData("Schedule with at, cron and timers", "rhcsa-deploy-at")]
    [InlineData("Schedule with cron", "rhcsa-deploy-cron")]
    [InlineData("Schedule with timers", "rhcsa-deploy-timer")]
    [InlineData("Interrupt the boot process", "rhcsa-systems-root-password")]
    [InlineData("Adjust process scheduling", "rhcsa-systems-renice rhcsa-systems-priority")]
    public void The_shortest_plan_still_practises(string objective, string anyOf)
    {
        var shortest = RhcsaSchedule.Fit(Plan, _ => false, Today, null, Today.AddDays(1), 0).Days;
        Assert.True(anyOf.Split(' ').Intersect(Tasks(shortest)).Any(), objective);
    }

    // A weak area in a mock exam reaches Today only through practice tasks named for that area.
    [Fact]
    public void Every_mock_exam_area_has_practice_tasks()
    {
        var library = new ExerciseLibrary();
        var practised = library.Offering.Where(e => e is { Category: "RHCSA", Exam: null }).Select(e => e.Id.Split('-')[1]).ToHashSet();
        var areas = library.Offering.Where(e => e.Exam is not null).SelectMany(e => e.Exam!.Tasks).Select(t => t.Area).Distinct().ToArray();
        Assert.NotEmpty(areas);
        Assert.Subset(practised, areas.ToHashSet());
    }

    // Exercises that exist but are in no day of the plan would never be asked for.
    [Fact]
    public void Every_practice_task_is_in_the_plan()
    {
        var tasks = new ExerciseLibrary().Offering.Where(e => e is { Category: "RHCSA", Exam: null }).Select(e => e.Id);
        Assert.NotEmpty(tasks);
        Assert.Empty(tasks.Except(Tasks(Plan.Days)));
    }
}
