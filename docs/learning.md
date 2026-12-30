# Learning: the path, and how teaching works in the code

## The goal and the path to it

A person who has never typed a command should end up able to do the work of a mid-level IT generalist. The app is
not there yet. This is the order of stages, and where it stands today.

| Stage | The person can | In the app now |
| --- | --- | --- |
| 1. First steps | Move around a server, handle files, edit a setting, say what an IP address is | Lessons, a first walk-through and two file tasks. More hands-on tasks would help |
| 2. Run a Linux server | Manage accounts, permissions, services, logs, storage and the network, and fix them | The strongest part: lessons and many problems |
| 3. Run a Windows Server | The same on Windows, plus Active Directory and Group Policy | Lessons go from the basics toward mid-level. Problems need the person's own VM |
| 4. Support people | Fix a user's PC, accounts, mail, Wi-Fi, VPN and printers, and explain it | A start: how to troubleshoot, ticket notes, a PC with no network, questions and one problem. Lessons on accounts, mail, Wi-Fi, VPN and printers. Mail, Wi-Fi, VPN and printers have one settings task each |
| 5. Networks | Plan addresses, build, and find where traffic stops | First lesson to a layered fault, with drills, one builder job and a review of the steps taken |
| 6. Security | Notice an attack, find what happened, contain it | Investigations and alert shifts |
| 7. Cloud and automation | Accounts and resources in a cloud, scripts for routine work | Scripting only |
| 8. Judgment | Choose what to fix first, change safely, write it down, hand over | Projects, reviews, and unscored questions after two hard problems |

Work on one stage until it is good before spreading to the next. Stage 1 comes first.

## What is covered

Counted on 12-27 from the lesson files, and measured against public exam outlines. An outline is a yardstick for
breadth only: passing one of these exams was not tested, and nobody but the owner has tried learning from the app.

