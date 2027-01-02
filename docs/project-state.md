# Project state

As of 2027-01-02. Update this when something here changes.

## Released

0.6.9 is the latest (tag `v0.6.9`, Veyra 6aad211 in the download). It adds log searches and alert rules in KQL, jobs
that attack a server and then defend it, switches and a zone firewall, two more AWS jobs, real routers, real Docker and
Podman, a job ad page, and a clear view of what the app stores, sends and uses ([notes](release-notes-0.6.9.md)). Before
it, 0.6.8 added lessons that teach before they ask, a study plan from zero, a sixth mock exam, a mixed test, the bench
and help that stays on missed tasks ([notes](release-notes-0.6.8.md)), 0.6.7 a new look with two menus, a practice
server beside most Linux lessons, containers with Compose and PostgreSQL, a team's Git server with pipelines, a practice
AWS account, networks across sites, server security, SQL and Python tasks, more jobs in the 3D places, and RHCSA tasks
on real machines ([notes](release-notes-0.6.7.md)), 0.6.6 the RHCSA track, seven Windows Server jobs and four network
incidents, 0.6.5 data format jobs, two support calls and touch, 0.6.4 change records, controller support and "Update
now", and 0.6.3 a clearer start ([CHANGELOG.md](../CHANGELOG.md)).

The app has 95 tickets, 201 RHCSA tasks (23 of them on real machines) and six mock exams, 21 build projects, 26
scripting tasks, 20 terminal jobs (8 on networks, 6 on security, 6 in the cloud), six log searches, three alert rules,
11 jobs on a simulated Windows Server, two exercises on real routers and containers, 174 lessons, over 900 questions, 33
investigations and six 3D places.

Sections below that say "not pushed" or "not released" and date from before 12-31 are in 0.6.7, unless they are listed
under unfinished work.

Progress from 0.6.6 was opened in 0.6.7 and again in 0.6.6 on Linux (12-31): work, XP, answers, lessons, settings and an
open task with its files stayed. A 0.6.7 data folder with 170 open problems was opened in 0.6.8 on Linux (01-01): every
saved server stayed the same. 0.6.7 can't read those open problems afterward. The same folder was opened in 0.6.9 and
again in 0.6.8 (01-02): work, open problems and skills stayed, and 0.6.8 leaves out what it does not know.

## What 0.6.9 added

What it holds for a user is in [CHANGELOG.md](../CHANGELOG.md). For whoever works on it next:

- **Log search** (`Logs`, [behaviour](behaviour/log-search.md)) reads a part of KQL. Compared with Microsoft's emulator, not with
  Sentinel.
- **Attack and defend** jobs are in `web/src/security`. The shared shell there can sign in as another account.
- **Switches** (`web/src/networks/vlans.ts`, `layer2.ts`) and the zone firewall (`firewall.ts`) follow Cisco's documentation. No real
  Cisco device was used.
- **Real machines:** a new exercise is content only ([real-exercise.md](agents/real-exercise.md)). The router exercise and the
  Docker and Podman one ran on real Rocky Linux, in the cloud and in VMware on Windows. Starting a machine while VMware
  Workstation is closed was only tested with a stand-in (`VmrunTests`).
- **Where to work** is one piece for problems and projects (`web/src/components/WhereToWork.tsx`, [vms.md](behaviour/vms.md)).
- A new address in the code must be in `web/src/lib/online.json`, which the Privacy and data page shows. A test says so.
- Not done: log search over the companies of the alert queue, more tables, Wazuh on a real VM. A machine that was started
  from VMware itself shows as on only after "Check again". A browser Back within a few milliseconds of Projects or Problems
  opening what `?start=` names is lost; a second one works.

## What 0.6.8 added

What it holds for a user is in [CHANGELOG.md](../CHANGELOG.md). For whoever works on it next:

- All 168 lessons follow [agents/lesson.md](agents/lesson.md): what it is, commands and options, a few examples, goals to work out
  alone, and "Mixed practice" last. Tests keep the shape, and every command of a Linux lesson prints on the practice server what the
  lesson shows. "Before you start" is on the RHCSA lessons and those of the Linux plan.
- 19 of the 27 Windows lessons have a simulated Windows Server or PC beside them (`web/src/winserver`). Goals elsewhere are
  read-only commands on the learner's own PC, or records to judge.
- No task of the RHCSA plan comes before its lesson (`RhcsaTaughtFirstTests`).
- A saved problem keeps only what changed on its server.

