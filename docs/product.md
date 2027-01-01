# What Veyra Labs is, and what has been decided

The owner's standing decisions. Change them only when the owner says so.

## Purpose

- A platform for learning IT support, administration, networking and security by doing the work. It runs on the
  owner's own computer. It is called a platform, not a website or a game. There is no paid version.
- **Not an investigation simulator.** Hands-on technical work comes first; investigation is one ingredient.
- A beginner who has never heard of an IP address should be able to learn enough to get a job.
- The goal is to leave users well versed in every IT field. **Software engineering is out of scope**: it is too
  complex for this product. Scripting for admin work stays.
- Quality that makes someone want to use it beats everything else. A few solid things beat many thin ones.

## Teaching

- **Practical ability is what Veyra Labs is for.** Everything, lessons included, centres on practice.
- **Independence first.** Explain how a thing works, show real examples, then give goals and let the learner work out how.
  Do not have them copy every command.
- **Accurate before simple.** No definition that a beginner could take the wrong way.
- **Clarity comes first when teaching; simplicity only supports it.** Give the real term, then say what it means. An extra
  sentence or example that makes something clear is worth its space.

## How it behaves

- The app is free and the learner decides: help and locks are choices. Locks for safety, privacy and the computer stay.
- Actions have consequences you can see in the room. Grade the result, never the commands typed, and accept any valid
  fix. Show other ways afterward. Scripting and projects in particular must accept many solutions.
- A model never writes an answer key or grades. The app's AI works with verified facts and works without a model.
- Anything a user would want to change is a setting, changeable by the user and by the app's AI.
- Skill progress is slow on purpose.
- Returning problems, when built, are small, infrequent, skippable and different each time.

## Look and feel

- Serious and restrained. No generic AI or dashboard styling. [DESIGN.md](../DESIGN.md) has the rules.
- App text is a top priority: short, simple, natural sentences ([writing.md](writing.md)).
- Each place has its own light and mood. The night office and the security room set the standard.
- The terminal is the fastest part of the app, also on a busy computer.
- It must run well on ordinary laptops. Judge the slowest frames, not the average.
- Fluidity and quality come before new effects.

## Code

- Write for a person to read, so the owner can take over the code: named numbers, plain
  comments, one step per line.
- Reuse shared pieces. Check whether another place already does something better before building it.
- New content is one short file where possible, with a recipe in [agents](agents).
- Fix known vulnerabilities properly instead of accepting them.
- Small changes, one test run, short reports.

## Credit

- Veyra and Veyra Labs were built with AI agents under Brian's direction. Say it once per project.
- Never credit AI for code the owner wrote by hand (the `seq` command, apart from its later fixes, and other
  hand-written projects).
- Music is credited "Veyra Labs by Vesona" under CC BY 4.0 and is never called human-made.
- The maker was once named Vylera. It is Vesona now.
