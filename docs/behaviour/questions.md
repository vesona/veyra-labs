# Questions

## Kinds

| Where | What you do | How it is marked |
| --- | --- | --- |
| Questions (the bank) | Pick one of four choices | Right or wrong |
| Lesson check, at the end of a lesson | Pick one choice for each question, then send them together | Passed only when all are right |
| "What was the cause?" after a ticket | Pick one of the causes, or say you are not sure | Part of the ticket's score |
| Investigation and SOC shift | Pick one choice, or type a value (an account, address, host, number or command), or pick one log record | Right or wrong |

**There are no multiple select questions.** Every choice question has exactly one right answer.

Other practice that asks things but is not a question bank: timed drills with new numbers each time, and
unscored judgment questions shown after some problems. The networking drills (subnets, names, routes, traffic, captures)
are under Network. The permission drills (modes, chmod, umask, special bits, who may read) are at `/learn/drills`, linked
from the Linux and RHCSA permission lessons, and count for the `linux-permissions` skill.

## Where bank questions come from

- Written by hand in `src/VeyraLabs.Api/Questions/*.txt`. Each has a right answer, three wrong ones, a hint and an explanation.
- From your own work: "what was behind it?" about a ticket you finished, and questions about an investigation you finished.
- Written by your AI model, only if you switch that on or ask. It writes a new situation for a hand-written question.
  The answers stay the hand-written ones, and a situation the model itself answers differently is thrown away.

Bank questions are those of the chosen system. Investigation questions from your history can come with any system.

## Sets and order

- A set has 5 questions. Settings can make it 3, 10 or 15.
- You can choose a topic, a lesson, your history, or a mix.
- First come reviews that are due and questions your own work calls for. A missed one usually comes first.
- Then questions not tried yet, then the ones shown longest ago. Easier ones first.
- On Rocky Linux with an RHCSA lesson passed, a set goes: missed, then new ones up to the study day you have reached,
  then reviews. The mix asks only about lessons you have passed (or the first one).

## Coming back

Spacing uses FSRS-6, a public method for review dates. It aims at a 90% chance that you still remember.

- A wrong answer is due again at once.
- A right answer comes back after at least a day. Each later right answer moves it further off.
- A right answer after a hint or AI help comes back sooner than one without.

## Held back

A question that would give away a problem or investigation that is still open is not asked. It returns once you finish.

## Your turn, in a lesson

- In the lessons of the RHCSA plan, some parts end with a small goal to type in the practice terminal.
- Nothing checks it and it gives no points. It is not needed to finish the lesson.
- **Show one way** shows one set of commands, what they print and what to look for. Any other way is as good.

## Marking a lesson as done

**Mark as done** is on the lesson page and on the lesson's sheet in Learn. It needs no check. The lesson then reads
**Marked done** and counts as done in the list, in **Find practice of every kind**, on Today, in the study plans and
practice sets, and when questions are chosen.
It gives no points, XP or skill progress, and the check is still worth full points on the first go.
**Mark as not done** takes it back. Passing the check turns it into **Completed**, and the button goes.

## Lesson checks

The server marks them. You can try again as often as you like. The page hides the answers to missed questions until you ask.

Where a question holds a command, a line above the set asks you to work it out before trying it in a terminal. That is only
advice: nothing is locked or marked differently.

## After answering

- Once a question is checked, **Explain my answer** asks the lab partner why the choice was right or wrong. It is given the
  app's own answer and explanation. It shows only when a model is ready.
- In a lesson check, a missed question keeps its answer hidden, so the link reads **Why is mine wrong?** and a reply that
  names the answer is held back. After **Show the answers** it explains in full.
- **Sum up my answers**, after a lesson check or a set of questions, asks for what went well, what the misses share and
  what to read again.
- Without a model: a missed lesson check names the lesson parts to read again, and a finished set names the topics of
  the missed ones (when the set had more than one topic).
- Each lesson has a **Recap** button by its list of parts: every part with its key words and its short list of commands
  or signs, from the lesson's own text. A part without a list shows the commands it used. With a model, the partner can also sum the lesson up.