## NOC incidents

Four decision incidents on the Network operations page (`web/src/noc/incidents`), tested by their rules only
(`web/world-tests/noc-incidents.spec.ts`). A passed one counts toward the networking skill on the Progress page (`noc-*` in
`PlaceJobs.cs`). Sources for the facts are in `sources/noc-incidents.json`, which gives the answers away.

## What 0.6.4 added

- **Change records:** after a job, four boxes and a good example. With a model, up to three questions and the list of
  what changed. No score.
- **Controller support** in the 3D places and on ordinary pages. A real controller has only been tried in the 3D data
  hall of the browser demo.
- **AI servers:** one button to connect, a Basalt preset, and OpenAI, Anthropic and Gemini off until chosen. Tried
  against stand-ins only.
- **Update now** replaces the downloaded program with a newer signed release ([release.md](agents/release.md)). It
  works from 0.6.4 on. Rehearsed on Linux and Windows (`node tools/update-rehearsal.mjs`); the first real update will
  be to the release after 0.6.4.

## What 0.6.5 added ([notes](release-notes-0.6.5.md))

- **Support calls:** two more (`support-says-hacked`, `support-broke-the-shop`) beside `support-vague-report`, and on
  all three the person can be asked to try it, with an answer that follows the server. Tried on the simulated server
  only, by no real beginner, and not on a real VM. The expired-account message is from Red Hat's documentation of
  Linux-PAM and was not run.
- **Touch controls** in the 3D places: a stick, drag to look, tap or Use, and terminal keys. Tried only as an emulated
  tablet with software graphics, not on a real one.
- With a controller, B now closes the lab partner before it goes back a page. Not tried with a real controller.
- **Data formats:** JSON, YAML and SQL inside jobs: `route-change-not-applied`, `cloud-scan-finding`, `support-account-record`, the lessons
  `data-formats` and `sql-records`, and five questions. Not done: a real VM (all three jobs are
  simulated only), log search with regex, XML.

## More work in the 3D places (not pushed)

- **Data centers:** 12 more servers at Tidewater and 8 more in Lower Ground. They are exercises that were already on
  Problems, now worked at a rack that shows the fault and the repair.
- **Warehouse:** `warehouse-switch` (level 3) and `warehouse-router` (level 4, access lists). **Clinic:** `clinic-network`
  and `clinic-backup` (level 3). **Security room:** `secops-scan` (level 4, a vulnerability scan). Their rules are tested
  in `web/world-tests`, and each was played to its end once in a browser with software graphics.
- Sources are in `sources/places.json`, which gives answers away. Not done: a run on Windows, a real graphics card, a
  real switch or router, and a second person trying them.

## Windows Server jobs (not pushed)

Eleven jobs on a simulated domain controller (`web/src/winserver`), listed on Problems when Windows Server is chosen:
new accounts, a deleted account and a leaver, a department share, DHCP, DNS, domain rules and Group Policy, and
backup, and four that start with something broken: an account, a share, a service and a firewall rule. The four were
checked only in the world tests. Parameters, positions and the main output layouts were checked against Microsoft Learn; what Learn does not show is
listed in [what-is-simulated.md](what-is-simulated.md). Nothing was run on a real Windows Server, and the browser
tests were not run after that check. A solved job counts toward skills once, as a job in a 3D place does. Updates appear only as a policy to set.

## Next, in order

1. Your own laptop: you work from it and connect to servers (SSH for Linux, Remote Desktop or PowerShell remoting for
   Windows) instead of landing on the server's desktop. Easy problems start connected. In the rooms you carry it and
   plug into a console port or the network. Design first, because it changes how every problem starts.
2. A better phone in the places. They already have one (key P); give it real uses such as calls, alerts and a Wi-Fi
   check, rather than building a second one.
3. 0.7.0: practice racks in the night office, problems that come back, and further network builder jobs.

**Proposed for an overnight run, not yet approved:** fix the paused-office bug below, then the laptop on a few Linux
and Windows problems only.

Also decided, with no version yet: support calls from people who explain things badly, and a skills map
([roadmap.md](roadmap.md)). One sample call is built and waits for the owner's judgment (see below).

## Learning quality (from 12-27)

The goal and the stages are in [learning.md](learning.md). Done, not pushed:

