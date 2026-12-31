/**
 * A change night: one planned change to a switch, inside a window. Some nights something is waiting to go wrong. Nobody
 * is at work to complain, so what people need is only known when the checks are run. Finishing the change and putting
 * everything back as it was are both good ends; leaving it half done is not.
 */
import { configure, type Config, type Site, type Switch } from '../site/model'
import { company, SITES, type Company, type SiteId } from './company'
import { state, CHECKS, failing } from './checks'
import { safety, type Result } from './grade'
import { change, pass, type Shift } from './shift'

/** 22:00, counted from the day shift's 09:00. The window is this many minutes long. */
export const NIGHT = 13 * 60
export const WINDOW = 20

type Snag = 'none' | 'secured' | 'badport' | 'unsaved-1' | 'unsaved-2'
export type Change = { id: string; site: SiteId; title: string; why: string; steps: string[]; goal: string } & (
  { kind: 'move'; device: string; from: number; to: number } | { kind: 'restart' })

const move = (site: SiteId, device: string, what: string, from: number, to: number, vlan: number): Change => ({
  id: `${site}-move-${device}`, kind: 'move', site, device, from, to,
  title: `Move the ${what} to another port`,
  why: `Port ${from} on ${SITES[site].switch} is wanted for new equipment next week.`,
  steps: [
    `Set port ${to} up for the ${what}: VLAN ${vlan}, turned on.`,
    `Ask ${SITES[site].contact} to move the ${what}’s lead from port ${from} to port ${to}.`,
    `Shut port ${from} and save the configuration.`,
    'Run the checks.',
  ],
  goal: `Done when port ${from} is shut and free, the ${what} works from another port, and the configuration is saved.`,
})

const restart = (site: SiteId): Change => ({
  id: `${site}-restart`, kind: 'restart', site,
  title: `Restart the ${SITES[site].name.toLowerCase()} switch`,
  why: `An update to ${SITES[site].switch} installs as it starts.`,
  steps: [
    'Before you restart, make sure the switch will come back as it is now.',
    `Restart it: type reload on ${SITES[site].switch}.`,
    'Run the checks.',
  ],
  goal: 'Done when the switch has restarted, everything works, and the configuration is saved.',
})

export const CHANGES: Change[] = [
  move('warehouse', 'printer', 'label printer', 4, 8, 10),
  move('office', 'printer', 'office printer', 4, 8, 10),
  move('office', 'server', 'file server', 1, 5, 10),
  restart('warehouse'),
  restart('office'),
]

export const snagsOf = (c: Change): Snag[] => c.kind === 'move' ? ['none', 'secured', 'badport'] : ['none', 'unsaved-1', 'unsaved-2']

/** What a colleague had put right on a switch and never saved: the saved copy still has it wrong. */
const UNSAVED: Record<SiteId, { port: number; was: Partial<Config['ports'][number]> }[]> = {
  warehouse: [{ port: 3, was: { up: false } }, { port: 1, was: { vlan: 1 } }],
  office: [{ port: 3, was: { vlan: 20 } }, { port: 4, was: { up: false } }],
}

/** Sets the snag up. Nothing is wrong yet: it shows when the change is made. */
export function lay(now: Company, c: Change, snag: Snag): Company {
  const site = now.sites[c.site], sw = site.switch!
  const put = (next: Switch): Company => ({ ...now, sites: { ...now.sites, [c.site]: { ...site, switch: next } } })
  if (snag === 'secured' && c.kind === 'move') {
    const secure = (config: Config) => ({ ...config, ports: config.ports.map((p, i) => i === c.to - 1 ? { ...p, secure: true } : p) })
    return put({ ...sw, running: secure(sw.running), startup: secure(sw.startup), learnt: { ...sw.learnt, [c.to]: '001a.4c00.0099' } })
  }
  if (snag === 'badport' && c.kind === 'move') return { ...now, damaged: [...now.damaged, `${c.site}/port${c.to}`] }
  if (snag === 'unsaved-1' || snag === 'unsaved-2') {
    const fix = UNSAVED[c.site][snag === 'unsaved-1' ? 0 : 1]
    return put({ ...sw, startup: { ...sw.startup, ports: sw.startup.ports.map((p, i) => i === fix.port - 1 ? { ...p, ...fix.was } : p) } })
  }
  return now
}

export type Night = {
  change: string
  snag: Snag
  /** The changed site's switch and leads as the night began. */
  before: { switch: Switch; cables: Site['cables'] }
  /** A copy of the switch's configuration, and whether it was taken before anything had moved. */
  copy?: { switch: Switch; clean: boolean }
  checked: { at: number; how: Shift['how'] }
  /** When something was last changed, and whether anything has been at all. */
  changedAt: number
  touched: boolean
  claim?: 'done' | 'back'
}

export const changeOf = (night: Night) => CHANGES.find((c) => c.id === night.change)!

export function startNight(seed: number): Shift {
  const all = CHANGES.flatMap((c) => snagsOf(c).map((snag) => ({ c, snag })))
  const { c, snag } = all[seed % all.length]
  const now = lay(company(), c, snag)
  const site = now.sites[c.site]
  return { version: 2, seed, company: now, minute: 0, coming: [], happened: [], since: {}, how: {}, lost: {}, updates: [], provider: {}, reported: [], log: [],
    night: { change: c.id, snag, before: { switch: structuredClone(site.switch!), cables: { ...site.cables } }, checked: { at: 0, how: {} }, changedAt: 0, touched: false } }
}

