namespace VeyraLabs.Api.Exercises;

/// <summary>
/// What the two people behind one ticket say, written with the problem. A problem without it uses the general answers
/// in People.json. Every word is written here: a model only matches a typed question to one of these.
/// </summary>
public sealed record Interview(ScriptedPerson User, ScriptedPerson Manager)
{
    public ScriptedQuestion[] AllQuestions() => [.. User.Questions, .. Manager.Questions];
}

public sealed record ScriptedPerson(string Name, string Role, ScriptedQuestion[] Questions)
{
    /// <summary>What they say to a question nobody wrote an answer for.</summary>
    public string Unknown { get; init; } = "Sorry, I don't follow. What do you need from me?";
}

public sealed record ScriptedQuestion(string Id, string Text, string Answer)
{
    /// <summary>Words that point at this question when it is typed.</summary>
    public string[] Words { get; init; } = [];
    /// <summary>The id of a question that has to be asked first, for a follow-up.</summary>
    public string? After { get; init; }
    /// <summary>What the answer tells a technician, kept under "What you know". Empty when it tells nothing.</summary>
    public string Learned { get; init; } = "";
    /// <summary>A question worth asking: named after the job when it was not asked.</summary>
    public bool Key { get; init; }
    /// <summary>
    /// For asking somebody to try it: what they say while a check still fails, the first failing one in this order.
    /// <c>Answer</c> is what they say once all of these pass. It can be asked again and again.
    /// </summary>
    public NotYet[] NotYet { get; init; } = [];
}

public sealed record NotYet(string Check, string Answer);

/// <summary>
/// What a good ticket note holds. After the job the learner's note is compared by looking for words, never by a model,
/// so it can point at what may be missing but cannot say whether the note is right.
/// </summary>
public sealed record TicketNote(NotePoint[] Points, string Example);

public sealed record NotePoint(string Label, string[] Words, string Tip);
