# Decisions

Why Veyra Labs is built and tuned the way it is. Add an entry when a real decision is made: the problem, what was
chosen, what else was considered, why, what it costs, what was measured, and where to look. Where something was not
written down at the time, the entry says **not recorded**. Do not fill such a gap with a guess.

**Version** says who has the change: *0.5.0* shipped in that version. Entries marked *unreleased* were written before
0.6.0 and have shipped since, except the trials that were not taken.

**The test computer.** Measurements were taken on one Windows PC with an RTX 4070 Ti Super and a 3440-wide 165 Hz
screen, in Edge, unless an entry says otherwise. Its graphics card was often shared with other programs, so single runs
differ by up to a third, sometimes double. Nothing was measured on a laptop or on built-in graphics.

## Change records

### A model asks questions about a record and never scores it (unreleased)

- **Problem.** Writing down a change is part of the job, and the app cannot judge free text by itself.
- **Chosen.** A loaded model returns at most three questions. Beside them the app lists what it saw change on the
  machine, and names empty boxes itself. Nothing is graded or written for the learner.
- **Why.** A small model misses things. The list of changes and the empty boxes are facts, so they do not depend on it.
- **Cost.** A restart or reload leaves no difference on the machine, so it is in neither the list nor the questions.
- **Measured.** Gemma 4 12B QAT, 10 written records. Going through each change before asking caught a left-out group
  change and a restart that was claimed but not shown, which the first prompt missed. One run each, so no rate.
- **Where.** `Services/ChangeRecords.cs`.

## Controller

### A controller walks the room, and works the screens like a mouse (unreleased)

- **Problem.** The 3D places needed a mouse and keyboard.
- **Chosen.** In the room, the sticks write to `web/src/places/drive.ts`, which every walked place reads, and the
  buttons press the same keys the keyboard does. Over the room (menu, phone, computer, talk) `places/pad/screen.ts`
  gives a pointer and D-pad movement between buttons.
- **Considered.** Teaching every screen about controllers by itself. That is a change in each panel, and a new panel
  would be missed.
- **Trade-off.** Something new over a room has to be a dialog, or carry `data-pad-screen`, to be seen. Typing still
  needs a keyboard.
- **Measured.** Nothing on frame rate. With no controller plugged in, a place does one empty check a frame.
- **Where.** `web/src/places/pad/`.

### Fingers walk the same way the controller does (unreleased)

- **Problem.** A tablet has no keys or mouse, so the 3D places could not be walked.
- **Chosen.** `places/touch.ts` draws a stick and a Use button over the room. The stick writes to `places/drive.ts`,
  like a controller, so each kind of room needs only a few lines. It shows where the main pointer is a finger, or from
  the first touch. The night office already looked and took taps by touch, so it only gets the stick and the button.
- **Trade-off.** No running by touch. A sentence that names a key has to say something else on a tablet
  (`fingers()`, `keyAfter()`).
- **Where.** `web/src/places/touch.ts`, `touch.css`, `components/TouchKeys.tsx`.

### The controller also works the ordinary pages (unreleased)

- **Problem.** It was only read inside a 3D place, so reaching one still needed a mouse.
- **Chosen.** On every other page, the page itself is the screen for `places/pad/screen.ts`: B goes back, and LB and
  RB change the page in the top menu. `places/pad/connect.ts` fetches the code only once a controller is there.

## The network builder

### Its own file beside the shared site model (unreleased)

- **Problem.** The site model holds one switch. A network somebody builds needs several, with cables between any two
  ports and a router with its own networks.
- **Chosen.** `web/src/site/wired.ts`, which reuses the site model's switch settings, so the switch console works on it.
- **Considered.** Changing `site/model.ts` to hold many switches. That touches the warehouse, the network shift and
  change night for no gain to them.
- **Trade-off.** Two ways of asking what reaches what. Join them if a place ever needs several switches.

## Performance

### Each room is drawn once a frame, not twice (unreleased)

- **Problem.** The soft contact shadows in corners drew every shape in the room a second time, to learn how far away
  each pixel is and which way it faces.
- **Chosen.** Read both from the first drawing in one small extra step (`web/src/places/nearness.ts`).
- **Why.** About half the draw calls, which is work for the processor, so it should matter most on weaker computers
  (not tested on one).
- **Trade-off.** More of our own code around three.js's shadow pass. The first version cost more graphics card time
  than it saved; smaller number formats for the in-between pictures fixed that.
