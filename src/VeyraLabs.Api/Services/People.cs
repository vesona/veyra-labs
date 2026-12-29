using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;
using VeyraLabs.Api.Ai;
using VeyraLabs.Api.Data;
using VeyraLabs.Api.Exercises;

namespace VeyraLabs.Api.Services;

public sealed record PersonName(string? Name = null, string? Role = null);
public sealed record PersonSheet(string? Extends = null, PersonName? User = null, PersonName? Manager = null, Dictionary<string, string>? Answers = null);
public sealed record PeopleFile(PersonSheet Default, Dictionary<string, PersonSheet> Families);

public sealed record PersonQuestion(string Id, string Text)
{
    /// <summary>Words that point at it when typed. Only a problem's own questions carry them.</summary>
    [JsonIgnore] public string[] Words { get; init; } = [];
    /// <summary>Stays on offer after it was asked, because the answer can change.</summary>
    public bool Again { get; init; }
}
public sealed record PersonAsked(string Question, string Answer, string Learned = "");
/// <summary><c>Id</c> is "user" or "manager".</summary>
public sealed record Person(string Id, string Name, string Role, PersonQuestion[] Questions, PersonAsked[] Asked);
public sealed record AskPerson(string Person, string? Topic = null, string? Text = null);

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(PeopleFile))]
[JsonSerializable(typeof(Person[]))]
[JsonSerializable(typeof(AskPerson))]
public sealed partial class PeopleJson : JsonSerializerContext;

/// <summary>
/// The people behind a ticket: whoever uses the server and their manager, who can be asked about it. Every answer is
/// written in People.json or with the problem. A model only works out which question was meant, so it can never add or change a fact.
/// </summary>
public sealed class People(AttemptService attempts, Store store, AiClient ai)
{
    public const int MaximumQuestion = 300;
    private const string Unknown = "I don't know that one. You'll have to find out from the server.";
    private const string AskedPrefix = "Asked ";

    public static readonly PersonQuestion[] ForUser =
    [
        new("use", "What do you use this for?"), new("when", "When did it last work?"), new("changed", "Did you change anything?"),
        new("tried", "What have you tried?"), new("affected", "Who else is affected?"),
    ];
    public static readonly PersonQuestion[] ForManager =
    [
        new("impact", "Why does this matter?"), new("urgency", "How urgent is it?"),
        new("limits", "Is there anything I must not do?"), new("done", "How will you know it is fixed?"),
    ];

    // Words that point at a question, for when no model answers.
    private static readonly (string Topic, string[] Words)[] Words =
    [
        ("changed", ["change", "edit", "touch", "update", "install"]), ("tried", ["tried", "try", "attempt"]),
        ("when", ["when", "since", "last work", "start"]), ("affected", ["who else", "anyone", "other people", "affect"]),
        ("done", ["fixed", "done", "success", "finished"]), ("limits", ["must not", "avoid", "allowed", "careful", "restrict"]),
        ("urgency", ["urgent", "deadline", "how soon", "priority"]), ("impact", ["matter", "impact", "cost", "important"]),
        ("use", ["use", "what do you do", "for"]),
    ];

    private static readonly PeopleFile Sheets = Load();

    private static PeopleFile Load()
    {
        using var stream = typeof(People).Assembly.GetManifestResourceStream("people.json")!;
        return JsonSerializer.Deserialize(stream, PeopleJson.Default.PeopleFile)!;
    }

    /// <summary>The family's sheet over what it extends over the default.</summary>
    private static (PersonName User, PersonName Manager, Dictionary<string, string> Answers) Sheet(string family)
    {
        var chain = new List<PersonSheet>();
        for (var name = family; name is not null && Sheets.Families.TryGetValue(name, out var sheet); name = sheet.Extends) chain.Add(sheet);
        chain.Add(Sheets.Default);
        chain.Reverse();
        PersonName user = new(), manager = new();
        var answers = new Dictionary<string, string>();
        foreach (var sheet in chain)
        {
            user = new(sheet.User?.Name ?? user.Name, sheet.User?.Role ?? user.Role);
            manager = new(sheet.Manager?.Name ?? manager.Name, sheet.Manager?.Role ?? manager.Role);
            foreach (var (topic, answer) in sheet.Answers ?? []) answers[topic] = answer;
        }
        return (user, manager, answers);
    }

    /// <summary>
    /// The two people for a problem, with every question that could ever be put to them and the answer to each (by
    /// question id). The seed fills in variables such as a port, so an answer agrees with this attempt's server.
    /// </summary>
    public static (Person User, Person Manager, Dictionary<string, string> Answers) Of(ExerciseDefinition written, int seed)
    {
        // Filling in a made-up ticket is how we learn which names this seed picked, if the problem names its people.
        var filled = ExerciseLibrary.Instantiate(written with { Ticket = "{who}|{person}|{manager}" }, seed);
        return filled.Interview is { } interview ? FromProblem(interview) : FromSheet(written, filled.Ticket.Split('|'));
    }

