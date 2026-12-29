using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

public class InterviewTests
{
    private static readonly ExerciseDefinition[] Scripted =
        [.. new ExerciseLibrary { Chosen = () => "linux" }.All.Where(e => e.Interview is not null)];

    private static ScriptedQuestion[] Questions(ExerciseDefinition e) => [.. e.Interview!.User.Questions, .. e.Interview.Manager.Questions];

    [Fact]
    public void Every_question_can_be_told_apart_and_reached()
    {
        Assert.NotEmpty(Scripted);
        foreach (var problem in Scripted)
        {
            var questions = Questions(problem);
            Assert.Equal(questions.Length, questions.Select(q => q.Id).Distinct().Count());
            var answers = questions.SelectMany(q => q.NotYet.Select(n => n.Answer).Append(q.Answer)).ToArray();
            Assert.Equal(answers.Length, answers.Distinct().Count()); // answers tell which were asked
            // Trying it can only report what is graded, or "it works" could be heard on a server that is still broken.
            var graded = problem.Checks.Where(c => !c.Collateral).Select(c => c.Id).ToHashSet();
            Assert.All(questions.SelectMany(q => q.NotYet), n => Assert.Contains(n.Check, graded));
            Assert.All(questions, q => Assert.NotEmpty(q.Words));
            Assert.All(questions.Where(q => q.After is not null), q => Assert.Contains(questions, other => other.Id == q.After && other.After is null));
            Assert.All(questions.Where(q => q.Key), q => Assert.NotEqual("", q.Learned));
        }
    }

    [Fact]
    public void A_ticket_that_asks_for_a_note_gets_a_page_that_calls_it_one()
    {
        var asking = new ExerciseLibrary { Chosen = () => "linux" }.All.Where(e => e.Ticket.Contains("note on the ticket") || e.Ticket.Contains("ticket note")).ToArray();
        Assert.NotEmpty(asking);
        Assert.All(asking, e => Assert.True(e.AsksForNote, e.Id));
    }

    [Fact]
    public void The_port_in_an_answer_is_the_one_on_the_server()
    {
        var problem = ExerciseLibrary.Instantiate(Scripted.First(e => e.Id == "support-vague-report"), 1);
        var port = problem.Checks.First(c => c.Id == "health").Args["port"];
        Assert.Contains($"127.0.0.1:{port}/health", Questions(problem).First(q => q.Id == "screen").Answer);
        Assert.DoesNotContain('{', string.Concat(Questions(problem).Select(q => q.Answer + q.Learned)) + problem.TicketNote!.Example);
    }

    [Fact]
    public void No_braces_are_left_in_what_is_said()
    {
        foreach (var written in Scripted)
        {
            var problem = ExerciseLibrary.Instantiate(written, 7);
            var people = new[] { problem.Interview!.User, problem.Interview.Manager };
            var said = people.SelectMany(p => p.Questions.SelectMany(q => q.NotYet.Select(n => n.Answer).Append(q.Answer).Append(q.Text).Append(q.Learned))
                .Append(p.Name).Append(p.Unknown)).Append(problem.Ticket).Append(problem.TicketNote!.Example)
                .Concat(problem.TicketNote.Points.SelectMany(p => p.Words));
            Assert.All(said, text => Assert.DoesNotContain('{', text));
        }
    }

    [Theory]
    [InlineData("user", "What does the screen say?", "screen")]
    [InlineData("user", "Have you tried rebooting it?", "restart")]
    [InlineData("manager", "Has anything changed since yesterday?", "changed")]
    [InlineData("manager", "do you like your job", null)]
    public void A_typed_question_finds_the_written_one(string who, string text, string? id)
    {
        var (user, manager, _) = People.Of(Scripted.First(e => e.Id == "support-vague-report"), 1);
        Assert.Equal(id, People.ByWords(who == "user" ? user : manager, text)?.Id);
    }

    [Fact]
    public void A_note_is_told_what_it_leaves_out()
    {
        var problem = ExerciseLibrary.Instantiate(Scripted.First(e => e.Id == "support-vague-report"), 1);
        var thin = TicketNotes.Of(problem, "I restarted it and it is fine now.", [])!;
        Assert.DoesNotContain(thin.Points, p => p.Found);
        Assert.NotEmpty(thin.Missed);
        var full = TicketNotes.Of(problem, problem.TicketNote!.Example, Questions(problem).Select(q => q.Answer))!;
        Assert.All(full.Points, p => Assert.True(p.Found, p.Label));
        Assert.Empty(full.Missed);
    }
}
