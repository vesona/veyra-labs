import { useEffect, useState } from 'react'
import { post, sendOnClose, type Attempt } from './api'

/** A shorter time away is not worth telling about. */
const WORTH_TELLING = 10
const TOLD_FOR_MS = 5000

export type Away = { seconds: number; justBack: boolean }

/**
 * Stops the clock of an open attempt while its page is out of sight: minimised, covered, in a background tab or closed.
 * A window that is only out of focus still counts, as it may be beside the manual being read for it. The app keeps the
 * total, and leaves mock exams and real VMs running. Call it from the page, so that it works with the timer turned off.
 */
export function useAway(attempt: Attempt | undefined): Away {
  const id = attempt?.status === 'active' && !attempt.exam && !attempt.labId && !attempt.untimed ? attempt.id : undefined
  const before = attempt?.awaySeconds ?? 0
  const [told, setTold] = useState({ id: '', seconds: 0 })
  const [justBack, setJustBack] = useState(false)
  const seconds = told.id === attempt?.id ? Math.max(told.seconds, before) : before

  useEffect(() => {
    if (!id) return
    const url = `/api/attempts/${id}/away`
    const look = () => {
      // The page may be closing, so this is sent in a way that still arrives.
      if (document.hidden) sendOnClose(url, 'POST', { away: true })
      // Unanswered, the clock only runs on, which is what it did before.
      else post<{ seconds: number }>(url, { away: false }).then(({ seconds }) => setTold((last) => {
        if (seconds - (last.id === id ? last.seconds : before) >= WORTH_TELLING) setJustBack(true)
        return { id, seconds }
      }), () => {})
    }
    look()
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
    // Only a different attempt starts this again; the total from before is read once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useEffect(() => {
    if (!justBack) return
    const timer = setTimeout(() => setJustBack(false), TOLD_FOR_MS)
    return () => clearTimeout(timer)
  }, [justBack])

  return { seconds, justBack }
}
