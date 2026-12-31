using VeyraLabs.Api.Learning;
using Xunit;

namespace VeyraLabs.Tests;

public class RhcsaScheduleTests
{
    private static readonly DateOnly Today = new(2030, 3, 1);

    // Six days; days 2, 4 and 6 may join the one before.
    private static readonly RhcsaPlan Plan = new([.. Enumerable.Range(1, 6).Select(n =>
        new PlanDay($"Day {n}", Tasks: [$"t{n}", $"x{n}"], Extra: [$"x{n}"], Joins: n % 2 == 0))], Hours: 5);

    private static (PlanDay[] Days, Pace Pace) Fit(int? examIn, double hours = 0, int startIn = 0, int done = 0, int review = 0) =>
        RhcsaSchedule.Fit(Plan, d => d.Tasks!.All(t => int.Parse(t[1..]) <= done), Today,
            startIn == 0 ? null : Today.AddDays(startIn), examIn is { } n ? Today.AddDays(n) : null, hours, reviewDays: review);

    [Fact]
    public void With_no_exam_date_the_plan_is_as_written()
    {
        var (days, pace) = Fit(null, hours: 1);
        Assert.Equal(6, days.Length);
        Assert.Equal(["t1", "x1"], days[0].Tasks!);
        Assert.Equal(("", (int?)null), (pace.State, pace.Available));
    }

    [Theory]
    [InlineData(20, 0, 0, 0, "", 6)]        // Plenty of time.
    [InlineData(6, 5, 0, 0, "", 6)]         // Just enough.
    [InlineData(5, 0, 0, 0, "shorter", 5)]  // One join.
    [InlineData(6, 2.5, 0, 0, "shorter", 3)] // Half the hours: every join.
    [InlineData(2, 0, 0, 0, "short", 3)]    // Does not fit, and says so.
    [InlineData(10, 0, 7, 0, "shorter", 3)] // A later start leaves less time.
    [InlineData(3, 0, 0, 4, "", 2)]         // Days already done do not count.
    public void The_plan_fits_the_time_there_is(int examIn, double hours, int startIn, int done, string state, int left)
    {
        var (days, pace) = Fit(examIn, hours, startIn, done);
        Assert.Equal((state, left), (pace.State, pace.Left));
        // No task of the shorter plan is lost by joining, and the extra ones come back only when there is room.
        Assert.Equal(state == "" ? 12 : 6, days.Sum(d => d.Tasks!.Length));
    }

    [Theory]
    [InlineData(20, 2, 0, "", 6, 0)]      // Plenty of time.
    [InlineData(8, 2, 0, "", 6, 0)]       // Just enough before the two review days.
    [InlineData(7, 2, 0, "shorter", 5, 0)] // They take time from the plan.
    [InlineData(4, 2, 0, "short", 3, 0)]
    [InlineData(10, 2, 8, "short", 3, 0)] // Starting on the first review day leaves no time for new work.
    [InlineData(2, 2, 0, "review", 6, 1)]
    [InlineData(1, 2, 0, "review", 6, 2)]
    [InlineData(1, 5, 0, "review", 6, 5)] // Switched on late: the days left are the last of them.
    public void Review_days_stay_free_before_the_exam(int examIn, int review, int startIn, string state, int left, int reviewDay)
    {
        var (_, pace) = Fit(examIn, startIn: startIn, review: review);
        Assert.Equal((state, left, review, reviewDay), (pace.State, pace.Left, pace.Review, pace.ReviewDay));
    }

    [Fact]
    public void With_no_exam_date_there_are_no_review_days() => Assert.Equal(0, Fit(null, review: 3).Pace.Review);

    [Fact]
    public void An_exam_date_gone_by_is_said_so() => Assert.Equal("passed", Fit(-1).Pace.State);
}
