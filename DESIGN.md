# Design

How Veyra Labs looks and behaves, and why. Read this before adding or changing a screen.

## Direction: a lab manual, wired to real equipment

Veyra Labs is a place to study for long stretches, so it reads like a well set technical manual: paper and ink,
headings in the margin and text set for reading. What makes it ours is that the paper is plugged in. Every piece of work
is a **sheet** with a **port** in its edge, and a **cable** runs from it to the machine it is about.

| Mark | What it is | Where |
| --- | --- | --- |
| Port | One piece of work, drawn as a network socket. Empty is not begun, a light is under way, filled is done | `components/Ports.tsx` |
| Town | Every topic as a building at night, each with its own shape. Its windows light as its work is done. Never one mark per exercise: many equal marks are clutter | `components/Town.tsx` |
| Line | How far one has come where there are too many tasks to show each: one line, a part for each step, filled as far as it is done. The tasks are listed when it is opened | `.step-line` in `run.css` |
| Sheet | The ticket. It has a stub to tear along, where it is taken. The same sheet is on Today, in the list and beside the terminal | `components/Sheet.tsx` |
| Cable | From the sheet to its terminal, and between the days of a study plan. Amber is under way, green is passed | `run.css`, `components/today.css` |
| Room | A place as it looks in 3D, filling the width, with its lamps alive. In the night office a server with open work is lit | `components/RoomPicture.tsx`, `public/places` |

A job with a terminal in the browser is a **job desk** (`terminal/JobDesk.tsx`): the request on its sheet at the left, the
machine in a panel at the right, and what people outside meet below it. A running shift or the network builder has one bar
at the top (`.desk-bar` in `run.css`) with the clock and what can be done now, and every part below it is a `Block`.
Network devices are drawn the same everywhere (`components/Equipment.tsx`), a switch as the plate with its sockets.

Use these marks for work and its state only, never as decoration. The state is always said in words beside them. A new
kind of work gets a port, not a new icon.

**Learning and exploring** (Today, lists, lessons) has air, serif text and places to look at. Today is built the same everywhere
(`components/TodayFrame.tsx`): the next step large and free on the room of that system, then the map of the work and today's
list, then what is open. It reads as a page: **a frame only where something must be kept apart**, such as an exam that starts a
clock. Level, achievements and history are on Progress. Places shows each room the same way, with its jobs below as the fronts
of its servers. **Technical work** (terminal, logs, scripts) has none of that: one bar above
the terminal, no picture, nothing moving unless something happened. The sheet, the port and the cable are what they share.

It is deliberately not a software-as-a-service dashboard or a chat window. That rules out:

- gradients, glows, frosted glass and decorative shadows
- purple and blue product-page styling
- grids of identical rounded cards and pill shapes
- oversized headings and large empty areas
- emoji used as icons

## Shared pieces

What appears on more than one page is one piece, so a change reaches every page. Look here before writing classes for a
button, a title or a frame. If a page needs something a piece cannot do, extend the piece. All are in `components/ui.tsx`
unless a file is named.

| Piece | What it is for |
| --- | --- |
| `Page` | A page with its title, what can be made there and its contents |
| `SettingsFrame` (`settings.tsx`) | A page of settings, with its tabs and the column of its parts |
| `Bench` | Work that fills the window: the task at the left, the machine or logs at the right |
| `Section`, `Block` | A framed part of a page with its name on a strip. `Section` can fold |
| `Sheet` (`Sheet.tsx`) | One piece of work, with the stub where it is taken |
| `Filtered`, `ListAndSheet` | Every list to choose from: filters, order, tags, the list and the open item |
| `ListActions` | New problem, New project and the like, beside the page's title |
| `Modal` | A window over the page |
| `CornerNote` | A message at the foot of the window that waits for an answer |
| `Title` | The name of something on a page, in three sizes. The page's own name is in `Page` |
| `RuledLabel` | The small name of a list, over a line |
| `Button` | Every button. `primary` once per part, `secondary`, `ghost` for what is seldom needed, `danger`, `bare` on a terminal |
| `TextButton` | An action in the middle of words, looking like a link |
| `IconButton` | An action shown as a drawing only |
| `CloseX` | Closes a panel, window or message, at its top right |
| `SettingsButton` (`SettingsButton.tsx`) | From a menu or panel to its own part of Settings |
| `Field` | What is asked for, with its box or list under it |
| `Choice` | One answer of several, as a row to press. The questions of the bank have their own, with a socket |
| `Toggle`, `Tick` | A box to tick, with or without a line of help |
| `SearchField` | The search box |
| `Note` | Words set apart by a rule in the margin. `tone` says what they are |
| `Alert`, `Done` | Something failed, something was saved |
| `Waiting`, `Loading` | A part or a whole page that is still loading. Waiting for a model is `AiWaiting` (`Working.tsx`) |
| `Difficulty`, `Mastery`, `Meter`, `Badge` | Level of a task, a score on its four stages, a plain bar, a small tag |
| `Menu` (`NavMenu.tsx`) | A button that opens a small list under itself |
| `Article`, `Task` (`Prose.tsx`) | The text of a lesson part, and a request with what it asks for. Both make lists and columns from plain lines |
| `Code` (`LessonBlocks.tsx`) | A command or its output, in a block with a named bar |
| `PartList` (`PartList.tsx`) | The parts of a long page, at its side |
| `Checks`, `CheckList` (`places/Checks.tsx`) | What a check of a job found: how many passed, then each, what is still wrong first |
| `TopBar` (`TopBar.tsx`) | The bar at the top, which leaves while one reads on |

