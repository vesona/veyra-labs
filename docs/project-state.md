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
([roadmap.md](roadmap.md)).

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
