# What is simulated, and by whom

**Veyra** is the engine in `../Veyra` (C#). **Veyra Labs** is this app (C# server in `src/`, React in `web/`).
This describes the version it comes with.

## In short

| Who | Simulates |
| --- | --- |
| **Veyra** | A practice Linux server, and the logs of companies where something did or did not happen |
| **Veyra Labs, server** | What happens to the office racks, one two-system break-in, alerts, rules and drills |
| **Veyra Labs, browser** | Lesson models, and the 3D places' sites: network, power, doors, hardware, people |
| **Nobody** | Real VMs. They are real Ubuntu, Rocky Linux or Windows Server in VMware |

The line above every terminal says which machine it is on, and whether that one is simulated or real.

## The app

Paths starting `Veyra.` are in `../Veyra/src`. Other paths are in this repository.

| Thing | Who | Code | How real |
| --- | --- | --- | --- |
| Ubuntu server: files, owners, modes, services, accounts, disks, firewall, shell | Veyra | `Veyra.Labs/Simulated` | **Simplified.** One machine in memory with a limited set of commands |
| Docker on that server: building images, containers, volumes, networks, Compose, and PostgreSQL inside | Veyra | `Veyra.Labs/Simulated/Containers` | **Simplified.** Only a few images exist, a program runs only if the simulator knows it, and the database understands a small part of SQL. Messages, states and exit codes were recorded from Docker 29 and PostgreSQL 18. Image and file sizes are not real |
| A team’s Git server on that server: a protected branch, pull requests, pipelines and the `gh` command | Veyra | `Veyra.Labs/Simulated/Hub` | **Simplified.** It stands in for GitHub and reads its workflow format. A run is over at once, there is one self-hosted runner, `actions/checkout` is the only ready-made action, and there is no web page. The answers of git were compared with git 2.43. Those of `gh` and the messages about a workflow file were written from the documentation and the source code, not from a run on GitHub |
| The bench: machines, a switch and a router cabled together | Veyra | `Veyra.Labs/Bench`, `Veyra.Labs/Simulated/Bench`; the page is `web/src/bench` | **Simplified.** The same servers as elsewhere. Whether one reaches another follows the cables, VLANs, the router's rules, each machine's address and its firewall. No packets, delay or speed. nft and iptables change the same rules, and ufw only shows. A published Docker port goes around the input rules, as on a real server. iptables has only the common options and the filter table, and there is no DOCKER-USER chain |
| Faults in problems | Both | `Veyra.Labs/Environments` (the approved operations and checks), `src/VeyraLabs.Api/Exercises` (tickets, which faults) | Linux problems use the same operations and checks on the simulator and on a VM. Windows problems run on a VM only; the eleven Windows Server jobs run in the page (below) |
| Tasks on real machines (`/real/...`) | **Nothing** | `src/VeyraLabs.Api/RealTools` | Two real Rocky Linux servers in VMware. The machine itself prepares and checks each task |
| Real routers (`/real/real-routers`) | **Nothing** | `src/VeyraLabs.Api/RealTools/LinuxKit/routers` | FRR routers in Containerlab on one Rocky Linux server in VMware. The routers themselves are checked. FRR is not Cisco IOS |
| Real Docker and Podman (`/real/docker-podman`) | **Nothing** | `src/VeyraLabs.Api/RealTools/LinuxKit/containers` | Docker and Podman on one Rocky Linux server in VMware. The server itself is checked, after a restart |
| Windows logs, DNS and firewall records of a small company, with its staff and any intruder | Veyra | `Veyra.Core`, `Veyra.Application/Investigations`, `content/packs` in Veyra | **Simulated records.** No machines behind them, and they do not change while you work |
| Linux server investigations (SSH, sudo and service logs) | Veyra | `Veyra.Application/Linux` | Simulated records. Some message formats are unchecked (noted in the file) |
| Extra investigation scenarios | Veyra Labs writes them, Veyra runs them | `src/VeyraLabs.Api/Investigations/Scenarios` | As above |
| Break-in across Linux and Windows | **Veyra Labs** | `Investigations/TwoServers.cs` | Its own record generator, not Veyra's |
| Email and cloud sign-in cases (sign-in log, audit log, mail flow) | Veyra Labs | `Investigations/CloudCases.cs` | Simulated records in a much reduced form of Microsoft 365's. Result codes are real; the tenant is not. External forwarding is allowed, though Microsoft 365 often blocks it by default. The "Revoke sign-in session" record is our own wording |
| Days of activity for rule tuning | Veyra | `Veyra.Application/Detections` | Simulated records |
| Windows Server jobs: Active Directory, Group Policy, shares, DNS, DHCP, backup | **Veyra Labs, browser** | `web/src/winserver` | **Simplified.** One domain controller as plain data and a limited set of cmdlets. It is not Windows, and no job was run on a real server. Parameter names, positions and the layouts listed below were checked against Microsoft Learn |
| Cloud jobs: networks, servers, access rights, storage, the record of changes, alerts, keys and secrets in AWS | **Veyra Labs, browser** | `web/src/cloud` | **Simplified.** One account and region as plain data, and 173 commands of the AWS command line. Nothing reaches AWS. Command names and options come from AWS's own models. Answers were compared with the real tool against a mock server, not with AWS itself. Everything is ready at once. No IPv6, load balancers, peering, endpoints or organisations. The history keeps changes only, not reads or refused requests. Events and mail arrive at once, a log file is only a name in the bucket, and an alarm mails for each event it counts. Rules send to SNS topics only, and topics to email only. No data is really encrypted, a secret keeps no older versions and rotates no password by itself, and `psql` runs only the few statements the job needs |
| Network jobs: access lists, NAT, VPN tunnels, OSPF and BGP | **Veyra Labs, browser** | `web/src/networks` | **Simplified.** Routers with about 200 of Cisco’s IOS commands, as plain data. Each packet and its answer are followed through lists, NAT, routes and tunnels. OSPF and BGP gave the same routes as FRR 8.4 in 32 networks. No time passes: a line that fails is noticed at once. No IPv6, no VLANs, no bandwidth or loss, no real encryption. OSPF has no virtual links or stub areas, BGP no communities |
| Security jobs: updates, a web server's rules, a firewall, DNS and mail protection | **Veyra Labs, browser** | `web/src/security` | **Simplified.** Ubuntu servers as plain data with about 70 commands. No shell loops, no IPv6. Package versions, CVE numbers and scores are real. Parceline and its weakness are invented. nginx's choice of a location, zone files and SPF were compared with nginx 1.24, BIND 9.18 and pyspf on thousands of random cases. DKIM keys are only text that has to match, not real cryptography. No mail is sent: a week is worked out from the records |
| Scripting tasks | Veyra Labs, on Veyra's simulator or your computer | `Services/ScriptTasks.cs` | Bash runs on the simulated server. **PowerShell and Python are real** and run on your computer. The web API of some tasks is a small one inside the app (`OwnComputer/PracticeApi.cs`) |
| Responding during a SOC shift | Veyra Labs | `src/VeyraLabs.Api/Soc/Response.cs` | **Simulated.** Actions change the shift's records, not a machine. Blocking an address also closes its open connections; on a real firewall that can be a separate step |
| SOC alerts and detection rules | Veyra Labs | `src/VeyraLabs.Api/Soc` | Real rules over simulated records. Veyra knows what really happened |
| Office racks: power button, restart, second ticket, a server cut off from its database | Veyra Labs, acting on Veyra's simulator | `Services/Consequences.cs`, `Services/Attempts.cs` | **Simplified.** The cut-off is a flag, not a network |
| Wren House Operations Room: rooms, weather, other equipment, and the picture on Today | Nobody | `web/src/night`, `web/src/office2d` | **Only shown.** The five real racks show their simulated server's state |
| People behind a ticket | Neither | `Services/People.cs`, `Exercises/People.json` | **Scripted answers.** A local model only picks which question was meant |
| Lesson models (permissions, services, name lookup, ports) | Veyra Labs, browser | `web/src/components/Demos.tsx` | A few rules each. Nothing runs |
| Subnet, name and traffic drills | Veyra Labs | `src/VeyraLabs.Api/Drills` | **Made-up command output** to read |

## The 3D places

Paths are under `web/src` unless the row says Veyra.

| Thing | Who | Code | How real |
| --- | --- | --- | --- |
| A site: cables, switch and VLANs, DHCP, DNS, reachability, firewall, accounts, shares, printers, event log | Veyra Labs, browser | `site/model.ts` | **Simplified.** Plain data and rules, no packets |
| Switch, router, firewall and server consoles | Veyra Labs, browser | `cases/warehouse/cli.ts`, `cases/warehouse/routerCli.ts`, `secops/sim.ts` | A small set of typed commands that change the site |
| Mains, battery backup, two power feeds | Veyra Labs, browser | `site/power.ts`, `site/feed.ts` | On, off and tripped. No electrical model |
| Drives, rebuilds, the night shift | Veyra Labs, browser | `site/hall.ts`, `site/night.ts` | Scripted clocks and states |
| Doors, badges, cameras | Veyra Labs, browser | `site/physical.ts` | A recording is a list of movements, not video |
| A world that moves on: attacker, timing, consequences | Veyra Labs, browser | `world/` | **Rules and a seed.** Time passes only while the room is open |
| People: trust, calls, what they remember | Veyra Labs, browser | `world/people.ts`, `world/dialogue.ts`, `places/talk.ts` | **Written lines** chosen by the situation. No AI |
| Walking, hands, rooms, the picture on a screen across the room | Veyra Labs, browser | `places/`, `cases/`, `screens/` | **Only shown** |
| Rocky Linux server with firewalld (one job in Wren House Lower Ground) | **Veyra** | `Veyra.Labs/Simulated/SimRocky.cs` | Simplified, like the Ubuntu one |

Which place uses what:

| Place | What is behind it |
| --- | --- |
| Clinic, warehouse | The browser site model, judged in the browser. The clinic then offers a similar problem on a real VM |
| Security room: remote access, server that calls out | The browser site model and world |
| Security room: box in the loading bay | **Both:** Veyra's logs (`the-whole-break-in`, fixed seed) plus browser doors, cameras and consoles |
| Security room: the scan report | Two Linux servers, a file server and a copier in the page (`secops/linuxHost.ts`, `secops/scan.ts`). The shell knows firewalld, services and packages as far as the findings need them. A finding is worked out from the machines each time a scan runs |
| Tidewater Colocation | Ticket jobs use Veyra's simulated Ubuntu. The drive and night shift jobs are browser only |
| Wren House Lower Ground | Ticket jobs on a real Rocky VM. The firewall one can also use Veyra's simulator |
| Network operations (a page, not a 3D place) | The browser site model for two sites, with a main and a backup provider line each: up or down, how much is lost and how full. Traffic is one figure a device; there are no packets or routing. The map draws links only. A change night changes one switch, and its copy of the configuration holds no leads. The incidents are separate and simpler: each is a set of facts that actions change, with fixed replies. There is no network behind them, and how long a computer keeps a failed lookup is simplified |

## The two desktops

One shared desktop (`web/src/screens/os/Shell.tsx`) has a Windows look and a Linux look. See
[terminal-and-desktop.md](terminal-and-desktop.md).

| Desktop | Where | What is behind it | How real |
| --- | --- | --- | --- |
| Linux, on a problem | The **Desktop** button on a Linux problem that runs on the simulator | The same simulated server as the terminal, through `Services/DeskApi.cs` and Veyra's `SimDesk.cs`. A change is a command run as you | **Simplified.** It can do nothing the terminal could not |
| Windows, the clinic's file server | The account job in the clinic | The browser site model, the same one the room and its PowerShell read | **Simulated** in the page. It is not Windows |
| A computer in a 3D place | Consoles, log readers and laptops | Whatever that place runs on (see above) | A real shell only where the job has a real or simulated server behind it |

Notes, Music and the two games (Bad Sectors and Cable Run) are ordinary programs in the app and simulate nothing.

## What is real

- **VMs.** `src/VeyraLabs.Api/Labs/Vmware` runs them. A problem breaks a real system and checks read it back.
  Containers inside a Linux VM are real too, but share its kernel.
- **Grading** reads the machine or the site's final state, never the commands typed. Investigation answers are compared
  with the generator's record.
- **A local AI model**, if you set one up, explains and suggests. It simulates nothing and never writes an answer key.

## How the two connect

Veyra Labs builds against a Veyra folder beside it. There is no network service between them.

| Through | Used for |
| --- | --- |
| `Veyra.Labs` (`ILab`, `SimulatedLab`) | The simulated server, and the operations and checks for every system |
| `Veyra.Application` | Investigation logs and tuning days. `Investigations/VeyraAdapter.cs` is the only file that calls the generator |

The browser site model is separate. It does not read or change Veyra's simulators or the VMs, and they do not report to
it. [site-model.md](site-model.md) says why.

## Data formats on the simulated server (0.6.5)

- **netplan** reads its YAML as strictly as netplan 1.2 does, for the block style netplan files are written in. The
  places and words of the usual indentation mistakes match; rarer ones differ in wording.
- **jq** is part of the language, checked against jq 1.8.1. It reads only: no `del`, `=` or `|=`.
- **sqlite3** runs the SQLite the app carries, on a database held in memory (`Services/Sql`). The file on the simulated
  server is text, so `cat` shows SQL where a real one shows bytes. Query plans (`EXPLAIN QUERY PLAN`, `.eqp on`) and the steps of
  a query (`.stats vmstep`) are SQLite's own. There is no sqlite prompt, and `.read` cannot read a file with dot commands in it. It cannot open files of
  your computer.

## Not simulated

- A network of simulated machines talking to each other: packets, routing between real hosts, latency.
- Windows Server itself. Windows problems need a VM; the clinic's PowerShell only changes the site model, and the Windows Server jobs change a model of one server. Policies are never applied to a real computer.
- A Rocky Linux server, apart from one firewalld problem.
- Real booting, a kernel or disk hardware. The simulated server only imitates what its commands report.
- A real directory. The Windows Server jobs model the parts of Active Directory they ask about; the security room has a flat list of accounts with similar commands.
- Logs that react to what you do in an investigation. They are written before you start.
- Linux records in SOC alert shifts.
- Cloud services, mail servers, databases as products. The cloud email cases are records only: there is no admin centre or mailbox to open.
- People who decide for themselves. All dialogue is written in advance.
- A real machine feeding the 3D world. `outside()` in `world/engine.ts` could take one, but only the
  rooms' own consoles and objects call it.

## Windows lessons' practice server

Nineteen lessons (Active Directory, DNS, shares, permissions, services, service accounts, recovery, event log,
connection problems, firewall, disks, scheduled tasks, updates, startup places, local accounts, remoting, sign-ins, PowerShell basics, web servers) use the same model as the jobs, with nothing to grade.
The permission lists of Windows' own folders are fixed text and cannot be changed. Public names answer with made-up
addresses, and mail records are there for gmail.com and microsoft.com only. Services, listening ports, tickets and the
client's DNS cache are stand-ins for a domain controller. Services start and stop only in this model, and the
events in the two logs are written for the server, with the clock at 12/29/2026 10:00. Which machines answer ping and
which ports are open, and the firewall rules, are the practice server's own; a switched rule does not change what
answers. Column widths, labels and error wording were compared with Windows PowerShell 5.1 on a Windows 11 PC, not with
Windows Server. Disks, files, tasks, updates and
registry values are a short fixed list; update numbers and the signing certificate are made up. Local accounts and remoting use a
simulated Windows 11 PC instead of the server, with a shorter list of built-in groups than a real one has. Nothing in it
was run on a real server.

The practice PC also has files of its own and enough of the PowerShell language for the basics lesson and variations of
it: variables, expressions, if, foreach, while, try and catch. It has no functions, hashtables, output to a file with >,
or most methods, and says so. Get-Member, Get-Command and Get-Help know only a part, and say so too.

## Windows Server jobs: what Microsoft Learn does not show

Parameter names and positions follow the cmdlet pages on Learn. So do the usual columns for users, groups, group
members, shares, share permissions, GPOs, GPO links, GPO registry values, GPO inheritance and folders. The rest is
**unverified**:

- Every error and warning message.
- The layout of DNS, DHCP, Windows feature, backup and password policy output, the other directory objects, and icacls.
- That a new share with no names given lets Everyone read.
- `Add-WindowsFeature`, an older name that has no page on Learn.
- That the built-in Administrator, the Default Domain Policy and a user's primary group cannot be removed.
- Outputs show fewer properties than Windows does. Ids, dates and version numbers are made up, and `Get-SmbShare`
  leaves out the domain controller's NETLOGON and SYSVOL shares.
