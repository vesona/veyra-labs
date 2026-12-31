import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import './topBar.css'

/** Pixels to scroll before the bar moves. Up takes more, so a wheel turned back and forth leaves it alone. */
const DOWN = 32, UP = 56
/** For so long after the page changed its height, scrolling is not the reader's: the page moved by itself. */
const SETTLE = 200
/** How close to the window's top edge the mouse brings the bar back, and how long it has to stay there. */
const EDGE = 4, DWELL = 140

/**
 * The bar at the top of every page. Scrolling down slides it out of the window. It comes back when the page is scrolled up
 * a little, when the mouse rests at the top edge and when the keyboard moves into it. The room it takes in the page never
 * changes, so nothing under it moves. `still` keeps it as an ordinary part of the page, for the 3D places.
 */
export default function TopBar({ still, children }: { still?: boolean; children: ReactNode }) {
  const [folded, setFolded] = useState(false)
  const lane = useRef<HTMLDivElement>(null)
  const inside = useRef<HTMLDivElement>(null)
  // Where the page last turned around, and until when the bar stays as it is.
  const turn = useRef(0)
  const rests = useRef(0)

  // On a small window the bar wraps, so whatever sticks below it asks how tall it is.
  useLayoutEffect(() => {
    const root = document.documentElement
    const measure = () => root.style.setProperty('--bar', `${still ? 0 : lane.current!.offsetHeight}px`)
    const watch = new ResizeObserver(measure)
    watch.observe(lane.current!)
    measure()
    return () => { watch.disconnect(); root.style.removeProperty('--bar') }
  }, [still])

  useLayoutEffect(() => { document.documentElement.toggleAttribute('data-bar-folded', folded) }, [folded])

  // In a wide window the tabs share the row. With larger text or more tabs than fit, they take a row of their own: no
  // tab is ever out of sight. A window's width in a media query does not follow the text size, so the parts are added up.
  useLayoutEffect(() => {
    const row = inside.current!
    const wide = (el: Element) => { const s = getComputedStyle(el); return el.getBoundingClientRect().width + parseFloat(s.marginLeft === 'auto' ? '0' : s.marginLeft) + parseFloat(s.marginRight) }
    const fit = () => {
      const parts = [...row.children] as HTMLElement[]
      const style = getComputedStyle(row)
      const need = parts.reduce((sum, part) => sum + (part.tagName === 'NAV' ? [...part.children].reduce((all, tab) => all + wide(tab), 0) : part.offsetWidth), 0)
        + parseFloat(style.columnGap) * (parts.length - 1)
      const room = row.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
      row.toggleAttribute('data-crowded', need > room + 0.5)
    }
    const watch = new ResizeObserver(fit)
    watch.observe(row)
    for (const part of row.querySelectorAll(':scope > *, :scope > nav > *')) watch.observe(part)
    fit()
    return () => watch.disconnect()
  })

  useLayoutEffect(() => {
    if (still) { setFolded(false); return }
    let tall = 0
    const inUse = () => !!inside.current!.querySelector(':focus-visible, [aria-expanded="true"], [data-open]')
    // Brought back by the mouse, it leaves with the mouse.
    let peeking = false, dwell = 0
    const isFolded = () => document.documentElement.hasAttribute('data-bar-folded')
    const scrolled = () => {
      const y = window.scrollY
      const folded = isFolded()
      // A page that changed its own height, as when the practice terminal opens, moved by itself: nobody turned around.
      const height = document.documentElement.scrollHeight
      if (height !== tall) rests.current = Math.max(rests.current, performance.now() + SETTLE)
      tall = height
      if (performance.now() < rests.current) turn.current = y
      turn.current = folded ? Math.max(turn.current, y) : Math.min(turn.current, y)
      if (folded) {
        // The bar's own place in the page is coming into view, or the page is on its way up.
        if (y > lane.current!.offsetHeight && turn.current - y < UP) return
      } else if (y < lane.current!.offsetHeight * 2 || y - turn.current < DOWN || inUse()) return
      turn.current = y
      peeking = false
      setFolded(!folded)
    }
    const stay = () => { window.clearTimeout(dwell); dwell = 0 }
    const pointed = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      if (!isFolded()) {
        if (peeking && e.clientY > lane.current!.offsetHeight + EDGE && window.scrollY > lane.current!.offsetHeight && !inUse()) { peeking = false; setFolded(true) }
        return
      }
      // A panel at the top edge keeps its own corner: reaching for its Close must not bring the bar over it.
      const wanted = e.clientY <= EDGE && !e.buttons && !(e.target as Element).closest?.('.partner, [role="dialog"], .dialog-overlay')
      if (!wanted) stay()
      else dwell ||= window.setTimeout(() => { dwell = 0; peeking = true; turn.current = window.scrollY; setFolded(false) }, DWELL)
    }
    window.addEventListener('scroll', scrolled, { passive: true })
    window.addEventListener('pointermove', pointed, { passive: true })
    document.documentElement.addEventListener('pointerleave', stay)
    return () => {
      stay()
      window.removeEventListener('scroll', scrolled)
      window.removeEventListener('pointermove', pointed)
      document.documentElement.removeEventListener('pointerleave', stay)
    }
  }, [still])

  return (
    <div ref={lane} id="masthead" className="bar-lane" data-still={still || undefined} data-folded={folded || undefined}>
      <header className="masthead bar border-b border-line bg-surface">
        <div ref={inside} onFocus={() => { turn.current = window.scrollY; setFolded(false) }}
          className="flex min-h-(--masthead) flex-wrap items-stretch gap-x-2.5 px-5 sm:gap-x-3 sm:px-8 lg:flex-nowrap min-[75rem]:gap-x-5 min-[87.5rem]:gap-x-6">
          {children}
        </div>
      </header>
    </div>
  )
}
