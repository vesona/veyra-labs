/** A clinic job put into words from what happened in it, for its ending and report. No AI is needed. */
import type { Fact, Result } from '../places/Ending'
import type { Site } from '../site/model'
import { jobs, type JobId } from './clinicSite'
import type { Step } from './powershell'

/** What is noted while a job runs. `held` is the checks that passed at the last look. */
export type Log = { since: number; facts: Fact[]; held: string[]; ended?: boolean; steps?: (Step & { typed: boolean })[] }

/** Every change made, the way it was made first and the other way after it. */
export const bothWays = (log: Log) => (log.steps ?? []).map((s) => s.typed ? `${s.command}   (by hand: ${s.click})` : `${s.click}   (typed: ${s.command})`)

/** Other good ways through each job, for its report. */
export const otherWays: Record<JobId, string[]> = {
  share: ['Take Project Team off the share and add it again with Change.', 'Full control for Project Team also saves, but lets the team change permissions, which they do not need.'],
  account: ['The three repairs work in any order, in the windows or in PowerShell.'],
  network: ['The server can get its address by DHCP, where the router keeps .10 for it, or have 192.168.10.10 set by hand.', 'The blocking rule can be turned off or deleted. A rule that allows does not help while one that blocks is on.'],
  backup: ['One task for each folder, or one task with both copies in it.', 'robocopy copies only what changed. Copy-Item with -Recurse and -Force copies everything again.', 'A copy in the same server helps when a file is lost, not when the server is stolen or burns. Keep another one somewhere else.'],
  starter: ['Any strong temporary password works, typed or picked.', 'The account can be made before or after the laptop is set up.'],
}

/** Notes what was just done, every time it was done, so that the timeline shows it before what it caused. */
export const did = (log: Log, steps: (Step & { typed: boolean })[]): Log => ({
  ...log, steps: [...(log.steps ?? []), ...steps],
  facts: [...log.facts, ...steps.map((s) => ({ at: Math.round((Date.now() - log.since) / 1000), text: s.typed ? s.command : s.click, tone: 'you' as const }))],
})

export const newLog = (job: JobId | undefined, site: Site | undefined): Log =>
  ({ since: Date.now(), facts: [], held: job && site ? jobs[job].tasks.filter((t) => t.check(site).ok).map((t) => t.name) : [] })

/**
 * Whether a case's log is saved yet. An untouched one is not, so an import can bring a saved one in with its job.
 * What arrives by itself, such as a message, does not count as touching it.
 */
export const worthSaving = (log: Log, stateSaved: boolean, lookedAt: number, replied: boolean) =>
  stateSaved || lookedAt > 0 || replied || !!log.steps?.length || !!log.ended

export function note(log: Log, text: string, tone: Fact['tone'] = 'sign'): Log {
  if (log.facts.some((f) => f.text === text && f.tone === tone)) return log
  return { ...log, facts: [...log.facts, { at: Math.round((Date.now() - log.since) / 1000), text, tone }] }
}

/** Notes which checks a change made true, and which it broke. */
export function changed(log: Log, job: JobId, site: Site): Log {
  const held = jobs[job].tasks.filter((t) => t.check(site).ok).map((t) => t.name)
  let next = log
  for (const name of held) if (!log.held.includes(name)) next = note(next, `Now passes: ${name}`, 'good')
  for (const task of jobs[job].tasks) if (log.held.includes(task.name) && !held.includes(task.name)) next = note(next, `No longer passes: ${task.name}`, 'harm')
  return held.join() === log.held.join() ? log : { ...next, held }
}

export const results = (job: JobId | undefined, site: Site | undefined, theory: string[]): Result[] => job && site
  ? jobs[job].tasks.map((t) => ({ name: t.name, ...t.check(site) }))
  : theory.map((name) => ({ ok: true, name, detail: '' }))

export function summary(log: Log, clues: number, of: number): string[] {
  const broke = log.facts.find((f) => f.tone === 'harm')
  const took = Math.max(1, Math.round((log.facts[log.facts.length - 1]?.at ?? 0) / 60))
  return [
    clues ? `You read ${clues} of the ${of} clues.` : 'You went straight to the computers without reading anything in the room.',
    `You worked on it for about ${took} minute${took > 1 ? 's' : ''}.`,
    broke ? `Along the way, your changes broke something that had been right: “${broke.text.replace(/^No longer [^:]+: /, '')}”.` : 'Your changes broke nothing that already worked.',
    broke ? 'Next time, change one thing at a time, and check it before you change the next.' : clues < 2 ? 'Next time, read the notes and ask people first. They often know what changed.' : '',
  ].filter(Boolean)
}
