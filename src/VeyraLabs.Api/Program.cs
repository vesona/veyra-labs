using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Serialization;
using VeyraLabs.Api.OpenBench;
using VeyraLabs.Api;
using VeyraLabs.Api.Labs;
using static VeyraLabs.Api.Streaming;
using VeyraLabs.Api.Ai;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Drills;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Learning;
using VeyraLabs.Api.Soc;
using VeyraLabs.Api.Labs.Provisioning;
using VeyraLabs.Api.Labs.Vmware;
using VeyraLabs.Api.Preferences;
using VeyraLabs.Api.Questions;
using VeyraLabs.Api.RealTools;
using VeyraLabs.Api.Services;
using VeyraLabs.Api.Services.Updating;

// What an update asks a new program before it is let in: does it run, and which version is it.
if (args is [Updater.VersionCheck])
{
    Console.WriteLine(Updates.Here().Current);
    return;
}

// The one-file build reads settings from beside itself, not from whatever folder it was started in.
// The simulated server's sqlite3 runs on the SQLite the app carries, in memory and fenced in.
Veyra.Labs.Simulated.SimSqlite.Engine = new VeyraLabs.Api.Services.Sql.SandboxSqlite();

var builder = WebApplication.CreateSlimBuilder(new WebApplicationOptions { Args = args, ContentRootPath = SingleFile.Active ? AppContext.BaseDirectory : null });
// Without the option, a Linux home without ~/.local/share gives nothing, and the data would land where the app was started.
var appData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData, Environment.SpecialFolderOption.DoNotVerify);
var dataDirectory = builder.Configuration["VEYRALABS_DATA"];
if (dataDirectory is null)
{
    dataDirectory = Path.Combine(appData, TestBuild.Active ? TestBuild.Folder : "VeyraLabs");
    if (TestBuild.Active) TestBuild.Seed(Path.Combine(appData, "VeyraLabs"), dataDirectory);
}
if (TestBuild.Active && !args.Any(a => a.StartsWith("--urls", StringComparison.OrdinalIgnoreCase))) builder.Configuration["Urls"] = TestBuild.Url;
// A full disk or a folder that cannot be written to is said plainly, from here on.
StartupTrouble.Explain(dataDirectory);
// The folder holds the history, the lab key and any AI key. On Linux a new folder is open to other accounts to read.
if (!OperatingSystem.IsWindows())
{
    Directory.CreateDirectory(dataDirectory);
    File.SetUnixFileMode(dataDirectory, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
}
var keyPath = Path.Combine(dataDirectory, "ssh", "veyralabs_ed25519");
// The one-file build has no settings file beside it, and is started by opening it.
if (SingleFile.Active)
{
    var own = builder.Configuration.GetValue("SignIn", true) ? new SignIn(dataDirectory) : null;
    if (await SecondCopy.StopsHereAsync(builder.Configuration["Urls"] ?? "http://localhost:5180", ConsoleLines.Say,
        builder.Configuration.GetValue("OpenBrowser", true) ? address => TryOpen(own?.Open(address) ?? address) : null,
        own is null ? null : own.Proof))
        return;
    VeyraAdapter.ScenarioFolder = SingleFile.Unpack(dataDirectory);
    if (builder.Configuration["Urls"] is null) builder.WebHost.UseUrls("http://localhost:5180");
    // (A test build has already set its own.)
    builder.Logging.AddFilter("Microsoft.AspNetCore", LogLevel.Warning);
}

// The app says in its own words when it is ready.
builder.Logging.AddFilter("Microsoft.Hosting.Lifetime", LogLevel.Warning);

builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, AppJson.Default));
builder.Services.AddSignalR(o => o.MaximumReceiveMessageSize = 128 * 1024)
    .AddJsonProtocol(o => o.PayloadSerializerOptions.TypeInfoResolverChain.Insert(0, AppJson.Default));
builder.Services.AddSingleton(_ => new Store(Path.Combine(dataDirectory, "veyralabs.db"), keepConnections: true));
builder.Services.AddSingleton<ExerciseLibrary>(_ => new ExerciseLibrary());
builder.Services.AddSingleton<IVmrun, Vmrun>();
builder.Services.AddSingleton<ISshConnector, SshConnector>();
builder.Services.AddSingleton(p => new VmwareLabs(p.GetRequiredService<IVmrun>(), p.GetRequiredService<ISshConnector>(),
    p.GetRequiredService<Store>(), HostOnlyNetwork.Contains));