    /// <summary>A problem that wrote its own people.</summary>
    private static (Person, Person, Dictionary<string, string>) FromProblem(Interview interview)
    {
        static Person Show(string id, ScriptedPerson person) => new(id, person.Name, person.Role,
            person.Questions.Select(q => new PersonQuestion(q.Id, q.Text) { Words = q.Words, Again = q.NotYet.Length > 0 }).ToArray(), []);
        return (Show("user", interview.User), Show("manager", interview.Manager),
            interview.AllQuestions().ToDictionary(q => q.Id, q => q.Answer));
    }

    /// <summary>Every other problem: the usual questions, answered from People.json for its kind of fault.</summary>
    private static (Person, Person, Dictionary<string, string>) FromSheet(ExerciseDefinition written, string[] named)
    {
        var (user, manager, answers) = Sheet(written.Operations.FirstOrDefault()?.Op ?? "");
        // A name the problem did not set is still in its braces, such as "{who}".
        string Or(string value, string fallback) => value.StartsWith('{') ? fallback : value;
        var userName = Or(named[0], Or(named[1], user.Name!));
        var managerName = Or(named[2], manager.Name!);
        if (managerName == userName) managerName = manager.Name!; // one person cannot be both
        return (new("user", userName, user.Role!, ForUser, []), new("manager", managerName, manager.Role!, ForManager, []), answers);
    }

    public Person[] List(string id)
    {
        var attempt = attempts.Find(id);
        var exercise = attempts.Exercise(attempt);
        if (exercise.Project) return []; // a project's requirements are its brief
        var (user, manager, _) = Of(exercise, attempt.Seed);
        var events = store.Events(id);
        var heard = Heard(events);
        var written = ExerciseLibrary.Instantiate(exercise, attempt.Seed).Interview?.AllQuestions() ?? [];

        PersonAsked[] AskedOf(Person person) => events.Where(e => e.Action == AskedPrefix + person.Name)
            .Select(e => Exchange(e.Result)).OfType<(string Question, string Answer)>()
            // The answer, not the question, says which written question it was: a typed question is worded freely.
            .Select(x => new PersonAsked(x.Question, x.Answer, written.FirstOrDefault(q => q.Answer == x.Answer)?.Learned ?? ""))
            .ToArray();
        Person Shown(Person person) => Offered(person, exercise, heard) with { Asked = AskedOf(person) };
        return [Shown(user), Shown(manager)];
    }

    public async Task<Person[]> AskAsync(string id, AskPerson request, CancellationToken cancel)
    {
        var attempt = attempts.Find(id);
        if (attempt.Status != "active") throw new LabException("This attempt is no longer active.", 409);
        var exercise = attempts.Exercise(attempt);
        if (exercise.Project) throw new LabException("A project has its brief instead.", 409);
        if (exercise.Exam is not null) throw new LabException("There is nobody to ask during a mock exam.", 409);
        var (user, manager, answers) = Of(exercise, attempt.Seed);
        var everyone = request.Person == "user" ? user : request.Person == "manager" ? manager
            : throw new LabException("There is nobody of that name.", 404);
        var person = Offered(everyone, exercise, Heard(store.Events(id)));

        // Either a button was pressed (Topic), or something was typed (Text).
        var question = person.Questions.FirstOrDefault(q => q.Id == request.Topic);
        var text = question?.Text ?? (request.Text ?? "").ReplaceLineEndings(" ").Trim();
        if (text.Length is 0 or > MaximumQuestion) throw new LabException($"Ask in up to {MaximumQuestion} characters.");
        // An offered question typed as it is written is that question, whatever words it shares with others.
        question ??= Exact(person, text);
        if (question is null && await NowWorksAsync(id, exercise, attempt.Seed, person, text) is { } works) question = works;
        question ??= await MatchTypedAsync(person, text, cancel);

        var answer = question is null ? NoAnswer(exercise, person)
            : question.Again ? await TriedAsync(id, exercise, attempt.Seed, question.Id) : answers[question.Id];
        store.AddEvent(id, AskedPrefix + person.Name, $"{text}\n{answer}");
        return List(id);
    }

    public static PersonQuestion? Exact(Person person, string text)
    {
        static string Plain(string s) => new([.. s.Where(char.IsLetterOrDigit).Select(char.ToLowerInvariant)]);
        var typed = Plain(text);
        return typed.Length == 0 ? null : person.Questions.FirstOrDefault(q => Plain(q.Text) == typed);
    }

