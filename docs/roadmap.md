# Veyra Labs roadmap

The versions are proposals, not promises.

**Rule for every version:** quality over quantity. One excellent level beats three decent ones. Every level has a clear
first step, and every place has its own look and mood.

Released versions are in [CHANGELOG.md](../CHANGELOG.md). What is next and unfinished is in
[project-state.md](project-state.md).

## Before 0.7.0

Your own laptop for connecting to servers, then a better phone in the places.

## Decided: support calls and a skills map

The owner wants both in the plan. No version is set.

| Feature | Notes |
| --- | --- |
| People who explain things badly | A call comes in on your phone ("the internet is broken" turns out to be one printer). You ask questions, find the real fault, fix it from your laptop and write the ticket. Good questions save time and bad ones send you after the wrong problem. It fills the biggest gap, IT support |
| Skills map | Support, networking, Windows, Linux, cloud and accounts, security and scripting. It shows where you are weak and picks the next job. It grows out of the skill profile the app already has |

Suggested order, not decided: your own laptop and the phone, then the support calls, then the skills map.

## Liked, not decided: the office you built becomes yours

You set up a small office in the network builder and keep running it: support calls, then a server, then a break-in,
and earlier choices come back. Mostly hands-on technical work, with a little business on top (a small budget, what to
fix first, explaining an outage in plain words), kept light so it does not become a business game. The largest of these.

## 0.7.0: practice and building

| Feature | Notes |
| --- | --- |
| Practice racks | Random repairs on the night office's racks, without a story |
| Problems that come back | Small and not frequent, with a different fault or setup each time, and skippable |
| Network builder | More jobs, then free building |

No new places or visual work is proposed for it.

## People and stories (no version yet)

This was the earlier plan for 0.7.0.

| Feature | Notes |
| --- | --- |
| Pilot level in the night office server room | A quiet night, one colleague, one complication. Everything below is tried here first |
| Story first | One page before building: what really happened, who knows what, the mood, the one idea it teaches |
| People who act on their own | Goals, a few allowed actions and a schedule. They use the same commands as the player and appear in the same logs. One or two per level |
| Persona for everyone | Job, way of speaking, mood, what they know, what they hide. Useful without AI too |
| People remember | Saved facts such as "restarted DNS without checking the configuration". Successes as well as mistakes |
| AI summary at the end | Turns the app's own record into a short debrief. Never sets the grade |
| AI conversations, with a toggle | Off by default. Written lines keep every clue. The AI never gets the solution and can't change the world |
| AI office mail and messages | Background only, made before the level starts. Important messages stay written by hand |
| People talking to each other | Clues are written, small talk may come from the AI |
| "Keep going?" events | The AI picks from tested events and writes the message around them. It never invents one |
| Web search for the lab partner | Shown when the AI server offers it, with no code tied to one provider. Off by default, with a clear sign when something is sent out. Sources are always linked. Never used for grading, hints or the simulated company, and a searching AI can't run commands in the same step |
| Adding a 3D job as easily as a problem | One recipe, so later levels cost less |

## Later, no version yet

- A reconnaissance level with a signed scope and a fictional company, then defending the same company from the inside.
- Memory across levels, so people at one company know the player.
- Join the 3D world and Veyra's simulator, so a server is the same server everywhere.
- Weather outside, and a generator yard for a mains failure night.
- More places: industrial site, corporate office with identity and cloud, smart home.
- Shareable challenge files and a skill report.

## Rules for anything with AI

1. The simulation decides what happens. The AI only decides how it is told.
2. The game works fully without it.
3. Grades, clues and technical facts never come from the model.
4. Names, addresses and commands are checked against the world, with a written line as the fallback.
