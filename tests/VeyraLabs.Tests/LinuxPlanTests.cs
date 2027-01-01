using System.Text;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using VeyraLabs.Api.Exercises;
using VeyraLabs.Api.Learning;
using Xunit;

namespace VeyraLabs.Tests;

/// <summary>A learner who follows the plan from zero meets the lesson before the task that needs it.</summary>
public class LinuxPlanTests
{
    // A misspelled id would drop off the step without a word, so every one has to exist.
    [Fact]
    public void Every_id_in_the_plan_exists_once()
    {
        var library = new ExerciseLibrary();
        var lessons = LinuxStudy.Plan.Days.SelectMany(d => d.Lessons ?? []).ToArray();
        var tasks = LinuxStudy.Plan.Days.SelectMany(d => d.Tasks ?? []).ToArray();
        Assert.All(lessons, id => Assert.Equal("linux", LessonLibrary.Find(id)?.Os));
        Assert.All(tasks, id => Assert.True(library.Find(id) is { Os: "linux", Exam: null, ComingSoon: false }, id));
        Assert.Equal(lessons.Distinct(), lessons);
        Assert.Equal(tasks.Distinct(), tasks);
    }

    // The app's own links from a task to its lesson, and from a lesson to what it builds on, never point ahead.
    [Fact]
    public void Nothing_in_the_plan_comes_before_what_it_builds_on()
    {
        var read = new HashSet<string>();
        var planned = LinuxStudy.Plan.Days.SelectMany(d => d.Lessons ?? []).ToHashSet();
        foreach (var step in LinuxStudy.Plan.Days)
        {
            foreach (var id in step.Lessons ?? [])
            {
                Assert.All(LessonLibrary.Find(id)!.After, prior => Assert.True(read.Contains(prior), $"{id} comes before {prior}"));
                read.Add(id);
            }
            foreach (var task in step.Tasks ?? [])
                Assert.True(LessonLibrary.For("linux").Any(l => read.Contains(l.Id) && l.Practice.Contains(task)), $"no lesson read by then practices {task}");
        }
        Assert.Subset(planned, read);
    }

    // A command named is not enough for these: the lesson has to show this use of it.
    private static readonly string[] Forms = ["-aG", "daemon-reload", "enable --now", "passwd -u", "usermod -s", "chmod 2", "chmod +x", "chmod g+", "netplan apply"];

    /// <summary>Every command in a task's solution is named in a lesson read by its step. A goal does not count: it names no command.</summary>
    [Fact]
    public void Every_command_of_a_solution_has_been_read_about()
    {
        var library = new ExerciseLibrary();
        var read = new StringBuilder();
        var early = new List<string>();
        var number = 0;
        foreach (var step in LinuxStudy.Plan.Days)
        {
            number++;
            foreach (var lesson in step.Lessons ?? []) RhcsaTaughtFirstTests.Collect(lesson, read);
            var known = read.ToString();
            foreach (var id in step.Tasks ?? [])
            {
                var solution = library.Find(id)!.Solution;
                // A solution edits a file with sed, which the learner does by hand in the editor.
                var byHand = solution.Select(line => line.Replace("sed -i", "nano"));
                early.AddRange(Forms.Where(form => solution.Any(line => line.Contains(form)) && !known.Contains(form))
                    .Select(form => $"step {number}, {id}: no lesson so far shows \"{form}\""));
                foreach (var word in RhcsaTaughtFirstTests.CommandsOf(byHand))
                    if (!Regex.IsMatch(known, $"(?<![A-Za-z0-9_-]){Regex.Escape(word)}(?![A-Za-z0-9_])"))
                        early.Add($"step {number}, {id}: no lesson so far names \"{word}\"");
            }
        }
        Assert.True(early.Count == 0, string.Join('\n', early.Distinct()));
    }
}
