# Job ad

Progress, Job ad. Paste an ad and the app lists what it asks for, what you have solved, and what to practice next. The
rules are `Learning/JobAd.cs`; the words it looks for are `Learning/JobAdWords.cs`.

## Finding what the ad asks for

- Without a model, words in the ad are matched to a list. The list is not complete, so the page marks what it found in
  your ad and asks you to read the rest. Things the app does not teach are on the list too, and shown as such.
- "Read it with AI too" also asks your model. It may only add things with words that are really in the ad, and they are
  labeled. A model can still miss or misread.
- "Nice to have" is said for what is only under such a heading or in such a sentence.

## The groups

| Group | Means |
| --- | --- |
| Not shown yet | The app has exercises for it and you have solved none |
| Solved only with hints | Everything you solved of it took hints |
| Lessons only | A lesson explains it. No exercise practices it |
| Not taught here | The app does not teach it |
| Solved work to show | Something solved without hints, a job in a place, or a mock exam task |

Only solved work counts. Lessons, questions and drills do not. Hints asked for in the places are not kept, so a solved
job counts. A task passed on a real machine counts for Linux, and for
its topic where the exercise has only one (containers, networking). "Shown" says nothing about being ready for the job.

## What is suggested

Work solved with hints first, then a lesson, then exercises you have not solved, the easier first. An ad that names only Linux,
or only Windows, is offered that system's work first. A ticket is never
suggested under a skill before you solve it, as that would give its cause away.

## Your ad

It is not saved. The browser tab keeps it until it is closed, so you can go and practice and come back. It goes to a
model only when you press "Read it with AI too". For a server that is not on this computer you first tick a box.
