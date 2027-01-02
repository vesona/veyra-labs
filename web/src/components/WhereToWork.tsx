import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { request, useApi, type Lab } from '../lib/api'
import { systemName } from '../lib/systems'
import { Field, Note, TextButton, Waiting } from './ui'
import { PowerButton, type Vm } from './VmSwitch'

// Problems and projects are both done on the simulated server or on a VM of the learner's. This is that one choice.

const SIMULATOR = 'veyralabs.problem.on' // "simulator" once it was picked where a VM was recommended
const NO_VM_LINE = 'veyralabs.vm.line'   // "off" once the line about setting up a VM was hidden

type Work = { id: string; onVm?: boolean }
type Options = {
  /** What is about to be started. */
  work?: Work
  /** The system it runs on, and what the simulator imitates when it has one for it. */
  system: string
  simulation?: string
  /**
   * Whether it gets a container of its own inside the VM. 'needed': it cannot start on a VM without them, so such a VM is
   * not recommended. 'never': it is about the whole VM.
   */
  containers: 'used' | 'needed' | 'never'
}

/**
 * Where the work will be done. A real VM is the closest to the job, so one that can run it is recommended, until the
 * simulator is picked, which is then remembered. Without a simulator there is only the VM.
 */
export function useWhereToWork({ work, system, simulation, containers }: Options) {
  const allLabs = useApi<Lab[]>('/api/labs').data
  const labs = allLabs?.filter((l) => l.os === system)
  const vms = useApi<Vm[]>('/api/vms')
  const [pick, setPick] = useState<{ work: string; labId: string }>()
  const [wantsSimulator, setWantsSimulator] = useState(() => localStorage.getItem(SIMULATOR) === 'simulator')
  // Whether the VM gives each piece of work its own container. Only a VM that is on can be asked.
  const [boxes, setBoxes] = useState<{ labId: string; on: boolean }>()
  const stateOf = (labId: string) => vms.data?.find((v) => v.id === labId)

  const usable = labs?.find((l) => stateOf(l.id)?.found !== false)?.id ?? ''
  const unfit = containers === 'needed' && !!usable && boxes?.labId === usable && !boxes.on
  const recommended = simulation && work?.onVm && !unfit ? usable : ''
  const picked = pick && pick.work === work?.id ? pick.labId : undefined
  const labId = work ? picked ?? (simulation ? (wantsSimulator ? '' : recommended) : labs?.[0]?.id ?? '') : ''

  const lab = labs?.find((l) => l.id === labId)
  const vm = lab && stateOf(lab.id)
  const asleep = !!vm && !vm.running
  const known = !!vm || !!vms.error
  useEffect(() => {
    if (!labId || !known || asleep || containers === 'never') return
    let current = true
    // A VM that cannot be asked is treated as having none, so starting still reports the real problem.
    request<boolean>(`/api/labs/${labId}/boxes`).then((on) => current && setBoxes({ labId, on }), () => current && setBoxes({ labId, on: false }))
    return () => { current = false }
  }, [labId, known, asleep, containers])
  const { reload } = vms
  // It may have been started or shut down since the page opened.
  const workId = work?.id
  useEffect(() => { if (workId) reload() }, [workId, reload])

  return {
    work, system, simulation, labs, labId, lab, recommended, vm, asleep,
    /** Undefined while it is being asked, or while the VM is off. */
    boxed: asleep ? undefined : containers === 'never' ? false : boxes?.labId === labId ? boxes.on : undefined,
    reload,
    choose: (id: string) => {
      if (work) setPick({ work: work.id, labId: id })
      setWantsSimulator(!id)
      if (id) localStorage.removeItem(SIMULATOR)
      else localStorage.setItem(SIMULATOR, 'simulator')
    },
  }
}

/** The choice itself, with what it means. `what` is the word for the work: problem or project. */
export default function WhereToWork({ where, what, busy }: { where: ReturnType<typeof useWhereToWork>; what: 'problem' | 'project'; busy: boolean }) {
  const { work, system, simulation, labs, labId, lab, recommended, vm, asleep, boxed } = where
  const [hidden, setHidden] = useState(() => localStorage.getItem(NO_VM_LINE) === 'off')

  return (
    <>
      <Field>
        Where to work
        <select value={labId} onChange={(e) => where.choose(e.target.value)} disabled={busy}>
          {simulation ? <option value="">Simulated server (no VM needed)</option> : !labs?.length && <option value="">No {systemName(system)} VM registered yet</option>}
          {labs?.map((l) => <option key={l.id} value={l.id}>Real VM: {l.name} ({l.host}){l.id === recommended && ' · Recommended'}</option>)}
        </select>
      </Field>
      {simulation && work?.onVm && !!labs?.length && (
        <p className="text-sm text-muted">A real VM behaves as a server on the job does. The simulator starts at once, needs no VM and cannot break anything on your computer.</p>
      )}
      {!lab && !simulation && (
        <Note tone="warn" className="text-sm">
          This {what} needs your own {systemName(system)} VM. <Link to="/settings" className="link">Set one up in Settings</Link>.
        </Note>
      )}
      {!lab && simulation && <p className="text-sm text-muted">A built-in simulation of {simulation} with a limited command set.</p>}
      {!lab && simulation && work?.onVm && labs && !labs.length && !hidden && (
        <Note as="div" tone="accent" className="text-sm">
          <p>
            A real VM is the closest to the job. It needs VMware Workstation (free), about 2 GB of memory while it is on and
            up to about 25 GB of disk. The simulator is fine to start with.
          </p>
          <p className="mt-1 flex flex-wrap gap-x-4">
            <Link to="/settings#automatic" className="link">Set up a VM</Link>
            <TextButton onClick={() => { setHidden(true); localStorage.setItem(NO_VM_LINE, 'off') }}>Don't show this again</TextButton>
          </p>
        </Note>
      )}
      {lab && vm?.found === false && (
        <Note tone="warn" className="appear text-sm">
          The file of <b>{lab.name}</b> is gone, so it cannot be used. <Link to="/settings#labs" className="link">Open the VM list</Link> to forget it.
        </Note>
      )}
      {lab && vm?.found !== false && asleep && (
        <Note as="div" tone="accent" className="appear flex flex-wrap items-center justify-between gap-2 text-sm">
          <span><b>{lab.name}</b> is off. Start it to work on it.</span>
          <PowerButton vm={vm!} onDone={where.reload} />
        </Note>
      )}
      {lab && !asleep && boxed === undefined && <Waiting className="text-sm">Checking {lab.name}…</Waiting>}
    </>
  )
}