- **A+**: CompTIA [220-1201 and 220-1202](https://www.comptia.org/en-us/certifications/a/core-1-and-2-v15/)
- **Network+**: CompTIA [N10-009](https://www.comptia.org/en-us/certifications/network/)
- **Linux+**: CompTIA [XK0-006](https://www.comptia.org/certifications/linux)
- **Security+**: CompTIA [SY0-701](https://www.comptia.org/en-au/certifications/security/v7/)
- **Windows Server**: Microsoft [AZ-802](https://learn.microsoft.com/en-us/credentials/certifications/resources/study-guides/az-802)

| Able to | Yardstick | With practice | Reading only | Missing |
| --- | --- | --- | --- | --- |
| Run a Linux server: files, accounts, permissions, services, logs, storage, packages, jobs | Linux+ system, services, troubleshooting | The strongest part | Missing evidence, cleared logs | Boot process and boot repair, kernel modules, performance analysis in depth; priorities are reading only |
| Automate: shell, git, containers | Linux+ automation (17%) | Scripting and git tasks; build an image, run Compose, back up a database | Ansible | A terminal job for git (the practice is scripts), Python, CI/CD, Kubernetes |
| Secure a Linux server | Linux+ security (18%) | sudo, permissions, SSH keys, password locks, certificates, SELinux (Rocky) | Password storage in depth | MFA, LDAP and Kerberos, file encryption, integrity checks and scanning |
| Plan and troubleshoot networks | Network+ | Addresses, subnets (drills, one build), names, ports, firewalls, one routed path | DHCP, VLANs, NAT, IPv6 | Routing protocols, switching practice, wireless design, cabling, monitoring tools |
| Run Windows Server | AZ-802 | Services, accounts, permissions, shares, firewall, DNS, IIS, tasks, disks, remoting (needs your own VM) | Updates and recovery, event logs | AD sites, replication and trusts, DHCP server, Hyper-V, Storage Spaces, DFS, performance monitoring, the Azure and hybrid topics |
| Support users and their devices | A+ Core 1 and 2 | Troubleshooting, tickets, sign-in, mail, VPN, Wi-Fi and printer settings, reading drive health | Hardware, phones and Macs | Hands-on for hardware and mobile devices, installing an operating system, removing malware, safety procedures |
| Notice and handle attacks | Security+ operations, threats | Investigations and alert shifts | Security basics | Phishing and malware analysis, vulnerability management, risk, compliance, security architecture |
| Read and fix data | (part of automation above) | A JSON export, a netplan YAML file and a small SQL database, one job each | XML, regular expressions on logs | A second job for each |
| Use cloud and virtual machines | A+ (11%), Network+ | A firewall rule ticket, resource and snapshot reports, all from files | Virtual machines, cloud, Microsoft 365 and Entra ID | A real console or hypervisor to work in |
| Work like a professional | A+ operational procedures (21%) | Ticket notes, projects, unscored judgment questions | Keeping systems running, backups | Change requests, documentation, asset handling |

**What still cannot be practised honestly:** a user's own PC (seeing Wi-Fi networks, a print queue and its service),
a hypervisor and a cloud console, and anything with a screwdriver. The first two would need a new simulated machine;
the Wi-Fi and printer tickets work on settings and log files in the meantime. **Real gaps that would need a new
topic:** the boot process and boot repair, and change management with documentation.

## How a lesson becomes progress

1. **The file.** One `*.lesson.json` in `src/VeyraLabs.Api/Learning/Content`. Text, commands with what they print
   (`walk`), check questions, and the problems that practice it (`practice`). Nothing in it comes from a model.
2. **Loading.** `LessonLibrary` in [Lessons.cs](../src/VeyraLabs.Api/Learning/Lessons.cs) reads every file at startup.
   A mistake in one stops the app and names the file and line.
3. **The page.** `GET /api/lessons/{id}` sends the lesson with the answers removed and the choices shuffled.
   [LessonPage.tsx](../web/src/pages/LessonPage.tsx) draws it.
4. **The check.** `POST /api/lessons/{id}/check` marks the choices on the server, saves the run and returns the
   answers. The page keeps the answers to missed questions hidden until the person asks, so that the next go is recall
   and not copying. The server, not the page, decides what passed.
5. **What comes next.** [LearningPath.cs](../src/VeyraLabs.Api/Services/LearningPath.cs) picks the next step from the
   saved runs and attempts: something unsolved first, then the next lesson whose `after` list is passed, then its
   practice. You do not edit it to add content.

## Writing a lesson that teaches

The owner's rule: lessons cover the whole field, at least at a high level. A lesson is not a guide to a problem in the
app. It teaches how something works and why, so that the learner can reason about problems they have not seen.

- Never walk through, or give away, a problem's fault or fix. Use a made-up service, port and file for examples.
  Linking the problem in `practice` is fine.
- Teach a command before any problem needs it.
- Say what it is for, what it prints, and what can go wrong.
- Run every command and copy its real output. [The recipe](agents/lesson.md) says how.
- Ask about a situation ("this prints that, why?"), not for a definition. Make every wrong choice something a
  learner could believe.
- A new lesson goes in order by `order`, and `after` may only name lessons with a lower one.

## A first hands-on task

`files-tidy-desk.exercise.json` is the smallest example of one. It puts files in the learner's home folder
(`install_home_file`) and checks where they ended up (`home_path_gone`, `home_file_has_line`), never which commands
were typed. `"writingOptional": true` marks it as a job with nothing broken: the page asks for a plan instead of a
guess at the fault, and no writing is required.

- **What is checked** comes from Veyra's `Environments/PracticeFiles.cs`.
- **What the walkthrough says** about each command is in
  [WalkPlan.cs](../src/VeyraLabs.Api/Services/WalkPlan.cs), in `Change` and `Before`. Add a case there for a new command.
- **To make another task:** copy the two files (`.exercise.json` and `.play.json`), change the files and checks, list
  the new id in a lesson's `practice`, then run `.\vl play --problem <id>`.

## Try it yourself

Each exercise is a little harder than the one before. Undo your change afterward with `git restore <file>`.

1. **Change a sentence.** Edit a note in `files-and-folders.lesson.json`, restart the app and find it under Learn.
2. **Add a check question.** Add one to the same file, then run `dotnet test --filter FullyQualifiedName~Lesson`.
3. **Break a lesson on purpose.** Remove a comma, start the app and read how it names the file and line.
4. **Follow a check.** Put a breakpoint in `LessonService.Check`, answer a check in the app and step through.
