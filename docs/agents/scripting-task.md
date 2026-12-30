# Add a scripting task

A project where the learner writes one script, in Bash, PowerShell or Python. It is graded by what the script does.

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

**Python** (copy `script-py-slow-service.exercise.json`): `"language": "python"`, with the same gate, folder and cases. Only the
standard library may be needed. Useful fields of a case on this computer, all in `Definitions.cs`:

- `exitCode`, when each code has a meaning. `tip`: a fact shown when the case fails, never the answer.
- `api`: a web API for this run (`PracticeApi.cs`). It gives pages, wants a token, and can change items. `troubles` say which
  request gets a 429, a 503 or no answer. `left`, `mostChanges` and `mostRequests` say what must come of it. Each second the
  API asks to wait, and each request without an answer, makes every check slower.
- `calls`: the script is a web service. The app starts it on the port in `PORT`, asks these, and stops it (`ServiceCalls.cs`).
- `passesWith`: for a task where the learner writes a test. The run must pass with these files and fail with the case's own.

Its tests are in `PythonTaskTests.cs`: one line there per half-right script. Another language is a class in `ScriptProgram.cs`.

**Test**: `dotnet test tests/VeyraLabs.Tests --filter "FullyQualifiedName~ScriptTaskTests"`.

**Traps**

- Try several different correct scripts. A command the simulated server lacks belongs in Veyra, not in the task.
- No case may pass with the starter. "Prints nothing" needs a second thing that must be printed.
- Compare results (output, exit code, files, accounts), never the script's text.
- A new server has no people on it: the setup makes the accounts it needs.
- Script files run in Lokad.Bash, and commands go to the simulated server, which knows only some of them.