## Layout

Everything lines up because a few values are shared and a check measures every page. The browser does the placing; no
script works out positions.

| Rule | Value |
| --- | --- |
| Inset: from a frame's edge to its words, in panels, sheets, rows of a list and bars | `--inset` (`px-(--inset)`). A rule wider than 1px on the left comes out of it |
| Height of a box, list or button in a form or bar | `--control`. A row of `sm` buttons is all `sm` |
| Space between things | Tailwind's steps (4px each). No values in between |
| Column widths | From `Page` (`wide` for lists and work beside a terminal), not set by a page |
| Words in one row | On one line: `items-baseline` for plain words of different sizes |
| A title and its note in a list | `pairs` around `paired` (`index.css`): every row alike, never wrapped by chance |
| Left edges | Things above each other share one edge, or are clearly indented (8px or more) |
| Narrow windows and larger text | Rows wrap. Only code, tables, tabs and drawings scroll sideways |

`web/e2e/zlayout.spec.ts` opens every address the app has, and the screens that appear inside them, at 1366x768, 1464x832,
2560 wide, phone width and with the largest text. It fails on anything wider than the window, cut-off text, overlaps,
edges or tops a few pixels apart, controls off their row or of unequal height, words in one row on different lines, rows of
one list laid out differently, and uneven gaps. Folds that start shut are measured open. A new page is covered by
itself; an address with a part to fill in (`/thing/:id`) needs an example in `e2e/layout/pages.ts`, and a screen that only
appears after a press needs a few lines there. When the check is wrong, mark the element `data-layout="free"` (it places
its own contents) or `"sideways"` (it is meant to scroll), or add a line with its reason to `e2e/layout/exceptions.ts`.

## Type and colour

| Use | Choice |
| --- | --- |
| Headings, tickets, hints, feedback and the learner's writing | Source Serif 4 |
| Controls and labels | Source Sans 3 |
| Terminal, logs and code | JetBrains Mono |

Hierarchy comes from type, spacing and alignment before colour. Every part of a page has a border and a strip with its
name, so it is clear where one ends: `Section` and `Block` in `components/ui.tsx` draw it (`.panel` in `index.css`), and
nothing else does. A panel never holds another panel. The sheet is the one thing on a page without a strip, because it is
the work itself. Corners are nearly square. A note that needs setting apart gets a rule in its left margin.

Whatever can be pressed has an edge or an underline; words alone are never a button. The main step is filled, the other
steps have a border, and what is seldom needed (`ghost`) has a fainter one. A setting beside a button is `boxed`, several
settings share one frame with a name, and groups of buttons in one bar stand further apart than the buttons in a group.
The menu bar, tabs and filters keep their own look. Links in running text stay links.

Every list to choose from is built the same (`Filtered` and `ListAndSheet`). The filters are a quiet column beside it, like
"In this lesson" beside a lesson: a thin line, counts, and no frame. What is chosen is marked on the line and stands as tags
under the search box, with the order beside the box. The list and the open item share one frame that fills the window; only
the list scrolls, its groups fold, and the button of the open item is always in sight. Without room for the column it is one
line above the list. What can be made on a page (New problem, New project) stands beside its title (`ListActions`), never
below the list. A long page of settings has the same column with its parts (`SettingsFrame`).

There is one accent, and it marks what to do next. With the usual one, each system and Operations has its own: pine for
Linux, blue for Windows Server, plum for Rocky Linux and brown for Operations (`data-area` in `index.css`). The name in the
bar always says it too. Someone who picks another accent gets that one everywhere. Green, amber and red mean passed, warning and
failed, and are never the only signal: a tick, a cross or words say the same thing.

