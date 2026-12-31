# Add a lesson

**Add** `src/VeyraLabs.Api/Learning/Content/<id>.lesson.json`. It is found automatically.

**Start** with `.\vl new lesson <id>`: a blank lesson where every `TODO` is yours to write. For Windows add `"os": "windows"`.
Look at `ports.lesson.json` for a finished one.

- In `text`, `**bold**` marks a new term, which then stands beside its row. A paragraph with lines that start with `- `
  is a list; when every line is `thing: what it does`, it becomes two columns.
- Name another lesson as a link: `the [SSH lesson](/learn/rhcsa-ssh)`. This works in every text of the app except a mock
  exam, and a test fails when a lesson is named without one or the link leads nowhere.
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
