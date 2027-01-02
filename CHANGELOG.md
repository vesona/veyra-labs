# What's new

## 0.6.9 (2027-01-02, pre-release)

**Search logs, and write the rules that raise an alert**
- Security has a new tab, Log search. You search sign-in records in a part of KQL, the language of Microsoft Sentinel:
  six searches to work out, then three alert rules to write and tune. A lesson starts from zero, and "Try things out" has
  no task at all.

**Attack a server, then defend it**
- Two new security jobs: "Guess your own way in" and "The account nobody closed". You get into a practice server, read
  what that left in its logs, write a rule that would have warned you, and close the way in. Each has a lesson.

**Switches and a firewall**
- Three new router jobs: "Accounts moves in" (VLANs over two switches), "The second cable" (two links as one, a spare path
  and port security) and "Three zones" (a firewall between staff, a public server and the internet). The switching and
  router lessons have new parts for them.

**Real routers**
- A new exercise on real machines: a small network of real routers (FRR) with IPv4 and IPv6, with something wrong in it.
  It runs on one Rocky Linux server in VMware, and the routers themselves are checked.
- An exercise now names the software its machine needs. The page shows what is missing and what it costs, installs it
  when you say yes, and lists the commands if you would rather do it yourself.

**Real Docker and Podman**
- A new exercise on one Rocky Linux server in VMware: keep the same page online with both tools, also after a restart.
  A lesson goes with it, "Docker and Podman: what really differs", which you type on that server.

**Cloud**
- A new job, "Nobody can say who did it": read the account's history, shut an intruder out, then set up a record and
  alerts. A lesson goes with it, "Who changed what in AWS".
- A new job, "The password in the script": move a database password into Secrets Manager under your own key. A lesson
  goes with it, "Keys and secrets in AWS".

**From a job ad to what to practice**
- Paste a job ad under Progress to see what it asks for, what you have solved and what to practice next.

**Your own VMs**
- Automatic VMs have ready choices that need no AI model: Linux practice, a web server, a database server and containers.
- The list of VMs shows whether each one is on, what its network can reach, its size and its snapshots, with buttons to
  start it, shut it down and open its folder.
- The app says when it takes a snapshot, and removes the one of a saved problem when that problem is over.
- Where a problem or a project can run on a VM of yours, that VM is recommended. The simulator is one click away.
- A warning about memory or disk says what your limit is and what would be left, and lets you change the limit there.

**What is stored, what is sent, what it takes**
- Settings has a page called Privacy and data: what is saved, every address the app goes to, what an AI receives and what
  happens on your VMs, with links to the code.
- Storage shows what VMs, downloads, backups and your own data take, and what can be removed.
- You choose whether an update keeps the previous version.
- An online AI asks once whether it may see your screen and terminal, and remembers the answer.

**Better and fixed**
- Warnings through the whole app say what happens and where to change it.
- A problem about the whole VM always asks before it changes the VM, also on a VM with containers.
- Tasks on real machines no longer show a time to aim for.
- Starting a real machine no longer waits five minutes and then fails when VMware was closed, and the page says so when a
  machine is off.
- In the practice terminals, `NAME=value command` sets the variable for that one command.
- In a scripting task, an older copy of the script can no longer replace what you just typed.

## 0.6.8 (2027-01-01, pre-release)

**The bench**
- A new tab under Operations: a rack you fill with simulated Ubuntu and Rocky servers, a computer, a switch and a router.
  Cable them, type anything and break anything. There is no task and no grade.
- Watch who asks whom on the wire, look inside a machine while it runs, mark a moment and go back to it, and save setups.

**After answering, and after reading**
- Ask the lab partner to explain an answer, right or wrong, or to sum up a lesson check or a set of questions.
- Each lesson has a Recap: its parts, key words and commands on one sheet.
- The lab partner trusts what the terminal printed over what it remembers.
- The box for allowing an online AI service now says what it allows.
- Mark a lesson as done when you already know it, and take the mark back if you like. It gives no points.

**A plan from zero**
- On Linux, Today now follows 13 steps from your first command to finding where a request stops: lessons, then problems
  that use only what you have read. No dates, and you can leave it whenever you like.

**A mixed test**
- On Linux, Problems can set you a few problems you have never opened, from areas you have practiced. You choose the time
  limit and whether help is allowed. The result links the lessons to read again.