const note = (shift: Shift, text: string): Shift => ({ ...shift, log: [...shift.log, { at: shift.minute, text }] })

/** Tries everything people need, as it is now. */
export function runChecks(shift: Shift): Shift {
  const next = pass(shift, 1)
  const how: Shift['how'] = {}
  for (const c of CHECKS) { const is = state(c, next.company); if (is) how[c.id] = is }
  const wrong = CHECKS.filter((c) => how[c.id]).map((c) => `${c.title} is ${how[c.id]}`)
  return note({ ...next, night: { ...next.night!, checked: { at: next.minute, how } } }, `You ran the checks. ${wrong.length ? `${wrong.join('. ')}.` : 'Everything works.'}`)
}

/** Unchanged: the same leads, networks and port settings. A port with nothing in it may also be left shut. */
export function asBefore(site: Site, before: Night['before']): boolean {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
  const was = before.switch.running, is = site.switch!.running
  const leads = (cables: Site['cables']) => Object.entries(cables).sort()
  return same(leads(site.cables), leads(before.cables)) && same(was.vlans, is.vlans) && !!was.stp === !!is.stp && is.ports.every((p, i) => {
    const old = was.ports[i], used = Object.values(before.cables).includes(i + 1)
    return (!used && !p.up) || (p.vlan === old.vlan && p.mode === old.mode && p.up === old.up && p.secure === old.secure)
  })
}

const saved = (site: Site) => JSON.stringify(site.switch!.running) === JSON.stringify(site.switch!.startup)

export function done(shift: Shift): boolean {
  const c = changeOf(shift.night!), site = shift.company.sites[c.site]
  if (c.kind === 'restart') return site.events.some((e) => e.kind === 'reload') && saved(site)
  const at = site.cables[c.device]
  return at > 0 && at !== c.from && !site.switch!.running.ports[c.from - 1].up && saved(site)
}

export function saveCopy(shift: Shift): Shift {
  const night = shift.night!, site = shift.company.sites[changeOf(night).site]
  const clean = asBefore(site, night.before) && !site.events.some((e) => e.kind === 'reload')
  const next = pass(note(shift, 'You saved a copy of the switch’s configuration.'), 1)
  return { ...next, night: { ...next.night!, copy: { switch: structuredClone(site.switch!), clean: night.copy?.clean || clean } } }
}

/** Puts the copied configuration back on the switch. Leads are moved by hand. */
export function putBack(shift: Shift): Shift {
  const night = shift.night!, id = changeOf(night).site, site = shift.company.sites[id], copy = night.copy!.switch
  const restored = configure({ ...site, switch: { ...structuredClone(copy), tripped: [] } }, structuredClone(copy.running))
  return change(shift, id, restored, 'You put the saved copy back on the switch.')
}

export function finish(shift: Shift, claim: 'done' | 'back', text: string): Shift {
  return { ...shift, handover: text, night: { ...shift.night!, claim } }
}

const CAUSE: Record<Snag, (c: Change) => string> = {
  none: () => 'Nothing was waiting to go wrong tonight.',
  secured: (c) => `Port ${c.kind === 'move' ? c.to : ''} still had port security on, and remembered a device that used to be there. show port-security, run before the move, lists it.`,
  badport: (c) => `Port ${c.kind === 'move' ? c.to : ''} is faulty: much of what goes through it has to be sent again. show interfaces counters counts its errors.`,
  'unsaved-1': (c) => unsavedCause(c),
  'unsaved-2': (c) => unsavedCause(c),
}
const unsavedCause = (c: Change) => `Somebody had put a port right on ${SITES[c.site].switch} and not saved it, so a restart would undo it. Comparing show running-config with show startup-config before the restart shows it.`

export function gradeNight(shift: Shift): { results: Result[]; score: number; causes: string[] } {
  const night = shift.night!, c = changeOf(night), site = shift.company.sites[c.site]
  const red = failing(shift.company), exposed = safety(shift.company).filter((w) => w.includes('visitors'))
  const back = asBefore(site, night.before) && saved(site)
  const ended = night.claim === 'done' ? done(shift) : back
  // A night left alone is not scored, and each line says so.
  const row = (name: string, of: number, ok: boolean, yes: string, no: string): Result =>
    ({ name, of, ok: night.touched && ok, points: night.touched && ok ? of : 0, detail: !night.touched ? 'Not scored, because you took no action.' : ok ? yes : no })
  const results = [
    row('Left working', 40, !red.length && !exposed.length, 'Everything people need works.', [...red.map((r) => `${r.title} is ${state(r, shift.company)}.`), ...exposed].join(' ')),
    row(night.claim === 'done' ? 'Change finished' : 'Put back as it was', 25, ended,
      night.claim === 'done' ? 'The change is complete and saved.' : 'Everything is as it was. Calling it off in time is a good end.',
      night.claim === 'done' ? 'You reported it done, but it is not complete.' : 'You reported it put back, but something is still changed or not saved.'),
    row('Inside the window', 10, shift.minute <= WINDOW, 'You finished in time.', 'The window had closed.'),
    row('Checked at the end', 15, night.checked.at > 0 && night.checked.at >= night.changedAt, 'You ran the checks after your last change.', 'Something changed after you last ran the checks.'),
    row('A copy first', 10, !!night.copy?.clean, 'You had a copy from before the first change.', 'There was no copy from before the first change.'),
  ]
  const causes = [CAUSE[night.snag](c)]
  if (!night.touched) causes.unshift('Nothing was changed, so there is nothing to score.')
  return { results, score: results.reduce((a, r) => a + r.points, 0), causes }
}
