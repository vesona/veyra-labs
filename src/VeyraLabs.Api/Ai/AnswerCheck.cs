using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace VeyraLabs.Api.Ai;

/// <summary>
/// What happens when the learner replies to something the partner asked. A small model told to judge and to teach in one
/// go gets the judging wrong and repeats whatever is in front of it. So the app takes it in two short steps: the model
/// first works out the correct answer and compares, and then writes a reply with almost nothing else to copy from.
/// </summary>
public static partial class AnswerCheck
{
    private const int Room = 1500;

    private const string Judge = """
        A learner was asked something and has replied. First write the correct answer to what was asked, in full.
        Then say what the reply is: "answer" if it tries to answer, "request" if it asks for or about something,
        "remark" for anything else. Then compare the reply with the correct answer word by word: which thing did they
        give which name? Swapped or mixed-up parts are wrong. Saying the right thing in other words is right.
        Leaving out something that was not asked for is right.
        """;

    private const string Short = "You are the lab partner in an app that teaches IT. Reply in plain text with `code` for commands, " +
        "in one to three short sentences, as a colleague would. No label, grade or heading. " +
        "Never name a next lesson, step or task that you were not given.";

    /// <summary>
    /// The messages to send instead of the usual ones, or null where the usual ones fit: nothing was asked, or what they
    /// wrote is a question or a request.
    /// </summary>
    public static async Task<ChatMessage[]?> MessagesAsync(AiClient ai, AiSettings settings, string model, ChatMessage[] spoken, string words, CancellationToken cancel)
    {
        // Thanks needs no lesson, and with none in front of it there is nothing to repeat.
        if (OnlyThanks().IsMatch(words))
            return [new("system", Short + " They are only thanking you or saying they follow. Answer with one short friendly sentence. Explain nothing and ask nothing."), new("user", words)];

        if (words.TrimEnd().EndsWith('?') || spoken.LastOrDefault(m => m.Role == "assistant") is not { } last
            || !AsksSomething().IsMatch(last.Content.TrimEnd().Split("\n\n")[^1])) return null;

        string note;
        try
        {
            // Comparing is worth a little thought where the model can give it.
            var judging = settings with { Temperature = 0, MaxTokens = Math.Max(settings.MaxTokens, Room) };
            if ((await ai.CapabilitiesAsync(settings, model, cancel)).Choices?.Contains("low") == true) judging = judging with { Thinking = "low" };
            using var judged = await ai.CompleteJsonAsync(judging, model,
                [new("system", Judge), new("user", $"Asked:\n{last.Content}\n\nTheir reply:\n{words}")], "answer_check", Schema(), cancel);
            var root = judged.RootElement;
            string Read(string name) => root.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString()!.Trim() : "";
            var (kind, verdict, correct) = (Read("reply_is"), Read("verdict"), Read("correct_answer"));
            if (kind == "request") return null;
            if (kind == "remark")
                return [new("system", Short + " They made a remark. Answer the remark itself. Do not explain the earlier point again and do not ask a question."),
                    new("assistant", FirstSentence(last.Content)), new("user", words)];
            note = verdict switch
            {
                "right" => "Their answer is right. Agree, and say in your own words what they got right.",
                "partly" => $"Their answer is partly right. Say which part is right, then what is missing or off. The correct answer: {correct} Compared: {Read("compared")}",
                "wrong" => $"Their answer is wrong. Say so kindly and plainly, then give the right one. The correct answer: {correct} Compared: {Read("compared")}",
                _ => Plainly,
            };
        }
        // A model that cannot do the first step gives no verdict: a wrong one is worse than none.
        catch (Exception e) when (e is LabException or JsonException && !cancel.IsCancellationRequested)
        {
            note = Plainly;
        }
        return [new("system", Short + " They have answered your question. Do not ask it again or repeat your explanation."),
            new("assistant", last.Content), new("user", $"{words}\n\n<app_note>\n{note}\n</app_note>")];
    }

    private const string Plainly = "Do not say whether they are right. State the correct answer to your question plainly, so they can compare.";

    // In the order to be filled in: the answer is settled before the reply is weighed against it.
    private static JsonObject Schema()
    {
        static JsonObject Text(params string[] choices)
        {
            var text = new JsonObject { ["type"] = "string" };
            if (choices.Length > 0) text["enum"] = new JsonArray([.. choices.Select(c => (JsonNode)JsonValue.Create(c)!)]);
            return text;
        }
        return new()
        {
            ["type"] = "object",
            ["properties"] = new JsonObject
            {
                ["correct_answer"] = Text(), ["reply_is"] = Text("answer", "request", "remark"), ["compared"] = Text(), ["verdict"] = Text("right", "partly", "wrong"),
            },
            ["required"] = new JsonArray("correct_answer", "reply_is", "compared", "verdict"),
            ["additionalProperties"] = false,
        };
    }

    private static string FirstSentence(string text) => SentenceEnd().Split(text.Trim(), 2)[0];

    [GeneratedRegex(@"(?<=[.!])\s+|\n")]
    private static partial Regex SentenceEnd();

    [GeneratedRegex(@"\?([\s""'`*)]|$)")]
    private static partial Regex AsksSomething();

    [GeneratedRegex(@"^\W*(thanks?( you)?( so much| a lot)?|thx|cheers|ok(ay)?|got it|cool|nice|great)\W*$", RegexOptions.IgnoreCase)]
    private static partial Regex OnlyThanks();
}
