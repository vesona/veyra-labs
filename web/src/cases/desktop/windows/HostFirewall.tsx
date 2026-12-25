/** Windows Defender Firewall on the server: on or off for each kind of network, and its rules. */
import { useState } from 'react'
import { Dialog } from '../../../screens/os/kit'
import { IN_USE, PROFILES, standard, type HostRule } from '../../../site/hostFirewall'
import { setHostFirewall, type Site } from '../../../site/model'

export default function HostFirewall({ site, change }: { site: Site; change: (next: Site) => void }) {
  const firewall = site.devices.server.hostFirewall ?? standard
  const [direction, setDirection] = useState<HostRule['direction']>('Inbound')
  const [adding, setAdding] = useState(false)
  const keep = (rules: HostRule[], off = firewall.off) => change(setHostFirewall(site, 'server', { off, rules }))
  const rules = firewall.rules.filter((r) => r.direction === direction)
  return (
    <>
      <fieldset className="flex flex-wrap gap-x-4 gap-y-1">
        <legend className="font-semibold">Firewall on</legend>
        {PROFILES.map((p) => (
          <label key={p} className="flex items-center gap-2"><input type="checkbox" checked={!firewall.off.includes(p)} onChange={(e) => keep(firewall.rules, PROFILES.filter((o) => (o === p ? !e.target.checked : firewall.off.includes(o))))} /> {p}{p === IN_USE ? ' (in use)' : ''}</label>
        ))}
      </fieldset>
      <div className="os-toolbar" role="group" aria-label="Rules">
        {(['Inbound', 'Outbound'] as const).map((d) => <button key={d} type="button" className="os-btn aria-pressed:!bg-[var(--accent-soft)]" aria-pressed={d === direction} onClick={() => setDirection(d)}>{d} rules</button>)}
        <button type="button" className="os-btn ml-auto" onClick={() => setAdding(true)}>New rule…</button>
      </div>
      <div className="os-rows">
        <table aria-label={`${direction} rules`}>
          <thead><tr><th scope="col">Name</th><th scope="col">Action</th><th scope="col">Protocol</th><th scope="col">Port</th><th scope="col"><span className="sr-only">Delete</span></th></tr></thead>
          <tbody>
            {rules.map((r) => (
              <tr key={r.name}>
                <td><label className="flex items-center gap-2"><input type="checkbox" checked={r.enabled} onChange={(e) => keep(firewall.rules.map((o) => (o === r ? { ...r, enabled: e.target.checked } : o)))} /> {r.name}</label></td>
                <td>{r.action}</td><td>{r.protocol}</td><td>{r.port ?? 'Any'}</td>
                <td><button type="button" className="os-btn" aria-label={`Delete ${r.name}`} onClick={() => keep(firewall.rules.filter((o) => o !== r))}>Delete</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rules.length && <p>No rules.</p>}
      </div>
      <p className="text-sm">{direction === 'Inbound' ? 'What comes in is turned away unless a rule allows it.' : 'What goes out leaves unless a rule blocks it.'} A rule that blocks wins.</p>
      {adding && <NewRule direction={direction} taken={firewall.rules.map((r) => r.name.toLowerCase())} close={() => setAdding(false)} add={(r) => keep([...firewall.rules, r])} />}
    </>
  )
}

function NewRule({ direction, taken, close, add }: { direction: HostRule['direction']; taken: string[]; close: () => void; add: (rule: HostRule) => void }) {
  const [name, setName] = useState('')
  const [protocol, setProtocol] = useState<HostRule['protocol']>('TCP')
  const [port, setPort] = useState('')
  const [action, setAction] = useState<HostRule['action']>('Allow')
  const ported = protocol === 'TCP' || protocol === 'UDP'
  const number = ported && port ? Number(port) : undefined
  const fits = number === undefined || (Number.isInteger(number) && number > 0 && number < 65536)
  const wanted = name.trim()
  const good = !!wanted && !wanted.includes('"') && !taken.includes(wanted.toLowerCase()) && fits
  return (
    <Dialog title={`New ${direction.toLowerCase()} rule`} cancel={close}>
      <label className="flex items-center justify-between gap-2">Name <input value={name} autoComplete="off" onChange={(e) => setName(e.target.value)} /></label>
      <label className="flex items-center justify-between gap-2">Protocol <select value={protocol} onChange={(e) => setProtocol(e.target.value as HostRule['protocol'])}>{['TCP', 'UDP', 'ICMPv4', 'Any'].map((p) => <option key={p}>{p}</option>)}</select></label>
      {ported && <label className="flex items-center justify-between gap-2">{direction === 'Inbound' ? 'Local port' : 'Remote port'} <input value={port} inputMode="numeric" autoComplete="off" placeholder="Any" onChange={(e) => setPort(e.target.value)} /></label>}
      <label className="flex items-center justify-between gap-2">Action <select value={action} onChange={(e) => setAction(e.target.value as HostRule['action'])}><option>Allow</option><option>Block</option></select></label>
      {taken.includes(wanted.toLowerCase()) && <p role="alert">There is already a rule with this name.</p>}
      <footer>
        <button type="button" onClick={close}>Cancel</button>
        <button type="submit" className="os-primary" disabled={!good} onClick={() => { if (!good) return; add({ name: wanted, direction, action, protocol, port: number, enabled: true }); close() }}>Create</button>
      </footer>
    </Dialog>
  )
}