builder.Services.AddSingleton<AttemptService>();
builder.Services.AddSingleton<Walkthroughs>();
builder.Services.AddSingleton<People>();
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, PeopleJson.Default));
builder.Services.AddSingleton<HttpMessageHandler>(_ => new SocketsHttpHandler { AllowAutoRedirect = false, ConnectCallback = VeyraLabs.Api.Ai.LoopbackConnect.ConnectAsync });
builder.Services.AddSingleton<AiClient>();
builder.Services.AddSingleton<Tutor>();
builder.Services.AddSingleton<RecordReview>();
builder.Services.AddSingleton<Knowledge>();
builder.Services.AddSingleton<Helper>();
builder.Services.AddSingleton<Studio>();
builder.Services.AddSingleton<ProjectWriter>();
builder.Services.AddSingleton<LabDesk>();
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, AskJson.Default));
builder.Services.AddSingleton<ProblemSearch>();
builder.Services.AddSingleton<VeyraLabs.Api.Ai.Finder>();
builder.Services.AddSingleton<QuestionService>();
builder.Services.AddSingleton<LessonService>();
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, LessonJson.Default));
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, RoomJson.Default));
builder.Services.AddSingleton<SkillSummaries>();
builder.Services.AddSingleton<JobAds>();
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, JobAdJson.Default));
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, SummaryJson.Default));
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, QuestionJson.Default));
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, DrillJson.Default));
builder.Services.AddSingleton<LocalModels>();
builder.Services.AddSingleton<JobLog>();
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, VmJson.Default));
builder.Services.AddSingleton<TerminalRegistry>();
builder.Services.AddSingleton(_ => new BenchService(dataDirectory));
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, BenchJson.Default));
builder.Services.AddProvisioning(dataDirectory, keyPath);
builder.Services.AddRealTools(dataDirectory, keyPath);
builder.Services.AddSingleton(p =>
{
    var labs = p.GetRequiredService<VmwareLabs>();
    var log = p.GetRequiredService<JobLog>();
    return new IdleShutdown(p.GetRequiredService<Store>(), (lab, cancel) => labs.IsRunningAsync(lab.VmxPath, cancel),
        () => labs.Activity.Status.Step is not null, p.GetRequiredService<TerminalRegistry>().InUse,
        (lab, minutes) => log.TrackAsync("Shutting down an idle VM",
            $"{lab.Name} was not used for {minutes} minutes. Change this in Settings, Advanced, Idle VMs.", true,
            () => labs.ShutDownVmAsync(lab, confirmed: true, CancellationToken.None)),
        p.GetRequiredService<ILogger<IdleShutdown>>());
});
builder.Services.AddHostedService(p => p.GetRequiredService<IdleShutdown>());
builder.Services.AddInvestigations(dataDirectory);
builder.Services.AddSingleton(p => ActivatorUtilities.CreateInstance<DataCleaner>(p, dataDirectory));
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, DataJson.Default));
builder.Services.AddSingleton(p => new StorageView(dataDirectory, p.GetRequiredService<Store>(), p.GetRequiredService<Provisioner>())
{
    Program = p.GetRequiredService<InstallSetup>().Program,
    Updating = () => p.GetRequiredService<Updater>().Busy,
    KeepsPrevious = () => p.GetRequiredService<SettingsService>().KeepsPreviousVersion,
    Connected = () => p.GetRequiredService<RealLabs>().Connected(),
    Vmrun = p.GetRequiredService<IVmrun>(),
});
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, StorageJson.Default));

builder.Services.AddSingleton<Updates>();
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, UpdateJson.Default));
var install = new InstallSetup
{
    Program = SingleFile.Active ? Environment.ProcessPath : null,
    DataDirectory = dataDirectory,
    FailedVersion = builder.Configuration[Restart.FailedOption],
};
builder.Services.AddSingleton(install);
#if UPDATE_REHEARSAL
Rehearsal.Use(builder.Services, install);
#endif
builder.Services.AddSingleton<Updater>();
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, InstallJson.Default));
builder.Services.AddSingleton<SettingsService>();
builder.Services.AddSingleton<SettingsAssistant>();
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, SettingsJson.Default));
builder.Services.AddSingleton<ProgressTransfer>();
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, BuildingJson.Default));
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, PracticeJson.Default));
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, ProgressJson.Default));

