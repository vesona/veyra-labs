# Doing a job and getting it graded

Grading reads the result, never the commands you typed. Any way that works passes. A model never decides the score.

## Tickets (Problems)

1. Starting one sets up a broken simulated server, or your own VM if you choose it and approve.
2. A first try has the details the list showed. Later tries get new ones.
3. Above the first difficulty level, write what you suspect (20 characters or more) before asking for a hint. Writing can be
   made optional on the page or in Settings, and that also frees what is already open.
4. Press **Check my work** once. It ends the attempt, so explain the cause and your fix first (20 characters or more, unless writing is optional).
5. The app checks the server. On a ticket with something broken, when writing is required, it then asks what the cause was.
   RHCSA tasks and projects ask nothing.
6. It shows the cause, one tested solution and your steps.

- Beside an open problem, the task names its lessons. An RHCSA task lists every lesson it needs, and two or more open
  from one button. A lesson opens in a new tab, so the task and its terminal stay.
- **Resolved** means every condition the ticket asks for is met.
- Checks for damage look for things that worked before and must still work. While something asked for is still open,
  they are listed without taking points, as a step that waits for a later one looks the same. Mock exams always take them.
- **Start over** sets the server up again. Hints and your note stay, so the score cannot be reset.
- **Give up** ends the attempt. It does not change skills or XP.
- **Walkthrough**: the app plays its solution on your server. With no model, each change says what the command does, what
  the lesson says about its options, and which condition of the task holds after it. Reading it costs nothing. Once it has run a command, that
  attempt counts as practice: no score, no XP. Later attempts count as usual, and it can be opened on any of them.
- An open simulated problem is kept when the app restarts.
- With Consequences on, a rack's ticket that you close unresolved can come back in that room.

## The clock

The time shown on a ticket, project, investigation or SOC shift runs from its start, less the time you could not see
the app: minimised, covered by another window, in a background tab, behind a locked screen or closed from that page.

- A window that is only out of focus still counts, so reading a manual on a second screen is time worked.
- Leaving for another page of the app does not stop it. Opening that page in another tab does.
- **Mock exams** never stop. Neither does a ticket on a **real VM**, which is worked in the VM's own window.
- **Timer**, where a problem or project is started and in Settings, is On, Hidden or Off. The last choice is kept, and
  one-click starts such as the study plan use it.
- Hidden still counts time, and stops the same way. Off records none for what is started from then on. Mock exams,
  investigations and SOC shifts are timed whatever is chosen.
- In All settings the choice is two switches: **Show the timer** and **Record time on problems**.
- The clock changes no score.

## Projects and scripting

A project lists its requirements from the start. **Check progress** shows what is left without ending it.
**Submit project** ends it.
A script is run and judged by what it does. PowerShell and Python run on your own computer, so they are off until you allow them.

## Mock exams (RHCSA)

- Timed. The terminal stops taking input when the time is up.
- No hints, walkthrough or AI anywhere in the app while one runs.
- A task passes only when all its checks pass, judged as the server would be after a restart.
- While it runs you can tick tasks off, mark ones to come back to, and jump to a task from the **Tasks** list. These
  are your own notes, kept in the browser, and say nothing about whether a task passes.
- After handing in: the minutes used, each task's result, what failed, one solution and the lessons to read again.

## Investigations and SOC shifts

Answers are compared with the record of what really happened in the simulated logs.
At least three in four right means solved. In a SOC shift, closing or missing a real threat means not solved.

## Jobs done by hand

Jobs in the places, network jobs, cloud, router, security and Windows Server jobs are checked in the page.
A solved job counts once. Network operations shifts and incidents are scored out of 100; 70 passes and your best stands.

## Not scored

Change records, the bench, the model's comment on your explanation, and judgment questions.
Real machine tasks (RHCSA) are checked on the machine and marked passed, but do not change skills or XP.
Rule tuning keeps which goals you met, and does not change skills.

The numbers are in [scoring.md](scoring.md).
