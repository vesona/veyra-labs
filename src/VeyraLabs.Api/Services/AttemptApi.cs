using VeyraLabs.Api.Ai;
using static VeyraLabs.Api.Streaming;

namespace VeyraLabs.Api.Services;

/// <summary>Addresses for working on a problem.</summary>
public static class AttemptApi
{
    public static void MapAttempts(this RouteGroupBuilder api)
    {
        api.MapGet("/attempts", (AttemptService attempts) => attempts.History());
        api.MapGet("/attempts/{id}", (string id, AttemptService attempts) => attempts.Get(id));
        api.MapPost("/attempts", (StartRequest r, AttemptService attempts) => attempts.StartAsync(r.ExerciseId, r.LabId, r.Seed, r.Confirmed));
        api.MapGet("/attempts/{id}/ai-mode", (string id, AttemptService attempts) => attempts.ModeOf(id));
        api.MapGet("/attempts/{id}/health", (string id, AttemptService attempts) => attempts.HealthAsync(id));
        api.MapPost("/attempts/{id}/power", (string id, PowerRequest r, AttemptService attempts) => attempts.PowerAsync(id, r.On));
        api.MapPost("/attempts/{id}/away", (string id, AwayRequest r, AttemptService attempts) => attempts.SetAway(id, r.Away));
        api.MapPost("/attempts/{id}/leave", (string id, AttemptService attempts) => attempts.LeaveAsync(id));
        api.MapGet("/attempts/{id}/look/{view}", (string id, string view, string unit, AttemptService attempts) => attempts.LookAsync(id, view, unit));
        api.MapPost("/attempts/{id}/hypothesis", (string id, TextRequest r, AttemptService attempts) => attempts.SetHypothesis(id, r.Text));
        api.MapGet("/attempts/{id}/script", (string id, HttpRequest http, AttemptService attempts) => attempts.ReadScriptAsync(id, Code(http)));
        api.MapPost("/attempts/{id}/script", (string id, ScriptRequest r, HttpRequest http, AttemptService attempts) => attempts.RunScriptAsync(id, r, Code(http)));
        api.MapPost("/attempts/{id}/script/allow", (string id, HttpRequest http, AttemptService attempts) => attempts.AllowScriptsAsync(id, Code(http)));
        api.MapPost("/attempts/{id}/check", (string id, HttpRequest http, AttemptService attempts) => attempts.CheckProgressAsync(id, Code(http)));
        api.MapPost("/attempts/{id}/hints", (string id, AttemptService attempts) => attempts.RequestHint(id));
        api.MapPost("/attempts/{id}/without-help", (string id, HelpChoice choice, AttemptService attempts) => attempts.SetWithoutHelp(id, choice.Off));
        api.MapPost("/attempts/{id}/submit", (string id, SubmitRequest r, HttpRequest http, AttemptService attempts) => attempts.SubmitAsync(id, r.Text, Code(http), r.AskCause));
        api.MapGet("/attempts/{id}/cause", (string id, AttemptService attempts) => attempts.CauseQuestionFor(id));
        api.MapPost("/attempts/{id}/cause", (string id, CauseRequest r, AttemptService attempts) => attempts.NameCauseAsync(id, r.Cause));
        api.MapPost("/attempts/{id}/abandon", (string id, AttemptService attempts) => attempts.AbandonAsync(id));
        api.MapPost("/attempts/{id}/reset", (string id, ConfirmRequest r, AttemptService attempts) => attempts.ResetAsync(id, r.Confirmed));
        api.MapPost("/attempts/{id}/restore", (string id, ConfirmRequest r, AttemptService attempts) => attempts.RestoreAsync(id, r.Confirmed));

        api.MapPost("/attempts/{id}/save", (string id, ConfirmRequest r, AttemptService attempts) => attempts.SaveProgressAsync(id, r.Confirmed));
        api.MapPost("/attempts/{id}/resume", (string id, ConfirmRequest r, AttemptService attempts) => attempts.ResumeAsync(id, r.Confirmed));
        api.MapPost("/attempts/{id}/delete-save", (string id, ConfirmRequest r, AttemptService attempts) => attempts.DeleteSaveAsync(id, r.Confirmed));
        api.MapPost("/labs/{id}/restore", async (string id, ConfirmRequest r, AttemptService attempts) =>
        {
            await attempts.RestoreLabAsync(id, r.Confirmed);
            return Results.NoContent();
        });

        api.MapPost("/attempts/{id}/review", (string id, Tutor tutor, CancellationToken cancel) => tutor.ReviewAsync(id, cancel));
        api.MapGet("/attempts/{id}/people", (string id, People people) => people.List(id));
        api.MapPost("/attempts/{id}/people", (string id, AskPerson r, People people, CancellationToken cancel) => people.AskAsync(id, r, cancel));
        api.MapGet("/attempts/{id}/walk", (string id, Walkthroughs walks) => walks.Get(id));
        api.MapPost("/attempts/{id}/walk", (string id, Walkthroughs walks) => walks.Start(id));
        api.MapPost("/attempts/{id}/walk/run", (string id, WalkRequest r, Walkthroughs walks, CancellationToken cancel) => walks.RunAsync(id, r.Step, cancel));
        api.MapPost("/attempts/{id}/walk/say", (string id, WalkRequest r, Walkthroughs walks, CancellationToken cancel) => walks.SayAsync(id, r.Step, r.After, cancel));
        api.MapPost("/attempts/{id}/walk/ask", (string id, WalkRequest r, Walkthroughs walks, HttpContext context) =>
            StreamText(context, walks.AskAsync(id, r.Step, r.Text, context.RequestAborted)));
        api.MapPost("/attempts/{id}/chat", (string id, TextRequest r, Tutor tutor, HttpContext context) =>
            StreamText(context, tutor.ChatAsync(id, r.Text, context.RequestAborted)));
    }

    // The code that PowerShell tasks ask for, as the page holds it.
    private static string? Code(HttpRequest request) => request.Headers["X-Script-Code"];
}