// One copy per data folder: a second one would close the first one's work as if it had crashed.
Directory.CreateDirectory(dataDirectory);
// Switched off only by tests, which start the app more than once on the same data to act as a restart.
FileStream? running = null;
var lockFile = Path.Combine(dataDirectory, "running.lock");
try
{
    if (builder.Configuration.GetValue("OneCopy", true))
        running = new FileStream(lockFile, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
}
// A lock that could not even be made is a problem with the folder, not a second copy.
catch (IOException) when (File.Exists(lockFile))
{
    ConsoleLines.Say($"Veyra Labs is already running with the data in {dataDirectory}. Close it first.");
    return;
}
using var held = running;

builder.Services.AddSingleton(new SignIn(dataDirectory));
builder.Services.ConfigureHttpJsonOptions(o => o.SerializerOptions.TypeInfoResolverChain.Insert(0, SignInJson.Default));

var app = builder.Build();
// Switched off only by the tools and tests that call the app themselves.
var signIn = app.Configuration.GetValue("SignIn", true) ? app.Services.GetRequiredService<SignIn>() : null;
signIn?.Ready();
// Kept database connections are closed on the way out, which folds the write log back into the database file.
app.Lifetime.ApplicationStopped.Register(() =>
{
    Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
    running?.Dispose();
});
app.Services.GetRequiredService<Studio>().LoadSaved(app.Logger);
var settings = app.Services.GetRequiredService<Store>();
app.Services.GetRequiredService<ExerciseLibrary>().Chosen = () => settings.ChosenSystem();
app.Services.GetRequiredService<AttemptService>().CloseOrphans();
// A mock exam closes the AI to every part of the app, not only the lab partner.
app.Services.GetRequiredService<AiClient>().Closed = app.Services.GetRequiredService<AttemptService>().AiClosedBecause;
// Running a script on this computer needs a code from a file in the data folder (ScriptKey), new at each start. It
// stays off when the app listens to anything but this computer.
if ((builder.Configuration["Urls"] ?? "http://localhost:5180").Split(';', StringSplitOptions.RemoveEmptyEntries)
    .All(url => Uri.TryCreate(url, UriKind.Absolute, out var address) && address.IsLoopback))
    app.Services.GetRequiredService<AttemptService>().Key = new ScriptKey(Path.Combine(dataDirectory, "script-code.txt")).Renewed();

app.UseLocalGuard(signIn);

// Slow or large work is recorded, so the learner can always see what the app is doing.
var jobs = app.Services.GetRequiredService<JobLog>();
app.Services.GetRequiredService<VmwareLabs>().Activity.Reported = jobs.Step;
app.Use((context, next) => JobTracking.Describe(context) is { } job
    ? jobs.TrackAsync(job.Title, job.Detail, job.Keep, () => next(context))
    : next(context));

// Anything done with a VM, or a problem on it, restarts its idle wait.
var idle = app.Services.GetRequiredService<IdleShutdown>();
app.Use((context, next) =>
{
    var parts = (context.Request.Path.Value ?? "").Split('/', StringSplitOptions.RemoveEmptyEntries);
    if (HttpMethods.IsPost(context.Request.Method) && parts is ["api", var kind, var id, ..])
    {
        var labId = kind is "vms" or "labs" ? id : kind == "attempts" ? context.RequestServices.GetRequiredService<Store>().FindAttempt(id)?.LabId : null;
        if (labId is not null) idle.Touch(labId);
    }
    return next(context);
});

if (SingleFile.Active) app.UseWebFiles();
else
{
    app.UseDefaultFiles();
    app.UseStaticFiles();
}

var api = app.MapGroup("/api");

api.MapDrills();
api.MapBuilding();
api.MapPractice();
api.MapPlaceJobs();
api.MapGeneral();

#if TEST_BUILD
// A test copy can keep a recording of how evenly a 3D place drew, for whoever is tuning it. A released version
// is compiled without this (VeyraLabs.Api.csproj).
api.MapPost("/recording", async (HttpRequest request) =>
{
    if (request.ContentLength is not (> 0 and < 4_000_000)) return Results.BadRequest();
    var folder = Directory.CreateDirectory(Path.Combine(dataDirectory, "recordings"));
    var file = Path.Combine(folder.FullName, $"frames-{DateTime.Now:yyyyMMdd-HHmmss}.json");
    await using (var to = File.Create(file)) await request.Body.CopyToAsync(to, request.HttpContext.RequestAborted);
    return Results.Text(file);
});
#endif

api.MapAttempts();
api.MapChangeRecords();
api.MapDesk();
api.MapBench();
api.MapLabs(keyPath, dataDirectory);
api.MapAi();
api.MapStudio();
api.MapSettings();
api.MapVms();
api.MapGet("/activity", (JobLog log) => log.List());
api.MapProvisioning();
api.MapRealTools();
api.MapInvestigations();
api.MapSoc();
api.MapPost("/logs/explain", (ExplainRecord r, SocAssistant a, HttpContext context) => StreamText(context, a.ExplainRecordAsync(r, context.RequestAborted)));
api.MapPost("/soc/shifts/{id}/alerts/{alert}/explain", (string id, string alert, SocAssistant a, HttpContext context) =>
    StreamText(context, a.ExplainAlertAsync(id, alert, context.RequestAborted)));
api.MapPost("/soc/shifts/{id}/report-check", (string id, ReportCheck r, SocAssistant a, HttpContext context) =>
    StreamText(context, a.CheckReportAsync(id, r, context.RequestAborted)));
api.MapPost("/places/summary", (PlaceStory r, SocAssistant a, HttpContext context) => StreamText(context, a.TellJobAsync(r, context.RequestAborted)));
api.MapPost("/soc/plan", (PlanShift r, SocAssistant a, CancellationToken cancel) => a.PlanAsync(r, cancel));
VeyraLabs.Api.Mine.MyContent.Endpoints(api);

app.MapHub<TerminalHub>("/hubs/terminal");
signIn?.Map(app);
app.MapServerChecks();
app.MapFallbackToFile("index.html");
if (app.Configuration.GetValue("OpenBrowser", SingleFile.Active))
    app.Lifetime.ApplicationStarted.Register(() =>
    {
        var url = app.Urls.FirstOrDefault() ?? "http://localhost:5180";
        if (!TryOpen(signIn?.Open(url) ?? url)) app.Logger.LogWarning("Open {Url} in your browser.", url);
    });
var updater = app.Services.GetRequiredService<Updater>();
if (app.Services.GetRequiredService<InstallSetup>().Program is { } program) new ProgramFiles(program).Tidy();
// Not on the start an update is still watching: until that one answers, the previous program is the way back.
if (app.Services.GetRequiredService<InstallSetup>().Program is { } current && !app.Configuration.GetValue(Restart.CheckOption, false))
    app.Lifetime.ApplicationStarted.Register(() =>
    {
        var files = new ProgramFiles(current);
        if (File.Exists(files.Previous) && !app.Services.GetRequiredService<SettingsService>().KeepsPreviousVersion) files.DropPrevious();
    });
var listening = "http://localhost:5180";
// An address for every interface is reached through this computer's own.
app.Lifetime.ApplicationStarted.Register(() =>
{
    listening = (app.Urls.FirstOrDefault() ?? listening)
        .Replace("0.0.0.0", "localhost").Replace("[::]", "localhost").Replace("*", "localhost").Replace("+", "localhost");
    ConsoleLines.Ready(Updates.Here().Current, listening);
});
app.Run();
// An update has put the new program in place. By now the port, the database and the lock are free for it.
if (updater.Swapped is { } files)
    Environment.ExitCode = await Restart.RunAsync(files, updater.Installing, listening, args,
        signIn is null ? null : signIn.Proof, ConsoleLines.Say);

static bool TryOpen(string url)
{
    try
    {
        Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
        return true;
    }
    catch (Exception e) when (e is System.ComponentModel.Win32Exception or PlatformNotSupportedException)
    {
        return false;
    }
}

namespace VeyraLabs.Api
{
    public partial class Program;
}
