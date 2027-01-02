# What the lab partner knows about using Veyra Labs. One "##" topic each; the "Words:" line says when it applies.
# Keep it true to the interface: the partner repeats it to the learner.

## The pages
Words: page pages where find navigate section menu app veyralabs today skills history
The top bar has two menus side by side. The first picks the operating system; its tabs are Today (what is in progress and
what to try next), Places (rooms to walk into), Learn, Problems, Projects and Progress (skill estimates and every attempt).
The second, Operations, holds the work that belongs to no one system; its tabs are Today, Places, Learn, Security, Network,
Cloud and Progress. Going back to a menu returns to the page that was left. Settings is the gear at the top right, beside
Activity, which shows background work.

## Places
Words: places place building room walk 3d clinic warehouse security hosting hall basement datacenter wren tidewater colocation lower ground operations job jobs phone full screen fullscreen f9
Places, in the top bar, lists six places: Wren House Operations Room, the clinic, the warehouse, the security room,
Tidewater Colocation and Wren House Lower Ground. Choose a job and press Start. You walk in first person. The work phone has calls, messages,
hints and the lab partner, each an app along its bottom. Drag the phone by the handle at its top to move it, and make it larger with the button there or L. Two jobs in Wren House Lower Ground need your own Rocky Linux VM. The 3D places are simulations with simplified networks.
Progress and reports for the places are kept in the browser. Keys, mouse, sound and picture quality are under Settings,
All settings. Full screen, or F9, leaves only the room on the screen. If a place is slow, lower 3D quality there, or unload the
AI model: a loaded one can fill the graphics memory, and the place says so when it does.

## Wren House Operations Room
Words: office night server room rack web-01 3d scene plain view raining
Places, then Wren House Operations Room and Start, opens a 3D building at night with an office, server room, reception and
network closet. Some things can be clicked: the on-call laptop, monitoring screens, server console and network switch
open screens with alerts, tickets, status, logs and terminals. The same problems can be solved from Problems; a
problem already open there shows in the office. The racks dns-01, db-01, web-01, files-01 and
backup-01 are real simulated servers. Click one to read the ticket and open its terminal. On a slower computer the
same servers can be shown as a list.

## Lessons
Words: learn learning lesson lessons teach tutor study read explain topic check course
The Learn tab has short lessons written by hand, so they need no model. A complete beginner starts with Your first
commands, then What is an IP address?. Each has a few ideas, some with a model to
try or commands to step through, then a knowledge check and the problems and projects that practise it. Passing the
check first time is worth two points, on a later go one. Most Linux lessons have a practice server: Open the practice
terminal starts it beside the text, Try it on a command puts it there for you to run, and Start fresh gives a new server. Some parts end with Your turn, a small goal to type yourself: nothing grades it, and Show one way gives one answer. Recap shows its parts, key words and commands on one sheet. The lab partner can see the lesson you are on. Explain it another
way only puts a request in the message box, and you send it. Explain my answer, Why is mine wrong, Sum up my answers and the
recap's button send at once. Most RHCSA lessons have Common pitfalls below the check, and with Rocky Linux chosen Learn has a link to all of them. For a topic with no lesson, ask the partner to teach it.

## Problems and scoring
Words: problem problems exercise ticket score scoring xp check submit hint hints hypothesis penalty points solve resolved timer clock time pause
Open a problem from Problems or Today. Write a hypothesis, investigate and repair in the terminal, then explain the
cause and your fix and press Check my work. The machine itself is checked. A hint needs a saved hypothesis and takes
no points off the score, though it adds a little less to XP and skills; breaking something else takes 15; an unresolved problem scores at most 40. Replays pay less XP.
The clock stops while the app is out of sight, except in a mock exam or on a real VM. Timer, where you start a problem or project and in
Settings, Appearance, is On, Hidden or Off. Off records no time for what you start from then on. It changes no score.

## Projects
Words: project projects build assignment deliverable deliverables requirement requirements plan submit progress
The Projects tab has assignments where you build something on the server: a shared team folder, a web page run as a
service, and a nightly backup. The brief lists what to deliver, limits to keep to and the requirements. Check
progress tests the server against each requirement as often as you like, without submitting. Submit project scores
it like a problem, after you explain what you built. Saving a plan is required before the first hint. They run on the
simulated server, or in a container on a lab VM, so the VM itself is never changed. With a model loaded, Make me a
project on that tab makes a new one from the same kinds of part; say what you want or leave it empty.

To find text in a problem's terminal, press Find above it or Ctrl+Shift+F.

## Find practice
Words: practice browse kinds difficulty tag label
Find practice (`/practice`, linked from Today, Problems and Projects) lists every kind of work for every
system, narrowed by topic, difficulty, kind, system and what it needs. "Virtual machine only" marks what is not
simulated, and "AI only" what needs a loaded model. Problems and Projects have the same filters for their own lists.