The dark theme is the default, with light and sepia alternatives, a choice of accents, higher contrast, and
settings for text size, reading typeface and line spacing.

## Navigation

Two menus stand beside the name as one rack unit, a lit bay for where you are (`components/SideSwitch.tsx`). The first is the operating system, and everything under
its tabs belongs to that system. The second is **Operations**, for work that belongs to none: security and network operations,
networks between sites, and the cloud. Everything has one home. A place, job or lesson that needs one system goes under that
system, and one that needs none, or several, goes under Operations. Nothing is listed under both.

Changing either menu leaves the bar and the frame where they are; only the tabs and the page change, and nothing is loaded
again but the page (`lib/side.ts`). Both start with Today and end with Progress, and going back returns to the page that was
left. Only the chosen side's work is asked for. Work left open on the other side is one quiet line on Today.

Settings belongs to the whole app: it is the gear at the top right, not a tab. Pages that share a tab show each other in a row under the heading. A page earns a place in that row
only when it is its own kind of work: a way of making something is a button, a kind of question is a topic, and the
settings of one activity sit behind a gear link on it. Tabs and their pages are in `web/src/lib/menus.ts`.

Find practice (`/practice`) is the one list of everything there is to do, on every system, by topic, difficulty, kind,
system and what it needs. Practice is listed first and lessons last. It starts with the side you came from, and System can
be set to Any. Its choices are in the address, so any page can link to
"networking, intermediate". A topic with nothing in it is not shown. Topics are in `Learning/SkillAreas.cs`.

What cannot be done without a virtual machine or an AI model carries one label everywhere (`components/Needs.tsx`).

## Themes

Four light themes (Paper, Chalk, Sepia, Mist) and four dark ones (Night, Midnight, Umber, Black), or one of each
switched by the system setting. They only change surfaces and ink, so accents, the pointer, scroll bars and the
terminal (on Match theme) follow. Body text, status colours and accents keep at least 4.5 to 1 contrast on every
surface. Five more carry color in large areas (`web/src/themes.css`): Blueprint, Wren House and Patch Bay (dark), Field Manual
and Daylight (light). Each gives the bar, the strip that names a part of a page, the night in the drawings and the
terminal colors of its own, and its own shade of each system's accent, so Linux stays green, Windows Server blue, Rocky
Linux plum and Operations warm. In Patch Bay and Field Manual the whole bar takes the system's color.

A learner can also make their own theme (Settings, Appearance; `lib/customTheme.ts`). They choose the background, panels,
text, a color for each system, how much of it is in the headings, and the bar. Everything else is worked out from those,
and any color that would be hard to read is moved until it passes, with a note saying so. Right, warning and wrong are
not theirs to choose. A theme is one line of text: it is saved, shared and changed by the AI in that form, and read as
data only. `world-tests/themes.spec.ts` tries thousands of random ones.

A new or changed screen takes its colors from these names, never from a fixed value: `--bg`, `--surface`, `--sunk`,
`--head`, `--line`, `--edge`, `--rule`, `--ink`, `--muted`, `--accent`, `--on-accent`, `--good`, `--warn`, `--bad`, and
`--night-*` (`run.css`) in a drawing. In Tailwind: `bg-surface`, `text-muted`, `border-edge`, `bg-(--night-sky)`.

Appearance choices are saved with the app's data (`/api/preferences`); the browser keeps a copy to draw the
first screen.

## Descriptions

What is being read stands at the height of the eyes, the middle of the window, and not at its top edge: beside every list
(`ListAndSheet`). A job being worked on is different: its request starts at the top, level with the top of the terminal,
so that no empty space stands above it. What a request asks for is a list of numbered steps, and its paths are set as
what is typed (`Task` in `Prose.tsx`). An RHCSA task names its lessons and manual pages (`lib/rhcsaHelp.ts`); a mock exam does not.

## Lessons

A lesson on Linux has a practice machine in a drawer at its side (`components/PracticeDrawer.tsx`, `practice.css`). Shut, a
button under the list of parts opens it; on a small window it waits at the foot, marked Practice. Pulled out, the cable from the lesson runs into the port
and the terminal stands beside the text, at the middle of the window. No server is made before
that. It has the strongest edge on the page, since it is another machine and not more text. "Try it" beside a command types it
and never runs it. Without room for both, it comes up from the foot of the window.

One frame goes around each part of a page, and space keeps apart what is inside. No line between every two rows.