**Four things to fix on Windows**
- The simulated Windows Server has four new jobs that start with something broken: a person who cannot sign in, a share
  nobody can save to, a stopped service and a port that must open to one machine. It is a simulation, not Windows.
- When a job on the simulated server passes, the next one you have not done is one press away.

**What you solved comes back**
- Now and then Today offers one solved ticket again, with new values. At most one a day, and "Not now" puts it away.
- The list of problems says whether you solved each one with help, alone, or alone again on a later day.

**Lessons that teach before they ask**
- All 168 lessons are written again. Each part says what something is and when you use it, lists the commands and options, and
  shows two or three real examples that open and close.
- Then it is your turn: small goals to work out alone in the practice terminal. The expected result and one way to get there
  stay shut until you ask. Nothing is graded, and the last part mixes everything.
- **Try another** on a goal in the RHCSA lessons gives you the same skill again with other names and numbers.
- **Before you start**, on every RHCSA lesson and those of the Linux plan, names what it builds on, with a link.
- The RHCSA plan is in a new order, so that no task asks for something before its lesson. Its first tasks are easier.
- A sixth mock exam, with new tasks. It also asks for things the first five left out.
- The two RHCSA boot lessons let you practice at the boot menu itself, in the lesson's own terminal.
- Windows lessons use PowerShell on your own PC, with commands that change no settings. Nineteen of them, such as
  those on DNS, permissions, disks and the firewall, also have a simulated Windows Server or PC beside them. Support and
  security lessons give you real records to read.
- **Permission drills**, from the lessons on permissions: modes, `chmod`, `umask` and who may read a file, with new numbers
  every time.
- Five new lessons for the help desk: Macs, iPhone and Android phones, finding the broken part of a computer, a slow or full
  Windows PC, and a device or PC that stopped working.
- Two more for Ubuntu: access lists, which open a file to one more person, and the limit on open files.
- 114 new questions, for the lessons that had none and on phones, Macs and computer hardware.

**Common pitfalls**
- Most lessons of the RHCSA plan now have the mistakes that are easy to make: what goes wrong, how you notice it and how to
  avoid it. One page, reached from Learn, gathers them all, with a list at the side and a few exam habits at the top.

**Better and fixed**
- "Walk me through it" explains each step without an AI too.
- Checking a task before it is finished no longer takes points for a step that was still to come.
- In a mock exam you can jump to any task from a list and mark the ones to come back to. The box before it says the time and the
  rules, and the result says how much of the time you used.
- Each task you pass in a mock exam now counts on Progress for the skill it uses. Before, a whole exam counted only for storage
  and LVM, and only when every task passed. Exams you took before count this way too.
- One topic is one row on Progress. DNF, rpm and repositories are now all "Installing software", and swap, partitions and file
  systems are "Disks and file systems". Everything you solved and answered before counts in the joined row.
- An address that starts a problem or a project opens it every time, also in a browser that is new to the app.
- Progress fits narrow phones.
- You decide how much the lab partner holds back. **Give full answers** beside its badge ends "try first" and the steps.
- Hints take no points off any more. Your record still says which help you used.
- Making writing optional now frees problems that are already open, and the choice is on the problem's page.
- An RHCSA task names every lesson it needs, not only one.
- A task you missed or stopped comes back with all its help. To test yourself, tick **Try it without help**.
- Reading a walkthrough costs nothing. Only a try where it ran a command counts as practice, and later tries are as usual.
- Saved problems take far less disk space, also the ones you already have.
- Practice servers keep UTC time, whatever time zone your computer is in.
- On the Rocky practice server, `rpm -V` finds every changed file and `dnf reinstall` puts it right, the log shows each
  `sudo` session, `host` and `dig` ask only DNS, and `systemctl edit` opens where your lines go, as on a real server.
- Asking the lab partner for practice or an explanation of a lesson is no longer held back as if you asked for an answer.
- The RHCSA study plan can keep review days free before your exam. Choose how many under your dates on Today, or in
  Settings. It is off until you turn it on.
- The line above every terminal says which machine you are on, and whether it is simulated or real.
- A line above "Check yourself" and the questions asks you to work them out before trying them in a terminal.
- Two RHCSA tasks, "One card, two addresses" and "A report made from command output", are a little closer to real work.
- The clock on a ticket, project, investigation or SOC shift stops while you cannot see the app. Mock exams and real
  VMs run on.
