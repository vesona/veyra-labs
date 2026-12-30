/** The one list of everything that can be practiced (Learning/PracticeIndex.cs), with the jobs kept in this browser named. */
import type { MouseEvent } from 'react'
import { useNavigate } from 'react-router'
import type { NeedsKind } from '../components/Needs'
import { request, useApi } from './api'
import { jobList } from './jobList'
import { usePrefs } from './prefs'

export type PracticeKind = 'fix' | 'build' | 'shift' | 'investigate' | 'drill' | 'read'
export type PracticeItem = {
  id: string; kind: PracticeKind; from: string; title: string; areas: string[]; difficulty: number
  state: 'new' | 'begun' | 'done'; to: string; os: string | null; needs: NeedsKind | null
  /** For a job, the place it is in. */
  where?: string
}
export type Practice = { topics: { id: string; name: string; names: string[] }[]; items: PracticeItem[] }

/** Names each job and adds what this browser knows of it. A job no page offers is left out. */
export function named(data: Practice): Practice {
  const jobs = new Map(jobList().map((j) => [j.id, j]))
  return {
    ...data,
    items: data.items.flatMap((item) => {
      if (item.from !== 'job') return [item]
      const job = jobs.get(item.id)
      if (!job) return []
      return [{ ...item, title: job.title, to: job.to, where: job.where, state: job.begun ? 'begun' as const : job.done ? 'done' as const : item.state }]
    }),
  }
}

/** The practice for a topic, or for one skill of it. */
export const practiceLink = (topic: string) => `/practice?topic=${encodeURIComponent(topic)}`

export function usePractice() {
  const { data, error } = useApi<Practice>('/api/practice')
  return { data: data && named(data), error }
}

/** Opens something the normal way, first switching the app to the system it belongs to. */
export function useOpenItem() {
  const { prefs, set } = usePrefs()
  const navigate = useNavigate()
  return async (item: { to: string; os: string | null }, event?: MouseEvent) => {
    const here = !item.os || item.os === prefs.system
    // A new tab was asked for, which the browser opens. An item of another system needs the switch first.
    if (here && event && (event.ctrlKey || event.metaKey || event.shiftKey)) return
    event?.preventDefault()
    if (here || !item.os) return navigate(item.to)
    set({ system: item.os })
    // Saved first, then loaded afresh, as the system switcher does, so every page asks for that system's content.
    await request('/api/preferences', 'PATCH', { system: item.os })
    window.location.assign(item.to)
  }
}
