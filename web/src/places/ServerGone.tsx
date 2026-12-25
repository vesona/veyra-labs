import { useEffect, useState } from 'react'
import { pause } from './feel'

/**
 * A room left open after the app has been closed would go on drawing for nobody. While a room is on screen the app is
 * asked now and then whether it is still there; when it is not, the room stands still until it answers again.
 */
export function ServerGone() {
  const [gone, setGone] = useState(false)
  useEffect(() => {
    let stopped = false, timer = 0, missed = 0
    const ask = async () => {
      // A hidden tab draws nothing, and a page without a room has nothing to stop.
      if (!document.hidden && (pause.lost || document.querySelector('.room-host canvas'))) {
        // Any answer at all means somebody is there.
        const answered = await fetch('/api/running', { cache: 'no-store', signal: AbortSignal.timeout(4000) }).then(() => true, () => false)
        if (stopped) return
        missed = answered ? 0 : missed + 1
        // One miss can be a busy moment.
        pause.lost = missed > 1
        if (pause.lost) document.exitPointerLock?.()
        setGone(pause.lost)
      }
      timer = window.setTimeout(ask, missed ? 2000 : 5000)
    }
    void ask()
    return () => {
      stopped = true
      clearTimeout(timer)
      pause.lost = false
    }
  }, [])
  if (!gone) return null
  return (
    <div role="alert" className="fixed inset-0 z-50 flex items-center justify-center bg-[#070b12]/60 p-4">
      <p className="max-w-sm border border-line bg-surface px-4 py-3 text-center">
        Veyra Labs is not running, so the room is paused. It carries on when the app is back.
      </p>
    </div>
  )
}
