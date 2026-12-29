/** How a shift went, judged from the state of the sites and what was sent, never from what was typed or clicked. */
import { unsaved, vlanOf } from '../site/model'
import { visitorsApart } from '../site/warehouse'
import { siteIds, SITES, type Company, type SiteId } from './company'
import { CHECKS, state } from './checks'
import { faultById } from './faults'
import { affected, lastHeard, totalLost, untouched, type Shift } from './shift'

export type Result = { name: string; ok: boolean; detail: string; points: number; of: number }

/** What must still be true however the faults were fixed. */
export function safety(company: Company): string[] {
  const wrong: string[] = []
  for (const id of siteIds) {
    const site = company.sites[id]
    // Switching the guest Wi-Fi off keeps visitors apart too.
    if (vlanOf(site, 'guest') !== undefined && !visitorsApart.check(site).ok) wrong.push(`${SITES[id].name}: visitors’ Wi-Fi is no longer kept apart.`)
    if (unsaved(site)) wrong.push(`${SITES[id].name}: the switch would lose its changes in a restart.`)
    const { use, main } = company.wan[id]
    if (use === 'backup' && main.up && !main.loss) wrong.push(`${SITES[id].name}: left on the backup line although the main line is fine again.`)
  }
  return wrong
}

const part = (share: number, of: number) => Math.round(Math.max(0, Math.min(1, share)) * of)

export function grade(shift: Shift): { results: Result[]; score: number; lost: number; alone: number; causes: string[] } {
  const touched = CHECKS.filter((c) => shift.since[c.id] !== undefined || shift.lost[c.id])
  const faults = shift.happened.map(faultById)
  // What waits for the provider is handled once they have been told about it.
  const theirs = faults.filter((f) => { const main = shift.company.wan[f.site].main; return f.owner === 'provider' && (!main.up || main.loss > 0) })
  const mended = (id: SiteId): Company => ({ ...shift.company, wan: { ...shift.company.wan, [id]: { ...shift.company.wan[id], use: 'main', main: { up: true, loss: 0 } } } })
  const waiting = (check: (typeof CHECKS)[number]) => theirs.some((f) => shift.reported.includes(f.site) && !state(check, mended(f.site)))
  const still = touched.filter((c) => shift.since[c.id] !== undefined && !waiting(c))
  const lost = totalLost(shift), alone = totalLost(untouched(shift))
  const teams = affected(shift)
  const told = teams.filter((t) => lastHeard(shift, t))
  const wrong = shift.updates.flatMap((u) => u.wrong)
  const unsafe = safety(shift.company)
  const unreported = faults.filter((f) => f.owner === 'provider' && !shift.reported.includes(f.site))

  const results: Result[] = [
    { name: 'Back working', of: 40, points: part(1 - still.length / Math.max(1, touched.length), 40), ok: !still.length,
      detail: still.length ? `Still down or slow, and yours to fix: ${still.map((c) => c.title.toLowerCase()).join(', ')}.` : 'Everything you could fix is working.' },
    // Full marks for losing under a third of what an empty desk would have lost.
    { name: 'Time without it', of: 20, points: part((1 - lost / Math.max(1, alone)) / 0.67, 20), ok: lost <= alone / 2,
      detail: `Minutes down or slow, counted for each person: ${lost}. With nobody on the desk: ${alone}.` },
    { name: 'People told', of: 20, points: teams.length || wrong.length ? part((told.length - wrong.length) / Math.max(1, teams.length), 20) : 20, ok: told.length === teams.length && !wrong.length,
      detail: wrong.length ? `${[...new Set(wrong)].join(', ')}: told it was fixed while something was still wrong.`
        : told.length < teams.length ? `Not told about their trouble: ${teams.filter((t) => !told.includes(t)).join(', ')}. Send an update once a team has noticed something.` : teams.length ? 'Everyone affected heard from you.' : 'Nobody was without anything long enough to need telling.' },
    { name: 'Left safe', of: 10, points: unsafe.length ? 0 : 10, ok: !unsafe.length, detail: unsafe.join(' ') || 'The networks are kept separate, the switches are saved and no site was left on its backup line without need.' },
    { name: 'Handed to the right owner', of: 10, points: unreported.length ? 0 : 10, ok: !unreported.length,
      detail: unreported.length ? 'The provider was never told about their fault.' : 'The provider was told about their own fault.' },
  ]
  return { results, score: results.reduce((a, r) => a + r.points, 0), lost, alone, causes: faults.map((f) => `${f.cause} How it showed: ${f.shows}`) }
}
