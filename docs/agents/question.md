# Add a question

**Start** with `.\vl new question <id> <skill>`, which appends to one file in `src/VeyraLabs.Api/Questions/`: `bank.txt` (Linux and security) or `windows.txt` (Windows
Server). Add under the `# skill` heading it belongs to, never under a new name for the same topic (`Learning/SkillNames.cs`). No code.
Put backticks around commands, paths and output, also when they are a whole answer: they are then set in the terminal's type.

```
= unique-id 2
? The question
+ The right answer
- A wrong one
- Another
- A third
h A hint that does not give it away
e Why the answer is right
```

## Write a good one

This covers every question in the app: these files, lesson checks, practice problems, investigations and projects.
The examples are made up. Words follow [writing.md](../writing.md): the real term, explained the first time.

**1. Ask one direct thing.** A reader should be able to answer before seeing the choices.

- Before: `One server's clock is off and you have two logs, so what about that?`
- After: `One server's clock is ten minutes fast. What goes wrong when you compare its log with another's?`

**2. Make them use it, not recite it.** Give a short situation and ask what happens, what is wrong or what to do next.
A plain definition is fine now and then, for a new term.

- Before: `What is a UPS?`
- After: `The power drops for two minutes and the server stays up, but the monitoring screen goes dark. What was
  not plugged into the UPS?`

**3. Wrong answers are real mistakes.** Use what a learner would really believe: the neighbouring command, the right
idea in the wrong place, the step that is often forgotten. All four are the same kind of thing. Three silly ones
teach nothing.

- Before (for "which device passes traffic between two networks"): `A monitor`, `A keyboard`, `A cable`
- After: `A switch`, `An access point`, `A patch panel`

**4. Nothing gives the answer away.** The right answer is not the longest or the most careful one, does not repeat a
word from the question, and is not the only one without `always` or `never`. No `all of the above`.

- Before: `+ Usually the cached copy, until its lifetime runs out` against `- DNS is broken`
- After: give the wrong answers the same length and care, such as `The other PC keeps records until it restarts`

**5. A hint starts the thinking and does not finish it.** Point at the idea, or at what to look at. It must not name
the answer, or let someone guess it who does not know it.

- Before: `It is the command whose name is short for "disk free".`
- After: `Separate what is used by files from what is left on each file system.`

**6. Say why.** `e` gives the reason, and where one wrong answer is tempting, why it is wrong.

- Before: `e Because that is how logs are.`
- After: `e Each server stamps its log with its own clock, so events seem to happen in the wrong order.`

**7. Ask only what the topic has taught.** A question after a beginner lesson must not need a later one.

- Before: asking about ACLs after the first lesson on permissions
- After: asking about owner, group and others, which that lesson showed

### Difficulty

Judge it for someone who has just learned the topic. Most questions should make them stop and think, with no trick.

| Number | It takes | Example |
|---|---|---|
| `1` | one fact, quickly, with wrong answers that are still believable | What does a UPS do in a power cut? |
| `2` | applying one idea to a situation, or telling two near things apart | A printer works from one PC and not from another. What do you compare first? |
| `3` | reading output or joining two or three facts from the topic | A given listing and user: can they delete the file, and why? |

Aim for about this mix in ten: beginner topics four `1`, five `2`, one `3`; middle topics two, six, two; advanced
topics one, five, four. A `3` is never trivia or an unusual switch, and reads as clearly as a `1`.

### Why

- Choices that compete with the right one make practice help later recall of related facts too
  ([Little and Bjork](https://bjorklab.psych.ucla.edu/wp-content/uploads/sites/13/2017/01/LittleBjorkMC2014.pdf)).
- Ask for application, cover the choices to test the question, and remove clues from length and wording
  ([item-writing guide, UConn after NBME](https://health.uconn.edu/faculty-development/wp-content/uploads/sites/69/2017/06/constructing_written_test_questions.pdf)).
- Short stems, plausible choices of one shape, no "all of the above"; about three choices are enough if each is real
  ([CMU METALS summary of Haladyna and others](https://metals.hcii.cmu.edu/wp-content/uploads/2019/12/How-to-Write-a-Multiple-Choice-Question-According-to-the-Research.pdf)).
  The app uses four.
- Challenging but answerable, without tricks ([Washington University](https://ctl.wustl.edu/designing_multiple_choice_questions/)).
- Hints make people more willing to test themselves, but one that lets them guess takes away the gain
  ([Vaughn and Kornell](https://pmc.ncbi.nlm.nih.gov/articles/PMC6757086/)).
- Feedback after answering adds to the gain and stops wrong choices from sticking
  ([Butler and Roediger](https://pubmed.ncbi.nlm.nih.gov/18491500/)).
- The Red Hat exam is all practical work ([EX200](https://www.redhat.com/training/courses/ex200/examobjective)), so
  questions support the tasks and do not replace them.

The mix in ten is our own choice, not a research result.

## Files and rules

**Read them all**: `.\vl questions` prints every question the app asks, from the bank, lessons, practice problems,
investigations and the places, with the right answer marked and the file and line. Give words to search for them,
`--from bank` for one kind, `--out questions.txt` for a file, or `--hide-answers` to read them without the answers.
The web ones need `npm ci` in `web` once.

**Test**: `.\vl check` ([testing.md](testing.md)).

**Traps**

- RHCSA daily recall is in `rhcsa.txt`. A line `d 3` puts the questions after it on study day 3, and new questions are asked
  in day order. When lessons move in `rhcsa.plan.json`, move these lines too. Once a lesson of the plan is passed, a set
  starts with missed questions, then new ones of the latest day, then reviews with the best known last.
- `@lesson-id` on the `=` line names the lesson that teaches the answer, as in `= my-id 2 @rhcsa-files`. The lesson's
  page asks those, and on the RHCSA plan the mix asks only lessons passed, or the first one before any is. A new
  RHCSA question needs it, or the mix leaves it out until answered in its topic.
- Difficulty is 1 to 3. Exactly three wrong answers. `e` comes last: it closes the question.
- The hint must not contain the answer's words. No two questions of a skill share an answer.
- A Windows question's id starts `win-`, a Rocky Linux one (`rocky.txt`) `rocky-`.
- A fault name after the number (`access`, `service`, `hosts`, `value`, `program`, `member`, `folder`, `timer`,
  `script`, `owner`, `rival`, `dropin`, `unit`, `firewall`, `sources`; several with commas) hides the question while a
  problem with that fault is open. A `!` after it does the same for investigations.
- Check the fact against the man page or vendor documentation. Do not write it from memory alone.

Once its facts are confirmed, record it: `.\vl checked <id> --version "..." --source <link or how>` (see [testing](testing.md)).
- To draw the reason once it is answered (folders, permission bits, what gets through), add a line to `pictures.txt`. It must say nothing the explanation does not.
