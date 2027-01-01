/** Solved problems coming back, and how each solved problem stands. The server works both out from the attempts. */
import { useState } from 'react'
import type { Look } from '../components/TodayFrame'
import { useApi, type Exercise } from './api'

export type TaskMark = { id: string; mark: 'help' | 'alone' | 'later' }
export const MARKS = {
  help: 'Solved with help',
  alone: 'Solved alone',
  later: 'Solved alone again on a later day',
}
/** Shorter, for a row of a list, which has its title to fit too. */
export const ROW_MARKS = { ...MARKS, later: 'Solved alone twice' }
type Returns = { due: string[]; marks: TaskMark[] }

export function useMarks() {
  const { data } = useApi<Returns>('/api/returns')
  return new Map(data?.marks.map((m) => [m.id, m.mark]))
}

/** Where the browser keeps the day each problem was last put off. */
const SKIPPED = 'veyralabs.returns.skipped'
/** How long a problem that was put off stays away. */
const AWAY_DAYS = 30

const skipped = (): Record<string, string> => JSON.parse(localStorage.getItem(SKIPPED) ?? '{}')

/** The one solved problem to offer again, if any. After one is put off, nothing else takes its place that day. */
export function useReturn(exercises: Exercise[] | undefined): Look | undefined {
  const { data } = useApi<Returns>('/api/returns')
  const [put, setPut] = useState(skipped)
  const today = new Date().toDateString()
  if (!data || !exercises || Object.values(put).includes(today)) return undefined
  const away = (id: string) => put[id] !== undefined && Date.now() - Date.parse(put[id]) < AWAY_DAYS * 86_400_000
  const id = data.due.find((d) => !away(d))
  const exercise = exercises.find((e) => e.id === id)
  const mark = data.marks.find((m) => m.id === id)?.mark
  if (!exercise || !mark) return undefined
  return {
    id: exercise.id, title: exercise.title, to: `/problems?start=${exercise.id}`, why: `${MARKS[mark].toLowerCase()}, with new details this time`,
    skip: () => {
      const next = { ...put, [exercise.id]: today }
      localStorage.setItem(SKIPPED, JSON.stringify(next))
      setPut(next)
    },
  }
}
