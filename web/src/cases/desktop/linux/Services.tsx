/** Services and timers: the state of each, the buttons systemctl has for it, and what `systemctl status` says. */
import { useState } from 'react'
import { useDesk } from '../../../screens/os/kit'
import type { Machine, Unit } from './machine'
import { OnMachine, useCommands } from './parts'
import { useOutput } from './program'

/** A unit's state in one word, so it is never told by colour alone. */
const stateOf = (u: Unit) => u.active === 'active' ? (u.sub === 'waiting' ? 'Waiting' : 'Running') : u.active === 'failed' ? 'Failed' : 'Stopped'

/** Read again after a button here, and whenever the journal or a file changes: the same state can have new reasons. */
function Status({ attempt, unit, machine, after }: { attempt: string; unit: Unit; machine: Machine; after: unknown }) {
  const ran = useOutput(attempt, `systemctl status ${unit.name}`, machine, after)
  return <pre className="lx-text" tabIndex={0} aria-label={`Status of ${unit.name}`}>{ran && (ran.output + ran.error).trimEnd()}</pre>
}

export function Services({ attempt }: { attempt: string }) {
  const { act, busy, footer, last } = useCommands(attempt)
  const [chosen, setChosen] = useState('')
  const { menu } = useDesk()

  const list = (machine: Machine) => {
    const one = machine.units.find((u) => u.name === chosen)
    const button = (label: string, verb: string, off?: boolean) =>
      <button type="button" className="os-btn" disabled={!one || busy || off} onClick={() => one && void act(`sudo systemctl ${verb} ${one.name}`)}>{label}</button>
    return (
      <>
        <div className="os-rows">
          <table>
            <thead><tr><th scope="col">Service</th><th scope="col">State</th><th scope="col">At startup</th><th scope="col">Description</th></tr></thead>
            <tbody>
              {machine.units.map((u) => (
                <tr key={u.name} aria-selected={u.name === chosen} onClick={() => setChosen(u.name)} onContextMenu={(e) => { setChosen(u.name); menu(e, [
                  ...(['Start', 'Stop', 'Restart'] as const).map((label) => ({ label, run: () => void act(`sudo systemctl ${label.toLowerCase()} ${u.name}`), off: busy || (label === 'Start' && u.active === 'active') || (label === 'Stop' && u.active === 'inactive') })),
                  'line',
                  { label: u.enabled === 'enabled' ? 'Don’t start at startup' : 'Start at startup', run: () => void act(`sudo systemctl ${u.enabled === 'enabled' ? 'disable' : 'enable'} ${u.name}`), off: busy || u.enabled === 'static' },
                ]) }}>
                  <td><button type="button" aria-pressed={u.name === chosen} onClick={() => setChosen(u.name)}>{u.name}</button></td>
                  <td><span className={`lx-state lx-${stateOf(u).toLowerCase()}`}>{stateOf(u)}</span></td>
                  <td>{u.enabled === 'enabled' ? 'Starts' : u.enabled === 'static' ? 'When needed' : 'Off'}</td>
                  <td>{u.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="lx-actions">
          <span>{one ? one.name : 'Choose a service.'}</span>
          {button('Start', 'start', one?.active === 'active')}
          {button('Stop', 'stop', one?.active === 'inactive')}
          {button('Restart', 'restart')}
          {one?.enabled === 'enabled' ? button('Don’t start at startup', 'disable') : button('Start at startup', 'enable', one?.enabled === 'static')}
          <button type="button" className="os-btn" disabled={busy} title="Read changed unit files again" onClick={() => void act('sudo systemctl daemon-reload')}>Reload files</button>
        </div>
        {one && <Status attempt={attempt} unit={one} machine={machine} after={last} />}
      </>
    )
  }

  return <OnMachine attempt={attempt}>{(machine) => <>{list(machine)}{footer}</>}</OnMachine>
}
