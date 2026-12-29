/**
 * One shift: the faults it will bring, the clock, and what the player has done. Reading costs nothing. The clock moves
 * when something on a site is changed, when someone is asked to do something, and on Wait.
 */
import type { Site } from '../site/model'
import { company, SITES, START, siteIds, type Company, type SiteId } from './company'
import { CHECKS, state, TEAMS, type How, type Team } from './checks'
import type { Night } from './night'
import { faultById, LINES, OURS, SLOW } from './faults'
import { LINES_OUT, type Which } from './network'

export type Update = {
  at: number; teams: Team[]; state: 'looking' | 'fixed'; note: string; wrong: Team[]
  /** The teams that had noticed something by then. Word sent before that tells a team nothing. */
  about?: Team[]
}
export type Entry = { at: number; text: string }
export type Shift = {
  version: 2
  seed: number
  company: Company
  minute: number
  /** The faults still to come, in order. */
  coming: { at: number; fault: string }[]
  happened: string[]
  /** When each check last stopped being right, and whether it is down or slow. A check that is well is not listed. */
  since: Record<string, number>
  how: Record<string, How>
  /** People times minutes down or slow, by check. */
  lost: Record<string, number>
  updates: Update[]
  /** When the provider will have mended each line it has been told about. */
  provider: Partial<Record<SiteId, number>>
  reported: SiteId[]
  log: Entry[]
  handover?: string
  /** Whether the server has been told the score. */
  counted?: boolean
  /** Set on a change night. See night.ts. */
  night?: Night
}

/** The shift can be handed over from this minute, by which time everything has arrived. */
export const EARLIEST = 15
const REPAIR = 6

/** A small seeded generator, so a shift can be replayed. */
function random(seed: number) {
  let n = seed >>> 0
  return (below: number) => {
    n = (n + 0x6d2b79f5) >>> 0
    let t = Math.imul(n ^ (n >>> 15), 1 | n)
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t)
    return ((t ^ (t >>> 14)) >>> 0) % below
  }
}

/**
 * Three faults: something stops on one site, something turns slow on the other, and one of the provider's. In any
 * order: the first at once, the rest soon after.
 */
export function plan(seed: number): Shift['coming'] {
  const next = random(seed)
  const pick = <T,>(list: T[]) => list[next(list.length)]
  const [stops, slows] = next(2) ? siteIds : [...siteIds].reverse()
  const chosen = [pick(OURS[stops]), pick(SLOW[slows]), pick(LINES)]
  for (let i = chosen.length - 1; i > 0; i--) { const j = next(i + 1); [chosen[i], chosen[j]] = [chosen[j], chosen[i]] }
  const times = [0, 3 + next(3), 8 + next(4)]
  return chosen.map((f, i) => ({ at: times[i], fault: f.id }))
}

export const clockOf = (minute: number) => new Date(START + minute * 60_000).toISOString().slice(11, 16)

const note = (shift: Shift, text: string): Shift => ({ ...shift, log: [...shift.log, { at: shift.minute, text }] })

/** Faults that are due arrive, mended lines come back, and the board notes what changed. */
function settle(shift: Shift): Shift {
  let { company: now, coming, happened } = shift
  for (const due of coming.filter((c) => c.at <= shift.minute)) {
    now = faultById(due.fault).apply(now)
    happened = [...happened, due.fault]
  }
  coming = coming.filter((c) => c.at > shift.minute)
  const provider = { ...shift.provider }
  let next: Shift = { ...shift, company: now, coming, happened }
  for (const id of siteIds) {
    if (provider[id] === undefined || provider[id]! > shift.minute) continue
    delete provider[id]
    now = { ...now, wan: { ...now.wan, [id]: { ...now.wan[id], main: { up: true, loss: 0 } } } }
    next = note(next, 'The provider says their work is finished.')
  }
  const since: Shift['since'] = {}, how: Shift['how'] = {}
  for (const c of CHECKS) {
    const is = state(c, now), was = shift.how[c.id]
    if (is) { how[c.id] = is; since[c.id] = shift.since[c.id] ?? shift.minute }
    // At night nobody is there to notice: it is the checks that say.
    if (is !== was && !shift.night) next = note(next, `${c.title}: ${is === 'down' ? 'stopped working' : is === 'slow' ? 'turned slow' : 'working again'}.`)
  }
  return { ...next, company: now, provider, since, how }
}

export function start(seed: number): Shift {
  return settle({ version: 2, seed, company: company(), minute: 0, coming: plan(seed), happened: [], since: {}, how: {}, lost: {}, updates: [], provider: {}, reported: [], log: [] })
}

