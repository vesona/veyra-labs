import { useEffect, useRef } from 'react'
import { cn } from './ui'
import { clock, useSecondsLeft } from './ExamSheet'

/** The mixed test's clock, which hands the test in when the time is up. Without a limit it says so. */
export default function TestClock({ endsAt, help, timeUp, children }: { endsAt: string | null; help: boolean; timeUp: () => void; children: React.ReactNode }) {
  const left = useSecondsLeft(endsAt)
  const sent = useRef(false)
  useEffect(() => {
    if (left === null || left > 0 || sent.current) return
    sent.current = true
    timeUp()
  }, [left, timeUp])
  return (
    // The lab partner stays away while help is off.
    <div data-exam-running={help ? undefined : true} className="exam-clock sticky top-0 z-10 flex flex-wrap items-baseline justify-between gap-x-4 border-b border-ink bg-surface px-3 py-2">
      {left === null ? <p className="text-muted">No time limit</p>
        : <p className={cn('font-mono text-2xl tabular-nums', left <= 300 && 'text-warn')}><span className="sr-only">Time left </span>{clock(left)}</p>}
      <p className="text-sm">{children}</p>
    </div>
  )
}
