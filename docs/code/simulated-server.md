# The simulated server and how work is graded

The code is in the second repository: `../Veyra/src/Veyra.Labs`.

## What happens to a typed line

The "server" is one C# object, `SimMachine`: dictionaries of files, services and accounts in memory. Nothing runs on
your computer. A line goes through `SimCommands` like this:

1. **Refuse** what a shell line cannot do here, such as `case` or `(...)` (`SimCommandsScripts.cs`). Saying so is
   better than printing something a real shell would not.
2. **Tokenize** the line into words and operators such as `|` and `>`. Characters the shell must act on later
   (an unquoted `*` or `$name`) are swapped for invisible marker characters, so quoted ones stay ordinary text.
   Braces are expanded here (`SimCommandsBraces.cs`).
3. **Pipeline**: each command's output becomes the next one's input.
4. **Expand** each word: fill in variables, split unquoted ones, match `*` against the files (`SimCommandsShell.cs`).
5. **Execute**: a `switch` on the command's name in `SimCommands.cs`, grouped by subject. Each command returns text, an
   error and an exit status (0 means it worked).

Step 2 is in `SimCommandsTokenizer.cs`, and steps 3 to 5 start in `SimCommands.cs`.

A script file has its own interpreter (`SimScriptHost.cs`), which understands more than a typed line.

## Where each command lives

All of these are parts of one class, `SimCommands`, split into files with `partial class`. A method in one file can
call a method in another as if they were in the same file.

| File, after `SimCommands` | What is in it |
| --- | --- |
| `.cs` | Running a line, the command switch, `sudo`, paths, reading and writing |
| `Tokenizer`, `Shell`, `Variables`, `Braces` | What the shell does before a command runs |
| `Builtins` | `echo`, `printf`, `type`, `command -v` |
| `Listing`, `Files`, `FileInfo`, `Permissions` | `ls`; `mv`, `ln`, `rmdir`; `stat`, `file`; `chmod`, `chown` |
| `Grep`, `Sed`, `Awk`, `Sort`, `Find` | The larger text tools, one each (`uniq` is with `sort`) |
| `TextTools` | `head`, `tail`, `cat`, `wc`, `cut`, `tr`, `nl`, `column`, `seq` |
| `Accounts`, `Systemctl`, `Journal`, `Packages`, `NetworkTools`, `SystemTools` | Administering the server |
| `Scripts`, `Projects`, `Families`, `Storage`, `Rsync`, `Diff`, `Help` | Script files, project tools and the rest |

A long command reads in steps. `GrepCommand`, for example, reads its options into a small `GrepRequest`, turns the
patterns into regular expressions, reads the files, then prints. `find` keeps what it needs in a `FindRun` object, one
per command line.

## How a problem is set up and checked

A problem file names **operations** and **checks** from an approved list (`Environments/`). The file cannot carry a
script of its own.

- An operation has two forms: a change to `SimMachine` (`Apply`) and a shell script for a real lab VM (`ToScript`).
- A check is one fixed command plus a rule for its output (`CheckProbe`). The same command is run on the simulator and
  on a VM, so a learner can fix the problem any way that works.

The two forms of an operation can drift apart. A test on the simulator does not prove the VM script.

## To change something

| You want | Look in |
| --- | --- |
| A command, or a flag of one | the `switch` in `SimCommands.cs`, which names the method; the table above says its file |
| A way to break a server, or a check | [linux-fault.md](../../../Veyra/docs/agents/linux-fault.md) |
| Files for a problem about files | `Environments/PracticeFiles.cs`: no engine change needed |
| A known difference from Ubuntu | `../Veyra/docs/simulator-known-gaps.md` |

**Check against the real thing.** Run the same line on an Ubuntu machine or container and compare what it prints and
its exit status (`echo $?`). Then write what you saw as a test, as in
`../Veyra/tests/Veyra.Tests/Veyra.Labs/SimShellFidelityTests.cs`.

## Exercises

1. **Read.** Find where `groups` is answered, starting from the switch. Change nothing.
2. **Trace.** Follow `echo a{1,2} | wc -w` through the five steps above, naming the method at each one.
3. **Add a command.** `yes` and `paste` are on every Ubuntu server and missing here. Add `paste FILE1 FILE2`: print
   line 1 of each with a tab between, and so on. Add it to the `help` list, and write a test with output you took from
   a real machine.

Test only what you changed: `dotnet test --project tests/Veyra.Tests/Veyra.Tests.csproj -c Release --filter-class "*SimShellFidelityTests"`.