- Where you start a problem or project you can leave the timer on, hide it, or turn it off so that no time is recorded.
- The simulated desktops can be always light, always dark or always as your system is, for every style. It is the first
  choice in the desktop's Appearance settings.
- Edges, rows and buttons line up on every page, also with large text and on a phone. No menu tab is out of sight, and
  **Close desktop** stays on the screen.
- An open ticket starts at the top of the page, level with its terminal.
- After a check of a job in a place or in a terminal, you see how many checks passed, with what is still wrong at the top.
- After a task, "What you did" shows a check in red only when it never passed again. A step that the next one finishes is
  no mistake.
- Commands, options and paths are set apart in the Linux, Windows and security questions too.
- A lesson command that needs the ones above it says so beside "Try it".
- On the practice servers, `ls` quotes a name with a space also when brackets are on the same line, and `find` says
  when a pattern was not quoted.
- The boot menu of the Rocky practice server takes the real keys: the arrows, `e`, Ctrl+e, and Ctrl+x to start.
- The simulated `nano` finds, cuts and pastes, and Enter after Ctrl+O saves the file and no longer adds an empty line.
- On the practice servers, starting a service starts what it needs, and its log has what it printed. On Rocky, `sshd` also logs every
  sign-in, allowed or refused.
- Title bars and chosen lines in the terminal are easier to read.
- The Ubuntu practice server has `/etc/crontab`, `/etc/cron.d`, `timedatectl` and `iptables`.
- `iptables` adds and removes rules in the same firewall as `nft`, and `reject` refuses at once.
- A port that a Docker container publishes goes around the firewall's input rules, as on a real server.
- On the Rocky Linux practice server, a service that runs `python3 -m http.server` stays up and answers.
- On Linux, the data folder is made in your home folder even when `~/.local/share` did not exist yet.

## 0.6.7 (2026-12-31, pre-release)

**Finding your way**
- Two menus beside the name: the operating system, and Operations for the work that belongs to none (security, networks and
  the cloud). Each has its own tabs. Going back returns to where you were, and everything is listed once.
- A new look with the same layout on every system. Every part has a clear border, and everything you can press looks like it.
- Today starts with your next step and the person who asks for it. The room beside it gets lighter as you finish the day's work.
- Places shows the rooms of the building beside the jobs of the one you choose.
- The tab of what you are working on stays lit while you work. What you open from a link shows the tabs of its own system.
- Every list works the same way: filters in a column beside it, a search box, the order, and what you chose as tags you can
  take off again. New problem, New project and New questions are at the top of their pages.
- Find practice lists everything there is to do by topic, difficulty, kind and system. Work that needs a virtual machine or an
  AI model says so.
- Search lists lessons and problems before questions.
- The top bar slides away while you scroll down. Scroll up a little, or rest the mouse at the top edge, and it is back.
- The ticket moves with you to the terminal, with its steps numbered and its paths easy to copy. The review of a solved
  problem opens where the server was.
- The terminal has one bar instead of two, so more lines fit. A problem in progress can be resumed from the list.
- Skills counts what you solved in each skill, on your own or with hints, in place of a score that was hard to read.
- The alert queue lists your past shifts, with the result, the checks passed and the score of each.
- The report of a shift or an investigation shows what to do next right under the score. An incident at the network desk has
  the same frame as a shift.
- One name for one thing, such as New problem and Progress. Times over an hour are given in hours.
- Settings have their tabs under the title, and a column that shows what is on the page and takes you there.
- Five themes with color beside the eight there were: Blueprint, Wren House, Patch Bay, Field Manual and Daylight.
- Make your own theme under Settings, Appearance: sliders and color pickers, saved by name and shared as a line of text or a file.
- Colors that programs print in the terminal are readable in every theme, your own included.
- Typing makes a quiet key click in every terminal and text box, except password boxes. Settings, Appearance can turn off
  typing sounds, or all sounds of the app at once.

**Lessons and questions**
- Lessons read like a documentation article: the key words and commands first, short paragraphs, and each command in its own
  block with Copy. What it prints shows when you ask.
- Most lessons on Linux have a practice server of their own beside the text, with the files, users and disks the lesson
  talks about. "Try it" puts a command from the lesson in the terminal and leaves Enter to you.
