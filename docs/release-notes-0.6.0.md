# Veyra Labs 0.6.0: more like the job

**Write scripts, work on a desktop, run a network for a shift and respond to an attack.** All of it is practice on your
own computer.

## Simpler menus

- Fewer tabs. Settings is a gear at the top right.
- One Create a problem page for every way of making a problem.
- Start from zero: two new lessons on your first commands and on IP addresses.
- Networking drills are in Questions, and each topic's room opens from Learn.
- Calmer pages. Parts are set apart by space, and the filters on lists stay behind one **Filters** button.

## Scripting

- Nine scripting tasks, in Bash and PowerShell, with an editor beside the terminal.
- A script is checked by what it does, not by how it is written.
- A failed check says what ran and what your script said.
- The simulated server knows more commands, among them rsync and systemctl mask.
- It also knows `seq`. Brian wrote it by hand, with later fixes by an AI agent.
- A busy computer no longer fails a correct script for taking too long.
- Bash runs on the simulated server.
- PowerShell runs on your own computer. It is off until you allow it, and it asks for a code from a file of yours.

## After a job

- See what you did: each command that changed a simulated server, what it changed and which checks it moved.
- Then see good ways to do it.
- Investigations show your searches and what each turned up.
- Commands on a real VM are not recorded.

## Desktops

- Every simulated Linux build project has a desktop of its own. It stays as you left it.
- A Linux problem on the simulator has a desktop of its own, with its ticket and checks on it. You can switch to the
  terminal, and it remembers which you used.
- Five styles. Choose light or dark, the accent color, the wallpaper, the dock and pinned programs.
- New programs on Linux: Users and groups, Firewall, Disks, Web browser and Network tools.
- Find files from Start, drag files into folders, and find and replace in the editor.
- New on the clinic's Windows server: shared folders, network tools, a firewall, Task Scheduler and Disk Management.
- The lab partner is also a program on the desktop.
- You can hear your typing in the desktop's terminals. It follows the Sound setting.
- A desktop terminal does less work at each key press.
- Programs open in windows sized for what they do, not filling the screen. Each comes back where you left it.
- Last Hop, a small cable defense game.

## Network operations

- Keep a company's head office and warehouse working for a shift.
- Find where the trouble is, fix it or pass it on, and tell the people it affects.
- Or take a change night: one planned change after hours, with checks and a way back.

## Network builder

- Set up a small office yourself: drag a switch and a router onto the plan, cable them, give the office its addresses
  and test it.
- One job so far, with hints and a "Show me how".

## SOC

- You can now respond during a shift: isolate a computer, block an address, reset a password or end a session.
- See what your action changes. A clock is optional.
- Two new investigations.
- See what a computer logged around any record.

## Projects

- The backup, leaver and team folder projects ask for more.
- A new networking project.
- Several checks now accept more of the fair ways to do a task, and fewer unfair ones.

## Finding your way

- SOC and NOC opens on one page with its three kinds of work, and each has a way back to it.
- Ctrl+K also finds things on a simulated computer, and can ask your model.
- Back returns to where you were. Long lists can be filtered.
- Clearer words, reports and error messages.
- The one-file program now starts on a computer with IPv6 turned off.
- The desktop works with the keyboard alone.

## Also new

- A frame cap setting for the 3D places.
- People in the 3D places look and sit better.
- The 3D places are tidier and their wording is clearer.
- In the night office a rack and the server console open one server each. Walk to another rack to see it, or use the
  on-call laptop.

## Good to know

- Skill percentages can read lower than in 0.5.0, because there is more to complete.
- If you left the team folder or leaver project open in 0.5.0, its new files are added to your simulated server. Your
  work stays.
- If such a project is open on your own VM, press **Start over**.
- The changed projects have not been run on a real VM for this version.
- The 3D places need a powerful computer with a graphics card.
- This is still an early pre-release, so expect rough edges.

Veyra and Veyra Labs were built with AI agents under Brian's direction.

Built with Veyra f03d94b.

**Windows:** download the zip, unzip it and double-click `Start Veyra Labs.cmd`.
**Linux (x64, preview):** download the tar.gz. The interface has been tried on Ubuntu-based systems. The 3D places are
untested on a real Linux PC.