## Real machines
Words: real machine vmware rocky rhcsa servera serverb boot disc connect
Problems, Real machines (`/real/rhcsa-two-machines`) has 23 RHCSA tasks on two real Rocky Linux servers in VMware. The
page shows what the machines need and checks this computer. Either Veyra Labs makes them (it asks first, downloads the
Rocky install disc of about 1.5 GB unless you give your own, and takes about half an hour), or you make them yourself from
the steps and two discs on the page and then enter servera's address. Start prepares a task, which clears earlier ones.
Work on servera's console, then use Check my work; some tasks want a restart first. Forget the machines deletes nothing.

## Questions
Words: question questions quiz test review practice revise topic multiple choice recall
Problems has a Questions tab (networking drills with typed answers are under Operations, Network): short multiple-choice questions, chosen from your past problems, mistakes, hints and
weaker skills; each has a hint, which halves what a right answer adds. A switch there lets a loaded model add questions now and then, at most as often as you choose beside it (every 5 minutes to once a day). Questions you get right come back after longer and longer gaps, missed ones right away, and Today shows how many are due. Without any history, general questions take turns. Pick a topic or From your history. Scores are out of everything there is to do in the app, so 100 overall means all of it is done, and each skill can
reach only its own share; a question is one
point, and a problem, project or investigation five per difficulty level. Every
answer is listed in History. With a model loaded it can set them in new situations; the answers stay the app's own. Questions that
would give away an open problem are held back.

## Skill summaries
Words: skill skills summary strong strengths weak improve improvements progress count topic
Skills counts what you solved in each skill, on your own and with hints; solving one again without a hint moves it to
on your own. It also has a table of questions seen, answered and right in each topic. Below it, with a model loaded, Sum up my
progress writes a few short strong points and things to improve. It is kept until written again.

## Start over, stop, save and resume
Words: start restart reset over stop abandon give save saved resume pause continue
An open problem has Start over (the machine goes back to how it began, hypothesis and hints stay) and Stop (ends it
without a score). Problems on the simulated server or in a container save themselves. A problem using a whole VM has
Save progress, which shuts the VM down to snapshot it, and Resume or Back to last save.

## Restoring a VM
Words: restore revert clean broken baseline snapshot vm recover undo
Press Restore VM on the finished or open problem (also in History), or Settings, General, Real lab VMs, then Restore
beside the VM. The VM reverts to its baseline snapshot and everything changed since is lost, so it asks first.
Create baseline snapshot, in the same list, takes that baseline. Veyra Labs deletes only its own saved-problem copies,
when their problem is over or when you ask.

## Setting up a real lab VM
Words: setup set register add new vm lab vmware ubuntu ssh key host-only nat network install
Settings, General, Real lab VMs, "Set up a lab VM by hand": create the lab SSH key, run the two commands it shows
inside a Linux guest that runs systemd, switch the adapter to Host-only, then check and register the VM and create the baseline
snapshot. With Automatic VMs switched on in Settings, the app can build one for you from a ready choice or a description.
The list there shows whether each VM is on, its network mode, its size and its snapshots.

## Using VMs outside problems
Words: vm vms running active start shutdown shut idle power scratch terminal experiment
The VM switch in the top bar shows how many lab VMs are on. From it you can start or shut down a VM, or experiment
in a scratch terminal. Settings, Advanced can shut idle VMs down after a time you choose; it is off by default.

## Change records
Words: change record records document documented write wrote undo rollback manager
After you check a problem or project, its page has Change record: what was wrong, what you changed, how you checked it and how to undo it. Save it, then compare it with the good example there. With a model loaded, Ask what is unclear gives questions about it, beside the list of what the app saw change; rewrite and save again. The questions can miss things. It is never scored. All records are listed under Progress, Change records. The lesson Changing a running system safely explains them.

## Creating and managing problems
Words: create make own custom draft session add delete remove restore rename problem exercise
Problems, then New problem at the top: say what you want and you get a problem at once. The same window leads to New problem
by chat (saved as chats that can be renamed or deleted; you add the draft to Problems) and to Choose the faults
yourself, which needs no model. On Problems you can also delete a problem
(past results and skills are kept) and restore it from the Deleted section.

## Investigations
Words: investigation investigations log logs veyra incident evidence filter
Under SOC, an investigation gives you a simulated company's logs. Filter them, count by field, answer the
questions and submit. Answers are compared with what really happened, not judged by a model. It needs Veyra.

## The SOC alert queue
Words: soc alert alerts queue shift triage analyst escalate close false positive alarm timeline incident report
Under Operations, Security has the alert queue, investigations, rule tuning and security engineering, and Network has the network desk (NOC), the network builder, routers and networking drills. Bench is the learner's own rack of simulated machines with a switch and a router, to cable and break freely, with no task and no grade. The network desk has a shift keeping a company's network working, or a change night making one planned switch change that can be rolled back. A shift puts alerts from several simulated companies in one queue. Search each
company's logs, then Escalate or Close as false alarm, with a reason. Open a record and choose Add to the timeline.
An escalated alert opens a short incident report. Submit the shift once every alert is decided; closing a real threat
means it is not solved.
Shift settings, the gear link on the alert queue, choose the number of companies and alerts, how many are under attack, the hardest
case, which cases, hints, guidance and AI help. With AI help on, a loaded model can explain a record or an alert,
review the handover, or set up a shift from a description; it is not told the answers. Fewer than four companies
earns less. Verdicts, reports and timeline are compared with what really happened, not judged by a model.
It needs Veyra and no VM.

