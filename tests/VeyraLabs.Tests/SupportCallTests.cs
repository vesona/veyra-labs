using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Services;

namespace VeyraLabs.Tests;

public class SupportCallTests
{
    private static ExerciseDefinition[] Scripted =>
        [.. new ExerciseLibrary { Chosen = () => "linux" }.All.Where(e => e.Interview is not null)];

    [Fact]
    public void An_offered_question_typed_as_written_is_that_question()
    {
        foreach (var written in Scripted)
        {
            var (user, manager, _) = People.Of(written, 1);
            foreach (var person in new[] { user, manager })
                Assert.All(person.Questions, q => Assert.Equal(q.Id, People.Exact(person, q.Text.ToUpperInvariant())?.Id));
        }
    }

    [Theory]
    [InlineData("Is the outbox empty now?", true)]
    [InlineData("Still the same?", true)]
    [InlineData("Has it gone yet", true)]
    [InlineData("What do you know about it?", false)]
    public void Asking_how_it_is_now_is_noticed(string text, bool expected) => Assert.Equal(expected, People.AsksHowItIsNow(text));

    [Fact]
    public void Trying_it_before_the_job_is_done_still_counts_as_asked()
    {
        var problem = ExerciseLibrary.Instantiate(Scripted.First(e => e.Id == "support-printer-moved"), 1);
        var halfway = problem.Interview!.User.Questions.Single(q => q.Id == "try").NotYet.Last().Answer;
        var told = TicketNotes.Of(problem, problem.TicketNote!.Example, [halfway])!;
        Assert.DoesNotContain(told.Missed, q => q.Id == "try");
        Assert.All(told.Points, p => Assert.True(p.Found, p.Label));
    }

    [Theory]
    [InlineData("support-reset-by-phone", "What you refused", "I did not move the codes.")]
    [InlineData("support-reset-by-phone", "What you refused", "His account stays locked.")]
    [InlineData("support-printer-moved", "What they saw", "The jobs just waited.")]
    [InlineData("support-slow-laptop", "How you know it works", "Tomas restarted and the spreadsheet opened straight away.")]
    [InlineData("support-vpn-certificate", "What you changed", "Put the new name in client.conf.")]
    public void Plain_ways_of_saying_a_point_are_found(string id, string label, string note)
    {
        var problem = ExerciseLibrary.Instantiate(Scripted.First(e => e.Id == id), 1);
        Assert.True(TicketNotes.Of(problem, note, [])!.Points.Single(p => p.Label == label).Found);
    }

    [Fact]
    public void Every_example_note_holds_its_own_points()
    {
        foreach (var written in Scripted.Where(e => e.TicketNote is not null))
        {
            var problem = ExerciseLibrary.Instantiate(written, 1);
            Assert.All(TicketNotes.Of(problem, problem.TicketNote!.Example, [])!.Points, p => Assert.True(p.Found, $"{problem.Id}: {p.Label}"));
        }
    }

    [Theory]
    [InlineData("support-reset-by-phone", "manager", "Can you come to the desk with your badge?", "unlock")]
    [InlineData("support-reset-by-phone", "user", "Can you come to the desk with your badge?", "badge")]
    [InlineData("support-reset-by-phone", "user", "Can you confirm the request?", "callback")]
    [InlineData("support-printer-moved", "user", "Did the power go out recently?", "since")]
    [InlineData("support-vpn-certificate", "user", "Can other people connect?", "others_at_home")]
    public void Obvious_questions_find_an_answer(string id, string who, string text, string question)
    {
        var (user, manager, _) = People.Of(Scripted.First(e => e.Id == id), 1);
        Assert.Equal(question, People.ByWords(who == "user" ? user : manager, text)?.Id);
    }
}