- Each lesson ends with its sources: up to three of the pages its facts were checked against.
- Every question in a lesson has a hint that links to the part of the lesson it is about. In the RHCSA lessons they ask only
  about what the lessons so far have taught.
- Most lessons have more examples, for the things their questions ask about. The questions ask about another case than the
  examples show.
- Questions ask one thing in plain words, and more of them put you in a situation in place of asking for a word. Their wrong
  answers are mistakes people really make.
- Some explanations are drawn, and the end of a round lists what you missed.
- The number keys choose an answer right away, and commands inside answers look like commands. In the RHCSA questions,
  commands, options and file names are marked everywhere. Answers in drills, cases and incidents look the same.

**New work**
- Three projects with Docker on the simulated server: put a web program in a container, run it with its database, and back
  that database up.
- Five projects on working in Git with a team and on deployment pipelines, on a simulated Git server with pull requests, a
  protected branch, and a pipeline that builds and starts containers.
- Four jobs in a simulated AWS account, with the real names and commands of the AWS command line: build a network, repair
  one, cut down a server's role, and take a storage bucket off the internet.
- Five network jobs on simulated routers with a command line like Cisco’s: change busy access lists, bring a site online
  behind one address, build an encrypted tunnel, finish an OSPF ring that survives a cut line, and connect to two
  providers with BGP. Lines can be cut on the map.
- Four security jobs on simulated Ubuntu servers: sort a scan's findings and fix what cannot wait, shield a program that has
  no update yet, set up SPF, DKIM and DMARC, and find out why real mail is turned away.
- Six Python tasks: report which services kept their goals, fetch a list from a web API, keep accounts in step through an
  API, repair a script somebody else wrote, write the test that catches a mistake, and change a small web service. They
  run on your own computer after you allow it, and need Python 3.10 or newer.
- A problem with a slow database: read the plans of three queries and make them fast.
- 17 lessons that come before this work.
- More work in the 3D places: 12 more servers at Tidewater, 8 more in the Rocky basement, a switch and a router in the
  warehouse, a lost server and a nightly copy in the clinic, and a vulnerability scan in the security room.

**Practice servers**
- They behave more like real ones: `ls` puts quotes around names with spaces, `sed -i` writes a new file, `chown` takes away
  setuid, `cp` follows the umask, and `printf` pads numbers.
- A typed line takes `[[ ]]`, arrays, `case`, functions and `$((2**10))` on every practice server.
- `last`, `lastb` and `du --inodes` work. On the Rocky server small folders show the sizes XFS shows.
- Emptying a leftover file frees a full disk, as removing it does.

**RHCSA**
- **Real machines**: 23 tasks on two real Rocky Linux servers in VMware. Veyra Labs can make both servers for you, or you
  make them yourself with the steps on the page. Each task is checked on the machine itself.
- Study days 8 to 14 and the five mock exams were compared with a real Rocky Linux 10.3 server and corrected. More right
  answers are accepted.
- Tasks name their lesson and manual pages, except in a mock exam. Each topic on the study plan fills as you solve its tasks.

**3D places and the work phone**
- The work phone has a clear frame, a title bar with a back button on every screen, and one screen for talking to people. Drag
  it anywhere along the bottom, and it comes back there. For reading, press the button at its top, or L, for a larger size.
- The places can fill the whole screen: press Full screen, or F9. The key can be changed.
- A place says when a loaded AI model has nearly filled the graphics memory, and offers to unload it.

**The lab partner and AI (optional)**
- The lab partner is one box: a + button for the extras, the model and its settings in one menu, and Clear chat at the top. It has
  its own app on the phone, in every place.
- It does not answer a question for you while it is still to be answered. It explains and gives a hint, and help on a question
  counts as a hint. When you answer something it asked, it works out the right answer first and then says how yours compares.
- Paste or add a picture and ask about it. The model has to be one that reads pictures.
- "What's on my screen?" from the phone in a 3D place sends a picture of the room, the job and what you last looked at.
- Choosing an AI server connects to the model it has loaded. A box there switches that off. The app never loads a model by
  itself. Load and Unload now also work with Unsloth, Basalt and llama.cpp.
- A Thinking choice for every AI server: the model's own, off, low, medium or high. What the model does not offer is greyed
  out, with the reason.