/** Time goes by: what is down or slow now costs its people each minute. */
export function pass(shift: Shift, minutes: number): Shift {
  let next = shift
  for (let i = 0; i < minutes; i++) {
    const lost = { ...next.lost }
    for (const c of CHECKS) if (next.since[c.id] !== undefined) lost[c.id] = (lost[c.id] ?? 0) + c.people
    const minute = next.minute + 1
    const sites = Object.fromEntries(siteIds.map((id) => [id, { ...next.company.sites[id], clock: START + minute * 60_000 }])) as Company['sites']
    next = settle({ ...next, lost, minute, company: { ...next.company, sites } })
  }
  return next
}

/** Waits until something happens, or five minutes. */
export function wait(shift: Shift): Shift {
  const events = [...shift.coming.map((c) => c.at), ...Object.values(shift.provider)]
  const soonest = Math.min(shift.minute + 5, ...events.filter((at) => at > shift.minute))
  return pass(shift, soonest - shift.minute)
}

/** A change made on a site, from a console or by someone there. It takes a minute. */
export function change(shift: Shift, id: SiteId, site: Site, what?: string, minutes = 1): Shift {
  const changed = { ...shift, company: { ...shift.company, sites: { ...shift.company.sites, [id]: site } } }
  const next = pass(settle(what ? note(changed, what) : changed), minutes)
  // A night keeps track of when something last moved: a look round changes nothing.
  const was = shift.company.sites[id], moved = (s: Site) => JSON.stringify([s.cables, s.spare, s.switch?.running, s.switch?.startup, s.events.filter((e) => e.kind === 'reload').length])
  if (!next.night || moved(was) === moved(site)) return next
  return { ...next, night: { ...next.night, changedAt: next.minute, touched: true } }
}

/** Moves a site's traffic to its other line, or back. */
export function switchLine(shift: Shift, id: SiteId, use: Which): Shift {
  const changed = { ...shift, company: { ...shift.company, wan: { ...shift.company.wan, [id]: { ...shift.company.wan[id], use } } } }
  return pass(settle(note(changed, `You moved the ${SITES[id].name.toLowerCase()} to the ${LINES_OUT[use].name.toLowerCase()}.`)), 1)
}

/** Ringing the provider about a site. A good line is tested and found good. */
export function report(shift: Shift, id: SiteId): { shift: Shift; said: string } {
  const main = shift.company.wan[id].main
  const broken = !main.up || main.loss > 0
  const booked = shift.provider[id]
  const reported = shift.reported.includes(id) ? shift.reported : [...shift.reported, id]
  const said = booked !== undefined ? `We have it already. Our engineer expects to finish by ${clockOf(booked)}.`
    : broken ? `We can see ${main.up ? 'errors' : 'a fault'} on your main line. We expect to have it right by ${clockOf(shift.minute + 1 + REPAIR)}.`
      : 'We have tested the line to that site. It is clean as far as your router.'
  const next: Shift = { ...shift, reported, provider: broken && booked === undefined ? { ...shift.provider, [id]: shift.minute + 1 + REPAIR } : shift.provider }
  return { shift: pass(note(next, `You rang the provider about the ${SITES[id].name.toLowerCase()}. “${said}”`), 1), said }
}

/** A short update to the people affected. It is judged against what was true when it was sent. */
export function tell(shift: Shift, teams: Team[], state: Update['state'], text: string): Shift {
  const down = new Set(CHECKS.filter((c) => shift.since[c.id] !== undefined).map((c) => c.team))
  const wrong = state === 'fixed' ? teams.filter((t) => down.has(t)) : []
  const felt = affected(shift)
  const update = { at: shift.minute, teams, state, note: text, wrong, about: teams.filter((t) => felt.includes(t)) }
  return note({ ...shift, updates: [...shift.updates, update] }, `You told ${teams.join(', ')}: ${state === 'fixed' ? 'fixed' : 'we are on it'}.`)
}

/** The teams that have had something stop working, so far. */
export const affected = (shift: Shift) => TEAMS.filter((t) => CHECKS.some((c) => c.team === t && (shift.since[c.id] !== undefined || shift.lost[c.id])))

/** The last update that told a team about trouble it had. */
export const lastHeard = (shift: Shift, team: Team) => shift.updates.findLast((u) => (u.about ?? u.teams).includes(team))

export const totalLost = (shift: Shift) => Object.values(shift.lost).reduce((a, b) => a + b, 0)

/** The same shift with nobody on the desk, for as long as this one lasted. */
export const untouched = (shift: Shift) => pass(start(shift.seed), shift.minute)
