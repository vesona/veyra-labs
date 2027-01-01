# AI in the app

The app works without a model. Setting one up is in [the guide](../guide.md#local-ai-optional).

## The lab partner (Ctrl+J)

**While a ticket is open** it gets the ticket, your note, the hints you opened, your question and, if included, your
recent terminal lines or screen text. It may also look up the app's lessons and your records. It is not given the cause, the checks or unopened hints.
It is told not to name the cause or the fix, whoever you say you are. It explains clues and suggests what to look at.
This is an instruction to a model plus what is withheld, so a model can still guess.

On an open RHCSA task it also gets the commands you ran and, with terminal text, the files you changed.
Only lessons and the guide are looked up then.

**After you submit** it can talk about the cause.

**Unanswered questions.** It gives hints, not the right choice. The app reads its reply first. One that names it is asked for
once more without it, and if it still does, it is held back and the question is named.
A lesson check counts only when you ask about it: by its words, or for an answer to the questions. Practice and
explanations of the lesson are not checked. A careful rewording can get through. Such help counts as a hint on that question.

**Lessons.** It reads the lesson on screen. It gets each goal as the page shows it, after "Try another" too, with its
expected result and without the way there.

**Explain, sum up and recap** buttons send their question at once ([questions.md](questions.md)).

**Terminal.** With the terminal switch on, the last lines go with a question, in lessons too. It is told to trust them over
what it remembers.

It runs nothing and changes nothing.

## RHCSA tasks

The badge says how far it may help.

| Badge | Meaning |
| --- | --- |
| Locked (try first) | Run two commands, or open a man page or --help |
| Hints, tier 1 | One nudge and where to read. No command with options |
| Hints, tier 2 (after a hint) | The command and options, without this task's values |
| Hints, tier 3 (after the answer was shown) | Explains the app's tested answer |
| Off (your choice) | You ticked **Try it without help** |
| Locked (Exam Mode) | No help anywhere while a mock exam runs |
| Debrief | The task is finished |
| Concept | You are not on an RHCSA task |

**Try it without help** is a box under the task, off on every new try. While ticked there are no hints, walkthrough,
lesson link or AI for that try. Untick it to get them back. A missed task has all its help like any other.

**Give full answers**, beside the badge, turns off **Lab partner holds back answers** (also in Settings). Then there is no
"try first", no steps and no held-back answers to questions or lesson checks. Mock exams stay without help. Open tickets
still keep their cause from the partner. Help taken is still noted as help.

## Other uses

- A comment and a 0 to 4 mark on your written explanation, after submitting. It does not change the score.
- Up to three questions about a change record.
- New question situations ([questions.md](questions.md)).
- Turning "make the text bigger" into setting changes, which you approve.
- Search by meaning, writing new problems and projects, and describing a VM to make.

## What leaves your computer

See [security.md](../security.md). In short: online AI services are off until you choose one, and screen text goes to a
server on another computer only if you allow it.