- You can choose how many earlier messages it reads, and see the tokens each chat has used. Long chats let the AI server reuse more
  of what it has already read.
- Clear chat now also takes what you asked out of the problem's timeline.
- The same turning star shows everywhere that the AI is preparing an answer.

**Better and fixed**
- Every panel and window closes with an X at its top right.
- The web browser on the server's desktop follows links and sends forms.
- In a script task that runs on your computer you can read the sample files beside the script, and see what a run wrote.
- A script no longer stops at its time limit because the computer is busy with other things: only its own time counts.
- When a check fails it says where to look, without giving the answer. Mock exams stay silent.
- Today and Learn name the same next lesson.
- "Check my work" no longer says that nothing has changed after RHCSA tasks about groups, passwords, SELinux labels, a restart
  or the second server.
- A terminal that was put away and shown again keeps its prompt whole, and the app's own messages in it break between words.
- Windows on a server's desktop stay on the screen when you make the app smaller.
- The lab partner's window can be dragged while text is highlighted, and moves to the side and back in one movement.
- Veyra Labs asks before it starts virtual machines that would leave this computer short of memory.

## 0.6.6 (2026-12-30, pre-release)

- An RHCSA track on a simulated Rocky Linux 10 server: a study plan, lessons, practice tasks, daily questions and five
  timed mock exams.
- Network operations has four incidents to work by decisions: a flapping line, large downloads that stall, a new
  name that cannot be found, and a site that goes dark before a handover. Each ends with a short review.
- Seven jobs on a simulated Windows Server: new accounts, a shared folder, DNS, DHCP, group policy, a leaver and backups.
- Six new cases in the alert queue and investigations, three of them in company email and cloud accounts. Your first
  shift can be a small one.
- The review of an alert queue shift now always says whether the account in your report was right.
- Two more IT support tickets and four scripting tasks.
- The projects are rewritten. Their reviews show other ways to do the job and explain why common tries fall short.
- The RHCSA has its own score, so it does not lower your Rocky Linux score. Other scores can dip a little, because there is
  more to do. Your level and XP stay.
- Lessons, questions and cases checked against official sources and corrected. The sources are in the
  `sources` folder, which gives answers away.
- Better with a keyboard, a screen reader and at 200% zoom.
- Anthropic is now reached through Claude's own API, for better answers from the lab partner, the reviews and the
  explanations. It says plainly when a key is wrong, credit has run out or you are asking too fast.
- A network builder job that starts broken: find the faults and fix them.
- Three routing drills: which route is used, which gateway wins, and what ARP asks for.
- Three packet capture drills: a name lookup, a ping that stops somewhere, and ICMP messages.
- A timed round of ten drill questions, with your best kept.
- In the RHCSA track the AI helps in steps: it opens once you have tried, gives a nudge first, and "Show answer" shows
  the app's own tested commands. It is locked in mock exams and when you retry a task you missed. A badge says which.
- On Linux, another account on the computer can no longer sign in with the address your browser is opened with.
- Your browser's sign-in works only from your own account on the computer, even if another account gets hold of it.
- The code for PowerShell tasks is new each time the app starts, so you paste it again.
- Settings says how your AI key is saved, beside every box for one. A key you remove is wiped from the file too.
- "Delete data" now lists the copy of your work made before an update. New copies leave out the AI settings.
- The servers in the Wren House Operations Room can be started whichever operating system you have chosen.
- Commands on the simulated server that start themselves again without end now stop with a message. Some of them closed the app.

## 0.6.5 (2026-12-29, pre-release)

- Three jobs on JSON, YAML and SQL, two lessons on them, and `jq` and `sqlite3` on the simulated server.
- Two new support calls, and on every call you can ask the person to try it again.
- The 3D places and the terminal work by touch.
- Facts and wording checked in the lessons, fairer job checks and a more faithful simulated server.
- With a controller, B closes the lab partner before it goes back a page.

## 0.6.4 (2026-12-28, pre-release)

- After a job you can write a change record: what was wrong, what you changed, how you checked it and how to undo it.
  It is not scored. With a model loaded, it can ask what is unclear.
