/** The one list of everything that can be practiced (Learning/PracticeIndex.cs), with the jobs kept in this browser named. */
import type { MouseEvent } from 'react'
import { useNavigate } from 'react-router'
import type { NeedsKind } from '../components/Needs'
import { useApi } from './api'
import { jobList } from './jobList'
import { usePrefs } from './prefs'
import { useSystemChange } from './side'

export type PracticeKind = 'fix' | 'build' | 'shift' | 'investigate' | 'drill' | 'read'
export type PracticeItem = {
  id: string; kind: PracticeKind; from: string; title: string; areas: string[]; difficulty: number
  state: 'new' | 'begun' | 'done'; to: string; os: string | null; needs: NeedsKind | null
  /** What it asks for. */ about?: string | null
  /** For a job, the place it is in. */
  where?: string
}
export type Practice = { topics: { id: string; name: string; names: string[] }[]; items: PracticeItem[] }

/** The kinds of work in the order they are shown: work first, reading last. */
export const KINDS: { id: PracticeKind; name: string; note: string }[] = [
  { id: 'build', name: 'Build and set up', note: 'Make something work, or configure it to do what was asked.' },
  { id: 'fix', name: 'Fix what is broken', note: 'A report of trouble. Find the cause and repair it.' },
  { id: 'shift', name: 'Shifts and places', note: 'A job from start to end, in a room or at a desk.' },
  { id: 'investigate', name: 'Investigate', note: 'Work out from the records what happened.' },
  { id: 'drill', name: 'Quick drills', note: 'Short questions with new numbers every time.' },
  { id: 'read', name: 'Read about it', note: 'Lessons, for when something above is new to you.' },
]

/** Names each job and adds what this browser knows of it. A job no page offers is left out. */
export function named(data: Practice): Practice {
  const jobs = new Map(jobList().map((j) => [j.id, j]))
  return {
    ...data,
    items: data.items.flatMap((item) => {
      if (item.from !== 'job') return [item]
      const job = jobs.get(item.id)
      if (!job) return []
      return [{ ...item, title: job.title, to: job.to, where: job.where, os: job.os, state: job.begun ? 'begun' as const : job.done ? 'done' as const : item.state }]
    }),
  }
}

/** The practice for a topic, or for one skill of it. */
export const practiceLink = (topic: string) => `/practice?topic=${encodeURIComponent(topic)}`

/** Everything to practice, or only that of one system. `operations` is what belongs to none. */
export function usePractice(system?: string) {
  const { data, error } = useApi<Practice>(system ? `/api/practice?system=${system}` : '/api/practice')
  return { data: data && named(data), error }
}

/** Opens something the normal way, first switching the app to the system it belongs to. */
export function useOpenItem() {
  const { system } = usePrefs().prefs
  const navigate = useNavigate()
  const change = useSystemChange()
  return async (item: { to: string; os: string | null }, event?: MouseEvent) => {
    const here = !item.os || item.os === system
    // A new tab was asked for, which the browser opens. An item of another system needs the switch first.
    if (here && event && (event.ctrlKey || event.metaKey || event.shiftKey)) return
    event?.preventDefault()
    if (here || !item.os) return navigate(item.to)
    await change(item.os, item.to)
  }
}
