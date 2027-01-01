using System.Diagnostics;
using System.Text.Json;
using System.Text.Json.Serialization;
using VeyraLabs.Api.Labs;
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
using VeyraLabs.Api.Services;

namespace VeyraLabs.Api;

// What the app's addresses take and answer with that no one part owns, and the list of types turned into JSON.
public sealed record ApiError(string Error);
public sealed record StartRequest(string ExerciseId, string? LabId = null, int? Seed = null, bool Confirmed = false);
public sealed record TextRequest(string Text);
/// <param name="Cause">The cause picked from the list, empty for "not sure", or nothing when it was not asked.</param>
public sealed record SubmitRequest(string Text, bool AskCause = false);
public sealed record CauseRequest(string? Cause);
public sealed record ConfirmRequest(bool Confirmed);
public sealed record InspectRequest(string VmxPath);
public sealed record InspectResponse(string DisplayName, bool Safe, VmFinding[] Findings, string[] Snapshots);
public sealed record LabCheck(bool Snapshot);
public sealed record LabState(string Id, string Name, bool Running, bool Baseline, string Problem);
public sealed record GuestAddress(string Address);
public sealed record AiStatus(bool Connected, string Message);
/// <summary>Settings is null when nothing was saved.</summary>
public sealed record AiConnection(Ai.ServerReport Report, AiView? Settings);
public sealed record AiRequest(string Endpoint, string Model, double Temperature, int MaxTokens, int TimeoutSeconds, string? ApiKey = null, string? Server = null,
    bool Confirmed = false, string? Thinking = null);
public sealed record AiView(string Endpoint, string Model, double Temperature, int MaxTokens, int TimeoutSeconds, bool HasApiKey, string Server, AiChoice[] Servers,
    Ai.CloudProvider[] Providers, bool KeysEncrypted, string Thinking);
public sealed record ForgetChat(string AttemptId);
/// <summary>The tokens of one lab partner answer, when asked for by its id, and of everything since the app started.</summary>
public sealed record AiUsage(Ai.TokenUsage? Turn, Ai.TokenTotal Total);
public sealed record AiChoice(string Server, string Endpoint, bool HasApiKey);
public sealed record RegisterRequest(string Name, string VmxPath, string Host, int Port, string User, string? KeyPath = null);
/// <summary>The system being shown, and those with content to choose from.</summary>
public sealed record SystemChoice(string Current, string[] Ready);
public sealed record SystemStatus(bool VmrunFound, bool KeyExists, string KeyPath, string PublicKey, string DataDirectory, string SnapshotName);

