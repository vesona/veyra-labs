/** Users and groups: who can sign in, which groups they are in, and when an account ends. */
import { useState } from 'react'
import type { Machine, User } from './machine'
import { OnMachine, Tabs, useCommands } from './parts'
import { plain, useOutput } from './program'

const NOLOGIN = '/usr/sbin/nologin'
/** The learner's own account and root are not locked from here: it would leave no way back in. */
const own = (name: string) => name === 'root' || name === 'student'
const signIn = (u: User) => u.locked ? 'Locked' : /nologin|false$/.test(u.shell) ? 'No sign-in' : 'Allowed'

export default function Users({ attempt }: { attempt: string }) {
  const [tab, setTab] = useState<'Accounts' | 'Groups'>('Accounts')
  return (
    <OnMachine attempt={attempt}>
      {(machine) => (
        <>
          <Tabs tabs={['Accounts', 'Groups'] as const} at={tab} go={setTab} />
          {tab === 'Accounts' ? <Accounts attempt={attempt} machine={machine} /> : <Groups attempt={attempt} machine={machine} />}
        </>
      )}
    </OnMachine>
  )
}

/** A name for something new, and the command that makes it. */
function Add({ label, make, busy }: { label: string; make: (name: string) => void; busy: boolean }) {
  const [name, setName] = useState('')
  return (
    <form className="lx-form" onSubmit={(e) => { e.preventDefault(); if (plain(name)) { make(name); setName('') } }}>
      <label>{label} <input value={name} data-own-keys autoComplete="off" spellCheck={false} onChange={(e) => setName(e.target.value)} /></label>
      <button type="submit" className="os-btn" disabled={busy || !plain(name)}>Create</button>
    </form>
  )
}

function Accounts({ attempt, machine }: { attempt: string; machine: Machine }) {
  const { act, ask, busy, footer, last } = useCommands(attempt)
  const [chosen, setChosen] = useState('')
  const one = machine.users.find((u) => u.name === chosen)
  return (
    <>
      <div className="os-rows">
        <table>
          <thead><tr><th scope="col">Account</th><th scope="col">ID</th><th scope="col">Groups</th><th scope="col">Sign in</th></tr></thead>
          <tbody>
            {machine.users.map((u) => (
              <tr key={u.name} aria-selected={u.name === chosen} onClick={() => setChosen(u.name)}>
                <td><button type="button" aria-pressed={u.name === chosen} onClick={() => setChosen(u.name)}>{u.name}</button></td>
                <td>{u.uid}</td><td>{u.groups.join(', ')}</td><td>{signIn(u)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {one ? <Account key={one.name} attempt={attempt} machine={machine} user={one} act={act} ask={ask} busy={busy} after={last} /> : <p className="lx-hint">Choose an account.</p>}
      <Add label="New account" busy={busy} make={(name) => void act(`sudo useradd -m -s /bin/bash ${name}`).then(() => setChosen(name))} />
      {footer}
    </>
  )
}

type Commands = Pick<ReturnType<typeof useCommands>, 'act' | 'ask' | 'busy'>

function Account({ attempt, machine, user, act, ask, busy, after }: Commands & { attempt: string; machine: Machine; user: User; after: unknown }) {
  const { name } = user
  const aging = useOutput(attempt, `sudo chage -l ${name}`, machine, after)
  const ends = aging?.output.match(/Account expires\s*:\s*(.*)/)?.[1].trim()
  const [join, setJoin] = useState('')
  const [date, setDate] = useState('')
  const free = machine.groups.filter((g) => !user.groups.includes(g))
  return (
    <div className="lx-detail" aria-label={`Account ${name}`} role="group">
      <p>{user.home} · {user.shell}{ends ? ` · Account ends: ${ends}` : ''}</p>
      <div className="lx-form">
        <span>Member of</span>
        {user.groups.map((g) => (
          <span key={g} className="lx-chip">{g}
            {g !== name && <button type="button" aria-label={`Remove ${name} from ${g}`} disabled={busy || (name === 'student' && g === 'sudo')} onClick={() => void act(`sudo gpasswd -d ${name} ${g}`)}>×</button>}
          </span>
        ))}
        <select aria-label="Group to add" value={join} onChange={(e) => setJoin(e.target.value)}>
          <option value="">Add to a group…</option>
          {free.map((g) => <option key={g}>{g}</option>)}
        </select>
        <button type="button" className="os-btn" disabled={busy || !free.includes(join)} onClick={() => { setJoin(''); void act(`sudo usermod -aG ${join} ${name}`) }}>Add</button>
      </div>
      <div className="lx-form">
        <button type="button" className="os-btn" disabled={busy || own(name)} onClick={() => ask({
          title: user.locked ? `Unlock ${name}?` : `Lock ${name}?`,
          text: user.locked ? 'The password works again.' : 'The password stops working until the account is unlocked.',
          button: user.locked ? 'Unlock' : 'Lock',
          command: `sudo passwd ${user.locked ? '-u' : '-l'} ${name}`,
        })}>{user.locked ? 'Unlock' : 'Lock'}</button>
        <label>Shell <select value={user.shell} disabled={busy || own(name)} onChange={(e) => void act(`sudo chsh -s ${e.target.value} ${name}`)}>
          {[...new Set([user.shell, '/bin/bash', '/bin/sh', NOLOGIN])].map((s) => <option key={s}>{s}</option>)}
        </select></label>
        <label>Ends on <input type="date" value={date} data-own-keys onChange={(e) => setDate(e.target.value)} /></label>
        <button type="button" className="os-btn" disabled={busy || own(name) || !date} onClick={() => void act(`sudo chage -E ${date} ${name}`)}>Set</button>
        <button type="button" className="os-btn" disabled={busy || own(name) || ends === 'never'} onClick={() => void act(`sudo chage -E -1 ${name}`)}>Never</button>
      </div>
    </div>
  )
}

function Groups({ attempt, machine }: { attempt: string; machine: Machine }) {
  const { act, busy, footer, last } = useCommands(attempt)
  const listed = useOutput(attempt, 'getent group', machine, last)
  const groups = (listed?.output ?? '').split('\n').filter(Boolean).map((line) => {
    const [name, , id, members] = line.split(':')
    // An account is in its main group without being listed there, so both are read.
    const also = machine.users.filter((u) => u.groups.includes(name)).map((u) => u.name)
    return { name, id, members: [...new Set([...also, ...members.split(',').filter(Boolean)])] }
  })
  return (
    <>
      <div className="os-rows">
        <table>
          <thead><tr><th scope="col">Group</th><th scope="col">ID</th><th scope="col">Members</th></tr></thead>
          <tbody>{groups.map((g) => <tr key={g.name}><td>{g.name}</td><td>{g.id}</td><td>{g.members.join(', ')}</td></tr>)}</tbody>
        </table>
      </div>
      <Add label="New group" busy={busy} make={(name) => void act(`sudo groupadd ${name}`)} />
      {footer}
    </>
  )
}
