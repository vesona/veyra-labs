# Veyra Labs

![A basement server room with racks on both sides under amber lamps](docs/media/opening.jpg)

**Veyra Labs is a free, open-source IT and cybersecurity simulator for Windows and Linux.** Practice help desk,
networking, Linux and Windows Server administration and SOC analyst work on your own computer. Something is not
working: you find out why and put it right. Then what you did is checked, including for anything you broke on the way.

**[Download for Windows](#start-in-a-few-minutes)** · [Linux](#start-in-a-few-minutes) ·
[Try it in your browser](https://vesona.dev/veyra-labs/try) · [Website](https://vesona.dev/veyra-labs/) ·
[Run from source](#run-from-source) · [What is simulated](docs/what-is-simulated.md)

## What is in it

- **95 troubleshooting tickets** for Linux, Windows Server and Rocky Linux, and eleven jobs on a simulated Windows Server
- **20 jobs in a terminal in your browser**: a practice AWS account, routers, switches and firewalls, and server security
- **RHCSA practice** on a simulated Rocky Linux 10 server: a study plan by day, 178 practice tasks and six timed mock
  exams, and 23 tasks on two real servers of your own
- **Real routers** to repair, and **real Docker and Podman** to work with, each on a Linux server of your own
- **33 security investigations**, SOC shifts with a queue of alerts, log searches and alert rules in KQL, and four network
  incidents
- **174 lessons**, each with small goals to work out yourself, and **over 900 review questions**
- **21 build projects** and **26 scripting tasks** in Bash, PowerShell and Python
- **A bench**: cable simulated servers, a switch and a router together and try anything, with no task and no grade
- **6 places in 3D** to walk through, network operations shifts and a network builder

Topics include Linux permissions, services and logs, SSH and sudo, DNS, DHCP, subnets, VLANs, routing, firewalls,
Windows Server, Active Directory, Group Policy, Microsoft 365, SELinux, backups, Git, pipelines, containers, databases,
AWS, patching, VPN, Wi-Fi, email and printers. The app shows one system at a time: switch between Linux, Windows Server
and Rocky Linux from the menu at the top. **Operations** beside it holds security, networks, the
cloud and the bench.

## Who it is for

People learning IT support, system administration, networking or cybersecurity, from a first command upward. It works
as a home lab that needs no extra hardware to start. You practice reading the evidence, finding the cause and proving
the fix, on problems you can try again. If you have never used Linux, a plan of 13 steps starts with your first
command. It is practice, not a certificate.

## Common questions

**Is Veyra Labs free?** Yes. It is open source under the MIT License, with no subscription and no account.

**Do I need a virtual machine or a home lab?** Not to start. Simulated Linux, Rocky Linux and Windows servers are built
in. The Windows Server tickets and most Rocky Linux tickets need your own VM.

**Can I practice SOC analyst work?** Yes. You search Windows and network logs, close or escalate alerts, respond to
intrusions and write a short report. The companies and their logs are invented.

**Does it need the internet or an AI model?** No. Both are optional after the download. A model on your own computer
can help you think, if you want one. You can also choose an online service with your own key.

## Small and quick

The Windows download is **about 38 MB**. It is one program, and there is nothing else to install. The six 3D
places, the music and the simulated servers are all in it. It opens in your web browser. The app itself uses
about 60 MB of memory at start, not counting your browser. Every room, object and person in
3D is built in code, so there are no model files.

## One job, from the first sign to the fix

It is 07:40 in a warehouse. No parcel labels print and the scanners are offline. The lorry leaves at 08:30.

![The warehouse job in four pictures: a waiting loading bay, a red status board, a green board, a forklift at work](docs/media/warehouse-job.webp)

You walk the building, look at what is there, ask the people and try things on the equipment. When it works, you see it.

| Before | After |
| :---: | :---: |
| <img src="docs/media/board-before.jpg" alt="The bay board: printer offline, scanners offline, nothing labeled" width="420"> | <img src="docs/media/board-after.jpg" alt="The bay board: printer OK, scanners OK, 42 of 42 labeled" width="420"> |

The job checks the result, not the commands you typed. A quick fix that leaves something open counts against you.

## What you do has consequences

In the security room, time moves on while you work. A weak spot you leave open can be used, people remember how you
treated them, and a report at the end explains what happened.

## Six places

<table>
<tr>
<td align="center" width="50%"><img src="docs/media/warehouse.jpg" alt="A loading bay with shelving and a status board" width="420"><br><b>The warehouse</b><br>Patch leads and a switch console. Simulated.</td>
<td align="center" width="50%"><img src="docs/media/clinic.jpg" alt="A clinic reception with a member of staff at the desk" width="420"><br><b>The clinic</b><br>A share, a locked account, a new starter. Simulated, or your own VM.</td>
</tr>
<tr>
<td align="center" width="50%"><img src="docs/media/security.jpg" alt="A dark office at night, rain on the windows and an empty evidence board" width="420"><br><b>The security room</b><br>Read the logs, find how someone got in, shut them out.</td>
<td align="center" width="50%"><img src="docs/media/office.jpg" alt="A server room behind glass beside a night office" width="420"><br><b>Wren House Operations Room</b><br>The night shift: walk the floor and work the tickets.</td>
</tr>
<tr>
<td align="center" width="50%"><img src="docs/media/hall.jpg" alt="The glass entrance to a server floor, with aisles of racks behind it" width="420"><br><b>Tidewater Colocation</b><br>Ubuntu servers with something wrong, and a failed drive to swap.</td>
<td align="center" width="50%"><img src="docs/media/basement.jpg" alt="A small brick server room under warm lamps" width="420"><br><b>Wren House Lower Ground</b><br>Rocky Linux servers with something wrong. Two of the eleven jobs need your own Rocky VM.</td>
</tr>
</table>

You walk the places in first person, with a mouse and keyboard. They ask more of your computer than the rest of the
app. If they feel slow, lower the picture quality under **Settings**.

## At the desk

A ticket tells you what someone noticed and gives you a server to work on, from a terminal. What you do is checked on
the machine afterward.

![A ticket beside a terminal on a simulated server](docs/media/ticket.jpg)

In **SOC**, alerts from made-up companies land in one queue. Search their logs, close or escalate each alert, and
report what was real. In a shift you can also respond: isolate a computer, block an address, reset a password or end a
session, and see what it changes.

![An alert queue beside the log records of one company](docs/media/soc.jpg)

Under **Log search** you search sign-in records in a part of KQL, the language of Microsoft Sentinel, and write the rules that
raise an alert. In two jobs you attack a practice server of your own first, then find your traces and close the way in.

![A search in KQL, with the records it found below](docs/media/log-search.jpg)

**Network operations** is a shift on a company's network. Keep its two sites working, or make one planned change after
hours.

In the **network builder** you set up a small office yourself: drag a switch and a router onto the plan, cable them,
give the office its addresses and test it. Four jobs, with hints and a "Show me how".

![An office plan with a switch in the cupboard and one computer cabled to it](docs/media/network-builder.jpg)

**Scripting** tasks give you an editor beside the terminal, in Bash, PowerShell or Python. A script is checked by what it
does. PowerShell and Python run on your own computer, so they are off until you allow them.

After a problem or project, the review shows what each command changed, and good ways to do the job. Now and then a
problem you solved comes back with new values, to see whether it stuck.

**Learn** teaches before it asks. A lesson says what something is and when you use it, lists the commands, and shows a few
examples. Then you get small goals to work out yourself, and a short check at the end. Most Linux and Windows lessons have
a simulated server or PC beside the text.

![A lesson with its goals, and the practice terminal open beside it](docs/media/lesson.jpg)

A Linux problem or project that runs on the simulator can also be worked on a desktop, with files, services, logs,
users, a firewall, disks and terminals on the same machine. You can change how the desktop looks.

![A Linux desktop with the ticket, a terminal and a file manager open](docs/media/desktop.jpg)

On the **bench** you fill a rack with simulated Ubuntu and Rocky Linux servers and cable them to a switch and a router.
Break what you like: you can mark a moment and go back to it.

![Two servers cabled to a switch in a rack, and the ping that one of them just sent the other](docs/media/bench.jpg)

In Settings you choose a theme or make your own, and which tabs show. The [guide](docs/guide.md) covers each part.

## Start in a few minutes

Veyra Labs 0.6.9 is an early pre-release. You need no account, virtual machine or cloud service to start.

1. **Windows:** download `VeyraLabs-0.6.9-win-x64.zip` from the
   [latest release](https://github.com/vesona/veyra-labs/releases/tag/v0.6.9), unzip it and double-click
   `Start Veyra Labs.cmd`.
   **Linux (x64, preview):** download `VeyraLabs-0.6.9-linux-x64.tar.gz`, unpack it, run `./VeyraLabs.Api` and open
   <http://localhost:5180>. The page asks once for a code and says which file holds it. The interface has been tried on Ubuntu-based systems. The 3D places are untested on a real
   Linux PC.
2. New to Linux? **Today** shows your first step. Otherwise open **Problems** and take a ticket, or open **Places** and pick
   the warehouse.
3. Stuck? Each ticket has hints that you open one at a time.

**The 3D places are very demanding.** Use a powerful computer with a graphics card for them. The rest of the app is
light. In a virtual machine without a graphics card, the places are too slow to use.

## What is real and what is not

The places are simulations with simplified networks. The built-in servers imitate Ubuntu and, for the RHCSA practice,
Rocky Linux 10, and know a limited set of commands; type `help` in the terminal. The simulated Windows Server and PC know
the PowerShell commands that their jobs and lessons use, and are not Windows. Tickets have been run on real VMs with
Ubuntu Server, Rocky Linux and Windows Server 2025. [What is simulated](docs/what-is-simulated.md) goes
through it piece by piece, and the [release notes](docs/release-notes-0.6.9.md) say what was checked and what was not.

## Before you use it

- It is a single-user tool. It listens on your own computer only, so do not expose it to a network.
- Use only disposable VMs. Exercises break things, and the lab key gives full control of the VM.
- A PowerShell or Python script runs as you and can change anything you can. Read it before you run it.
- Do not type real passwords or secrets into it, above all with an AI server on another machine or online.

Veyra Labs has no account and no tracking, and we don't collect your data. Your progress stays on your computer. It
goes online only for update checks you turn on, for downloads you start, or if you connect an online AI server. That
server receives what you use with AI, under its own privacy terms. Virtual machines that use NAT can reach the
internet themselves. In the app, **Settings, Privacy and data** lists every address and what is stored.

[Security](docs/security.md) has the rest.

## Run from source

You need Windows, [Git](https://git-scm.com), the [.NET 11 SDK](https://dotnet.microsoft.com/download) and
[Node.js 22+](https://nodejs.org). Veyra Labs builds against [Veyra](https://github.com/vesona/Veyra), so clone
the two side by side. The second command picks the
version of Veyra that this version of Veyra Labs was built and tested with:

```powershell
git clone https://github.com/vesona/Veyra
git -C Veyra checkout 6aad211
git clone https://github.com/vesona/veyra-labs
cd veyra-labs
.\start.ps1
```

It opens <http://localhost:5180> in your browser (`-NoBrowser` turns that off, `-Port` picks another port).

[Building and developing](docs/running.md) covers the native build and the tests, and
[CONTRIBUTING.md](CONTRIBUTING.md) goes from opening Visual Studio to your first change.

## Why it exists

I built Veyra Labs because I wanted somewhere to practice fixing real IT and security problems on my own computer. I
still use it for that, and I made it open source so others can too.

## License and credits

Veyra and Veyra Labs were built with AI agents under Brian's direction.

Veyra Labs is under the [MIT License](LICENSE), except the music and one question file. The music in
`web/public/night/music` was made with Stable Audio and is under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/),
with [the credit named here](THIRD-PARTY-NOTICES.md#music). `src/VeyraLabs.Api/Questions/commands.txt` adapts
[tldr-pages](https://github.com/tldr-pages/tldr) and stays under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Port questions use the IANA port registry, review scheduling
follows py-fsrs, and investigations use MITRE ATT&CK technique names, (c) The MITRE Corporation.
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) has these and the fonts and packages, with their terms.

Veyra Labs is part of the V Suite by Vesona, with [Veyra](https://github.com/vesona/Veyra), [Vyko SDK](https://github.com/vesona/vyko-sdk) and
[Vyko Lang](https://github.com/vesona/vyko-lang).
