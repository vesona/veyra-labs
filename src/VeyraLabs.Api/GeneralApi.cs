using System.Text.Json;
using VeyraLabs.Api.Ai;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Learning;
using VeyraLabs.Api.Preferences;
using VeyraLabs.Api.Questions;
using VeyraLabs.Api.Services;
using VeyraLabs.Api.Services.Updating;

namespace VeyraLabs.Api;

/// <summary>The addresses that no one part of the app owns: the start page, the exercise lists, asking, progress, data and preferences.</summary>
public static class GeneralApi
{
    public static void MapGeneral(this RouteGroupBuilder api)
    {
        api.MapGet("/dashboard", (Store store, ExerciseLibrary library, QuestionService questions, AttemptService attempts) =>
            Scoring.Dashboard(store.Attempts(), library, DateTimeOffset.UtcNow, store.QuestionAnswers(), store.LessonRuns(), questions.Due().Due,
                library.Os switch
                {
                    "rocky" => attempts.Track(DateTimeOffset.Now).Days,
                    "linux" when store.FollowsLinuxPlan() => LinuxStudy.Plan.Days,
                    _ => null,
                }, store.MarkedLessons()));
        api.MapGet("/systems", (ExerciseLibrary library) => new SystemChoice(library.Os,
            OperatingSystems.Ids.Where(library.HasContent).ToArray()));
        api.MapGet("/exercises", (string? system, AttemptService attempts) => attempts.Exercises(system));
        api.MapGet("/projects", (AttemptService attempts) => attempts.Projects());
        api.MapGet("/returns", (AttemptService attempts) => attempts.Returns(DateTimeOffset.Now));
        api.MapGet("/test", (AttemptService attempts) => attempts.MixedTest());
        api.MapPost("/test", (MixedTestStart start, AttemptService attempts) => attempts.StartTestAsync(start));
        api.MapPost("/test/help", (AttemptService attempts) => attempts.AllowTestHelp());
        api.MapPost("/test/hand-in", (AttemptService attempts) => attempts.HandInTestAsync());
        api.MapPost("/projects/write", (ProjectRequest r, ProjectWriter writer, CancellationToken cancel) => writer.WriteAsync(r, cancel));
        api.MapPost("/ask", async (AskRequest r, LabDesk desk, HttpContext context) =>
        {
            // One JSON object to a line, each sent as it happens, so the page can show what is being done.
            var cancel = context.RequestAborted;
            async Task Say(AskEvent line)
            {
                if (!context.Response.HasStarted) context.Response.ContentType = "application/x-ndjson; charset=utf-8";
                await context.Response.WriteAsync(JsonSerializer.Serialize(line, AskJson.Default.AskEvent) + "\n", cancel);
                await context.Response.Body.FlushAsync(cancel);
            }
            try { await desk.AskAsync(r, Say, cancel); }
            catch (LabException e) when (context.Response.HasStarted) { await Say(new("failed", e.Message)); }
        });
        api.MapPost("/ask/{id}/keep", (string id, LabDesk desk) => desk.Keep(id));
        api.MapGet("/problems", (ProblemSearch search) => search.All());
        api.MapPost("/problems/search", (ProblemSearchRequest r, ProblemSearch search, CancellationToken cancel) => search.SearchAsync(r, cancel));
        api.MapPost("/find", (VeyraLabs.Api.Ai.FindRequest r, VeyraLabs.Api.Ai.Finder finder, CancellationToken cancel) => finder.FindAsync(r, cancel));
        api.MapQuestions();
        api.MapLessons();
        api.MapRooms();
        api.MapSkillSummary();
        api.MapJobAd();
        api.MapPost("/progress/export", (Dictionary<string, string> places, ProgressTransfer progress) =>
            Results.File(progress.Export(places), "application/json", $"veyralabs-progress-{DateTime.Now:yyyy-MM-dd}.json"));
        api.MapPost("/progress/import", (HttpRequest request, ProgressTransfer progress) => progress.ImportAsync(request.Body, request.HttpContext.RequestAborted));
        api.MapGet("/data", (DataCleaner data) => data.Summary());
        api.MapPost("/data/clear", (ClearRequest request, DataCleaner data) => data.ClearAsync(request));
        api.MapGet("/storage", (StorageView storage, CancellationToken cancel) => storage.ReportAsync(cancel));
        api.MapPost("/storage/open", (StorageRequest r, StorageView storage) =>
        {
            storage.Open(r.Id);
            return Results.NoContent();
        });
        api.MapPost("/folders/open", (StorageRequest r, StorageView storage) =>
        {
            storage.OpenKnown(r.Id);
            return Results.NoContent();
        });
        api.MapPost("/storage/remove", (StorageRequest r, StorageView storage) =>
        {
            storage.Remove(r.Id, r.Confirmed);
            return storage.ReportAsync();
        });
        // Appearance choices live with the app's data, so they survive a cleared or different browser.
        api.MapGet("/preferences", (Store store) => Results.Content(store.Preferences(), "application/json"));
        api.MapPut("/preferences", async (JsonElement preferences, SettingsService settings, CancellationToken cancel) =>
        {
            await settings.SavePagesAsync(preferences, false, cancel);
            return Results.NoContent();
        });
        api.MapPatch("/preferences", async (JsonElement preferences, SettingsService settings, CancellationToken cancel) =>
        {
            await settings.SavePagesAsync(preferences, true, cancel);
            return Results.NoContent();
        });

        // What a second start asks, so it never waits on the internet.
        api.MapGet("/running", Updates.Here);

        // The pages ask when they open. Only a person's yes makes that reach the internet.
        api.MapGet("/updates", (Updates updates, CancellationToken cancel) => updates.OpenAsync(cancel));
        api.MapPost("/updates/check", (Updates updates, CancellationToken cancel) => updates.CheckAsync(cancel));
        api.MapPut("/updates", (UpdateChoice r, Updates updates, CancellationToken cancel) => updates.ChooseAsync(r.Automatic, cancel));
        // "Update now". Only a press of the button reaches this: it is not a setting, so the app's AI cannot.
        api.MapGet("/updates/install", (Updater updater) => updater.State());
        api.MapPost("/updates/install", (InstallRequest r, Updater updater) => updater.Start(r));
    }
}