- **Measured.** Processor time per frame about 1.2 to 3.2 ms before, 0.7 to 1.6 ms after. Card time the same in the
  five rooms timed. Pictures looked the same.
- **Where.** `81d4a70`, together with `fdac039`. They only make sense together.

### Lamps that cannot reach a pixel are skipped (0.5.0)

- **Problem.** Every pixel added up all 20 to 35 lamps in the room, most of them too far away to matter.
- **Chosen.** Skip a lamp's shine where it cannot reach (`web/src/places/lean.ts`).
- **Measured.** The room-drawing step got 22 to 25% cheaper (data hall 5.3 to 3.9 ms, warehouse 2.2 to 1.75 ms). The
  whole frame gained much less, about 0.1 ms, because finishing effects cost the same whatever the room holds.
- **Where.** `928fe9f`.

### Small, still lamps in the data hall are worked out once (unreleased)

- **Problem.** Eight small lamps that never change were computed again for every pixel of every frame.
- **Chosen.** Compute their light once into a grid when the room is built (`web/src/night/bake.ts`, already used
  in the basement).
- **Considered.** Leaving them as live lamps. Baked light has no shine on floor and glass.
- **Why.** The lost shine included a glint that looked like a ball of light floating in the aisle. The owner compared
  pictures and preferred it without.
- **Trade-off.** Only works for lamps that never move, dim or change color.
- **Measured.** About 0.4 to 1 ms less card time on High, in that room only.
- **Where.** `c4009dd`.

### Nothing may change while somebody walks or waits (unreleased, part 0.5.0)

- **Problem.** The picture visibly changed during play: detail appeared near cabinets, shadows moved between lamps,
  reflections arrived late, and an automatic setting lowered and raised quality.
- **Chosen.** Make all detail before the room is shown, give each aisle two fixed shadow lamps, take reflections before
  the first frame, and never change quality during play. The level is picked for the computer and only the player
  changes it; a slow place gets one suggestion.
- **Considered.** Keeping automatic quality, which holds the frame rate on slow computers.
- **Why.** A visible change breaks the sense of being there, and it was noticed immediately in play.
- **Trade-off.** More work and memory up front; a slow computer stays slow until the player lowers the setting.
- **Where.** `77441d2` (quality, 0.5.0), `dfa21ec` (data hall, unreleased).

### A place is prepared before it is entered (0.5.0)

- **Problem.** The first visit froze (data hall 11.6 s, others 3.3 to 5 s), and looking around stuttered the first time
  because shapes, pictures and shaders were sent to the graphics card only when first seen.
- **Chosen.** Build shaders ahead and in parallel, draw everything once behind a loading screen, and start on an Enter
  button.
- **Considered.** A small game to play while loading (rejected as one thing too many for a few seconds of waiting).
- **Why.** A longer, honest wait is better than stutter in play.
- **Trade-off.** Entering takes as long as all of the preparation.
- **Measured.** First open of the data hall 11.6 to 4.6 s, other places 0.6 to 1.7 s (the night office stayed at 3.3 s
  in that round). Release notes for 0.5.0: most places ready in about 3 s, at 1920x1080. For the warehouse, a slow
  start was reported but did not reproduce, so no frame rate gain is claimed for drawing everything first.
- **Also tried (unreleased).** The Places page fetches a place's code while idle (`36ba541`). No gain measured.
- **Where.** `3b755dd`, `e2cd4ba`, `04b7022`; the screen is `web/src/places/Arrival.tsx`.

### Frame cap in even steps (unreleased)

- **Problem.** Without a limit the card works flat out: heat, fan noise, battery.
- **Chosen.** A "Frame cap" setting: Unlimited (default, as before), 30, 60, 120. A picture is drawn on every nth
  refresh, so 60 on a 165 Hz screen becomes 55.
- **Considered.** Choosing an exact frame rate, and 60 as the default. Games often offer 30 and 60.
- **Why even steps.** A rate that does not divide into the screen's holds some pictures longer than others, which is
  seen as jitter. The menu says the rate it really comes to.
- **Trade-off.** The number can be lower than the one picked.
- **Measured.** On 165 Hz: Unlimited 165, "60" 55, "30" 27. How it feels to turn at capped rates was not judged.
- **Where.** `f93e59b`, `web/src/places/cap.ts`, `web/tests-stage/cap.test.ts`.

### Mouse movement is spread evenly over frames (0.5.0)