[JsonSerializable(typeof(ScriptFile))]
[JsonSerializable(typeof(ScriptRequest))]
[JsonSerializable(typeof(ScriptRun))]
[JsonSerializable(typeof(JsonElement))]
[JsonSerializable(typeof(bool))]
[JsonSerializable(typeof(CaseFile))]
[JsonSerializable(typeof(LogEvent[]))]
[JsonSerializable(typeof(AttackPath[]))]
[JsonSerializable(typeof(CheckBoard))]
[JsonSerializable(typeof(BoardCheck))]
[JsonSerializable(typeof(InvestigationList))]
[JsonSerializable(typeof(CaseView))]
[JsonSerializable(typeof(LogPage))]
[JsonSerializable(typeof(StartInvestigation))]
[JsonSerializable(typeof(SubmitInvestigation))]
[JsonSerializable(typeof(QuestionRequest))]
[JsonSerializable(typeof(ApiError))]
[JsonSerializable(typeof(StartRequest))]
[JsonSerializable(typeof(TextRequest))]
[JsonSerializable(typeof(AwayRequest))]
[JsonSerializable(typeof(AwayTotal))]
[JsonSerializable(typeof(SubmitRequest))]
[JsonSerializable(typeof(CauseRequest))]
[JsonSerializable(typeof(Services.CauseQuestion))]
[JsonSerializable(typeof(ConfirmRequest))]
[JsonSerializable(typeof(InspectRequest))]
[JsonSerializable(typeof(InspectResponse))]
[JsonSerializable(typeof(RegisterRequest))]
[JsonSerializable(typeof(SystemStatus))]
[JsonSerializable(typeof(SystemChoice))]
[JsonSerializable(typeof(LabRecord))]
[JsonSerializable(typeof(LabRecord[]))]
[JsonSerializable(typeof(Dashboard))]
[JsonSerializable(typeof(ExerciseSummary[]))]
[JsonSerializable(typeof(Services.AiMode))]
[JsonSerializable(typeof(AttemptView))]
[JsonSerializable(typeof(MixedTestRecord))]
[JsonSerializable(typeof(MixedTestView))]
[JsonSerializable(typeof(MixedTestStart))]
[JsonSerializable(typeof(AttemptView[]))]
[JsonSerializable(typeof(ProjectSummary[]))]
[JsonSerializable(typeof(ProjectRequest))]
[JsonSerializable(typeof(WrittenProject))]
[JsonSerializable(typeof(CheckOutcome[]))]
[JsonSerializable(typeof(Debrief))]
[JsonSerializable(typeof(JobStep))]
[JsonSerializable(typeof(LabCheck))]
[JsonSerializable(typeof(LabStatus))]
[JsonSerializable(typeof(LabState[]))]
[JsonSerializable(typeof(SimState))]
[JsonSerializable(typeof(GuestAddress))]
[JsonSerializable(typeof(AiStatus))]
[JsonSerializable(typeof(DiscoveredVm[]))]
[JsonSerializable(typeof(WalkView))]
[JsonSerializable(typeof(WalkRequest))]
[JsonSerializable(typeof(WalkSay))]
[JsonSerializable(typeof(AiSettings))]
[JsonSerializable(typeof(AiRequest))]
[JsonSerializable(typeof(AiView))]
[JsonSerializable(typeof(AiConnection))]
[JsonSerializable(typeof(AiUsage))]
[JsonSerializable(typeof(ForgetChat))]
[JsonSerializable(typeof(ServerReport))]
[JsonSerializable(typeof(FoundServer[]))]
[JsonSerializable(typeof(Review))]
[JsonSerializable(typeof(HelperRequest))]
[JsonSerializable(typeof(HelperContext))]
[JsonSerializable(typeof(TutorMessage[]))]
[JsonSerializable(typeof(ModelCapabilities))]
[JsonSerializable(typeof(ModelList))]
[JsonSerializable(typeof(Job[]))]
[JsonSerializable(typeof(MachineReading))]
[JsonSerializable(typeof(ModelRequest))]
[JsonSerializable(typeof(InstanceRequest))]
[JsonSerializable(typeof(FaultInfo[]))]
[JsonSerializable(typeof(ProblemEntry[]))]
[JsonSerializable(typeof(ProblemSearchRequest))]
[JsonSerializable(typeof(ProblemSearchResult))]
[JsonSerializable(typeof(VeyraLabs.Api.Ai.FindRequest))]
[JsonSerializable(typeof(VeyraLabs.Api.Ai.FindResult))]
[JsonSerializable(typeof(RemovedProblem[]))]
[JsonSerializable(typeof(NewProblem))]
[JsonSerializable(typeof(RenameRequest))]
[JsonSerializable(typeof(ChatSession[]))]
[JsonSerializable(typeof(SessionView))]
[JsonSerializable(typeof(StudioRequest))]
[JsonSerializable(typeof(Draft))]
[JsonSerializable(typeof(ModelTurn))]
[JsonSerializable(typeof(InvestigationKind))]
[JsonSerializable(typeof(Shift))]
[JsonSerializable(typeof(ShiftView))]
[JsonSerializable(typeof(ShiftWork))]
[JsonSerializable(typeof(SubmitShift))]
[JsonSerializable(typeof(StartShift))]
[JsonSerializable(typeof(AlertHint))]
[JsonSerializable(typeof(Respond))]
[JsonSerializable(typeof(ExplainRecord))]
[JsonSerializable(typeof(PlaceStory))]
[JsonSerializable(typeof(ReportCheck))]
[JsonSerializable(typeof(PlanShift))]
[JsonSerializable(typeof(ShiftPlan))]
[JsonSerializable(typeof(SocOverview))]
[JsonSerializable(typeof(TuningList))]
[JsonSerializable(typeof(RunTuning))]
[JsonSerializable(typeof(TuningResult))]
[JsonSerializable(typeof(Logs.LogList))]
[JsonSerializable(typeof(Logs.RunLogQuery))]
[JsonSerializable(typeof(Logs.LogQueryResult))]
[JsonSerializable(typeof(ServerHealth))]
[JsonSerializable(typeof(PowerRequest))]
[JsonSerializable(typeof(HelpChoice))]
[JsonSerializable(typeof(RackState))]
[JsonSerializable(typeof(ScreenText))]
[JsonSerializable(typeof(Veyra.Labs.Simulated.DeskMachine))]
[JsonSerializable(typeof(Veyra.Labs.Simulated.DeskFile[]))]
[JsonSerializable(typeof(Veyra.Labs.Simulated.DeskText))]
[JsonSerializable(typeof(DeskRun))]
[JsonSerializable(typeof(DeskRan))]
[JsonSerializable(typeof(DeskSave))]
[JsonSerializable(typeof(DeskSaved))]
[JsonSerializable(typeof(ChangeRecord))]
[JsonSerializable(typeof(ChangeRecordText))]
[JsonSerializable(typeof(ChangeRecordView))]
[JsonSerializable(typeof(RecordQuestions))]
[JsonSerializable(typeof(ChangeRecordEntry[]))]
[JsonSerializable(typeof(Dictionary<string, string[]>))]
[JsonSerializable(typeof(string))]
[JsonSerializable(typeof(int))]
[JsonSerializable(typeof(RhcsaTrack))]
[JsonSerializable(typeof(PlanDay[]))]
[JsonSerializable(typeof(Returns))]
[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
public sealed partial class AppJson : JsonSerializerContext;