- A controller works in the 3D places and on the app's other pages. Typing still needs a keyboard.
- From this version on, "Update now" can download a newer release, check its signature and restart the app.
- Connecting an AI server is one button: Settings finds the one that is running.
- Basalt and its forks can be chosen as the AI server.
- An online AI service (OpenAI, Anthropic or Google Gemini) can be chosen with your own key. It is off until you do.
- The lab partner is told which system its commands must work on.

## 0.6.3 (2026-12-27, pre-release)

- One clear start for a beginner, plainer words, and no more guesses of how long things take.
- New lessons, problems and scripting tasks, and two more network builder jobs. Facts checked and corrected.
- A browser now signs in, and other security fixes. Please update.
- Less work can be lost, and the terminal and 3D places are quicker.
- The unused end of the Tidewater data hall is closed off behind glass.
- The lab partner is reminded not to give away the answer to an open problem.

## 0.6.2 (2026-12-27, pre-release)

Security fixes. Please update.

- A PowerShell script task only runs your script when you run, check or submit it with your code.
- Network paths are refused where the app asks for a folder or a file, and only this computer can connect.
- On Linux, the data folder can only be read by your own account.
- The developer tools in the source only accept their own requests.

## 0.6.1 (2026-12-26, pre-release)

- The maker is now Vesona. Veyra Labs, Veyra and V Suite keep their names, and nobody loses progress.
- The update check looks for the project under the new name and the old one, and only trusts this project.
- The music credit is now Veyra Labs by Vesona.

## 0.6.0 (2026-12-26, pre-release)

Menus
- Settings is a gear at the top right. Shift settings is a gear link on the alert queue.
- One Create a problem page: describe it, chat with the AI, or build it yourself.
- Two lessons for complete beginners: your first commands, and what an IP address is.
- Networking drills are a topic of Questions. Rooms open from their topic in Learn.
- Calmer pages: parts are set apart by space, and the filters on lists stay behind one Filters button.

Scripting
- Nine scripting tasks in Bash and PowerShell, with an editor beside the terminal. A failed check says what ran and
  what the script said.
- PowerShell scripts run on your own computer. This is off until you allow it, with a code from a file of yours.
- The simulated server handles more commands, rsync, tar through a pipe and systemctl mask among them.
- `seq` is one of them. Brian wrote it by hand, with later fixes by an AI agent.
- A busy computer no longer fails a correct script for taking too long.

After a job
- A checked problem or project shows what you did: each command that changed the server, what it changed, and which
  checks it made pass or fail. Commands on a real VM are not recorded.
- Good ways to do it are part of the review. Investigations show your searches.

Simulated desktops
- Simulated Linux projects and problems can be worked on a desktop, in five styles you can change.
- The dock and taskbar start with a few programs; the rest are in Start. Every program has its own icon.
- New Linux programs: Users and groups, Firewall, Disks, Web browser and Network tools. They work on the same server
  as the terminal.
- Start finds files by name. Drag a file onto a folder to move it. Services and processes have right-click menus.
- The text editor finds and replaces. Settings adds and removes names in /etc/hosts.
- The lab partner is also a program on the desktop. Last Hop is a new game.
- Typing is heard in the desktop's terminals, if Sound is on. A terminal there does less work at each key press.
- Desktop programs open in windows sized for what they do, not filling the screen. Each comes back where you left it.

The clinic's Windows server
- Users and groups can add and delete accounts, set passwords and change who is in a group.
- New programs: Shared folders and Network tools. PowerShell now answers ping.
- Services, tasks and accounts have right-click menus.
- The server has its own firewall, with a program and the NetSecurity cmdlets. Closing file sharing in it stops
  people reaching the share.
- Task Scheduler, with schtasks and the ScheduledTask cmdlets.
- Disk Management and the Storage cmdlets: bring the second disk online, partition and format it, and use it.

Network operations
- A shift that keeps a company's two sites working, and change nights.

SOC and NOC
- A front page offers security operations, network operations and the builder, each with a way back.

Network builder
- Build a small office's network by dragging and cabling, then test it. One job in three steps, with hints and
  "Show me how".

SOC
- Respond during a shift and see what it changes. Two new investigations. See what a computer logged around a record.

Projects
- Three projects ask for more. A new networking project. Fairer checks.

Elsewhere
- Ctrl+K also searches simulated computers. Back keeps your place. Long lists can be filtered.
- A frame cap setting for the 3D places. People there look and sit better, and the places are tidier.
- In the night office a rack and the server console open one server each.
- Clearer words, reports and error messages. The desktop works with the keyboard alone.

