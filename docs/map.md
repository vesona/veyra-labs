# Code map

One page on where things are. Two programs make up the app: a **server** in C# (`src/VeyraLabs.Api`) and the **pages**
in TypeScript (`web/src`). A second repository next to this one, `Veyra`, holds the practice server and its faults.

## Server: `src/VeyraLabs.Api`

| Folder or file | What it does |
|---|---|
| `Mine` | **Your own code.** Problems, questions, lessons and API addresses you add |
| `Program.cs` | Starts the app. Its `api.Map...` lines lead to the addresses the pages call, which live beside the code they use (`AttemptApi.cs`, `LabApi.cs`); the few that belong to no one part are in `GeneralApi.cs`. `LocalGuard.cs` is what every request passes first, `Contracts.cs` the shared request and answer types |
| `Exercises` | The problems: one file each in `Content`, and the C# that loads them |
| `Services` | What happens with a problem: start, check, hint, score, walk through |
| `Questions`, `Learning` | Multiple-choice questions and lessons ([how they work](learning.md)) |
| `Investigations`, `Soc` | Security cases and alert shifts |
| `Drills`, `Preferences` | Timed number drills, and settings |
| `Data` | Saves your progress |
| `Labs` | Real virtual machines (VMware). Skip until you need it |
| `Ai` | The optional local AI model. Skip until you need it |

## Pages: `web/src`

| Folder | What it does |
|---|---|
| `mine` | **Your own pages** |
| `pages` | One file for each screen |
| `components` | Pieces that several screens use |
| `lib` | Talking to the server, menus, settings, themes |
| `night`, `building` | The 3D office at night, and the whole app drawn as a building |
| `cases`, `secops`, `places` | The other 3D places (`places` is what they share) |
| `winserver` | The practice Windows Server: its cmdlets and jobs (`jobs.ts`), graded in the page |
| `cloud` | The practice AWS account: its data (`model.ts`), the operations that change it, the `aws` command and the jobs (`jobs.ts`), graded in the page |
| `networks` | Practice networks of routers, switches (VLANs and trunks, `vlans.ts`) and computers: packets followed there and back (`packets.ts`), OSPF, BGP and tunnels, the router’s command line (`ios.ts`), the map, and the jobs (`jobs.ts`), graded in the page |
| `security` | The practice Ubuntu servers for security work: a machine (`machine.ts`, `services.ts`), its commands, nginx, zone files and mail checks (`mail.ts`), and the jobs (`jobs.ts`), graded in the page |
| `terminal` | What `cloud`, `networks` and `security` share: the Bash line reader, text commands, the editor and the request beside the terminal |
| `site`, `world` | The rules behind those places, with no drawing |
| `stage`, `screens`, `office2d` | Placing 3D objects, computers and the shared desktop, the flat picture on the first page |
| `games` | The small games on the desktops |

## The Veyra repository, `..\Veyra\src\Veyra.Labs`

`Environments` says how each fault is made and checked on a Linux or Windows machine. `Simulated` is the pretend
server: its files, services and commands.

## You can ignore

`node_modules`, `bin`, `obj`, `wwwroot` (built files), `web/bench` (speed measurements), `tools` (below) and
`docs/agents` (for AI agents), `demo`, `deploy` and `PROGRESS.md` (history). Tests are in `tests`, `web/e2e`, `web/world-tests` and
`web/tests-stage`.

## Tools for trying the app

`.\vl drive` plays the running app from the command line: [drive.mjs](../tools/drive.mjs), with its parts in `tools/lib`
(`app.mjs`, `studio.mjs`, `places.mjs`). A screen lets it read and set its state through `dev(...)` in
[dev.ts](../web/src/lib/dev.ts), which is not in a release build.

## How one problem goes from its file to your score

Take `Exercises/Content/inventory-wrong-port.exercise.json`.

1. **Load.** At startup `ExerciseLibrary` in [Definitions.cs](../src/VeyraLabs.Api/Exercises/Definitions.cs) reads every
   problem file. `"extends": "inventory"` fills in the parts in `Exercises/Bases/inventory.json`.
2. **List.** The Problems screen ([ProblemsPage.tsx](../web/src/pages/ProblemsPage.tsx)) asks for `/api/exercises`.
3. **Start.** `StartAsync` in [AttemptStart.cs](../src/VeyraLabs.Api/Services/AttemptStart.cs) makes a practice server, applies
   the problem's `operations` to break it, and confirms that it really is broken.
4. **Work.** [AttemptPage.tsx](../web/src/pages/AttemptPage.tsx) shows a terminal. What you type goes through
   [TerminalHub.cs](../src/VeyraLabs.Api/TerminalHub.cs) to the server from step 3.
5. **Press the button.** `act('submit', …)` in [AttemptPage.tsx](../web/src/pages/AttemptPage.tsx) posts what you
   wrote to `/api/attempts/{id}/submit`. The line that receives it is in [AttemptApi.cs](../src/VeyraLabs.Api/Services/AttemptApi.cs).
6. **Check.** `SubmitAsync` in [AttemptSubmit.cs](../src/VeyraLabs.Api/Services/AttemptSubmit.cs) runs the problem's
   `checks`. A check looks at the machine, never at the commands you typed. To stop here in a debugger, put the
   breakpoint on the line with `RunChecksAsync`.
7. **Score.** `Scoring.Score` in [Checking.cs](../src/VeyraLabs.Api/Services/Checking.cs) turns the results into a score.
8. **Debrief.** `DebriefFor`, below `SubmitAsync`, gathers what was hidden until now: the cause, the solution and, for a
   ticket note, what the note may be missing. It is saved with the attempt, and the page shows it.

## Lessons, questions and people

| To follow | Data | Server | Page |
|---|---|---|---|
| A lesson and its check | `Learning/Content/<id>.lesson.json` | `LessonService.View` and `Check` in `Learning/Lessons.cs` | `pages/LessonPage.tsx` |
| A question | `Questions/*.txt` | `Questions/QuestionBank.cs` reads them, `QuestionService.cs` picks them | `components/Questions.tsx` |
| Asking about a ticket | `Exercises/People.json`, or `interview` in a problem's file | `Services/People.cs` | `components/TicketPeople.tsx` |
| Feedback on a ticket note | `ticketNote` in a problem's file | `Services/TicketFeedback.cs` | `components/NoteFeedback.tsx` |

Paths under Server are in `src/VeyraLabs.Api`, and under Page in `web/src`. How to add one of each is in
[agents](agents), written for AI agents and just as usable by you. Changes to try are in
[practice-ideas.md](practice-ideas.md).

How the pretend server runs a line, and how work is checked: [code/simulated-server.md](code/simulated-server.md).
How a 3D model is built and how the night office fits together: [code/3d-places.md](code/3d-places.md).

## Three good places to start reading

1. [Mine/MyContent.cs](../src/VeyraLabs.Api/Mine/MyContent.cs): a whole problem, question and lesson, short enough to
   read in a few minutes. [CONTRIBUTING.md](../CONTRIBUTING.md) walks you through adding one.
2. [Checking.cs](../src/VeyraLabs.Api/Services/Checking.cs): how a score is worked out, in plain C#.
3. [AttemptStart.cs](../src/VeyraLabs.Api/Services/AttemptStart.cs) and [AttemptSubmit.cs](../src/VeyraLabs.Api/Services/AttemptSubmit.cs): they are the
   heart of the app.

A first change that needs no TypeScript: add a question or a problem in `Mine`, then run `.\vl check`.