A lesson is an article on the page's own ground, with no box around its text: headings, paragraphs, lists and blocks
share one left edge, and the list of its parts stays at the left. It starts with an overview gathered from the lesson
itself (`Overview` in `LessonPage.tsx`): its summary, its key words and its commands. A command stands in a block with a
named bar, with Try it and Copy, and what it prints is a second block, held back until asked for. Terms are bold in their
sentence, long paragraphs are cut between sentences (`lib/prose.ts`, which changes no word), and nothing folds.
A lesson named in any text is a link, and that lesson offers the way back to the same part. Lessons and their answer keys are written by hand
(`Learning/Content/*.lesson.json`), so they work with no model. The lab partner is the tutor: it is given the lesson on
screen, and a lesson's "explain another way" only fills its message box. Lessons stay open while a problem is being
worked on, like any reference, so they must teach the subject and never a particular exercise's answer.

## Folding, sparingly

Pages are shown open. Something folds only when it is long or rarely wanted, and opening it saves real reading:

- each problem's description on the Problems page, so the list can be scanned by title
- deleted problems at the bottom of the Problems page
- older days in History, and the log of every action in an attempt
- the steps for setting up a VM by hand, a VM's file and host key, and the list of downloaded models
- the evidence behind each investigation answer, and details of finished background work
- a saved hypothesis, which shrinks to one line so the next step stands out

Warnings, errors and whatever the current step needs never fold. A closed heading says what is inside, and what was
opened or closed is remembered in the browser.

A small **?** beside a term explains it. It never holds anything needed to carry on. Text boxes show an example of
what to write; the example must not give away an exercise's answer.

## After the work

A passed machine check is marked quietly: one line in which the server turns from failing to healthy. A finished
investigation or shift shows the attack as a path of joined, numbered steps, and a false alarm says there is none.
Neither is shown before the work is submitted.

Once the server has ended, the review stands in its place beside the score, each part of it a panel (`.review` in `run.css`).

Ctrl+K finds any page, problem, question, lesson, project or investigation. New content must be listed by its own
API so it appears there without being added by hand. The terminal keeps Ctrl+K for the shell.

## Motion

The turning star (`components/Working.tsx`) means that a model is preparing an answer, or that something runs in the background.
Use `AiWaiting` wherever a model is asked. It goes when the first words arrive. Other waits keep the plain spinner.

All motion is CSS (and one short count-up for a new score). There is no animation library.

Motion shows that something arrived, left or opened. It is short, never makes anyone wait, and is turned off by the
system's reduced-motion setting or the one under Settings, Appearance. Two moments get more, because something real changed:

- Taking a ticket carries its sheet from the page to the workbench (`lib/morph.ts`, drawn by the browser).
- A passed check sends power up the seam between the worksheet and the terminal: green when solved, amber when not yet.

The lamps of a room breathe slowly. Everything else stays under 250 ms and moves only opacity and transform. Loading words appear only when something is
actually slow. A score counts up once, when it is earned.

### Answering

What answers the learner's own action is one set, used anywhere (`web/src/cue.css`, `web/src/lib/sounds.ts`): power runs
down a cable, a port lights, a plug that does not fit comes out, and each has a soft sound from one chord. A sound never
says anything the screen does not, and one setting turns them all off. Questions show the reason where they can
(`Questions/pictures.txt`): folders walked, permission bits, what gets through.

## Pointer and scroll bars

The pointer is drawn in the theme's ink and accent: an arrow, and a pen nib over anything clickable. It is a native
cursor image, so it cannot lag. Text boxes and the terminal keep the system text cursor, and the system pointer can
be chosen instead. Scroll bars are square, in the rule colour, with no track.

## Scrolling and shortcuts

Pages scroll smoothly with [Lenis](https://github.com/darkroomengineering/lenis), a small library (about 7 KB
compressed) that is downloaded only when smoothing is on and draws frames only while the page moves. The terminal,
logs and other lists inside a page scroll natively, as does everything when motion is reduced. Under Settings,
Appearance, the learner can choose standard scrolling, how long the glide is, and whether a back to top button shows.

The top bar (`components/TopBar.tsx`) slides out of the window while the page scrolls down. It comes back when the page is
scrolled up a little, when the mouse rests at the top edge and when the keyboard moves into it. It keeps its room in the page,
so nothing under it moves, and the docked lab partner moves with it (`partner/slide.ts`). Whatever sticks to the top of the
window starts below it: `top: calc(var(--bar) + …)`. The 3D places keep the bar as it was.

Paths, commands, addresses and key fingerprints have a copy button that says when it has copied. Secrets, such as a
saved API key, never do.

