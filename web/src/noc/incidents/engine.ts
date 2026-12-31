/**
 * One incident: a single problem at Kestrel Freight that is handled by decisions. An incident is plain data and small
 * functions over its own facts. Reading and doing both take time, and people who cannot work are counted each minute.
 * The score is read from the facts at the end, never from the order in which things were chosen.
 */

export type Tone = 'good' | 'warn' | 'bad'
export type Row = { name: string; tone: Tone; note: string }
export type Choice = { id: string; text: string }
export type Said<F> = { facts?: Partial<F>; said?: string }

export type Act<F> = {
  id: string
  group: 'Look' | 'Change' | 'People'
  label: string
  minutes: number
  /** People stopped by doing it, for each minute it takes, besides those already hurting. */
  stops?: (facts: F, now: number) => number
  show?: (facts: F) => boolean
  /** Something to pick before doing it: one of these, or any of them when `many` is set. */
  choices?: Choice[]
  many?: boolean
  /** Runs when the minutes are up. */
  run: (facts: F, now: number, picked: string[]) => Said<F>
}

export type Grade = { name: string; ok: boolean; points: number; of: number; detail: string }

export type Incident<F = Record<string, unknown>> = {
  id: string
  title: string
  /** One line for the list. */
  about: string
  brief: string
  /** The clock at the start, in minutes after midnight, and how long there is. */
  opens: number
  length: number
  start: F
  /** Things that happen by themselves, when their minute comes. The minute may depend on what has been done. */
  events: { at: number | ((facts: F) => number | undefined); run: (facts: F, now: number) => Said<F> }[]
  board: (facts: F, now: number) => Row[]
  /** How many people cannot do their work during this minute. */
  hurting: (facts: F, now: number) => number
  acts: Act<F>[]
  grade: (facts: F, run: { minute: number; lost: number }) => Grade[]
  /** What this one teaches, told after it ends. */
  lessons: string[]
}

export type Run<F = Record<string, unknown>> = {
  version: 1
  incident: string
  minute: number
  facts: F
  lost: number
  /** How many things have been done. Waiting is not one. */
  acted: number
  log: { at: number; text: string }[]
  ended: boolean
  /** Whether the server has been told the score. */
  counted?: boolean
}

export const clock = <F,>(incident: Incident<F>, minute: number) => {
  const at = incident.opens + minute
  return `${String(Math.floor(at / 60) % 24).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`
}

export const start = <F,>(incident: Incident<F>): Run<F> =>
  ({ version: 1, incident: incident.id, minute: 0, facts: structuredClone(incident.start), lost: 0, acted: 0, log: [{ at: 0, text: incident.brief }], ended: false })

function apply<F>(run: Run<F>, { facts, said }: Said<F>): Run<F> {
  return { ...run, facts: facts ? { ...run.facts, ...facts } : run.facts, log: said ? [...run.log, { at: run.minute, text: said }] : run.log }
}

const due = <F,>(event: Incident<F>['events'][number], facts: F) => typeof event.at === 'function' ? event.at(facts) : event.at

function pass<F>(incident: Incident<F>, run: Run<F>, minutes: number, stops?: Act<F>['stops']): Run<F> {
  let next = run
  for (let i = 0; i < minutes && next.minute < incident.length; i++) {
    next = { ...next, lost: next.lost + incident.hurting(next.facts, next.minute) + (stops?.(next.facts, next.minute) ?? 0), minute: next.minute + 1 }
    for (const event of incident.events.filter((e) => due(e, next.facts) === next.minute)) next = apply(next, event.run(next.facts, next.minute))
  }
  return next
}

export function act<F>(incident: Incident<F>, run: Run<F>, id: string, picked: string[] = []): Run<F> {
  const chosen = incident.acts.find((a) => a.id === id)
  if (run.ended || run.minute >= incident.length || !chosen || (chosen.show && !chosen.show(run.facts))) return run
  const later = pass(incident, run, chosen.minutes, chosen.stops)
  return apply({ ...later, acted: later.acted + 1 }, chosen.run(later.facts, later.minute, picked))
}

/** Waits until the next thing happens by itself, or five minutes. */
export function wait<F>(incident: Incident<F>, run: Run<F>): Run<F> {
  if (run.ended) return run
  const next = Math.min(run.minute + 5, ...incident.events.map((e) => due(e, run.facts) ?? 0).filter((at) => at > run.minute))
  return pass(incident, run, next - run.minute)
}

/** Finishing runs the clock out first, so that stopping early does not hide what happens next. */
export const end = <F,>(incident: Incident<F>, run: Run<F>): Run<F> => ({ ...pass(incident, run, incident.length - run.minute), ended: true })

export function report<F>(incident: Incident<F>, run: Run<F>) {
  // One that was only watched is not scored, as with a change night left alone.
  const results = incident.grade(run.facts, run).map((r) => run.acted ? r : { ...r, ok: false, points: 0, detail: 'Not scored, because you took no action.' })
  return { results, score: results.reduce((sum, r) => sum + r.points, 0) }
}

/** One line of the review: full marks, or none and why. */
export const row = (name: string, of: number, points: number, yes: string, no: string): Grade =>
  ({ name, of, points, ok: points === of, detail: points === of ? yes : no })
