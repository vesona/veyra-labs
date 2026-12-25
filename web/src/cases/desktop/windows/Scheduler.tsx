/** Task Scheduler: the server's tasks, run by hand or set for a time. */
import { useState } from 'react'
import { Dialog } from '../../../screens/os/kit'
import type { Site } from '../../../site/model'
import { run } from '../../powershell'
import { addTask, enableTask, lastRunOf, removeTask, scheduleOf, startTask, stateOf, tasksOf } from '../../pstasks'
import { clinicTime } from '../../clinicSite'

export default function Scheduler({ site, change }: { site: Site; change: (next: Site) => void }) {
  const all = tasksOf(site)
  const [chosen, setChosen] = useState('')
  const [adding, setAdding] = useState(false)
  const task = all.find((t) => t.name === chosen)
  return (
    <>
      <p className="os-actions">
        <button type="button" className="os-btn" onClick={() => setAdding(true)}>New task…</button>
        <button type="button" className="os-btn" disabled={!task?.enabled} onClick={() => change(startTask(site, chosen, run))}>Run</button>
        <button type="button" className="os-btn" disabled={!task} onClick={() => task && change(enableTask(site, chosen, !task.enabled))}>{task && !task.enabled ? 'Enable' : 'Disable'}</button>
        <button type="button" className="os-btn" disabled={!task} onClick={() => change(removeTask(site, chosen))}>Delete</button>
      </p>
      <div className="os-rows">
        <table aria-label="Tasks">
          <thead><tr><th scope="col">Name</th><th scope="col">Status</th><th scope="col">Trigger</th><th scope="col">Last run</th><th scope="col">Result</th></tr></thead>
          <tbody>
            {all.map((t) => (
              <tr key={t.name} aria-selected={t.name === chosen} onClick={() => setChosen(t.name)}>
                <td><button type="button" className="w-full cursor-default text-left" aria-pressed={t.name === chosen} onClick={() => setChosen(t.name)}>{t.name}</button></td>
                <td>{stateOf(t)}</td><td>{scheduleOf(t)}</td><td>{lastRunOf(t)}</td><td>{t.ok === undefined ? '' : t.ok ? 'Succeeded' : 'Failed'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!all.length && <p>No tasks.</p>}
      </div>
      {task && <p className="text-sm">Runs: <code>{task.command}</code></p>}
      <p className="text-sm">The clock here stands at {clinicTime}, so a task runs when you start it.</p>
      {adding && <NewTask taken={all.map((t) => t.name.toLowerCase())} close={() => setAdding(false)} add={(t) => { change(addTask(site, t)); setChosen(t.name) }} />}
    </>
  )
}

function NewTask({ taken, close, add }: { taken: string[]; close: () => void; add: (task: { name: string; command: string; enabled: boolean; when: string }) => void }) {
  const [name, setName] = useState('')
  const [command, setCommand] = useState('')
  const [trigger, setTrigger] = useState('daily')
  const [time, setTime] = useState('22:00')
  const wanted = name.trim()
  const good = !!wanted && !/["\\]/.test(wanted) && !taken.includes(wanted.toLowerCase()) && !!command.trim() && (trigger !== 'daily' || /^([01]\d|2[0-3]):[0-5]\d$/.test(time))
  return (
    <Dialog title="New task" cancel={close}>
      <label className="flex items-center justify-between gap-2">Name <input value={name} autoComplete="off" onChange={(e) => setName(e.target.value)} /></label>
      <label className="flex items-center justify-between gap-2">Command <input value={command} autoComplete="off" spellCheck={false} placeholder="A PowerShell command" onChange={(e) => setCommand(e.target.value)} /></label>
      <label className="flex items-center justify-between gap-2">Trigger <select value={trigger} onChange={(e) => setTrigger(e.target.value)}><option value="daily">Daily</option><option value="startup">At startup</option></select></label>
      {trigger === 'daily' && <label className="flex items-center justify-between gap-2">Time <input value={time} autoComplete="off" onChange={(e) => setTime(e.target.value)} /></label>}
      {taken.includes(wanted.toLowerCase()) && <p role="alert">There is already a task with this name.</p>}
      <footer>
        <button type="button" onClick={close}>Cancel</button>
        <button type="submit" className="os-primary" disabled={!good} onClick={() => { if (!good) return; add({ name: wanted, command: command.trim(), enabled: true, when: trigger === 'daily' ? time : 'startup' }); close() }}>Create</button>
      </footer>
    </Dialog>
  )
}
