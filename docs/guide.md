# Guide

Each part of Veyra Labs, and how to add real machines.

## Real VMs

Needs VMware Workstation, the Windows OpenSSH client, and a Linux VM you can afford to reset.

**Which distributions.** Any that runs systemd and has Python 3.7 or newer. The setup script installs what is
missing with `apt`, `dnf`, `yum`, `zypper` or `pacman`; with another package manager it lists the packages to
install by hand. Distributions without systemd (Alpine, Void, Devuan) and NixOS are not supported. Ubuntu Server and
Rocky Linux have been run on real VMs. The simulated server imitates Ubuntu, and automatic VM creation makes Ubuntu.

1. In **Settings**, generate the lab SSH key. It is separate from your own keys.
2. Install the VM with **OpenSSH server** and a NAT adapter. 2 vCPUs, 4 GB RAM and a 30 GB disk are plenty.
   From Windows, `ssh` into it, then run the download command and the `sudo bash` command that Settings shows.
   The script (`deploy/lab-vm-setup.sh`) creates a `veyralab` user with passwordless sudo, so use a disposable VM only.
3. Power off, set the VM's network adapter to **Host-only**, turn shared folders off, and power on.
4. In Settings, pick the VM from the list (or give its `.vmx` path), **Check that it is safe**, **Detect** or type its IP address, and register.
5. Create the baseline snapshot. Veyra Labs shuts the VM down for it and starts it again, because saving a running VM's memory can take many minutes.

**Containers.** With `systemd-nspawn` in the VM (the `systemd-container` package on most distributions), each problem runs in its own
`systemd-nspawn` container (`deploy/lab-box.sh`): its own files, services and loopback network on a
shared copy of the VM's system. Several problems can be open at once, they save themselves, and the VM
is not changed, so no restore is needed. The setup script installs the package. Without it, a problem
uses the whole VM. Containers share the VM's kernel, so they are not a security boundary. Restoring the
VM removes any open containers.

Veyra Labs refuses bridged or NAT adapters and shared folders. Before every change it confirms the
machine is the registered VM (SSH host key, network adapter address, machine id and a marker file),
and it asks for your approval before preparing or restoring. Restore uses VMware snapshots, so it
works even when the guest is badly broken. Veyra Labs never deletes snapshots.

## Windows Server