- **Problem.** Turning looked blurred. Recordings showed one frame in five with no mouse movement: a wireless mouse
  reporting about 130 times a second on a 165 Hz screen, so the view stopped and jumped.
- **Chosen.** Pay each report out over the time it covers, on a steady beat. A setting, "Even out mouse turning",
  switches it off.
- **Considered.** Asking players to raise the mouse's report rate, which many mice cannot.
- **Trade-off.** A turn can end up to 14 ms after the mouse does.
- **Measured.** In a test with 125 Hz reports at 165 Hz, frames with no movement went from 24 to 27% to none. Simulated
  input only.
- **Where.** `2625cae`, `4f5edaf`, `web/src/places/evenTurn.ts`.

### Physics runs at its own rate (0.5.0)

- **Problem.** Physics takes 60 steps a second, so on a 144 or 165 Hz screen a pushed chair moved only every second or
  third frame.
- **Chosen.** Draw loose things part of the way between the last two steps.
- **Trade-off.** What is drawn lags the physics by up to one step.
- **Where.** `f2c4244`.

### Leaving a place frees it (0.5.0)

- **Problem.** Every visit stayed in memory: about 4.6 MB a visit to the data hall, and climbing.
- **Cause and fix.** Materials shared between rooms were never disposed, so each old renderer and its whole room stayed
  reachable. Everything a room drew is now disposed on leaving.
- **Measured.** Data hall 0.5 MB a visit after, other places 0.2 to 0.7; page memory over seven rounds of all places
  went from 141 MB and climbing to about 35 MB and flat.
- **Where.** `908ea32`.

### Repeated objects: little left to gain

- **Question.** Would drawing repeated props in one call (instancing or merging) make a large difference, as it does in
  scenes built from a few shapes?
- **Finding.** Most still parts in the data hall and warehouse were already merged. What is left moves or can be picked
  up, and processor time per frame was already about 1 ms.
- **Done.** One last merge: 48 lamp fittings on the racks in two draw calls (`8afed07`, unreleased).

### What the app's memory really is (0.5.0)

- **Measured.** The app's own process: 34 MB at start and idle, 50 to 77 MB over 60 rounds of simulated problems and
  questions, without steady growth. Most of it in use is the .NET managed heap.
- **The browser is extra.** A normal tab 39 to 61 MB; a 3D place 150 to 300 MB plus 0.9 to 1.45 GB of graphics memory
  (headless Edge).
- **What may be claimed.** "About 35 MB at start, 50 to 80 MB in use, not counting your browser."
- **Since then.** 0.6.9 uses about 66 MB a minute after start, and 0.6.8 about 65 MB measured the same way (Windows, 2027-01-02).
  The day before, 0.6.8 gave about 62 MB and 0.6.7 about 64 MB (private working set, empty data). The README says about 65 MB.
- **Considered.** Workstation garbage collection (lower peak, about 56 MB, but higher start, 41 MB). Nothing changed.
- **Not measured.** Real virtual machines, a local AI model, SOC shifts.

### WebGPU tried and not taken (2026-12-25)

- **Question.** Would three.js's WebGPU renderer draw the rooms faster?
- **Tried.** The data hall, the room with the most lamps, in both renderers (branch `webgpu-trial`, not published).
- **Measured**, High, 3440x1368: a frame 4.8 ms with today's WebGL and 7.0 ms with WebGPU; processor 1.6 against 6 ms;
  card time about equal. With 120 extra lamps the order reversed: 12 against 8 ms, loading 33 against 4 s. Without
  WebGPU support the fallback took 15 ms.
- **Chosen.** Stay with WebGL.
- **Why.** Slower for the rooms as they are, and our own shaders would all need rewriting. That the cost comes from
  more processor work per object and pass is **likely, not proven**.
- **Look again** if a room ever needs far more lamps, or a newer three.js lowers the processor cost.

## Design

### The work happens in one program on your computer, the pages in your browser

- **Chosen.** An ASP.NET server in C# (`src/VeyraLabs.Api`) holds the problems, grading and data; React pages
  (`web/src`) show them. It listens on your own computer only and has no sign-in.
- **Why / considered.** Running on your own computer with no account or cloud service is stated in the README. Why a
  browser rather than a desktop window toolkit: **not recorded**.
- **Trade-off.** It must not be exposed to a network ([security.md](security.md)). The 3D places depend on the browser.

### Compiled ahead of time (Native AOT)

