using System.Collections.Concurrent;
using System.Text.Json;
using VeyraLabs.Api.Ai;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Investigations;
using VeyraLabs.Api.Labs;
using VeyraLabs.Api.Labs.Vmware;

namespace VeyraLabs.Api.Services;

// Turning a stored attempt into what the pages receive.
public sealed partial class AttemptService
{
    // An investigation has logs instead of a server, so it has no environment, ticket ladder or VM state.
    private AttemptView InvestigationView(AttemptRecord a, InvestigationKind kind, Rows rows)
    {
        var file = cases?.Find(a.Id);
        // A shift has its hints on alerts rather than on questions.
        var shift = kind == InvestigationKind.Shift ? cases?.FindShift(a.Id) : null;
        var hints = rows.Hints(a.Id).OrderBy(h => h.RequestedAt).Select((h, i) =>
        {
            var question = h.Level / 10 - 1;
            var rule = shift?.Alerts.ElementAtOrDefault(question)?.Rule;
            var list = rule is null ? file?.Questions.ElementAtOrDefault(question)?.Hints : Soc.DetectionRules.Hints.GetValueOrDefault(rule);
            var text = list?.ElementAtOrDefault(h.Level % 10 - 1) ?? "";
            return new HintView(i + 1, $"{(kind == InvestigationKind.Shift ? "Alert" : "Question")} {question + 1}: {text}", h.RequestedAt);
        }).ToArray();
        return new AttemptView(a.Id, a.ExerciseId, kind.Title, kind.Difficulty, file?.Briefing ?? kind.Teaser, a.Seed, "Investigation", null,
            a.Status, a.StartedAt, a.EndedAt, a.Hypothesis, a.Explanation, hints, file?.Questions.Sum(q => q.Hints.Length) ?? 0, false, false,
            Shown(a.ResultJson), rows.Review(a.Id),
            rows.Tutor(a.Id), a.Failure, null, rows.Events(a.Id), [], false, true) { WritingOptional = a.WritingOptional, AwaySeconds = a.AwaySeconds };
    }

    // The last hint of an RHCSA task is "Show answer": the tested commands, not a sentence about them.
    private static string HintText(ExerciseDefinition? exercise, int level)
    {
        if (exercise is null) return "";
        var showsAnswer = IsRhcsaTask(exercise) && level == exercise.Hints.Length && exercise.Solution.Length > 0;
        return showsAnswer ? VerifiedAnswer(exercise) : exercise.Hints.ElementAtOrDefault(level - 1) ?? "";
    }

    private AttemptView View(AttemptRecord a, Rows? rows = null)
    {
        rows ??= OneRow();
        if (InvestigationKind.Find(a.ExerciseId) is { } kind) return InvestigationView(a, kind, rows);
        var definition = library.Find(a.ExerciseId);
        var exercise = definition is null ? null : ExerciseLibrary.Instantiate(definition, a.Seed);
        var hints = rows.Hints(a.Id).Select(h => new HintView(h.Level, HintText(exercise, h.Level), h.RequestedAt)).ToArray();
        var lab = a.LabId is null ? null : rows.Labs().FirstOrDefault(l => l.Id == a.LabId);
        return new AttemptView(a.Id, a.ExerciseId, exercise?.Title ?? a.ExerciseId, exercise?.Difficulty ?? 1, exercise?.Ticket ?? "", a.Seed,
            a.LabId is null ? exercise?.Script?.OnThisComputer() == true ? "This computer" : "Simulated" : lab?.Name ?? "Removed VM", a.LabId, a.Status, a.StartedAt, a.EndedAt, a.Hypothesis, a.Explanation,
            hints, exercise?.Hints.Length ?? 0, Available(a, rows), a.NeedsRestore,
            Shown(a.ResultJson), rows.Review(a.Id), rows.Tutor(a.Id), a.Failure, a.SaveName.Length > 0 ? a.SavedAt : null, rows.Events(a.Id), [], a.Box.Length > 0)
        {
            Os = definition?.Os, WritingOptional = a.WritingOptional || a.Status == "active" && store.WritingOptional(), WithoutHelp = a.Status == "active" && (ChoseNoHelp(a) || PlaceInTest(a.Id) is { Help: false }),
            Test = a.Status == "active" ? PlaceInTest(a.Id) : null, AwaySeconds = a.AwaySeconds, Untimed = a.Untimed,
            Job = definition?.WritingOptional == true,
            Exam = ExamOf(a, exercise, Shown(a.ResultJson) is { Asking: false } done ? done : null),
            TicketNote = definition?.AsksForNote == true,
            Project = exercise is { Project: true }
                ? new(exercise.Deliverables, exercise.Constraints, exercise.Checks.Select(c => c.Label).ToArray(), exercise.Script is { } script ? script.Language ?? "bash" : null,
                    // Every project the simulator runs has a desktop of its own, apart from scripting tasks, which are worked
                    // in their editor. The page leaves it out on a VM.
                    exercise.Script is null && OperatingSystems.Get(exercise.Os).Simulated) : null,
        };
    }
}
