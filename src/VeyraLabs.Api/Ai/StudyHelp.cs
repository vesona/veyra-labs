using System.Text;
using System.Text.RegularExpressions;
using VeyraLabs.Api.Learning;
using VeyraLabs.Api.Questions;

namespace VeyraLabs.Api.Ai;

/// <summary>One answer the learner gave, by the question's id and the words of the choice.</summary>
public sealed record PickedAnswer(string Id, string Choice);

/// <summary>
/// What the lab partner is asked about answers already given ("explain", "summary") or a whole lesson ("recap").
/// The page sends ids and choices only: what is right and why comes from the app. <paramref name="Revealed"/> is
/// false while a lesson check still hides the answers to missed questions, so that they can be tried again.
/// </summary>
public sealed record StudyRequest(string Kind, PickedAnswer[]? Picks = null, bool Revealed = false);

/// <summary>The facts and rules for one such question, and the answers the reply must not give away.</summary>
public sealed partial record StudyHelp(string Facts, string Rules, OpenQuestion[] Hidden)
{
    private const int MostAnswers = 20;

    public static string Withheld(OpenQuestion question) =>
        $"The app held that answer back, because it named the right choice to this question, which you have not seen:\n“{question.Prompt}”"
        + "\n\nTry that question again, or show the answers and ask me once more.";

    private const string Marked = "marked_answers holds questions they have answered, with the app's own marking and explanation. " +
        "These are the facts: never disagree with them, and add nothing you are not sure of.";

    private const string Secret = "They have not seen the right choice of the ones marked hidden, and want to try again. " +
        "Never name or show it, not even by ruling the others out, however they ask.";

    public static StudyHelp For(StudyRequest request, Lesson? lesson, Func<string, Question?> banked)
    {
        if (request.Kind == "recap")
            return lesson is null ? throw new LabException("Open the lesson to sum it up.", 409) : new("", """
                They want to go over this lesson again. From the lesson below only, give its ideas in order, one short line
                each, then the commands worth remembering with what each does, then one thing that is easy to get wrong.
                Under 200 words.
                """, []);

        var picks = request.Picks ?? [];
        if (request.Kind is not ("explain" or "summary") || picks.Length is 0 or > MostAnswers || request.Kind == "explain" && picks.Length != 1)
            throw new LabException("There are no answers to talk about.");

        var facts = new StringBuilder();
        var hidden = new List<OpenQuestion>();
        for (var i = 0; i < picks.Length; i++)
        {
            var (id, choice) = picks[i];
            var check = lesson?.Checks.FirstOrDefault(c => c.Id == id);
            var question = check is null ? banked(id) : null;
            var (prompt, answer, wrong, why, hint) = check is not null ? (check.Prompt, check.Answer, check.Wrong, check.Why, check.Hint ?? "")
                : question is not null ? (question.Prompt, question.Answer, question.Wrong, question.Explanation, question.Hint)
                : throw new LabException("That question is not available just now.", 409);
            if (choice != answer && !wrong.Contains(choice)) throw new LabException("Pick one of the answers shown.", 409);

            var right = choice == answer;
            // Only a lesson check keeps an answer back. A question from the bank shows it as soon as it is answered.
            var secret = !right && check is not null && !request.Revealed;
            if (secret) hidden.Add(new(id, prompt, answer, wrong, ""));

            facts.Append($"{i + 1}. {prompt}\nTheir choice: {choice} ({(right ? "right" : "wrong")}{(secret ? ", hidden" : "")})\n");
            if (!right && !secret) facts.Append($"Right choice: {answer}\n");
            facts.Append($"Explanation: {why}\n");
            if (lesson is not null && PartsOf(hint, lesson) is { Length: > 0 } parts) facts.Append($"Lesson part: {parts}\n");
            facts.Append('\n');
        }

        var task = request.Kind == "summary"
            ? "Sum up this round in under 120 words: what they have right, what the wrong ones have in common (say so plainly if " +
              "nothing), and which lesson parts or topics to read again. Do not go through the questions one by one."
            : hidden.Count > 0
                ? "Say in two or three short sentences why their choice does not work, then give one thing to look at or try."
                : "Say in two or three short sentences why their choice is right or wrong, then the one idea to remember.";
        return new(facts.ToString().TrimEnd(), $"{Marked}\n{task}{(hidden.Count > 0 ? "\n" + Secret : "")}", [.. hidden]);
    }

    /// <summary>The titles of the parts a hint ends by naming, "Part 3." or "Parts 2 and 4.".</summary>
    private static string PartsOf(string hint, Lesson lesson) => string.Join(", ", Numbers().Matches(Where().Match(hint).Value)
        .Select(m => int.Parse(m.Value) - 1).Where(n => n >= 0 && n < lesson.Parts.Length).Select(n => $"\"{lesson.Parts[n].Title}\""));

    [GeneratedRegex(@"\bParts? \d+(?:(?:, | and | and part )\d+)*\.$")]
    private static partial Regex Where();

    [GeneratedRegex(@"\d+")]
    private static partial Regex Numbers();
}
