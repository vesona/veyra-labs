# The Linux plan from zero

For someone who has never used Linux (Ubuntu). It is in `src/VeyraLabs.Api/Learning/Content/linux.plan.json`: steps,
each with lessons and then problems, in the shape of the RHCSA plan.

- No dates and no pace. The step shown is the first one with something left: a lesson check not passed, or a problem not
  solved. When all is done, Today goes back to its usual suggestions.
- Under the list, Today shows the step's note, if it has one, and while a lesson of the step is not ticked, that a lesson
  is ticked once its "Check yourself" is passed.
- It is optional. Everything stays open, and lessons outside the plan stay on Learn.
- "Stop following the plan" on Today, or the setting "Today: Linux plan from zero", turns it off. It is on at first.
- A problem comes only after the lessons that teach it. Each lesson in the plan names what it builds on under
  "Before you start".

`tests/VeyraLabs.Tests/LinuxPlanTests.cs` checks that no step comes before what it builds on, and that every command of
a problem's solution has been read about by then. Where a solution edits a file with `sed`, the learner uses the editor.