Fixes
- Projects left open in 0.5.0 get the files they now ask for.
- The one-file program starts on a computer with IPv6 turned off.

## 0.5.0 (2026-12-25, pre-release)

3D places
- Six places to walk into, in first person: Wren House Operations Room at night, a clinic, a warehouse, a security room,
  Tidewater Colocation and, on Rocky Linux, Wren House Lower Ground.
- Fix things by hand: cables, switches, firewalls, accounts, drives and power. Jobs are checked by their result.
- In the security room time moves on, people remember how you treated them, and a report explains what happened.
- Hold Shift to run. Every screen has a computer and its leads.
- A notice says once that the places are demanding. Picture quality never changes during play.
- A loading screen draws each place once before you enter. The graphics card needs clearly less time per frame in most
  places than in earlier builds of them.
- A work phone with calls, messages and one hint at a time, and explanations of technical terms.
- Settings for keys, mouse, sound, music, picture quality and how fast incidents move.
- The building: everything in the app, floor by floor.

Practice server
- Many more commands behave as on Ubuntu, `help` is grouped, and the terminal can show what Tab would fill in.

The rest of the app
- All settings on one page, with search, reset, export and import. Ask your AI model to change one, with Undo.
- Two projects: a Rocky Linux web server and a Windows file server.
- Two more Rocky Linux lessons and more Linux review questions.
- A Linux desktop for problems on the simulator, and a Windows-style one on the clinic's file server.
- Choose which tabs show, and their order.
- A clearer problem list, and a Today page that shows where you left off.
- Written answers can be made optional.
- Delete data and Export progress include the 3D places.
- The lab partner can look at what is on your screen.
- Choose LM Studio, Unsloth or another local AI server.
- Pages switch at once.
- Fixes: no two-second wait when connecting to a local model, a deleted chat stays deleted, "Delete my data" removes
  more, and reverting a VM says that it ends the problems in its containers.

Changes if you come from 0.4.0
- Skill percentages can read lower, because there is more content to complete.
- 12 Windows questions no longer count toward Linux.
- Going back to 0.4.0 means typing the AI key again.

Checked
- The 14 problems that behave differently in this version were run on real lab VMs and pass.

## 0.4.0 (2026-12-23, pre-release)

- Five guided Linux projects: closing a leaver's access, hardening a server, a site with backups, recovering a site, and
  a service that restarts itself.
- The simulated server knows many more commands, and prints output and errors the way Ubuntu does.
- Rocky Linux, as its own system on your own VM: problems, lessons and questions on SELinux, firewalld, dnf and LVM.
- Ask for a lab: say what you want to practice and your AI model picks a tested problem and writes its ticket.
- "Walk me through it" on a problem, when you are stuck.
- More problems, review questions and SOC work.
- Veyra Labs can tell you when a new version is out, and makes security fixes stand out. It asks on first start, asks
  GitHub at most once a day, sends nothing about you and never installs anything. Settings has the choice and "Check now".
- An investigation across two servers: a break-in that starts on a Linux web server and moves to a Windows one.
- For Windows Server: five more lessons (auditing, full volumes, DNS, IIS and remoting) and a first project, on a real VM.
- Ask the people behind a ticket: whoever uses the server, and their manager. Their answers are written with the
  problem. With an AI model you can ask in your own words; the model only picks which answer you meant.
- Rooms, under Learn: one topic at a time, with its lessons, a problem for each and questions to finish. The room on
  what you have been getting wrong is put first.
- 30 more lessons, on the shell, processes, files, security, Windows Server and Rocky Linux, with many more questions to go with them.
- Today gives one next step, with the reason: a lesson, then a problem that uses it, for Linux and for Windows. A result
  leads straight to the step after it.
- Export your progress to a file and import it on another computer, under Settings, Advanced.
- Eight problems that showed no skills now show them.
- The problem page says why hints are locked, and the lab partner tip no longer covers buttons.
- Five new projects: close a leaver's access, harden a server behind a default-drop firewall, put a site online with
  two nights of backups, recover an overwritten site and protect it, and have systemd bring a service back while a
  health check keeps a record. Each is graded by what the server does, so any sound way of building it passes.

## 0.3.1 (2026-12-23, pre-release)

