# Lab VMs

## The list (Settings, Real lab VMs) and the Lab VMs panel in the top bar

- State: On, Off or Not found (its `.vmx` is gone; only Forget is offered). Start and Shut down ask first.
- Network of each adapter, read from the `.vmx` as it is now: Host-only, NAT, Bridged (a warning), Custom,
  Not connected, or that it could not be read.
- In the list: size on disk, each snapshot with its date and whose it is (baseline, saved problem, made in VMware),
  and what the snapshot files take together. VMware keeps no size per snapshot. Settings, Storage uses the same
  measuring (`Labs/Vmware/VmFiles.cs`).
- Buttons: Check, Create baseline snapshot (only without one), Restore to baseline (only with one), Forget.
  Restore prefers `veyralab-baseline-containers` when there is one.
- Open folder and Copy path. The app opens only folders it knows (`POST /api/folders/open` takes a name, not a path).

## Automatic VMs

- Ready choices (general practice, web, database, container host) need no AI model. "Something else" does.
- The app takes one snapshot of a new VM, the baseline, and says so before and after.
- Limits keep memory and disk free. A VM that would go past one asks first, says the limit and the planned size,
  and has a Change limit button. Running VMs can be shut down from the same notice.

## Saved problems

- A problem in a container saves itself and makes no snapshot.
- Save progress on a whole-VM problem shuts the VM down and takes a snapshot, replacing the earlier one.
- That snapshot is removed when the problem is finished or given up. One that could not be removed, or is left from
  an earlier version, shows in the list with Remove. The app deletes no other snapshot and never a VM.

## Which is recommended

Where a problem or a project is started, a registered VM that can run it is selected and marked Recommended. Picking
the simulator is remembered, for both. With no VM, a short line says what one needs; it can be hidden for good. The
choice is one piece, `web/src/components/WhereToWork.tsx`.

- Not recommended: a VM whose file is gone, and for a project a VM without containers.
- A VM that is off has a Start button there. What it can do is asked once it is on.
- Work on the whole VM (`wholeVm`) says so and asks for a yes, also on a VM with containers.