- **Problem.** A download should run without installing .NET.
- **Chosen.** Native AOT, checked on every build, so reflection-based JSON is off and every type the API sends is
  listed by hand.
- **Why.** One native program with nothing else to install. Built for size rather than speed (about 9 MB less, with
  start, terminal and investigation times unchanged) and without profiler events (1.6 MB less).
- **Trade-off.** Libraries that need reflection are out, and Linux builds have to be made on Linux.
- **Where.** `8360776`, the project file, [running.md](running.md).

### SQLite for saved progress

- **Chosen.** A local SQLite file with hand-written SQL (`Data/Store.cs`).
- **Why.** Small, and friendly to Native AOT.
- **Considered.** Other stores or a data access library: **not recorded**.

### SignalR for the terminal

- **Chosen.** The browser's terminal talks to the server over SignalR (`TerminalHub.cs`).
- **Why this over a plain WebSocket: not recorded.**

### Veyra is a separate engine

- **Chosen.** The simulated server, the faults and the generated log records live in a second repository, Veyra, which
  the app builds against. The app pins the Veyra version it was tested with.
- **Why.** Veyra is a tool of its own, with its own command line. Why the practice server moved there on 2026-12-22:
  **not recorded**.
- **Trade-off.** Two repositories to clone and keep in step. Changes to Veyra only add; breaking ones are asked about.

### A problem is a short file, not code

- **Chosen.** Each problem is a JSON file naming which approved operations break the machine and which checks grade it
  (`Exercises/Content`, `Exercises/Definitions.cs`).
- **Why.** Built-in, varied and AI-made problems share one format, and none can carry a script of its own.
- **Trade-off.** A new kind of fault or check needs code in Veyra first.

### The result is checked, not the commands

- **Chosen.** Checks read the machine afterward: is the service up, are the permissions right, was anything else broken.
- **Considered.** Matching the commands typed.
- **Why.** There is more than one right way to fix something, and in real work the state of the machine is what counts.
- **Trade-off.** A lucky or clumsy route scores like a careful one unless a side-effect check catches the damage.

### The AI never grades and never writes an answer key

- **Chosen.** The score comes only from checks. A local model may comment on your explanation as advice, and helps
  while you work without being given the cause, the checks or unopened hints. It is optional.
- **Why.** A model can be confidently wrong, and one that knows the answer can give it away.
- **Trade-off.** Explanations are not scored, and help is limited on purpose.

### Simulated servers beside real virtual machines

- **Chosen.** A built-in simulated Ubuntu server for starting at once, and your own VMs (Ubuntu, Rocky Linux, Windows
  Server) for the real thing.
- **Why.** The simulator needs no setup and cannot harm anything; VMs behave truthfully.
- **Trade-off.** The simulator knows a limited set of commands and imitates one distribution. Windows needs your own VM.
- **Where.** [what-is-simulated.md](what-is-simulated.md).

### One shared desktop, with its own look for each problem

- **Chosen.** One desktop (windows, menus, terminals) used by the problems, projects and the computers in the 3D places
  (`web/src/screens/os`). A problem picks style, wallpaper and accent from its own id, so it looks the same every time.
  A setting makes them all look alike.
- **Why one.** Change it once, not once per place. **Why different looks:** so problems do not all feel the same. The
  look is picked from the id alone, so it can say nothing about what is wrong.
- **Where.** [terminal-and-desktop.md](terminal-and-desktop.md), `web/src/screens/os/linux/problemLook.ts`.

### Places are separate from the jobs done in them

- **Chosen.** A 3D place is drawn in one set of files. Each job is a scenario: starting changes to a shared model of the
  site, plus checks on the result (`web/src/site`). The model is plain data and functions with no drawing.
- **Why in the browser, not in Veyra.** Veyra has no changing state of a site network, so it would have meant a new
  network engine, an API and a round trip for every cable and command.
- **Trade-off.** A second simulation beside Veyra's, and its grading runs in the browser.
- **Where.** [site-model.md](site-model.md).

### three.js for the 3D places, everything built in code

- **Chosen.** three.js, loaded only when a 3D page is opened. Shapes and pictures are made in code, with no model files.
- **Why three.js.** Its cost was measured before adding it (about 275 KB compressed with the first scene, see
  [DESIGN.md](../DESIGN.md)). Other 3D libraries considered at the time: **not recorded**.
- **Why in code.** The owner ruled out model files; it also keeps the download small.
- **Trade-off.** Detail and people are far more work than importing models.