Security and bug fixes only.

- Security: other web pages can no longer show the app in a frame, where a disguised click could restore a VM or clear
  data.
- Hints and a hypothesis saved while the VM was busy are no longer lost, so a hint taken during a check now counts.
- Shutting down a Windows Server lab VM now sends a Windows command.
- A second image download no longer spoils the one already running, and a partly downloaded image can be found and
  removed on the Storage page.
- A typed command is no longer graded wrongly when one of its arguments holds a path.
- "Answer again" in the lab partner keeps the earlier answer if the new one fails.
- An incomplete lab registration shows a message instead of failing with a server error.

## 0.3.0 (2026-12-23, pre-release)

- A Storage page under Settings: the app's files, the VMs and the installer images, with sizes, folders and what is safe
  to remove.
- VM and image folders can be changed under Advanced. The VM folder follows VMware's own setting unless you change it.
- An evidence board on every investigation: pin log records, say what each one shows, and see after submitting which
  steps of the intrusion your records cover. It does not change the score.
- Investigations about a new local administrator and about a cleared Security log, each as an attack and as ordinary
  administration, with lessons, attack path steps and a SOC alert for the cleared log.
- Two investigations with missing evidence, under Windows default auditing and without command lines, and a lesson on
  what logs cannot tell you.
- Background activity follows natural working days, so quiet and busy hours no longer give an attack away.
- Four more scenario questions on new accounts, new administrators and a cleared log.
- Windows Server, on your own VM: problems on a stopped service, NTFS permissions, a firewall rule, a blocked local
  account and a broken scheduled task, each with a lesson and questions.

## 0.2.0 (2026-12-23, pre-release)

Networking
- Problems: a service listening only on the IPv6 loopback, a port already taken, a firewall that drops the service's port, an allow list with the wrong port, a hosts
  entry the system never reads.
- A guided project: publish a page on a server whose firewall refuses everything by default.
- Lessons: firewalls, listening addresses, routes, and finding where a request stops, with four new questions.
- Two security lessons, on Windows sign-ins and services and on programs that call home, linked to the investigations.

More Linux problems
- A runaway process to track back to its service, and a job whose errors are not in the journal, each with a lesson.
- A full filesystem that stops the nightly copy, with a lesson on df and du.
- Five user-account problems (locked, expired, no shell, lost group, two at once), with a lesson. All passed on a lab VM.
- A wrong ExecStart, a drop-in override, one fault hiding another, and a fix that must survive a restart.

- Twelve more scenario questions on incident response, storage, processes and packages.

Investigations and SOC
- A service left behind by an intruder, a program calling home over DNS, and a harmless look-alike for each.
- The whole break-in: one longer case, from a password spray to a program left calling home, in six stages.
- The attack path, shown after you submit.
- Alerts for new services and for a name looked up at a steady pace.

Faster on a real lab VM
Median of 5 runs, one problem (inventory-wrong-port), Ubuntu Server VM in VMware Workstation on a Windows 11 PC.
- Resetting a problem: 3.6 s to 2.9 s.
- Submitting an answer: 1.8 s to 1.0 s.
- Opening a problem: 3.3 s to 3.2 s.

Starting the app
A Release publish for Windows on the same PC, 2 warm starts: about 0.2 s until the first page of data, 45 MB working set
when idle. Pages of data answer in under 10 ms.

Lab partner
- It is now handed the matching parts of the app's lessons, chosen from your question only. Tried once with five networking
  questions on gemma-4-e4b: before, it suggested iptables for an nftables firewall and ping for a timeout; after, it
  gave the lessons' answers in four, and in the fifth suggested nslookup where getent is the better check.
- First words after about 2 s for the first question, about 0.1 s for the next ones.

Fixing it your way
- Checks judge the result, not the command. Moving an old server to another port now counts as much as turning it off,
  a timer drop-in counts like editing the unit, and firewall rules are read in order, with ranges and sets.
- Seventeen problems show their other sound ways after you submit, and when to use each. Every way with commands passed on a
  real lab VM.

The app
- Ctrl+K to search and jump.
- The top bar stays on one line from 1024 pixels wide.
- The Veyra command line suggests the command or scenario you probably meant.
- A quiet moment when the server you were fixing turns healthy.
- An optional one-file build for Windows and Linux.