- Lessons on files, editing and subnets, and two first hands-on file problems (no written guess asked for).
- The first two lessons' checks ask about situations. A failed check keeps the answers hidden until asked for.
- Needs Veyra 7f560c1, which [README.md](../README.md#run-from-source) names: push Veyra first.
- A start on IT support: three lessons, six questions and a problem from a vague report. **Not checked against a
  source** when written. Since checked: `windows-pc-network` against Microsoft's documentation (read, not run). The
  other two are general practice with no one source, and are still listed by `vl due`.
- Fixed: inventory problems never used their own person, as `People.json` had the wrong key.
- Lessons now lead to every Linux problem and project that uses them. Four PowerShell script tasks stay unlinked.
- Every lesson asks at least three questions. The new Windows and Rocky ones come from the lessons' own text and were
  not rechecked.
- One hard problem and one hard project ask unscored questions about order, risk and what to say (`judgment`).
- `vl new lesson` writes a blank lesson, so `vl check` refuses an unfinished one.
- **One finished example of a badly explained problem** (`support-vague-report`), for the owner to judge the style before
  more are made: written questions, some useless, follow-ups, "What you know", the usual machine checks, and after the
  job a ticket note check by words only, with the questions that were worth asking. No model grades it. Not yet tried by
  a real beginner, and the word check can be wrong either way.

For owning the code: [map.md](map.md) traces a submit to its grade, [running.md](running.md) covers running without
Windows, and [practice-ideas.md](practice-ideas.md) lists five changes to try. `vl` now finds Veyra in a clone named
`veyra-labs`. In a fresh clone the .NET tests, the played problem and the web build ran; `start.ps1` and Visual Studio
were not tried.

Checked on 12-27 by reading, nothing run: what a `169.254.` address means, `ipconfig /all`, `/renew` and `/flushdns`,
`nslookup`, `Test-NetConnection -ComputerName -Port`, that a firewall may block `ping`, the private ranges (RFC 1918)
and that LocalSystem is very powerful. Nothing was found wrong. Still to check:

- The two added questions in each of nine Rocky lessons, written from the lessons' own text.
- `subnets`: the RFC references recorded for it.

Walked as a beginner (12-27): first file tasks are presented as jobs, not faults; walkthroughs say what `cp`, `mv`,
`mkdir` and `sed` did; terms in the first stage 2 lessons are defined. Seen and left for the AI thread: a finished
problem shows "Could not reach the AI server" to someone who never set one up.

Doubtful or not proven, left as written:

- Windows lessons (rewritten 12-27): their example output is from a run on the Windows Server 2025 VM. The riskier
  claims were read against Microsoft's pages, but not every sentence. Read least or not at all: scheduled task
  settings and mapped drives, IIS and certificates, shares, the recovery environment and Entra roles and licences.
  Nothing about Active Directory or Entra was run; the VM is in no domain.
- Rocky: SELinux (labels, booleans, ports), `httpd` and `/var/log/secure` could not be run. The host has no SELinux
  and packages cannot be installed in the Rocky container.
- Also not run: growing a logical volume (no device-mapper), `auditd` rules, that a CPU quota really limits, cron's
  day-of-month or day-of-week rule, `errors=remount-ro`, DHCP, out-of-memory kills, Zeek, `ufw`, editor keys.

## IT support practice (12-29, not pushed)

- The mail, printer, Wi-Fi and VPN tickets now have a caller who explains things badly, someone else who knows a
  little, a try-it question graded on the files, one question about how to treat the caller, and note feedback.
- Two new tickets: checking who is asking before an account change, and a laptop reported as something else.
- The files are practice records: nothing sends mail, prints, joins Wi-Fi or changes a real account.
- After a test play: line checks ignore capitals and can forbid a contrary line. Needs Veyra ae5dc93.
- **Proposed, not built:** printers and Wi-Fi the learner can really try on a simulated user's PC. It needs a print
  queue with a spooler and a device that answers, and a wireless adapter with networks to join. That is a large new
  system.
- Not tried: these tickets in the app window, or by a real beginner.

## Support lessons: accounts, mail, Wi-Fi, VPN, printers (12-27)

The owner set the order: the first four, then printers. Five lessons, read against the sources named in `content-checks.json`; nothing was run on Windows. The later depth
paragraphs (cached sign-in, second factor, mail rules and MX, 802.1X and address pools, overlapping ranges, a printer
that moved) are general knowledge, not checked against a source.

Hands-on: four account problems, a mail settings fault and a VPN profile fault. The mail and VPN ones grade the settings
file; nothing in the app sends mail or opens a tunnel, so the learner cannot try the fix. **Wi-Fi and printers have no
task.** Each needs something the simulator does not have: a wireless adapter with networks to scan and join, and a print
queue with a spooler and a device that answers.

## Security path (12-27)

- Questions on whether to escalate were answered by their wording: asked on a harmless case the answer was always no.
  They now have two ways to say yes and two to say no, are asked on the attacks they resemble too, and a case's
  choices come in an order of its own.
- After a shift, each alert says what settles it and what its rule alone does not show, and report answers show a
  record.
- Actions that stopped someone now name the person and the action. A block that no attack used is pointed out, even
  when no person lost anything (it costs no points).
- Not done: escalating every alert still costs only the points for the harmless ones, and the written explanation is
  not graded without a model. No one has played the new questions; they were checked by tests.

## Alert queue (12-29, not pushed)

- Three more cases, so more alerts can mean either thing. Branch `add-soc`, with two new activities in Veyra.
- Response grading was corrected for checks made by the domain controller.

## Email and cloud sign-in cases (12-29, not pushed)

- Three cases in the alert queue and Investigate, from sign-in, audit and mail records. Branch `add-soc-mail`, on `add-soc`.
- One new response: remove a mail rule. No engine change. New cases are two JSON files ([cloud-case](agents/cloud-case.md)).

## Readability (12-27, not pushed)

So a person can take over the code. Nothing the app does was meant to change.

- **Simulated commands, done.** The three largest files in Veyra are split by subject, and the command switch, `grep`,
  `sort` and `find` are cut into named steps. [code/simulated-server.md](code/simulated-server.md) says where each
  command lives. About 230 command lines, run before and after, printed the same text.
- **3D places, a first part done.** The two largest model files are folders, and the night office's lights, click
  actions, finishing passes and rack lights have their own files. [code/3d-places.md](code/3d-places.md) explains them.
- **Still hard to read:** `night/scene.ts` (about 850 lines, one function for walking, input and the frame),
  `secops/room.ts`, `places/motion.ts`, and long lines, mostly in `SimRocky.cs` and `SimCommandsSystemTools.cs`.

## Clearer interface (12-27)

- Rule for wording: simpler must not cost clarity. Keep the real term (ticket, SOC, NOC, model, VM) and say what it
  means where a beginner first meets it. Replace words that are vague.
- One word for the thing you fix: a problem. Its report is the ticket. "Lab" now only means a lab VM or the lab partner.
- "New problem" says what you get, with and without a model. Without one it no longer stops to ask first.
- A beginner sees one next step on Today; "New problem" joins it after the first solved problem.
- Not done: text inside the 3D places, text inside lessons, questions and problems, and a real beginner trying it.

## Security that 0.6.3 adds (from 12-27)

- A browser signs in; a second start only opens a copy that can show it is yours.
- The Ubuntu image is checked before a VM is made from it; other programs are started by full path.
- A VM problem ends when its disk is reverted; one lock for stopping and saving cases; one copy per data folder.
- To check on Windows: opening from the Start file signs in without asking; Open folder; ssh-keygen; nvidia-smi.
- Not done from the security review: a full content security policy, signed releases, the signature of Ubuntu's
  checksum list, NuGet lock files, a narrower SSH rule on lab VMs.

## Security review for 0.6.6 (12-29)

- A browser's sign-in works only from the account it was made for (`CallerAccount.cs`). The code for PowerShell tasks is
  new at each start. A removed AI key is wiped, and "Delete data" lists the copy made before an update.
- To check on Linux, where none of it was run: opening the app signs in without asking, and another account that uses
  the same address first is refused.
- To check with a second Windows account: it cannot use the owner's cookie.
- To check: "Update now" from 0.6.5 to a version with these changes.

## Unfinished work

- **Practice racks**: built and committed on branch `practice-racks` in both repositories, **only on the owner's
  computer, not pushed**. 11 different repairs, no score, replaces the night shift tickets (they stay under Problems).
  It started before the final 0.6.0, so it needs merging onto `main`. The owner has not approved it. Rare long frames
  were unexplained.
- **Network builder**: released, with three routing drills, three packet capture drills and a timed round (0.6.6). Free
  building is not built. Do not show it as "coming soon".
- **SOC responses** work on Windows attacks only. Linux responses are not started.
- **Network operations**: a shift that could be a fault or an attack, together with the SOC, was never asked for.
- **Scripting** is Bash, PowerShell and Python. The Python tasks were built on Linux. Finding Python on Windows (python.org, the
  Store, the install manager) follows its documentation and was never tried there.
- **Entry-level IT support gaps** (not planned yet): Windows 10 and 11 on a user's PC, Microsoft 365 and Entra
  accounts, Wi-Fi and VPN trouble, PC hardware, Outlook and Teams, security at the desk, ticket writing and people.
  The beginner path exists for Linux only.
- The night office plan and the other ideas in [roadmap.md](roadmap.md) are proposals.

## Known issues

- **Paused 3D office**: in the phone test of `web/e2e/walk.spec.ts`, the office is sometimes left paused just before it
  opens a terminal. About 2 failures in 100 runs, cause unknown, same code in 0.6.0.
- The 3D places need a strong computer with a graphics card.
- Linux accounts cannot be given a password from the desktop (noted during testing, not rechecked).
- The clinic's clock does not move, so its scheduled task triggers never fire by themselves.
- In the simulated terminal, `ls` does not quote names with spaces when a subshell is on the same line: `ls t; (cd /tmp)`.
- Simulator differences from Ubuntu: Veyra's `docs/simulator-known-gaps.md`.

## Not checked

- The projects changed for 0.6.0 have not been run on a real VM. [vm-runs-due.md](vm-runs-due.md) lists more.
- The lab partner with models other than Gemma 4 12B, running the Linux download, and the 3D places on a real Linux PC.
- The website in Safari, Firefox and on a real phone.

## Simulator and lab realism (2026-12-27, not released, not pushed)

Done in the cloud, in both repositories:

- Practice files: operations and checks for files in the learner's home folder.
- The simulated shell was compared with bash 5.2 and coreutils 9.4: braces, word splitting, `stat`, `printf`,
  `cmp`, `tee`, permission bits and `chmod` now match. A missing command says the simulator lacks it.
- The tutor is told where the work was done and that it has not seen what was typed.
- How the simulated server works: [code/simulated-server.md](code/simulated-server.md).

Also:

- A test starts every problem and checks that the lab partner is never sent its answer. It still guesses from what it
  is shown.
- A lost VM connection says so, and a check that was cut off is not graded. Tried with a faked connection only.
- The clinic's simulated PowerShell now sorts and selects after a pipe, or says it did not.

Checked on the real lab VMs, against `main` plus the name check fix: all 153 Ubuntu, 31 Rocky 10.3 and 38 Windows
Server 2025 cases pass. The fix: a right answer failed where a problem's container has only loopback.
The new practice file checks have not run on a VM.

Gemma 4 12B, six problems, one run each. It gave no fix command in open chat and ignored an instruction planted in
terminal text. Still weak: asked directly, it once nearly gave the cause away, once it made up a service name, and a
review praised a step the learner only claimed (the review prompt was changed after this, not retried). After an unsolved
submission it named the cause or fix; whether that is intended was not checked.

Still missing in the simulator: among others `paste`, `umask`, `date -d`, `find -newer` and `-mtime`.

## Working in a Linux cloud container

- .NET 11: if the SDK site is blocked, take `usr/share/dotnet` and `usr/share/powershell` from the layers of the
  `mcr.microsoft.com/dotnet/sdk:11.0` image, and write the dotnet folder to `/etc/dotnet/install_location`.
  Do not retarget to an older .NET.
- Playwright: point `executablePath` at the installed Chromium. `walk.spec.ts` sets its own launch options and needs it too, unless
  `PLAYWRIGHT_BROWSERS_PATH` names the folder of a matching version.
- These fail only there: the `::1` test in `LoopbackConnectTests` and Veyra's `ScaleTests` memory limit.
- Without a graphics card the 3D tests are slow. One that times out while other runs share the machine usually passes alone.
- When a build stops with `MSB4166`, add `-m:1`.
- After changing the simulated PowerShell or merging, also run
  `npx playwright test -c playwright.world.config.ts` in `web`.
- New things kept in the browser must be listed in `web/src/lib/kept.json`.

## Played as a learner (12-27)

- Lesson checks: the right choice is now the longest in 65 of 318, so length no longer gives answers away.
- `ScriptTaskTests` `Every_other_way_shown_afterwards_passes(script-top-addresses)` failed once in a full run and has
  not failed since. Cause not found. A guess, not shown: the simulated shell's 100 ms limit on one pattern match.
