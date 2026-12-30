# Add an exercise on real tools

For what cannot be simulated or graded well: a boot menu, a real cluster, a real hypervisor. Simulate it when you can.

The learner sees what it needs, a check of their computer, then two ways to set it up: by hand from written steps, or by
the app after they confirm the sizes. The real thing is what gets graded. All of it is in `src/VeyraLabs.Api/RealTools`;
the page is `web/src/pages/RealPage.tsx`.

**Add** `RealTools/Content/<id>.real.json`. Copy `rhcsa-two-machines.real.json` (the fields are in `RealExercise.cs`):
`tools`, `machines` (processors, memory, disks), `download`, `steps`, and `kit`. It appears in Find practice and at
`/real/<id>` by itself. Give it a menu entry in `web/src/lib/menus.ts`.

**A new program the computer needs** is one entry in `Tools` in `PcCheck.cs`: a name, how to get it, and how to find it.

**A new kit** is a class that implements `IRealKit`, registered in `RealToolsApi.AddRealTools`: the tasks, the system's
install image (`OsImage`, with its maker's checksum list), the disc that sets a machine up by itself, and how a task is
started and checked. Copy `RockyKit.cs`. The check reads the state of the real thing, never what was typed. A tool that
needs no VM (a local Terraform, say) will need `RealLabs` to run without machines: that does not exist yet.

**Another Rocky task** is one file in `RealTools/RockyKit/exercises/`; the top of `lib.sh` gives the form. Try it on a
real machine: it must fail before it is solved and pass after. These files give answers away.

**Rules**

- Ask before anything is downloaded or created, and say the size.
- The app only starts, stops, changes or snapshots machines it made, and deletes none that installed or may have.
  A build that fails only deletes a machine that never started or says itself that it is not finished.
- Never put a value the learner typed into a command.

**Test**: `dotnet test tests/VeyraLabs.Tests --filter "FullyQualifiedName~RealToolsTests"`. It stands in for VMware and
the machines, so also try it on Windows with VMware.
