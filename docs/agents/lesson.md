# Add a lesson

**Add** `src/VeyraLabs.Api/Learning/Content/<id>.lesson.json`. It is found automatically.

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
| A real example, typed and explained | `steps` | `DoSteps` (`components/LessonBlocks.tsx`) |
| Things to work out alone | `goals`, or one `exercise` | `Goals`, `YourTurn` (`components/LessonBlocks.tsx`) |
| What the lesson relies on | `before` | `BeforeYouStart` (`pages/LessonPage.tsx`) |
| Code within a sentence | backticks, one command as it is typed | `InlineCode` (`components/ui.tsx`) |
| The shape of a command, with words to replace | `` `cd <path>` ``, `` `<name> <options>` `` | `InlineCode` |
| The parts of one line, each named | `figure` (`prompt`, `command`) | `Named` (`components/Figures.tsx`) |
| A drawing | `figure` | `Drawing` |
| A model to try | `demo` | `Frame` (`components/Demos.tsx`) |

The page gathers two things by itself. **The overview** lists the key words, which are the bold terms, and the commands of
`steps` and `walk`. **The recap** shows each part's key words and its `then` lists, or its commands when it has no list. So
read both after writing: a word in bold only for stress, or a part without its short list, shows there.

A word to replace is lowercase in angle brackets, with hyphens for spaces: `<new-name>`, never `NAME` or "a path". The
first lesson of a track that uses one says not to type the brackets. A `walk` command never holds one. Text quoted from a
man page or from real output stays as the system prints it.

## Practice first, independence first

Practical ability is what Veyra Labs is for, and the learner gets there by working things out, not by copying. **Clarity
comes first; simplicity only supports it.** Each part goes in this order:

1. **What it is** (`text`): a clear, accurate description, when you would use it, the shape of the command, and a tip if
   there is a real one.
2. **Commands and options** (`list`): what each means and how it is used, before anything uses it.
3. **Examples** (`steps`): two or three, each a row that opens to its result and explanation, the first one open, with a
   usage tip in `see` where one helps. Enough to understand the command, not one for every option.
   Then one **"What do you think it prints?"** close to the examples, answer hidden (`walk`).
4. **Practice** (`goals`): what to reach, never what to type, easier first; expected result and one way hidden. Everything
   a goal needs is explained before it. Examples do not give goals away: they use another file or other words.
5. **Extra** (`more`): additional information, closed until wanted. The lab partner's "Explain it another way" is already
   on every part when a model is loaded; a lesson must be complete without it.

A lesson ends with a short part called "Mixed practice": `text` and `goals` only, using only what was taught so far,
and no goal says which command or option to use. Leave any section out when it has nothing real to say. No filler tips.
Keep the page calm: only examples and "More about this" open and close. `then` holds words that only make sense after
the examples, and is rarely needed.

The `output` of an example or a goal is the real, whole output the learner will see, copied from the practice server. The
test only looks for its words, so a wrong result can pass: read each one. Where it is long, show its first lines and say
in the `note` or `see` that there is more.

Words that only make sense after the examples go in the part's `then`. Nothing else on a lesson page opens and closes.

The shapes:

- a step: `{"type": "grep failed access.log", "see": "What happens.", "output": "real lines", "then": ["..."]}`. A key or a
  press is `"do"` in place of `"type"`. Steps with a `"do"` among them are a numbered procedure with everything shown, for
  what cannot be worked out, such as the first time in `nano` or `vim`.
- a prediction: `{"command": "grep -c ben access.log", "output": "2", "note": "Why."}`
- a goal: `{"task": "Find every line about ben.", "command": "grep ben access.log", "output": "what it prints", "note":
  "optional"}`. The page hides the command and the output until each is asked for.

A test runs every step, question and goal, in order, on the practice server.

### Wording

- Give the real term, then say what it means: "`-i` (`--ignore-case`): case-insensitive, so `login`, `Login` and `LOGIN`
  all match". Show an option's long name where Rocky has one.
- **Accuracy comes before simple words.** "Ignores capitals" lets a reader think small letters are not covered. Test every
  definition: what wrong idea could a beginner take from it?
- A term in a list is explained before the list. Say what a match is before saying that `-v` shows the lines without one.
- A definition is true everywhere, not only in this app. A hint about using the app is short and apart from the teaching.
- No paragraph holds more than 3 pieces of code or 60 words. Do not cut an explanation to fit: split it or show it. A test
  holds this for lessons with `steps` or `goals` and lists the rest (`--filter FullyQualifiedName~No_paragraph --logger
  "console;verbosity=detailed"`).
- Each command says what it does, where it stands. Never "make the files first" without saying how and why.
- A terminal, a shell, a prompt and a command line are four things. Check definitions against an official or
  well-known source.
- A part may leave the learner in any folder. If an example needs the home folder, start with `cd`.
- The task after a lesson practices that lesson on things already known, and its ticket says in one sentence what it
  practices.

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
  with `- ` is a list; when every line is `thing: what it does`, it becomes two columns.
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
- `drills: true` also links to the networking drills, for skills that need repetition (see `subnets.lesson.json`).

**Test**: `.\vl check` ([testing.md](testing.md)). While writing, these take about a minute. A lesson is built into the app, so
build again to see a change:

```powershell
.\vl run dotnet test tests/VeyraLabs.Tests --filter "FullyQualifiedName~Lesson|FullyQualifiedName~RhcsaWording|FullyQualifiedName~RhcsaPlan|FullyQualifiedName~RhcsaTaughtFirst"
```

`~Rhcsa` alone also plays every RHCSA task and takes more than ten minutes. `LessonTryItTests` compares what a lesson shows with
what the practice server prints; where that server cannot print the same, the command is listed in `TryItDiffers.txt`.

**Traps**

- Command output must be real: run it on a real system, or ask the owner to. Never invent it.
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
