namespace VeyraLabs.Api.Learning;

/// <summary>
/// The plan from zero for Linux: steps in an order that teaches before it asks. It has no dates, so it goes at the
/// learner's own pace, and everything outside it stays open. It has the shape of the RHCSA plan, a day being a step.
/// </summary>
public static class LinuxStudy
{
    /// <summary>Content/linux.plan.json, its steps in study order.</summary>
    public static readonly RhcsaPlan Plan = RhcsaStudy.Load("linux.plan.json");

    public static void MapLinuxStudy(this IEndpointRouteBuilder api) => api.MapGet("/plan", () => Plan.Days);
}