### The 3D look stays as it is (2026-12-25)

- **Question.** Should the places have a more recognizable style?
- **Tried.** One corner of the clinic in three styles: drawn with ink outlines, painted, and as a pale scale model
  with color only where it matters.
- **Chosen.** Keep today's look.
- **Why.** The owner found too few options to choose from, and the trial looks lower in quality than today's.
- **Cost seen.** That view drew in about 4 ms today, 2.3 ms in the first two styles and 3.9 ms in the third. Night
  places and laptops were not tried.

### Deeper projects instead of more of them (2026-12-25)

- **Question.** Where should new content go?
- **Chosen.** Three Linux projects were made harder to pass by accident, and one level 4 networking project was added.
- **Why.** The owner asked for quality over quantity. Networking had the least content and almost nothing was above level 3.
- **Not run.** Nothing here has been built or tested yet.

### The network desk runs on the site model (2026-12-26)

- **Question.** What should a network operations shift be built on?
- **Chosen.** The browser site model, with its own checks worded as what people notice.
- **Why.** Veyra simulates one server, not a network. The site model already has switches, addresses and services.
  The checks are separate from `reaches`, which the warehouse and clinic jobs are judged on.
- **Cost seen.** The clinic's server windows had its router address built in, and now read it from the site.

### Slow is worked out from a few plain figures, and the map shows only links (2026-12-26)

- **Question.** How should a shift make things slow, and what may a drawing of the network show?
- **Chosen.** Each site has two provider lines, and each device sends a figure in Mbit. A line that loses traffic
  or is nearly full, or a damaged lead, makes what crosses it slow. The map shows ports and links that are down,
  and the lines' figures, never a VLAN, address or setting.
- **Why.** Only the people whose traffic crosses the trouble should feel it, and the drawing must not give the
  cause away.

### A change night is judged on how the switch was left (2026-12-26)

- **Question.** What makes a planned change go well?
- **Chosen.** Everything working, and the change either complete or wholly put back, both for full marks. What
  people need is shown only when the checks are run.
- **Why.** Rolling back in time is a real good result, and checking is the habit a change night is there to teach.

### A browser signs in before the app answers it (2026-12-27)

- **Question.** Other accounts on the same computer can reach the local address. What stops them?
- **Chosen.** A secret in the data folder that only the owner can read. Opening the app signs its browser in with a
  ticket that works once. Any other browser pastes the code once. The tools and tests that call the app set
  `SignIn=false` for the copies they start.
- **Why.** Nothing to remember, and no password to store. It does not protect against programs already running as
  the owner, which could read the data anyway.
- **On Linux (2026-12-29).** Any account can read a browser's command line, and so the ticket. Linux also lists who owns
  each connection, so the ticket is taken only from the app's own account (`CallerAccount.cs`). A private page that
  passes the ticket on was the other way, but Ubuntu's own Firefox may not open files in hidden folders.
- **The cookie belongs to an account (2026-12-29).** A browser gives a cookie for `localhost` to every port, and to
  whatever holds the app's own port while it is closed. So it is made for the account whose program is at the other end
  of the connection, as Windows and Linux list it, and another account cannot use it. A new cookie at each start was the
  other way, but it would ask for the code after "Update now" and does nothing about other ports.
- **What is left.** A page that another account served at the app's address while it was closed, and that is still open
  in the owner's browser, looks to the app like its own page. No cookie can tell them apart.
- **No sign out (2026-12-29).** The cookie is in the browser of the person who runs the app.
  Someone who can use that browser can also read the code, or start the app and be signed in. To sign every browser
  out, close the app and delete `sign-in-code.txt` in the data folder. A new code is made at the next start.

### AI keys on Linux are plain text, and the app says so (2026-12-29)

- **Question.** Windows encrypts a key for the account. Should Linux use the desktop's secret store?
- **Chosen.** No. The key stays in the database, in a folder only the account can open, and Settings says it is plain text.
- **Why.** The secret store is missing on servers and small desktops. Its command (`secret-tool`) is not part of a plain
  Ubuntu, and a locked store stops to ask for a password. Once unlocked, any program of the account can read it anyway.
- **Cost.** A backup of the data folder, or a disk that is not encrypted, gives the key away.

### A room's shaders are asked for before anything would wait on them (2026-12-27)