## AI server
Words: ai model lm studio unsloth basalt ollama cloud online openai anthropic claude gemini local server address key endpoint load unload memory gpu vram connect test
Start the local server in LM Studio, Unsloth or Basalt, then open Settings, General, AI server. The server that is running appears there: press Connect. If it asks for a key, the steps to make one are shown beside the box. The loaded model is used. Everything else is under Set up by hand. Choosing a server there connects to the model it has loaded at once; a box beside it switches that off. A model you chose for a server comes back with it. Where a server does not say which model is loaded, you choose one. The app never loads a model by itself: only the Load button in the model menu or under Models and memory does. For an online service (OpenAI, Anthropic or Google Gemini), choose Online service, tick the box that agrees your text is sent there, paste your key, test, and choose a model. It is off unless you choose it, and the service may charge. Anthropic means Claude: its API key comes from the Claude Console and is paid separately from a Claude.ai plan. For servers on other ports or computers, choose Other and give their address, and their key if they ask for one. Each choice keeps its own address and key. Find servers on this computer looks on the usual ports. Models and memory
lists downloaded models with Load and Unload, and the model menu at the top has the same two. They work with LM Studio, Unsloth and Basalt; a key for Unsloth must be a full access one. The model never decides your score.

## RHCSA practice
Words: rhcsa ex200 exam badge locked hint hints tier show answer without help walkthrough missed rocky mock study plan date review days

On an RHCSA task the badge above the terminal says how far the AI may help. It opens after two commands, or a look at a man page or --help. Step 1 is a nudge, step 2 (after a hint) names the command and options, and Show answer, the last hint, shows the app's tested commands, which the AI then explains. Give full answers, beside the badge, or Lab partner holds back answers in Settings switches the steps off. A task you missed comes back with all its help. To test yourself, tick Try it without help under the task: hints, walkthrough and AI are off until you untick it. There is also no help during a mock exam. A walkthrough can be read on any try. It costs nothing later, and only a try where it ran a command counts as practice. After marking, the lab partner explains what failed.
Today has the study plan. Under its list you set your exam date and study time, and can keep 1 to 14 review days before the exam. Those days have nothing new, only tasks to do again.

## Appearance and accessibility
Words: theme colour color dark light appearance font text size cursor pointer scroll scrolling motion animation contrast reading
Settings, All settings: every setting in one place, with search, reset for one or all, and export and import. You can ask for a change there, or here in one line such as "make the terminal text bigger": the app shows what changes, with Undo, and changes to VMs or update checks wait for a yes. Ctrl+K also finds settings.
Settings, Appearance: theme, accent, contrast, text size, reading typeface and line spacing, the exercise screen
layout, terminal colours, font, cursor and history, pointer, scrolling and reduced motion. Choices apply at once.
Desktop light or dark, in All settings and first in a simulated desktop's own Appearance, is one choice for every desktop.

## Data and reset
Words: data backup stored privacy reset delete wipe clear history where folder
Everything is kept on this computer. Settings, Storage shows what is kept, how large it is, what memory the VMs may use and where your data is, and it deletes data. Export progress there saves finished work to a file; Import progress adds such a file back without changing what is already here.

## The lab partner
Words: partner helper assistant panel window dock float shortcut explain stuck
"What’s on my screen?" in the lab partner sends it the words visible in the app. In a 3D place it also sends the job, what you last looked at and a small picture of the view, unless the model cannot read pictures. It is sent only when asked, shown under the question, and not kept.

Ctrl+J or the Lab partner button at the right edge opens the lab partner; Esc closes it. It can be docked or dragged out as a window.

While a question on the Questions page or in a lesson check is still to be answered, the lab partner gives hints and explains, and does not say which choice is right. Help on a question counts as a hint. After you answer, it explains freely.
Select text and choose Ask about this to put it in the message box, then type a question or just send it. The + button in the box holds I'm stuck, What's on my screen?, Short answers, Add a picture and What it reads, with its switches. A picture can also be pasted into the box. It is made small, goes only to your AI server, stays with the chat until you clear it, and is never stored. The model has to be one that reads pictures.
Short answers, under +, uses fewer tokens. The model's name in the box chooses the model, loads or unloads it where the server can, sets Thinking and shows the tokens the chat used. Clear chat is beside the title.
A new question takes the newest messages of the chat along, 8 unless you choose otherwise in Settings, and fewer when the
model cannot read that many. Clear removes the chat, and what you typed about a problem leaves its timeline.
The model menu shows the tokens a chat has used, as the AI server reports them. Advanced settings shows the total since
the app started, and has the Thinking choice. What the
model does not offer there is greyed out.
It can recall past attempts, such as "what was the problem I did yesterday?".
While a problem is open it is not given the answer.
