/** The windows the desk opens over the board: the switch console, the person on site, an update and the handover. */
import { useState } from 'react'
import { prompt, run, type Mode } from '../cases/warehouse/cli'
import { Button } from '../components/ui'
import Computer from '../places/Computer'
import type { Site } from '../site/model'
import { CHECKS, TEAMS, type Team } from './checks'
import { SITES, siteIds, type Company, type SiteId } from './company'
import { counters } from './network'
import { askVisitors, lookAtSwitch, newLead, plugIn, pullSpare } from './onsite'
import { affected, lastHeard, type Shift, type Update } from './shift'

export type Terminal = { mode: Mode; lines: string[] }

/** `show interfaces counters`, cut short as on the real thing. The counting is the desk's, so it is answered here. */
const COUNTERS = /^sh(ow?)?\s+int(e|er|erf|erfa|erfac|erface|erfaces)?\s+cou(n|nt|nte|nter|nters)?$/i

const COUNTERS_PAGE = { use: 'show interfaces counters', does: 'Lists what each port is carrying now and how many errors it has had in the last five minutes.' }

export function SwitchConsole({ id, company, terminal, show, change }: { id: SiteId; company: Company; terminal?: Terminal; show: (next: Terminal) => void; change: (next: Site) => void }) {
  const name = SITES[id].switch, site = company.sites[id]
  const now = terminal ?? { mode: { at: 'exec' }, lines: [`${name}, a simulated switch. Type ? for the commands.`] }
  const answer = (line: string) => {
    if (now.mode.at === 'exec' && COUNTERS.test(line.trim())) {
      return { site, mode: now.mode, out: ['Port     Mbit/s now  Errors, last 5 min  Name', ...counters(company, id).map((c) => `Gi0/${c.port}`.padEnd(9) + String(c.mbit).padEnd(12) + String(c.errors).padEnd(20) + c.name)] }
    }
    const next = run(site, now.mode, line)
    return ['?', 'help'].includes(line.trim()) && now.mode.at === 'exec' ? { ...next, out: [...next.out, 'show interfaces counters'] } : next
  }
  return (
    <div>
      <Computer book="switch" more={[COUNTERS_PAGE]} prompt={prompt(now.mode, name)} lines={now.lines} send={(line) => {
        const next = answer(line)
        if (next.site !== site) change(next.site)
        show({ mode: next.mode, lines: [...now.lines, `${prompt(now.mode, name)} ${line}`, ...next.out].slice(-300) })
      }} />
    </div>
  )
}

const select = 'border border-rule bg-surface px-2 py-1'

export function OnSite({ id, company, first, ask }: { id: SiteId; company: Company; /** The device that was clicked to get here. */ first?: string; ask: (said: string, next: { site?: Site; company?: Company }) => void }) {
  const site = company.sites[id]
  const leads = Object.values(site.devices).filter((d) => d.id in site.cables)
  const [device, setDevice] = useState(first && first in site.cables ? first : leads[0].id)
  const [port, setPort] = useState(1)
  const [said, setSaid] = useState('')
  const answer = (next: { said: string; site?: Site; company?: Company }) => { setSaid(next.said); ask(next.said, next) }
  return (
    <div className="flex flex-col gap-3">
      <p className="text-muted">{SITES[id].contact} can get to the cabinet. Each request takes two minutes.</p>
      <div><Button variant="secondary" size="sm" onClick={() => answer({ site, said: lookAtSwitch(site) })}>Look at the switch cabinet</Button></div>
      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); answer(plugIn(site, device, port)) }}>
        <label>Plug the lead for <select aria-label="Device" className={select} value={device} onChange={(e) => setDevice(e.target.value)}>{leads.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label>into port <select aria-label="Port" className={select} value={port} onChange={(e) => setPort(Number(e.target.value))}>{Array.from({ length: 12 }, (_, i) => <option key={i + 1}>{i + 1}</option>)}</select></label>
        <Button type="submit" variant="secondary" size="sm">Ask</Button>
        <Button variant="secondary" size="sm" onClick={() => answer(newLead(company, id, device))}>Ask for a new lead instead</Button>
      </form>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => answer(pullSpare(site))}>Unplug any spare lead</Button>
        <Button variant="secondary" size="sm" onClick={() => answer(askVisitors(company, id))}>Ask what visitors are doing on the Wi-Fi</Button>
      </div>
      {said && <p role="status" className="border-t border-line pt-3 whitespace-pre-line">{SITES[id].contact}: “{said}”</p>}
    </div>
  )
}

export function UpdateForm({ shift, send }: { shift: Shift; send: (teams: Team[], state: Update['state'], note: string) => void }) {
  const [teams, setTeams] = useState<Team[]>([])
  const [state, setState] = useState<Update['state']>('looking')
  const [note, setNote] = useState('')
  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); send(teams, state, note.trim()) }}>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 font-semibold">Who is it for?</legend>
        <p className="text-sm text-muted">Tell a team once it has noticed something. Word sent earlier does not count.</p>
        {TEAMS.map((team) => (
          <label key={team} className="flex items-center gap-2"><input type="checkbox" checked={teams.includes(team)} onChange={(e) => setTeams(e.target.checked ? [...teams, team] : teams.filter((t) => t !== team))} /> {team}</label>
        ))}
      </fieldset>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 font-semibold">What is the news?</legend>
        {([['looking', 'We know and we are on it'], ['fixed', 'It is fixed']] as const).map(([value, label]) => (
          <label key={value} className="flex items-center gap-2"><input type="radio" name="state" checked={state === value} onChange={() => setState(value)} /> {label}</label>
        ))}
      </fieldset>
      <label className="flex flex-col gap-1">Your line to them, if you like
        <input className={select} value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} />
      </label>
      {shift.updates.length > 0 && <p className="text-sm text-muted">Sent so far: {shift.updates.length}.</p>}
      <div><Button type="submit" disabled={!teams.length}>Send</Button></div>
    </form>
  )
}

export function Handover({ shift, done }: { shift: Shift; done: (note: string) => void }) {
  const [note, setNote] = useState('')
  const open = CHECKS.filter((c) => shift.since[c.id] !== undefined)
  const onBackup = siteIds.filter((id) => shift.company.wan[id].use === 'backup')
  const untold = affected(shift).filter((t) => !lastHeard(shift, t))
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); done(note.trim()) }}>
      {open.length ? <><p className="font-semibold">Still not right</p><ul className="list-disc pl-5">{open.map((c) => <li key={c.id}>{SITES[c.site].name}: {c.title}{shift.how[c.id] === 'slow' && ', slow'}</li>)}</ul></> : <p>Everything on the board is working.</p>}
      {onBackup.length > 0 && <p className="text-muted">On the backup line: {onBackup.map((id) => SITES[id].name).join(', ')}.</p>}
      {shift.reported.length > 0 && <p className="text-muted">With the provider: {shift.reported.map((id) => SITES[id].name).join(', ')}.</p>}
      {untold.length > 0 && <p className="text-warn">Not told anything yet: {untold.join(', ')}.</p>}
      <label className="flex flex-col gap-1">Note for the next shift
        <textarea className="min-h-24 border border-rule bg-surface p-2" value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div><Button type="submit">Hand over and see the report</Button></div>
    </form>
  )
}
