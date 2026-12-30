/**
 * Where the phone stands along the bottom of the screen: 0 is the far left, 100 the far right, where it starts. It is a
 * saved setting, so it comes back there in every place and after a restart. While it is dragged only its style changes,
 * so the room behind it is not redrawn for it.
 */
import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import { usePrefs } from '../lib/prefs'

/** The closest the phone comes to the left edge, in pixels. */
const EDGE = 16
/** One press of an arrow key, in percent of the way. */
const STEP = 10

export function usePhonePlace() {
  const { prefs, set } = usePrefs()
  const at = prefs.phoneAt ?? 100
  const phone = useRef<HTMLElement>(null)
  const drag = useRef<{ from: number; shift: number; now: number }>(null)

  /** How far left of its corner it can go. Read from the page each time, so a smaller window keeps it in sight. */
  const room = () => Math.max(0, (phone.current?.offsetLeft ?? 0) - EDGE)
  const draw = (shift: number) => { if (phone.current) phone.current.style.translate = `${shift}px 0` }
  const rest = () => draw(-(1 - at / 100) * room())
  useLayoutEffect(rest)
  useEffect(() => {
    const around = phone.current?.parentElement
    if (!around) return
    const watch = new ResizeObserver(() => rest())
    watch.observe(around)
    return () => watch.disconnect()
  }, [at]) // eslint-disable-line react-hooks/exhaustive-deps

  const keep = (next: number) => set({ phoneAt: Math.round(Math.min(100, Math.max(0, next))) })
  const drop = () => {
    const held = drag.current
    drag.current = null
    phone.current?.classList.remove('phone-dragging')
    if (held && held.now !== held.shift && room()) keep(100 + (held.now / room()) * 100)
  }
  const move = (by: number) => keep(at + by * STEP)

  return {
    phone, at, move,
    grip: {
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.button) return
        const shift = -(1 - at / 100) * room()
        drag.current = { from: e.clientX, shift, now: shift }
        phone.current?.classList.add('phone-dragging')
        // A controller's press is made up by the app and cannot be captured.
        try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* it still gets the moves */ }
      },
      onPointerMove: (e: PointerEvent) => {
        const held = drag.current
        if (!held) return
        held.now = Math.min(0, Math.max(-room(), held.shift + e.clientX - held.from))
        draw(held.now)
      },
      onPointerUp: drop,
      onPointerCancel: drop,
      onDoubleClick: () => keep(100),
      onKeyDown: (e: KeyboardEvent) => {
        const next = { ArrowLeft: at - STEP, ArrowRight: at + STEP, Home: 0, End: 100 }[e.key]
        if (next === undefined) return
        e.preventDefault()
        e.stopPropagation()
        keep(next)
      },
    },
  }
}