Fifteen problems, on services, NTFS permissions, the firewall, accounts, scheduled tasks and more, and two projects.
**They need your own Windows Server VM**: the built-in simulator only imitates Linux. Nothing from Microsoft is
included. Microsoft offers a free 180-day [evaluation of Windows Server](https://www.microsoft.com/en-us/evalcenter/evaluate-windows-server-2025),
which has to be activated over the internet in its first 10 days.

1. Choose **Windows Server** from the system menu at the top, and generate the lab SSH key in **Settings**.
2. Create a VM with a NAT adapter and install Windows Server (Server Core is enough: 2 vCPUs, 4 GB RAM, 60 GB disk).
3. Inside it, in PowerShell as Administrator, run the two commands that Settings shows. The script
   (`deploy/lab-vm-setup.ps1`) turns on OpenSSH, creates a `veyralab` administrator that signs in with the lab key,
   and marks the VM as a lab. Use a disposable VM only.
4. Shut it down, set the adapter to **Host-only**, power it on, then register it and create the baseline snapshot.

A Windows problem uses the whole VM, so one can be open at a time and **Restore** reverts it to the snapshot.
There are no containers, automatic VM creation or AI-written problems for Windows yet.

## Local AI (optional)

Start the local server in LM Studio, Unsloth or Basalt, then open **Settings**, General. The server that is running
appears under **AI server**: press **Connect**. The app uses the model that is already loaded and never loads one by itself.
**Set up by hand** has other servers that speak the OpenAI format, such as Ollama, and the online services, which need your
own key.
After you submit a problem you can have your explanation graded and ask the lab partner follow-up
questions. The model's grade is advice: the score comes only from checks on the machine. Both
open once you submit, so they cannot give the answer away.

While a problem is open you can ask the **lab partner** (Ctrl+J) for help. It reads the ticket and your recent terminal
lines, and is not given the root cause or hints you have not opened. While a question is still to be answered, it gives hints
and does not say which choice is right. The name of the model in its box opens the choice of model and how much it
thinks. In RHCSA practice the AI helps in steps, and it is off in mock exams.

Under **Models and memory**, Settings lists the downloaded models with Load and Unload buttons (LM Studio, Unsloth and Basalt),
a live reading of graphics memory (NVIDIA only) and RAM, and a warning when a model is unlikely to fit.

Beside it, **active VMs** shows how many lab VMs are on. From there you can start or shut down a VM, or experiment on
it freely: in a scratch container of its own where the VM supports containers, so open problems are not disturbed.
Under **Settings, Advanced** you can have idle VMs shut down after a time you choose (off by default, with a warning
first).

**Activity**, at the top right, shows what is running in the background (downloads, VM creation, snapshots, model
loading, AI requests), with sizes and where files go, and what finished or failed. It can also send a desktop
notification when slow work ends.

## Let Veyra Labs create a VM

In **Settings**, switch on **Automatic VMs** and download Ubuntu's server image once (about 775 MB). Pick a ready
choice (Linux practice, Web server, Database server or Containers), which needs no model, or describe what the VM is
for and the local model chooses its size, packages, extra accounts and folders. The app builds it, sets it up on NAT,
moves it to host-only, registers it and takes its baseline.

The app, not the model, holds each VM to your limits: 4 GB or 15% of memory (whichever is larger) stays free once
it is running, and 50 GB or 10% of the drive once its disk is full. A VM that would go past one is only created if
you confirm it, and one that cannot fit is refused. The warning says what the limit is and has a **Change limit**
button; the numbers are also under **Settings → Advanced**. VMs stay small unless plenty is free, packages come from
a fixed list, and the model writes no commands.

## Finding a problem

**Problems** lists the tickets for the system you chose at the top, with the filters beside them: topic, difficulty, progress,
command and what a ticket needs. Search in plain words ("a short one about backups I have not solved"): your local model picks
the matches, and without one the search matches words. Commands are listed by kind of problem, so a filter does not give the
fault away. **Find practice** lists every kind of work for every system in one place, and **History** what you did.

On Linux, **Today** follows a [plan from zero](behaviour/plan-from-zero.md): 13 steps of lessons, each with problems that use only
what you have read. Problems also has a [mixed test](behaviour/mixed-test.md): a few problems you have never opened, from areas you
have practiced. On every system, Today now and then offers [a problem you solved](behaviour/coming-back.md) again, with new values.

Each problem lists the broad skills it can use before you start. After you submit, **Skills learned** shows what you
practiced, how each skill level moved and what is worth remembering.

## Learn

**Learn** has short lessons with commands to step through, small models to try and a knowledge check, each leading
into matching problems, projects and questions. Most Linux lessons have a practice server: **Open the practice terminal**
starts it beside the text, and **Try it** puts a command there for you to run. Most parts end with **Your turn**: small
goals to work out yourself, without a command to copy. Nothing checks it, and **Show one way** gives one answer to compare. **Recap** shows a lesson's parts, key words and
commands on one sheet. Each lesson ends with the pages its facts were checked against. The lessons need no model. The lab partner can see the lesson you are reading, and can teach other topics with
your model, which may get facts wrong.

Already know a lesson? **Mark as done** counts it as done in the list and your study plan without the check. It gives no
points or skill progress, reads **Marked done** rather than **Completed**, and can be taken back.

Most Windows lessons open a simulated Windows Server or Windows PC in the same place. It has the commands of the lesson, and
a command it does not simulate says so. The same commands can be typed in PowerShell on your own Windows PC, which shows its
own names and addresses.

The lessons of the RHCSA plan and of the Linux plan open with **Before you start**: what they rely on, each in a sentence
with the lesson that teaches it.

Most lessons of the RHCSA plan have **Common pitfalls** below the check: what goes wrong, how you notice it and how to avoid it.
With Rocky Linux chosen, Learn has a link to all of them on one page.

### From a job ad

**Progress**, then **Job ad**. Paste an ad to see what it asks for, what you have solved and what to practice next. No model is
needed. The ad is not saved.

## SOC

The daily work of a SOC (security operations center) is under **Operations**, Security. It runs on simulated Windows and
network logs, so it needs no VM.

A **shift** puts alerts from several simulated companies in one queue. Some are intrusions and some only look like one.
You search each company's logs, close or escalate each alert, build a timeline and write a short incident report.
Veyra Labs raises the alerts with its own rules over Veyra's records; whether each one is real, and what the report has
to say, comes from Veyra's facts about the incident.

**Shift settings** choose how many companies, how many of them are under attack, how hard the cases are, the longest
queue, which cases can be drawn, and whether there are hints, guidance and AI help. A shift with fewer than four
companies earns less XP and counts for less toward your skills.

With a model loaded you can ask it to explain a log record or an alert rule, review your handover, or set a shift up
from a description and write its opening. It is not told the answers, and it can be wrong. It does not write cases.

An **investigation** is one company's logs with questions to answer. Answers are compared with the generator's own
record of what happened, not judged by a model, and the result counts toward your skills and history.

`Veyra.Labs` is the practice server, the ways it breaks and the tests of its state; `Veyra.Application` generates the
investigation logs. The exercises, hints, grading and everything that runs a VM stay here. If your Veyra checkout is
not beside this one, set the `VeyraRoot` MSBuild property.

More investigations are folders under `src/VeyraLabs.Api/Investigations/Scenarios`; see the README there.

### Log search

**Security**, then **Log search**. You search sign-in records in a part of KQL, the query language of Microsoft Sentinel.
Six searches come first, then three alert rules, which are judged by what they catch and what they raise for nothing. The
lesson **Searching logs with KQL** starts from zero. What runs, and what does not, is in
[log-search.md](behaviour/log-search.md).

## Network operations

Under **Operations**, Network. A **shift** keeps a company's head office and warehouse working: find where the trouble is, fix
it or pass it on, and tell the people it affects. A **change night** is one planned change after hours, with checks and
a way back. Beside them are the **network builder** and drills for routing and packet capture. It is all simulated and needs no
VM.

## Bench

**Bench**, under Operations, is a rack of your own, with no task and no grade. Add up to four machines (Ubuntu, Rocky Linux or a
computer), a switch and a router, and press two ports to cable them. Each machine has a full terminal, and what you change on one
is what the others meet: a closed port, a stopped service, a wrong address or a pulled cable.

**On the wire** lists who asked whom and what came back, in UTC like the machines' own logs. **Look inside** shows a
machine's services, ports, disks and the files changed since the last mark. **Mark this moment** keeps how everything is now,
and a mark takes you back to it. **Save setup** keeps the whole rack under a name. What is simulated, and what is not, is at
the bottom of the page.

## Jobs in a terminal

Under **Operations**, each on simulated machines: jobs in a practice AWS account (Cloud), jobs on routers,
switches and firewalls (Network, Routers) and server security (Security, Security engineering). The request stays beside the machine, and **Check my
work** looks at the result.

## Real routers

**Practice on real routers**, in the Problems menu and under Find practice, is a small network of FRR routers on one Rocky Linux server in VMware. The page
shows what this computer needs, can make the server, and then shows which software is missing on it, with its size. Nothing is
downloaded or installed before you say yes.

## Real Docker and Podman

**Docker and Podman**, in the Problems menu and under Find practice, works the same way: one Rocky Linux server in VMware with both
tools, and a task that is checked after you restart it. The lesson **Docker and Podman: what really differs** is typed on that server.

## RHCSA practice

Choose **Rocky Linux** at the top. **Today** then shows the study plan, and **Problems** has the tasks and six timed mock exams
on a simulated server. **Real machines** there has tasks on two real Rocky Linux servers in VMware: the page shows what
they need, and Veyra Labs can make them for you.

### The study plan

The plan has 15 days. Each is sized for about 5 hours. A day has up to 6 lessons and 3 to 25 tasks, and three days near the
end each start with a mock exam. The last day is a light one for weak spots.

The plan goes by what you have done, not by the calendar. Today shows the first day with something left on it, so a missed
day is not skipped. It stays next. You can leave your dates and hours empty. Set them under the list on Today, or in Settings.

- **Start date:** the plan is fitted from this day.
- **Exam date:** the plan is fitted to the days before it. The exam day itself is not a study day.
- **Hours a day:** fewer than 5 means a plan day takes you longer than a day. More means you get through more than one.
- **Days a week:** fewer than 7 leaves your days off out of the count.

When the time is too short, extra tasks are left out first. Every exam objective stays in. If that is not enough, some days
are joined. If it still does not fit, the plan says so. It is fitted again each time, so missed days can shorten it.

### Review days

Turn on **Keep review days before the exam** and choose how many, from 1 to 14. It is off until you turn it on, and it needs
an exam date. Those last days before the exam get no new work, so the rest of the plan has less time and may be shortened.
Mock exams stay part of the plan.

On a review day, Today lists tasks to do again: ones you missed last time, up to 6 you solved before (those due soonest
first), and up to 3 from areas your last mock exam found weak. If part of the plan is not done, Today says how much.
Turn review days off to see it.

## Scripting

A scripting task has an editor beside the terminal. The script is checked by what it does. Bash runs on the simulated
server. PowerShell and Python run on your own computer, so they are off until you allow them: [Security](security.md) says what that
means.

## Desktops

A problem or project on the simulated Linux server can also be worked on a desktop, on the same machine as the
terminal. Settings changes its style, colors, wallpaper, dock and pinned programs.

## Make your own exercises

Open **Problems**, **New problem**, then **Make one by chat**, and describe what you want to practice. The local model picks from the faults the lab knows how to
make and undo, writes the ticket, and you refine it in the same chat. The application builds the operations, checks
and answer key itself, and proves on the simulated server that the draft breaks and can be fixed. Add it to
**Problems** to play it, simulated or on a real VM.

You can ask the lab partner about a picture, such as a screenshot or a diagram: paste it into the message box, or choose **+**,
**Add a picture**. The model has to be one that reads pictures.

With LM Studio, Veyra Labs asks what the chosen model can do. Attaching a picture and switching thinking off are only
offered when the model reports them.

## Add your own

Write your problems, projects, questions, lessons and API addresses in
[`MyContent.cs`](../src/VeyraLabs.Api/Mine/MyContent.cs), which starts with examples. Type `Do.` to see the ways to break
the practice server and `Expect.` to see what you can check. Then check your work and restart:

```powershell
dotnet test tests/VeyraLabs.Tests
```
