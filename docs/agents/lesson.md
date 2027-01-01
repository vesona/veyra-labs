# Lessons: the standard, and how to add one

**Required reading before you write or change any lesson, in every track.** It records what the owner decided, so that
it is not argued again. Change it only when the owner decides something new.

## The order of a part, and why

**The model is [`rhcsa-grep.lesson.json`](../../src/VeyraLabs.Api/Learning/Content/rhcsa-grep.lesson.json)**, which the
owner accepted. Match its shape and the quality of its writing.

Practical ability is what Veyra Labs is for, and the learner gets there by working things out, not by copying.

| In this order | Field | Why |
| --- | --- | --- |
| 1. What it is: a clear, accurate description, when you would use it, the shape of the command, a tip if there is a real one | `text` | Nobody can use what they cannot picture |
| 2. Commands and options: what each means and how it is used | `list` | The examples need it, so it comes first |
| 3. Two or three examples, each a row that opens to its result and explanation, the first that prints something open, with a usage tip in `see` where one helps | `steps` | Enough to see how the command works. Not one per option |
| Then one "What do you think it prints?", close to the examples | `walk` | Guessing before seeing makes the reader think it through |
| 4. Practice: what to reach, never what to type, easier first; expected result and one way hidden | `goals` | Doing it is what teaches |
| 5. Extra: additional information, closed until wanted | `more` | Kept out of the way. The page adds "Explain it another way" when a model is loaded, and a lesson is complete without it |

A lesson ends with a part called **Mixed practice**: `text` and `goals` only, using only what was taught so far. No goal
says which command or option to use, because choosing is part of the skill.

Leave a section out when it has nothing real to say. No filler tips. Keep the page calm: only the examples and "More
about this" open and close. `then` holds words that only make sense after the examples, and is rarely needed.

## The owner's rules

1. **Nothing untaught without saying so.** A later topic may appear if the text says in a few words what it is and that
   it is not needed yet. Everything a goal needs is explained before it.
2. **Definitions are true everywhere**, not framed around this app. A hint about using the app is short and apart.
3. **The real term first, then what it means.** Options with their long names, where the system has them.
4. **Clarity and accuracy come before simple words.** Ask of every definition what wrong idea a beginner could take.
5. **Explain a term before using it**, also inside a list: say what a match is before `-v` shows the lines without one.
6. **No typing of given commands.** Examples show; goals say what to achieve. Independence first.
7. **Outputs are real and whole.** Copy what the practice server prints, whole lines and not a word of one. A test
   checks that each line shown is printed. Where it is long, show its first lines and say there is more.
8. **Few examples, and a calm page.** At most four examples in a part, set-up lines included (a file written with
   `<<EOF` is one). Files an example or a goal needs can be put there by `machine.setup`.
9. **Never a solution, cause or clue to a task** of the app, in an example or a goal. Examples do not give goals away:
   they use another file or other words.
10. **No wall of text.** No paragraph holds more than 3 pieces of code or 60 words. Do not cut an explanation to fit:
    split it, or show it. A test holds this for lessons with `steps` or `goals` and lists the rest
    (`--filter FullyQualifiedName~No_paragraph --logger "console;verbosity=detailed"`).
11. **`more` is optional.** A learner may never open it, so no goal, question or task depends on it. What is needed goes
    in `text`, `list` or an example, where it is first needed.

### Rules that were misread

| Rule | Bad | Good |
| --- | --- | --- |
| Accurate before simple | "`-i` ignores capitals." | "`-i` (`--ignore-case`): case-insensitive, so `login` and `LOGIN` both match." |
| Define before use | "`-v` inverts the match." | "A line that contains the pattern is a **match**." and then "`-v`: show the lines that are not matches." |
| True everywhere | "A terminal is where you type." | "A **terminal** is a program that takes typed commands and shows what they print." |
| Independence first | "Type `grep ben access.log`. Then type `grep -c ben access.log`." | "Find every line about `ben`." (the command stays hidden) |
| Say what it is | "Look in section 5: `man 5 fstab`." | "Settings files have their own manual pages, in section 5. You do not need this yet." |

## What it rests on

These support the order. None of them proves it for this app.

