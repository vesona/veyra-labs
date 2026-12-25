/** Local users and groups: accounts and their settings, new and old ones, and who is in each group. */
import { useState } from 'react'
import { Account, field, push } from '../../../pages/CaseMachine'
import { Dialog, useDesk } from '../../../screens/os/kit'
import { addAccount, removeAccount, setAccount, type Site } from '../../../site/model'
import { builtInAccount, builtInMembers, groups } from '../../clinicSite'

type Props = { site: Site; change: (next: Site) => void }
/** The people the clinic's jobs are about. Their accounts are not deleted from here. */
const staff = ['ana', 'sam', 'jmorgan']
const pick = 'w-full cursor-default text-left'

export default function Accounts(props: Props) {
  const [tab, setTab] = useState<'Users' | 'Groups'>('Users')
  return (
    <>
      <div className="os-toolbar" role="group" aria-label="Views">
        {(['Users', 'Groups'] as const).map((name) => <button key={name} type="button" className="os-btn aria-pressed:!bg-[var(--accent-soft)]" aria-pressed={tab === name} onClick={() => setTab(name)}>{name}</button>)}
      </div>
      {tab === 'Users' ? <Users {...props} /> : <Groups {...props} />}
    </>
  )
}

function Users({ site, change }: Props) {
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [said, setSaid] = useState('')
  const [asking, setAsking] = useState<'new' | 'delete'>()
  const { menu } = useDesk()
  const user = site.accounts[name]
  const choose = (to: string) => { setName(to); setPassword(''); setSaid('') }
  const enable = (to: string) => change(setAccount(site, to, { enabled: !site.accounts[to].enabled }))
  return (
    <>
      <p className="os-actions">
        <button type="button" className="os-btn" onClick={() => setAsking('new')}>New user…</button>
        <button type="button" className="os-btn" disabled={!user || staff.includes(name)} title={staff.includes(name) ? 'Staff accounts stay.' : undefined} onClick={() => setAsking('delete')}>Delete user</button>
      </p>
      <div className="os-rows max-h-44 !flex-none">
        <table aria-label="Accounts">
          <thead><tr><th scope="col">Name</th><th scope="col">Groups</th><th scope="col">Status</th></tr></thead>
          <tbody>
            <tr><td>{builtInAccount.name}</td><td>{builtInAccount.groups.join(', ')}</td><td>Built in</td></tr>
            {Object.values(site.accounts).map((a) => (
              <tr key={a.name} aria-selected={a.name === name} onClick={() => choose(a.name)} onContextMenu={(e) => { choose(a.name); menu(e, [
                { label: a.enabled ? 'Disable' : 'Enable', run: () => enable(a.name) },
                { label: 'Delete', run: () => setAsking('delete'), off: staff.includes(a.name) },
              ]) }}>
                <td><button type="button" className={pick} aria-pressed={a.name === name} onClick={() => choose(a.name)}>{a.name}</button></td>
                <td>{a.groups.join(', ')}</td><td>{a.enabled ? '' : 'Disabled'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {user ? (
        <>
          <Account site={site} change={change} name={name} />
          <label className="flex items-center gap-2"><input type="checkbox" checked={!!user.mustChange} onChange={(e) => change(setAccount(site, name, { mustChange: e.target.checked }))} /> User must change password at next logon</label>
          <form className="flex flex-wrap items-center justify-end gap-2" onSubmit={(e) => { e.preventDefault(); change(setAccount(site, name, { password })); setPassword(''); setSaid('The new password is set.') }}>
            <label className="flex items-center gap-2">New password <input type="password" autoComplete="off" value={password} onChange={(e) => { setPassword(e.target.value); setSaid('') }} className={field} /></label>
            <button type="submit" className={push} disabled={!password}>Set</button>
          </form>
          <p role="status" className="text-sm">{said}</p>
        </>
      ) : <p className="text-sm">Choose an account to see its settings.</p>}
      {asking === 'new' && <NewUser site={site} change={change} close={() => setAsking(undefined)} made={choose} />}
      {asking === 'delete' && user && (
        <Dialog title={`Delete ${name}?`} cancel={() => setAsking(undefined)}>
          <p>The account and its place in every group are gone for good.</p>
          <footer>
            <button type="button" onClick={() => setAsking(undefined)}>Cancel</button>
            <button type="submit" className="os-primary" onClick={() => { setAsking(undefined); setName(''); change(removeAccount(site, name)) }}>Delete</button>
          </footer>
        </Dialog>
      )}
    </>
  )
}

function NewUser({ site, change, close, made }: Props & { close: () => void; made: (name: string) => void }) {
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const wanted = name.trim().toLowerCase()
  const taken = !!site.accounts[wanted] || wanted === builtInAccount.name.toLowerCase()
  const good = /^[a-z0-9._-]{1,20}$/.test(wanted) && !taken && !!password
  return (
    <Dialog title="New user" cancel={close}>
      <label className="flex items-center justify-between gap-2">User name <input value={name} autoComplete="off" maxLength={20} onChange={(e) => setName(e.target.value)} /></label>
      <label className="flex items-center justify-between gap-2">Password <input type="password" value={password} autoComplete="off" onChange={(e) => setPassword(e.target.value)} /></label>
      {taken && <p role="alert">There is already an account called {wanted}.</p>}
      <footer>
        <button type="button" onClick={close}>Cancel</button>
        <button type="submit" className="os-primary" disabled={!good} onClick={() => { if (!good) return; change(addAccount(site, { name: wanted, enabled: true, passwordReset: false, groups: ['Users'], password })); made(wanted); close() }}>Create</button>
      </footer>
    </Dialog>
  )
}

function Groups({ site, change }: Props) {
  const [group, setGroup] = useState(groups[0])
  const [add, setAdd] = useState('')
  const all = Object.values(site.accounts)
  const members = all.filter((a) => a.groups.includes(group))
  const others = all.filter((a) => !a.groups.includes(group))
  const set = (name: string, to: string[]) => change(setAccount(site, name, { groups: to }))
  return (
    <div className="os-split">
      <ul className="os-places" aria-label="Groups">
        {groups.map((g) => <li key={g}><button type="button" aria-current={g === group} onClick={() => setGroup(g)}>{g}</button></li>)}
      </ul>
      <div className="flex min-w-0 flex-1 flex-col gap-2 overflow-auto p-2">
        <p><b>{group}</b> members</p>
        <ul aria-label="Members" className="flex flex-col gap-1">
          {(builtInMembers[group] ?? []).map((name) => <li key={name} className="flex items-center justify-between gap-2">{name}<span className="text-sm">Built in</span></li>)}
          {members.map((a) => (
            <li key={a.name} className="flex items-center justify-between gap-2">{a.name}
              <button type="button" className={push} aria-label={`Remove ${a.name}`} onClick={() => set(a.name, a.groups.filter((g) => g !== group))}>Remove</button>
            </li>
          ))}
        </ul>
        {!members.length && !builtInMembers[group] && <p>Nobody.</p>}
        {!!others.length && (
          <p className="flex flex-wrap justify-end gap-2">
            <select aria-label="Account to add" className={field} value={add} onChange={(e) => setAdd(e.target.value)}>
              <option value="">Choose an account…</option>
              {others.map((a) => <option key={a.name}>{a.name}</option>)}
            </select>
            <button type="button" className={push} disabled={!others.some((a) => a.name === add)} onClick={() => { set(add, [...site.accounts[add].groups, group]); setAdd('') }}>Add</button>
          </p>
        )}
      </div>
    </div>
  )
}
