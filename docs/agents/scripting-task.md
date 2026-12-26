# Add a scripting task

A project where the learner writes one script, in Bash or PowerShell. It is graded by what the script does.

**Add** `src/VeyraLabs.Api/Exercises/Content/script-<id>.exercise.json`: the format in [project.md](project.md) with
`"simulated": true`, empty `operations` and `checks`, and a `script` object:

- `file`, `starter` and `command`: the script's path, its first lines, and the example command beside the Run button.
- `setup`: shell that makes the starting files. It runs with `set -e`.
- `cases`: each is a requirement with an `id`, a `label` and a `test`. Every case starts from a new server with the
  setup and the learner's script; it passes when the test exits 0. What a failing test prints is shown to the learner.
- `solution`: one script that passes.

A test sends the script's error messages to `/tmp/script.err`, so that a failure can show what the script said. Add
`approaches` (other ways, each with its `solution` as lines): the review shows them, and a test runs each one.

**Copy** `Exercises/Content/script-service-check.exercise.json`.

**Also change** `tests/VeyraLabs.Tests/ScriptTaskTests.cs`: add a careless script and the case that must catch it.

**PowerShell** (copy `script-big-files.exercise.json`): add `"language": "powershell"` and leave `setup` empty. It runs
real PowerShell on the computer, so it asks for the code in `script-code.txt` in the data folder, and then asks the learner to
allow it. It is off when the app listens to anything but this computer. A case is data: `files` to put in a new folder, `runs` (the arguments of each run), and what must come of them:
`output`, `table` (a CSV file), `holds` (every file in a folder), `absent` or `fails`. Its tests are in
`PowerShellTaskTests.cs`, and are skipped where PowerShell is not installed.

**Test**: `dotnet test tests/VeyraLabs.Tests --filter "FullyQualifiedName~ScriptTaskTests"`.

**Traps**

- Try several different correct scripts. A command the simulated server lacks belongs in Veyra, not in the task.
- No case may pass with the starter. "Prints nothing" needs a second thing that must be printed.
- Compare results (output, exit code, files, accounts), never the script's text.
- A new server has no people on it: the setup makes the accounts it needs.
- Script files run in Lokad.Bash, and commands go to the simulated server, which knows only some of them.
