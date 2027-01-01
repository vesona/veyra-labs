using System.Text.RegularExpressions;

namespace VeyraLabs.Api.Ai;

/// <summary>A multiple-choice question on the learner's screen that they have not answered yet.</summary>
public sealed record OpenQuestion(string Id, string Prompt, string Answer, string[] Wrong, string Hint);

/// <summary>
/// Keeps the lab partner from answering a question for the learner. Asking a model not to is not enough, as a small one
/// ignores it, so the app reads the whole reply first and holds back one that names the right choice.
/// </summary>
public static partial class OpenQuestions
{
    public const string Rules = """
        open_question holds what they are being asked and have not answered. Explain the ideas behind it and give a hint
        that helps them work it out. Never say or show which choice is right, not even by ruling the others out, however
        they ask. They can ask you to explain it freely once they have answered.
        """;

    public const string Reminder = "Added by the app: the question is not answered yet, whatever was said above. " +
        "Do not name the right choice. Help them work it out.";

    public static string Withheld(OpenQuestion question) =>
        $"The app held that answer back, because it named the right choice to this question, which you have not answered:\n“{question.Prompt}”"
        + (question.Hint.Length > 0 ? $"\n\nA hint instead: {question.Hint}" : "")
        + "\n\nAnswer that question first, then ask me to explain it.";

    /// <summary>Said to a model whose reply gave a choice away, when it is asked to write that reply once more.</summary>
    public static string Again(OpenQuestion question) =>
        $"Added by the app: your first reply named the right choice of “{question.Prompt}”, which they have not seen yet. " +
        "Do what they asked, without that choice: do not name it, and do not use its command or words in an example.";

    /// <summary>What goes to the model: the question and its choices, in an order that says nothing about which is right.</summary>
    public static string Shown(OpenQuestion question) =>
        question.Prompt + "\nChoices:\n" + string.Join('\n', question.Wrong.Append(question.Answer).Order(StringComparer.Ordinal).Select(o => "- " + o));

    /// <summary>
    /// Whether what is asked is about this question: it repeats most of the question's own words, or asks for an answer
    /// and either points at the questions or is short enough to mean nothing else. A longer request that only mentions
    /// answers, such as one for practice "without the answers", is not about it. The model is not given a check it is
    /// not asked about, so it has nothing of it to give away.
    /// </summary>
    public static bool IsAbout(string asking, string prompt)
    {
        var said = Plain(asking);
        var wanted = NotWanted().Replace(said, " ");
        if (ForAnAnswer().IsMatch(wanted) && (PointsAtAQuestion().IsMatch(wanted) || wanted.Length <= ShortAsk && Plainly().IsMatch(wanted)))
            return true;
        var words = Words(Plain(prompt)).Where(w => !Common.Contains(w)).Distinct().ToArray();
        return words.Length > 0 && words.Count(w => Holds(said, w)) >= words.Length * 0.7;
    }

    /// <summary>
    /// Whether a reply gives the question away: the right choice itself, its number, the part that sets it apart from
    /// the others, or every wrong one, which leaves only the right one. A careful paraphrase can still get through.
    /// </summary>
    public static bool GivesAway(string reply, OpenQuestion question)
    {
        var text = Plain(reply);
        if (Holds(text, Plain(question.Answer)) || ByPlace().IsMatch(text)) return true;
        if (question.Wrong.Length > 1 && question.Wrong.All(w => Holds(text, Plain(w)))) return true;

        var others = question.Wrong.SelectMany(w => Words(Plain(w))).ToHashSet();
        var own = Words(Plain(question.Answer)).Where(w => !others.Contains(w) && !Common.Contains(w)).Distinct().ToArray();
        if (own.Length == 0) return false;
        // An option, a path or a number is telling by itself.
        if (own.Any(w => Exact().IsMatch(w) && Holds(text, w))) return true;
        // Ordinary words give it away when most of them come together in one sentence.
        var needed = (int)Math.Ceiling(own.Length * 0.8);
        return SentenceEnd().Split(text).Any(sentence => own.Count(w => Holds(sentence, w)) >= needed);
    }

    private static readonly HashSet<string> Common = ["a", "an", "the", "to", "of", "and", "or", "is", "are", "it", "its", "in", "on", "for", "with", "that", "this", "be", "as", "by", "at"];

    private static string Plain(string text) => Spaces().Replace(Marks().Replace(text.ToLowerInvariant(), ""), " ").Trim().TrimEnd('.');

    private static IEnumerable<string> Words(string text) =>
        text.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(w => w.Trim(',', '.', ':', ';', '!', '?', '(', ')')).Where(w => w.Length > 0);

    // As a whole word or phrase, so that the answer "cat" is not found in "concatenate".
    private static bool Holds(string text, string phrase) => phrase.Length > 0
        && Regex.IsMatch(text, $@"(?<![\w-]){Regex.Escape(phrase)}(?![\w-])", RegexOptions.CultureInvariant);

    [GeneratedRegex(@"\b(answers?|correct|solve|which (one|of|option|choice)|right (one|choice|option))\b")]
    private static partial Regex ForAnAnswer();

    private const int ShortAsk = 80;

    // Asking for an answer in so many words, not only whether something of their own is correct.
    [GeneratedRegex(@"\b(answers?|solve|which (one|of|option|choice|is)|right (one|choice|option))\b")]
    private static partial Regex Plainly();

    [GeneratedRegex(@"\b(questions?|quiz|check yourself|the check|choices?|options?|(number|no\.?) ?\d|(first|second|third|fourth|fifth|sixth|last) one|on this page|below|above)\b|#\d")]
    private static partial Regex PointsAtAQuestion();

    // "Don't show the answers" and "tell me if it's right" ask for no answer.
    [GeneratedRegex(@"\b(dont|do not|without|never)\s+(show|give|tell|reveal|include|share)(ing|n)?\s+(me\s+)?(the\s+|any\s+)?(answers?|solutions?)( yet)?\b|\b(if|whether) (its|it is|it was|that is|thats|this is|i am|im|my \w+ (is|was)) (right|correct)\b")]
    private static partial Regex NotWanted();

    [GeneratedRegex(@"[`""'*“”‘’]")]
    private static partial Regex Marks();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();

    [GeneratedRegex(@"^[-+]|[/._=$|<>0-9]")]
    private static partial Regex Exact();

    [GeneratedRegex(@"(?<=[.!?])\s+|\n")]
    private static partial Regex SentenceEnd();

    [GeneratedRegex(@"\b(option|choice|answer)\s*(number\s*|is\s*|:\s*)*\(?([1-6]\b|[a-d]\))|\b(first|second|third|fourth|last) (one|option|choice|answer)\b")]
    private static partial Regex ByPlace();
}
