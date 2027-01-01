/** The plan from zero for Linux, put against what is done. It has no dates: the step is the first with something left. */
import { dayItems, type PlanDay } from '../components/RhcsaTrack'
import { difficultyName, useApi, type Attempt, type Exercise } from './api'
import type { LessonSummary } from './lessons'

export function useLinuxPlan(on: boolean, exercises: Exercise[] | undefined, attempts: Attempt[] | undefined, lessons: LessonSummary[] | undefined) {
  const { data: steps } = useApi<PlanDay[]>(on ? '/api/plan' : null)
  if (!on || !steps || !exercises || !attempts || !lessons) return undefined
  const linkOf = (id: string) => {
    const open = attempts.find((a) => a.exerciseId === id && (a.status === 'active' || a.status === 'paused'))
    return open ? `/attempts/${open.id}` : `/problems?start=${id}`
  }
  const all = steps.map((step) => dayItems(step, lessons, exercises, linkOf, (e) => difficultyName(e.difficulty)))
  const at = all.findIndex((items) => items.some((i) => !i.done))
  // A finished plan leads nowhere, so Today goes back to its usual suggestions.
  if (at < 0) return undefined
  return { step: steps[at], number: at + 1, of: steps.length, items: all[at], next: all[at].find((i) => !i.done)! }
}
