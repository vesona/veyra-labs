# Counting what there is

Counts change with each release, so print them. Run in PowerShell at the top of the repository.

```powershell
(gci src/VeyraLabs.Api/Learning/Content -Filter *.lesson.json).Count          # lessons
(sls -Path src/VeyraLabs.Api/Questions/*.txt -Pattern '^= ').Count            # hand-written bank questions
(gci src/VeyraLabs.Api/Exercises/Content -Filter *.exercise.json).Count       # tickets, projects, RHCSA tasks and exams together
(gc web/src/lib/settings.json -Raw | ConvertFrom-Json).Count                  # settings

# Lessons, tasks and mock exam for each day of the RHCSA plan, as written (before it is fitted to your dates)
$i = 0; (gc src/VeyraLabs.Api/Learning/Content/rhcsa.plan.json -Raw | ConvertFrom-Json).days |
  % { $i++; "day $i : $(@($_.lessons | ?{$_}).Count) lessons, $(@($_.tasks | ?{$_}).Count) tasks $($_.exam)" }
```