- Carnegie Mellon, the "doer effect": doing practice went with about six times more learning than reading or watching
  ([CMU](https://www.cmu.edu/news/stories/archives/2015/september/moocs-vs-oli.html)). A link found in course data.
- PRIMM (predict, run, investigate, modify, make): higher scores, a small gain
  ([Sentance and others, 2019](https://doi.org/10.1080/08993408.2019.1608781)).
- Khan Academy: students who mastered more skills gained more
  ([results](https://blog.khanacademy.org/?p=18194)). Their own research, and a link, not proof.
- Red Hat RH124: a topic, an exercise straight away, and a lab at the end of the chapter
  ([course](https://www.redhat.com/en/services/training/rh124-red-hat-system-administration-i)).
- The Odin Project: the shape of a lesson only ([how it works](https://www.theodinproject.com/lessons/foundations-how-this-course-will-work)).

## The shapes

- an example: `{"type": "grep failed access.log", "see": "What it shows.", "output": "real lines", "then": ["..."]}`. A
  `cat file` example also puts that file on the practice server. A key or a press is `"do"` in place of `"type"`; steps
  with a `"do"` among them are a numbered procedure with everything shown, such as the first time in `nano` or `vim`.
- a prediction: `{"command": "grep -c ben access.log", "output": "2", "note": "Why."}`
- a goal: `{"task": "Find every line about ben.", "command": "grep ben access.log", "output": "what it prints", "note":
  "optional"}`
- an example to read, where nothing is typed: `{"name": "Security log", "output": "real lines", "see": "What it shows."}`.
  It opens and closes like a command.
- a judgment goal, such as reading a record, deciding or putting steps in order: `{"task": "Is this account expected?",
  "record": "real lines", "answer": "No, ...", "working": ["One line for each step of the reasoning."]}`. `record` and
  `working` are optional. `answer` and `working` may be lists (lines that start with `- `) and stay hidden until asked for.

`"others"` on a goal with a command holds more versions of it, for "Try another": each a whole goal (`task`,
  `command`, `output`, `note`) with other names and numbers, the same skill, solvable with what the lesson taught, with
  one clear result. A test runs each on a fresh practice server and again in turn.

A goal has `command` with `output`, or `answer`. The practice server runs only what has a command, so a lesson whose
examples are all records and whose goals are all judgments (Windows, support work) needs no server. A record is real:
copy it from the system or a documented format, never invent fields. Put the reader in a new case, not the example's.

**A goal is never a question of "Check yourself" again**, in the same or nearly the same words: the check would then only
ask what was just shown. The two may test the same idea in different situations. A test compares their words, with the
record above the goal. It can't see the same case told in other words, so read the lesson's questions beside your goals.

**Windows commands.** A Windows lesson with `"ownPc": true` is typed on the reader's own PC and is left out of the Linux
practice server test. With `"practiceServer": true` as well, it also has the simulated Windows Server (`web/src/winserver`)
beside it. Then every example and goal with a command says in `"output"` what that server prints, and
`web/world-tests/winlessons.spec.ts` types them all. After changing one, run it with `WRITE=1` and read the new outputs.
With `"practicePc": true` the machine is a Windows 11 PC in no domain (`pc.ts`).
A command the server lacks is added there, with output as Windows prints it. Without `practiceServer` the lesson shows no
terminal and no "Try it". Either way the page says where to type, so no goal says it again.
**No command in such a lesson may change a system's settings**: examples, predictions and goals alike.
It may make or remove files only in a practice folder of the lesson's own, and the lesson then says how to delete that
folder, by its exact name and nothing wider. No test can check this, so check each command, and check what it prints on
a real Windows system.

A goal must work for someone who typed none of the examples or the prediction: it makes what it needs, or the server
already has it (`cat` rows and `machine.setup`).

Tests run every example, prediction and goal, in order, on the practice server. For a lesson with `list` they also hold
the Mixed practice at the end, at most four examples in a part, and no command named in a Mixed practice goal. The other
lessons are still in the older shapes (`exercise`, no `list`) and move to this one when they are rewritten.

## The templates

A lesson file holds words only. Everything that shows more than once comes from one template, so add no markup or layout
of your own. A new kind of block is a new template in the app, used by every lesson that needs it.

| You want | Write | Template |
| --- | --- | --- |
| A paragraph, with new terms | `text`, terms in `**bold**` | `Article` (`components/Prose.tsx`) |
| A list, or things and what each means | lines that start with `- `, as `thing: meaning` | `Article` |
| A command to run, with its output and a question first | a `walk` step: `command`, `output`, `note` | `Code` and `Ask` (`components/LessonBlocks.tsx`) |
| Keys typed inside a program | the same, with `where` | the same |
| A command that the practice server cannot do | `noTry`, a few words | the same, in the bar |
| A command that only works after the ones above it | `"builds": true` | a note beside "Try it" |
| The commands and options of a part | `list` | `Article` |
| Examples that open | `steps` | `DoSteps` (`components/LessonBlocks.tsx`) |
| Additional information, closed | `more` | in `pages/LessonPage.tsx` |
| Things to work out alone | `goals`, or one `exercise` | `Goals`, `YourTurn` (`components/LessonBlocks.tsx`) |
| What the lesson relies on | `before` | `BeforeYouStart` (`pages/LessonPage.tsx`) |
| Code within a sentence | backticks, one command as it is typed | `InlineCode` (`components/ui.tsx`) |
| The shape of a command, with words to replace | `` `cd <path>` ``, `` `<name> <options>` `` | `InlineCode` |
| The parts of one line, each named | `figure` (`prompt`, `command`) | `Named` (`components/Figures.tsx`) |
| A drawing | `figure` | `Drawing` |
| A model to try | `demo` | `Frame` (`components/Demos.tsx`) |

The page gathers two things by itself. **The overview** lists the key words, which are the bold terms, and the commands of
`steps` and `walk`. **The recap** shows each part's key words and its `list` and `then` lists, or its commands when it has no list. So
read both after writing: a word in bold only for stress, or a part without its short list, shows there.

A word to replace is lowercase in angle brackets, with hyphens for spaces: `<new-name>`, never `NAME` or "a path". The
first lesson of a track that uses one says not to type the brackets. A `walk` command never holds one. Text quoted from a
man page or from real output stays as the system prints it.

## The questions

A lesson must prepare the reader for its own questions.

- For each question, name the part that teaches its idea. Show that idea there twice, in two different cases, and let the
  reader try or predict one of them (a `walk` step).
- The question uses a third case. Do not copy it into the text, or the check only tests memory.
- Use no command or term that this lesson or an earlier one has not taught. If a question is the weak part, change it.
- Ask one direct thing, such as "What does this prompt tell you?". No figures of speech.
- Use the real term, and stay short. Not "Capital letters make it a different name" but "Linux commands are
  case-sensitive". The right answer must not stand out by its length or tone.
- `hint` points to the idea or the part, without giving the answer or ruling a choice out.
- Keep a question's `id` and place, so saved results stay true.

**Start** with `.\vl new lesson <id>`: a blank lesson where every `TODO` is yours to write. For Windows add `"os": "windows"`.
Look at `ports.lesson.json` for a finished one.

- In `text`, `**bold**` marks a new term, and only that: never use it to stress a word. A paragraph with lines that start
  with `- ` is a list; when two lines in three are `thing: what it does`, it becomes two
  columns, and the other lines run across both.
- Name another lesson as a link: `the [SSH lesson](/learn/rhcsa-ssh)`. This works in every text of the app except a mock
  exam, and a test fails when a lesson is named without one or the link leads nowhere.
- `before`: what the lesson relies on, shown as "Before you start": `{"lesson": "<id>", "need": "one plain sentence"}`.
  Each lesson must come earlier in the study plan. No links or lesson names in `need`. `[]` says it needs nothing.
- `order` places it in the list. `after`: ids of lessons with a **lower** order.
- `parts`: `title`, `text` (paragraphs), and optionally `walk`: a `command`, its real `output` and a `note`.
  `demo` names a model to try (`web/src/components/Demos.tsx`) and `figure` a drawing (`web/src/components/Figures.tsx`, which
  says how to add one). Draw only what a picture explains better than the text, with the names and numbers the lesson uses.
  `where`, such as `"In vim"`, marks keys typed inside a program instead of at the prompt.
- `machine`: what the practice server beside the lesson needs before it is opened. `setup` are commands run as root, and
  `operations` are steps like a problem's. `names` maps what the lesson calls something to its name on that server
  (`"/dev/vdd": "/dev/vdb"`), and `root: true` says that the lesson works in a root shell. Leave it out when the plain
  server is enough: a file shown with `cat` is placed there by itself. A lesson gets a server when at least half of its
  commands answer there as written, or when it has a `machine`. Only commands that do get a **Try it** button
  (`Learning/LessonMachines.cs`); any other says why in its `noTry`, in a few words, and a test checks that. Windows lessons have none.
- A part's `exercise` is a small goal the learner types after reading it: `task`, one way as `command`, the `output`
  and an optional `note`. Nothing grades it. It uses only what has been taught by then, is another case than the `walk`
  and the checks, and can be done on a fresh practice server (`LessonTryItTests` runs it, unless it opens an editor).
  It is typed by hand, so it uses the practice server's own names, never the ones in `names`.
- `pitfalls`: mistakes that are easy to make with what the lesson teaches, only where there is a real one. Each has
  `wrong` (what goes wrong, one sentence without a full stop), `notice` (how it shows), `avoid` (how to avoid it) and
  optionally `task`, one of the lesson's `practice` ids to try it on. Never name a mock exam or a broken server, and
  never tell what is wrong in a task. They are shown below "Check yourself", which they would otherwise answer, and all together on `/learn/pitfalls`.
- `checks`: `prompt`, `answer`, three `wrong`, and `why`.
- `practice`: ids of problems or projects. `investigations`: investigation ids. At least one of the two, or `jobs`.
- `jobs`: ids of cloud, network and security jobs in `PlaceJobs.cs`, such as `cloud-network`. They count as something to practice.
- `builder: true` links to the network builder.
- `skill` is the row under Progress it counts for. Use a name from `Learning/SkillAreas.cs`; `Learning/SkillNames.cs` lists what
  belongs to each. A second name for the same topic fails a test.
- `drills: true` also links to the networking drills, for skills that need repetition (see `subnets.lesson.json`).

**Test**: `.\vl check` ([testing.md](testing.md)). While writing, these take about a minute. A lesson is built into the app, so
build again to see a change:

```powershell
.\vl run dotnet test tests/VeyraLabs.Tests --filter "FullyQualifiedName~Lesson|FullyQualifiedName~RhcsaWording|FullyQualifiedName~RhcsaPlan|FullyQualifiedName~RhcsaTaughtFirst"
```

`~Rhcsa` alone also plays every RHCSA task and takes more than ten minutes. `LessonTryItTests` compares what a lesson shows with
what the practice server prints; where that server cannot print the same, the command is listed in `TryItDiffers.txt`.

**Traps**

- Command output must be real: run it on a real system, or ask the owner to. Never invent it. For the RHCSA lessons
  `tools/rocky-lessons.py` runs every line on a throwaway Rocky machine and lists what prints differently.
- A part may leave the learner in any folder. If an example needs the home folder, start with `cd`.
- A terminal, a shell, a prompt and a command line are four things. Check a definition against an official source.
- A task after a lesson practices that lesson on things already known. Its ticket says in one sentence what it practices.
- Keys must work in a browser tab. Ctrl+W, Ctrl+T and Ctrl+N never reach the terminal: Ctrl+W closes the tab.
- A Windows lesson's id starts `windows-` and sets `"os"`.
- Say why as well as how.
- Teach the idea, never one problem's answer. See the rule in [learning.md](../learning.md).
- A check should put the reader in a situation and ask what to do or conclude. Each wrong answer is a mistake someone
  would really make, and `why` explains the reasoning.
- Today's "next step" is built from lessons and their `practice` lists (`Services/LearningPath.cs`): a problem in no
  list comes late in the path.

Once its facts are confirmed, record it: `.\vl checked <id> --version "..." --source <link or how>` (see [testing](testing.md)).

**Sources.** The list at the end of a lesson comes from `Learning/lesson-sources.json`: up to three pages the lesson was
checked against, best first, each with a short title. Only official or primary pages, and never one that shows a
task's solution. A lesson with none shows no list. `node tools/lesson-sources.mjs`, on a computer that can reach the
sites, reports pages that no longer open and adds missing titles.
