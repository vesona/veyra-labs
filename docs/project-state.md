# Project state

As of 2026-12-27. Update this when something here changes.

## Released

0.6.1 is the latest (tag `v0.6.1` at 0512ea1; later commits on `main` are documentation, Veyra 46429ac in the download). It only renames the maker to Vesona.
0.6.0 brought scripting tasks, simulated desktops, network operations, the first network builder job, SOC responses,
after-job reviews and simpler menus ([CHANGELOG.md](../CHANGELOG.md)). The app has 73 tickets, 13 build projects,
9 scripting tasks, 75 lessons, over 500 questions, 27 investigations and six 3D places.
At 0.6.1, 746 .NET tests and 84 browser tests passed.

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
- Needs Veyra 179ddbd, which [README.md](../README.md#run-from-source) names: push Veyra first.
- A start on IT support: three lessons, six questions and a problem from a vague report. **Not checked against a
  source** (learn.microsoft.com was not reachable), so they are not in `content-checks.json`; `vl due` lists them.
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

To check against a source, exactly:

- `windows-pc-network`: what a `169.254.` address means, `ipconfig /renew` and `/flushdns`, `nslookup`,
  `Test-NetConnection -ComputerName -Port`.
- The two added questions in each of eight Windows and nine Rocky lessons, written from the lessons' own text.
- `subnets`: the RFC references recorded for it.

Walked as a beginner (12-27): first file tasks are presented as jobs, not faults; walkthroughs say what `cp`, `mv`,
`mkdir` and `sed` did; terms in the first stage 2 lessons are defined. Seen and left for the AI thread: a finished
problem shows "Could not reach the AI server" to someone who never set one up.

Sites to ask to have allowed in the cloud, all at once: `learn.microsoft.com` (check the Windows support lessons),
`www.rfc-editor.org` and `datatracker.ietf.org` (networking standards). Until then those facts are unverified.

Next: Windows lessons are short, and stage 4 lacks mail, Wi-Fi, VPN, printers and accounts. Not checked: the new
problems on a real VM, and reading by a real beginner. The subnet lesson's RFC references were not reopened.

**The networking line** (first lesson to finding a fault): the first lesson ends with five steps (name, way,
listening, let through, answer); routes now come before "Finding where a request stops", which uses the same five steps
and has a worked example; subnets links to the network builder; five network problems show afterwards which steps were
looked at before the first change (`NetworkLayers.cs`, simulated server only, not scored).

Not checked: the new lesson text against a source, the worked example on a real VM, and reading by a real beginner.
The step review reads command names only.

## Accuracy pass over the lessons and questions (12-27)

Two passes. The first only read the text (47 Linux, 11 Rocky and 23 Windows lessons, and the question files), ran
about 30 Linux claims and opened no sources. One explanation was misleading and is fixed (`tldr-tar-list`).

The second runs claims with `tools/claims.sh`, one line per check, each pass, fail or cannot test:

| Where | Pass | Fail | Cannot test |
|---|---|---|---|
| Ubuntu 26.04 (real systemd, sshd, firewalld) | 206 | 0 | 10 |
| Rocky Linux 10.3, base image | 102 | 0 | 10 |

On Rocky only 14 passes are about Rocky itself; the rest repeat the shared shell and file checks. firewalld, XFS
and LVM commands were run on Ubuntu, not on Rocky. The checks cover the commands, options, paths, exit codes and
defaults picked out by hand, not every sentence. Reasoning, advice and concepts were only read, so they are not
verified. Failures on the first runs were mistakes in the checks, not in the content.

Doubtful or not proven, left as written:

- Windows: nothing was run, and learn.microsoft.com could not be reached. This covers cmdlet behavior, event
  numbers and defaults.
- `windows-group-policy` says policies refresh about every 90 minutes. That is for member computers; domain
  controllers refresh far more often.
- Rocky: SELinux (labels, booleans, ports), `httpd` and `/var/log/secure` could not be run. The host has no SELinux
  and packages cannot be installed in the Rocky container.
- Also not run: growing a logical volume (no device-mapper), `auditd` rules, that a CPU quota really limits, cron's
  day-of-month or day-of-week rule, `errors=remount-ro`, DHCP, out-of-memory kills, Zeek, `ufw`, editor keys.
- `password-storage`: the NIST guidance was not read again.
- `bind-all` and `listen-all` ask nearly the same thing.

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

## Unfinished work

- **Practice racks**: built and committed on branch `practice-racks` in both repositories, **only on the owner's
  computer, not pushed**. 11 different repairs, no score, replaces the night shift tickets (they stay under Problems).
  It started before the final 0.6.0, so it needs merging onto `main`. The owner has not approved it. Rare long frames
  were unexplained.
- **Network builder**: job 1 is released. Jobs 2 and 3 and free building are not built. Do not show them as "coming soon".
- **SOC responses** work on Windows attacks only. Linux responses are not started.
- **Network operations**: a shift that could be a fault or an attack, together with the SOC, was never asked for.
- **Scripting** is Bash and PowerShell. Python was planned after them and is not built.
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
- Playwright: point `executablePath` at the installed Chromium.
- These fail only there: the `::1` test in `LoopbackConnectTests`, Veyra's `ScaleTests` memory limit and four
  high-quality 3D tests in `people.spec.ts`.
- After changing the simulated PowerShell or merging, also run
  `npx playwright test -c playwright.world.config.ts` in `web`.
- New things kept in the browser must be listed in `web/src/lib/kept.json`.

## Played as a learner (12-27)

- In lesson checks added before 12-27, the right choice is the longest in 128 of 244, so length gives some answers away.
  The newer ones were evened out; the older ones were not changed.
- `ScriptTaskTests` `Every_other_way_shown_afterwards_passes(script-top-addresses)` failed once in a full run and has
  not failed since. Cause not found. A guess, not shown: the simulated shell's 100 ms limit on one pattern match.