    /// <summary>"Is it still stuck?" after the fix: whoever can try it answers with how it is now, not how it was.</summary>
    private async Task<PersonQuestion?> NowWorksAsync(string id, ExerciseDefinition exercise, int seed, Person person, string text)
    {
        if (!AsksHowItIsNow(text) || person.Questions.FirstOrDefault(q => q.Again) is not { } attempt) return null;
        var written = ExerciseLibrary.Instantiate(exercise, seed).Interview!.AllQuestions().Single(q => q.Id == attempt.Id);
        var failing = await attempts.FailingAsync(id, written.NotYet.Select(n => n.Check).ToArray());
        return written.NotYet.Any(n => failing.Contains(n.Check)) ? null : attempt;
    }

    public static bool AsksHowItIsNow(string text) =>
        text.Split([' ', ',', '.', '?', '!'], StringSplitOptions.RemoveEmptyEntries)
            .Any(word => word.ToLowerInvariant() is "now" or "still" or "yet");

    /// <summary>What somebody says after trying it: the server is checked now, so their answer follows what was done.</summary>
    private async Task<string> TriedAsync(string id, ExerciseDefinition exercise, int seed, string question)
    {
        var written = ExerciseLibrary.Instantiate(exercise, seed).Interview!.AllQuestions().Single(q => q.Id == question);
        var failing = await attempts.FailingAsync(id, written.NotYet.Select(n => n.Check).ToArray());
        return written.NotYet.FirstOrDefault(n => failing.Contains(n.Check))?.Answer ?? written.Answer;
    }

    private static string NoAnswer(ExerciseDefinition exercise, Person person) => exercise.Interview is not { } interview ? Unknown
        : person.Id == "user" ? interview.User.Unknown : interview.Manager.Unknown;

    /// <summary>A question and its answer are saved as two lines of one history entry. Null for any other entry.</summary>
    private static (string Question, string Answer)? Exchange(string saved) =>
        saved.Split('\n', 2) is [var question, var answer] ? (question, answer) : null;

    /// <summary>The answers heard so far in an attempt.</summary>
    public static string[] Heard(IEnumerable<AttemptEvent> events) => events
        .Where(e => e.Action.StartsWith(AskedPrefix))
        .Select(e => Exchange(e.Result)?.Answer).OfType<string>().ToArray();

    /// <summary>The questions on offer now: a follow-up appears only once the question before it has been answered.</summary>
    private static Person Offered(Person person, ExerciseDefinition exercise, string[] heard)
    {
        if (exercise.Interview is not { } interview) return person;
        var written = interview.AllQuestions().ToDictionary(q => q.Id);
        bool Unlocked(PersonQuestion q) => written[q.Id].After is not { } earlier || heard.Contains(written[earlier].Answer);
        return person with { Questions = person.Questions.Where(Unlocked).ToArray() };
    }

    private async Task<PersonQuestion?> MatchTypedAsync(Person person, string text, CancellationToken cancel)
    {
        var settings = store.AiSettings();
        try
        {
            var model = await ai.ResolveModelAsync(settings, cancel);
            var schema = new JsonObject
            {
                ["type"] = "object",
                ["additionalProperties"] = false,
                ["required"] = new JsonArray("topic"),
                ["properties"] = new JsonObject
                {
                    ["topic"] = new JsonObject
                    {
                        ["type"] = "string",
                        ["enum"] = new JsonArray([.. person.Questions.Select(q => (JsonNode)q.Id), "none"]),
                    },
                },
            };
            using var json = await ai.CompleteJsonAsync(settings with { Temperature = 0, MaxTokens = 100, TimeoutSeconds = Math.Min(settings.TimeoutSeconds, 15) }, model,
                [new("system", "Match what was asked to the one listed question that means the same, or \"none\". Answer as JSON with one field, topic.\n"
                    + string.Join('\n', person.Questions.Select(q => $"{q.Id}: {q.Text} (often worded with: {string.Join(", ", WordsFor(q))})"))), new("user", text)],
                "person_topic", schema, cancel, think: false);
            var topic = json.RootElement.TryGetProperty("topic", out var t) && t.ValueKind == JsonValueKind.String ? t.GetString() : null;
            return person.Questions.FirstOrDefault(q => q.Id == topic);
        }
        catch (LabException) { return ByWords(person, text); }
    }

    private static string[] WordsFor(PersonQuestion question) =>
        question.Words.Length > 0 ? question.Words : Words.FirstOrDefault(w => w.Topic == question.Id).Words ?? [];

    public static PersonQuestion? ByWords(Person person, string text)
    {
        bool Has(string word) => text.Contains(word, StringComparison.OrdinalIgnoreCase);
        // A problem's own questions: the one with the most of its words in what was typed.
        if (person.Questions.Any(q => q.Words.Length > 0))
            return person.Questions.Where(q => q.Words.Any(Has)).OrderByDescending(q => q.Words.Count(Has)).FirstOrDefault();
        return Words.Where(w => w.Words.Any(Has))
            .Select(w => person.Questions.FirstOrDefault(q => q.Id == w.Topic)).FirstOrDefault(q => q is not null);
    }
}