## The office at night

One page draws the simulated company as a 3D miniature (`web/src/night/`): everything is boxes and canvas textures made
in code. It stays muted and behaves like a place, not a game screen: the only bright thing is what needs attention.
Amber and green on the real racks are always said in words too. It has a plain list view, used by itself where the browser has no
graphics card, and reduced motion stops the rain, blinking and camera moves. The page and three.js are downloaded only
when someone opens it.

## Libraries

A library has to do something the browser cannot do simply, and its cost is measured before it is added. Sizes are
compressed JavaScript, measured in December 2026.

| Library | Verdict | Why |
|---|---|---|
| Radix (dialog, slot) | Kept | Focus handling and accessibility that are easy to get wrong by hand |
| Lucide | Kept | About 3 KB for the icons used |
| three.js | The office at night only | About 275 KB with the scene, downloaded when that page is opened |
| jmespath | Cloud jobs only | The query language of the `aws` command's `--query`. Loaded with those jobs |
| Lenis | Kept | About 7 KB, loaded only when smooth scrolling is on |
| Motion | Removed | About 65 KB for effects that CSS does as well |
| shadcn/ui | Not added | It is code to copy, and the parts in `ui.tsx` already follow its pattern |
| Aceternity UI | Not added | Decorative effects that this design rules out |
| Sonner | Not added | About 10 KB; results already show where the action was, and background work in Activity |
| cmdk | Not added | About 4 KB more than the dialog; six sections do not need a command palette yet |
| TanStack Virtual | Not added | About 13 KB; the log table shows 100 rows at a time and lays out in about 4 ms |
| xterm search add-on | Kept | Find in the terminal; loaded with the terminal |
| Playwright | Development only | Opens every page and drives the main flows; uses the installed Edge, ships nothing |
| assistant-ui | Lab partner only | About 123 KB for the thread, composer and message actions; downloaded the first time the partner opens, not used by the two existing chats |

The larger pages and the terminal load when first opened. Together with removing Motion this took the JavaScript
needed for Today from 1033 KB to 409 KB (before compression).

## The lab partner

One surface in three shapes: a labelled button floating in the bottom right corner (it takes no layout width; terminals keep their last line above it), a panel docked beside the work, and a window that can be put
anywhere. It changes shape in place. Opening runs a spine up the margin and then unrolls it like a page; between
panel and window it lifts, draws in and lands. Only that one element changes size, with the Web Animations API; the
page under the top bar makes room once, after the movement, so the terminal is never re-measured mid-way. Reduced motion changes shape
at once.

It knows the app by looking up only what a question is about (past attempts through the shared problem search, progress, problems, VMs, activity, settings and the short
guide in `Ai/Guide.md`), and each answer lists what was looked up. Change the guide when the interface changes.

Highlighted text, from the page or the terminal, is offered as **Ask about this**, which only puts it in the message box,
after anything already typed. A tip says so until dismissed (never over an exercise), and the **?** beside the panel's title repeats it.

**Succinct answers** asks for a few sentences, sends less of the conversation, and switches thinking off on models that allow it.

It runs only when asked, and the line under its title says what it is reading, with a switch for each part. While a
problem is open it is not given the root cause, checks or unseen hints. **Ctrl+J** opens it and **Esc** closes it.

## Access

Everything works from the keyboard with a visible focus ring, pages fit a phone without scrolling sideways, and
there is a skip link to the content.

## Where it lives

| What | File |
| --- | --- |
| Colours, type, rules, motion, scroll bars | `web/src/index.css` |
| Buttons, pages, sections, dialogs, meters | `web/src/components/ui.tsx` |
| Folding sections and the **?** hints | `web/src/components/disclosure.tsx` |
| Score count and bringing a result into view | `web/src/components/visuals.tsx` |
| Pointer | `web/src/lib/cursor.ts` |
| Appearance preferences | `web/src/lib/prefs.tsx` |
| Smooth scrolling | `web/src/lib/scroll.ts` |
| Lab partner | `web/src/components/partner/`, `web/src/lib/labContext.ts` |
| Copy button | `web/src/components/CopyButton.tsx` |

## The building

`/building` is everything in the app as one office building at night (`web/src/building/`, data from `Building.cs`).
A floor is a kind of content, a window is one item: lit when done, amber with the blind down when started, dark when
not, always said in words as well. Past about 120 items a floor's window stands for several and fills by share. Opening
a floor shows its own front, a room to each topic. It draws only when something changes. A new kind of content is one
entry in `Building.View`. It has a list view, used by itself where there is no graphics card.
