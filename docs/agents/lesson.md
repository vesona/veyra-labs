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
| Code within a sentence | backticks, one command as it is typed | `InlineCode` (`components/ui.tsx`) |
| The shape of a command, with words to replace | `` `cd <path>` ``, `` `<name> <options>` `` | `InlineCode` |
| The parts of one line, each named | `figure` (`prompt`, `command`) | `Named` (`components/Figures.tsx`) |
| A drawing | `figure` | `Drawing` |
| A model to try | `demo` | `Frame` (`components/Demos.tsx`) |

A word to replace is lowercase in angle brackets, with hyphens for spaces: `<new-name>`, never `NAME` or "a path". The
first lesson of a track that uses one says not to type the brackets. A `walk` command never holds one. Text quoted from a
man page or from real output stays as the system prints it.

## Teach by doing

A part teaches in this order: say what the thing is and why you would want it (`text`), have the learner do it one small
step at a time (`steps`), name the parts once they have seen them (a step's `then`, beside its output, or the part's
`then`), and let them do something slightly different alone (`exercise`). Lists of options come after the doing.

A step is `{"type": "ls -l", "see": "What happens, in a sentence.", "output": "real lines", "then": ["..."]}`. For
anything that is not a line at the prompt, use `"do": "Hold Ctrl and press O."` in place of `type`. A test types every
step, in order, on the practice server.

No paragraph holds more than 3 pieces of code or 60 words: make a list of it, or teach one piece at a time. A test holds
this for lessons with `steps` and lists the rest (`--filter FullyQualifiedName~No_paragraph --logger
"console;verbosity=detailed"`).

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

- In `text`, `**bold**` marks a new term, which then becomes one of the lesson's key words. Never use it to stress a
  word. A paragraph with lines that start with `- `
  is a list; when every line is `thing: what it does`, it becomes two columns.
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

**Test**: `.\vl check` ([testing.md](testing.md)).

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
