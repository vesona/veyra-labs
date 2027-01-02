/** What a security job is made of. The jobs themselves are in jobs.ts. */
import type { Listed } from './catalog'
import type { World } from './world'

export type Task = { name: string; ok: (w: World) => boolean; why: string | ((w: World) => string); safety?: boolean }
/** One line of what happens outside: who does what, and how it goes. */
export type Sight = { who: string; shows: string; good?: boolean }
export type Choice = { id: string; text: string; options: [string, string][] }
export type Finding = {
  id: string
  host: string
  /** What the scanner calls it, and what it saw. */
  name: string
  saw: string
  /** The CVSS base score. A finding without a CVE has none. */
  score?: number
  /** The day it was put on CISA's list of weaknesses that attackers use. */
  used?: string
  there: (w: World) => boolean
  /** The group it belongs in, and why. */
  group: 'now' | 'later' | 'none'
  because: string
}
export type Job = Listed & {
  /** The request, as it reached you. Each line is a paragraph. */
  ticket: string[]
  hints: string[]
  /** A lesson that teaches what the job needs. */
  lesson: string
  opening: string[]
  /** `round` counts how often it was started. */
  start: (round: number) => World
  sights: (w: World) => Sight[]
  /** The job's own step, such as scanning again. `until` says how often it can be taken. */
  step: { label: string; does: (w: World) => void; until?: number }
  findings?: Finding[]
  choices?: Choice[]
  /** Set for a job whose DMARC reports are shown. */
  reports?: boolean
  /** Set for a job where an alert rule is written against the server's records. */
  alertRule?: boolean
  tasks: Task[]
  /** Read after it is done: the ways that work, and what each is good for. */
  after: string[]
}

export const task = (name: string, ok: Task['ok'], why: Task['why'], safety?: boolean): Task => ({ name, ok, why, safety })
/** Done, or working but not safe yet, or not done. */
export function verdict(job: Job, w: World): 'fixed' | 'unsafe' | 'broken' {
  const left = job.tasks.filter((t) => !t.ok(w))
  return !left.length ? 'fixed' : left.every((t) => t.safety) ? 'unsafe' : 'broken'
}
