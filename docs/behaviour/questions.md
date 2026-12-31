# Questions

## Kinds

| Where | What you do | How it is marked |
| --- | --- | --- |
| Questions (the bank) | Pick one of four choices | Right or wrong |
| Lesson check, at the end of a lesson | Pick one choice for each question, then send them together | Passed only when all are right |
| "What was the cause?" after a ticket | Pick one of the causes, or say you are not sure | Part of the ticket's score |
| Investigation and SOC shift | Pick one choice, or type a value (an account, address, host, number or command), or pick one log record | Right or wrong |

**There are no multiple select questions.** Every choice question has exactly one right answer.

Other practice that asks things but is not a question bank: timed drills (subnets, names, routes, traffic), and
unscored judgment questions shown after some problems.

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

## Lesson checks

The server marks them. You can try again as often as you like. The page hides the answers to missed questions until you ask.
