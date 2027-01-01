# Points, XP and skills

Progress, under "How this is scored", shows this in the app. The rules are `Scoring` in `Services/Checking.cs` and `Services/Progress.cs`.

## A ticket's score, 0 to 100

| Part | Points |
| --- | --- |
| Share of the conditions that needed work and are met | up to 100 |
| Each thing you broke, once the task is done (always in a mock exam) | -15 |
| Hints | nothing off: the card lists how many |
| Cause named wrong | -10 |
| "Not sure" about the cause | -5 |

Unresolved work scores at most 40. An investigation is the share of right answers, with the same cap.

XP and skill scores count a hinted solve as the score less 10 for each hint, as when hints came off the score. Scores
saved by earlier versions stay as they are.

## XP and level

- XP only for resolved work: difficulty × score ÷ 2.
- A bonus of difficulty × 25 for no hints, nothing broken and no points lost on the cause.
- Solving something again pays a quarter.
- Level n starts at 100 × (n−1)² XP.
- A SOC shift with fewer than four companies earns less.

## Skill scores

A score is out of everything there is to do in that area, so 100 means all of it. Skills rise slowly by design.
Each system has its own score, and RHCSA is scored apart.

One topic is one row under Progress, whatever a task is called: cron, `at` and timers are all Scheduled jobs. Earlier versions
had narrower rows, such as DNF, Swap or Users. Answers and results saved then count in the joined row (`Learning/SkillNames.cs`).

| Item | Worth |
| --- | --- |
| Ticket, project, investigation, job | difficulty × 5, times your score |
| Mock exam | difficulty × 5, split evenly over its tasks |
| Lesson check | 2 on the first go, 1 if passed later |
| Question or drill | 1, or half with a hint |

- Your best result stands.
- Each mock exam task is an item of its own. It counts for the skills of the lessons listed for it, and a task you pass
  counts even if you missed others. XP still needs the whole exam. Progress counts
  these tasks on their own, in the line under a skill's bar. The bar holds the work practiced one by one.
- Failing something you had solved halves it until you solve it again.
- A wrong answer to a question takes its point back.

## Other numbers

- The streak counts days in a row with a submitted attempt.
- Time practiced counts at most two hours for one attempt, without the time its clock was stopped
  ([grading.md](grading.md#the-clock)).