- **Problem.** Opening a large 3D place stood still for up to 1.6 seconds. Doors and lockers join the room at its
  first frame, so their shaders were built one at a time during that frame. Sizing the picture after the shaders had
  been asked for waited for the graphics card. Placing a room's loose things wrote every corner out as text.
- **Chosen.** Things that join late are listed in `scene.userData.later` and prepared with the rest. The picture is
  sized first. Corners are looked up by number, and a shape's pieces are kept between reads.
- **Cost.** Anything new that joins a room late has to be listed too, or its shaders stall the first frame again.
- **Measured.** First visit, longest stall: data hall 1.6 to 0.8 s, basement 0.9 to 0.4, warehouse 1.3 to 0.7.
  Clinic 0.9 to 0.7, security room 0.9 to 0.5 (both only needed the sizing). Room layouts came out identical.

### The data hall ends at a glass wall (2026-12-27)

- **Question.** The far end of Tidewater has no work in it, but it was walked and drawn like the rest. Keep it?
- **Chosen.** A locked glass wall where the old hall ended. Behind it the cabinets are plain shells and nobody walks.
  Two of its three lamps are worked out once. The one nearest the glass stays real, for its shine.
- **Why.** The hall still looks big. A view towards the far end draws 4 to 8 times fewer triangles.
- **Cost.** The far cabinets have no detail up close. Anything to be worked there later has to move in front of the
  glass, or the wall has to move back.

### Online AI services use the same OpenAI-style client (2026-12-28)

- **Question.** Some learners have no computer that can run a model. How is an online service added?
- **Chosen.** OpenAI, Anthropic (since changed, see below) and Google Gemini through their OpenAI-style addresses, told apart by host name
  (`Ai/CloudProviders.cs`). Off until the learner ticks a box for that service; https only; no model is picked for them.
- **Why.** One client, three rows of data. A native client for each would be three more to keep working.
- **Cost.** Temperature is
  not sent to online services, so their replies vary as they please.

### Claude is spoken to in its own API (2026-12-29)

- **Question.** The OpenAI-style address is meant for trying Claude out. The owner wants it for better answers.
- **Chosen.** Anthropic goes through the Messages API (`Ai/ClaudeApi.cs`): high effort for what the learner reads, low
  for small sorting jobs, the instructions and earlier turns cached, and another Claude model allowed to answer what
  the safety filter declines. The other services stay as they were.
- **Why raw HTTP, not Anthropic's C# package.** The app is compiled ahead of time and kept small. The package adds
  about 15 MB of library and is not marked as safe to compile that way. One file of requests does what is needed.
- **Cost.** A change in Claude's API has to be followed by hand. Replies may be longer than the Settings limit,
  because Claude counts its thinking inside it.

## Updating

### "Update now" trusts a key the maker holds (unreleased)

- **Problem.** A button that replaces the program runs whatever it downloads, on every computer it is pressed on.
- **Chosen.** `SHA256SUMS.txt` signed with an ECDSA P-256 key kept on the maker's computer; the public key is in the
  app. Nothing is offered while there is no key (`Services/Updating/ReleaseCheck.cs`).
- **Considered.** GitHub's own checksum alone, which whoever controls the account also controls. A code-signing
  certificate, which costs money every year. GitHub's build attestations, which need releases built by GitHub and much
  more code to check. An installer (MSI), left for about 1.0.0.
- **Cost.** A release takes one more step by the maker, and a lost key means one manual download for everyone.
- **Restart.** The old program starts the new one, waits up to 90 seconds for it to answer, and puts itself back if it
  does not. It then stays, idle, so that the window it was started in still closes the app.
- **Where to look.** `Services/Updating`, `tools/release-key.cs`, `tools/update-rehearsal.mjs`.


## Exercises on real tools

- **Problem.** Some things cannot be simulated or graded well (a boot menu, real restarts, later Kubernetes or Terraform).
- **Chosen.** A content file says what an exercise needs; `PcCheck` compares the computer before anything is fetched; the
  learner follows steps or lets the app build it after confirming sizes; the real thing grades itself. What is particular
  to one kind of exercise is one class (`IRealKit`). The Rocky kit is the first.
- **The install disc** is written by the app (`Iso.cs`, one kickstart file with the kit inside it), so that it can hold the
  lab key and nothing has to be shipped beside the app or installed to make it.
- **Network.** NAT, unlike the host-only lab VMs: the tasks install packages, and the machines are throwaway.
- **Considered.** Registering them as lab VMs, whose rules (host-only, one machine, a snapshot restored per problem) do
  not fit.
