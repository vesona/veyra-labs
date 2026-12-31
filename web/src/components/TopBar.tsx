import { ChevronDown, Cpu } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { modelLabel, useModels } from '../lib/models'
import { usePrefs } from '../lib/prefs'
import { useSide } from '../lib/side'
import { systems } from '../lib/systems'
import { cn } from './ui'
import './topBar.css'

/** Pixels to scroll before the bar moves. Up takes more, so a wheel that is turned back and forth leaves it alone. */
const DOWN = 32, UP = 56
/** For so long after a press, or after the page changed its height, scrolling is not the reader's: it may still be gliding. */
const REST = 600, SETTLE = 200

/**
 * The bar at the top of every page. Scrolling down folds it into a tab at the right of the window's top edge, and
 * pressing the tab, scrolling up a little or moving the keyboard into it brings it back. The room it takes in the page
 * never changes, so nothing under it moves. `still` keeps it as an ordinary part of the page, for the 3D places.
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

  useLayoutEffect(() => {
    if (still) { setFolded(false); return }
    let tall = 0
    const inUse = () => !!inside.current!.querySelector(':focus-visible, [aria-expanded="true"], [data-open]')
    const scrolled = () => {
      const y = window.scrollY
      const isFolded = document.documentElement.hasAttribute('data-bar-folded')
      // A page that changed its own height, as when the practice terminal opens, moved by itself: nobody turned around.
      const height = document.documentElement.scrollHeight
      if (height !== tall) rests.current = Math.max(rests.current, performance.now() + SETTLE)
      tall = height
      if (performance.now() < rests.current) turn.current = y
      turn.current = isFolded ? Math.max(turn.current, y) : Math.min(turn.current, y)
      if (isFolded) {
        // The bar's own place in the page is coming into view, or the page is on its way up.
        if (y > lane.current!.offsetHeight && turn.current - y < UP) return
      } else if (y < lane.current!.offsetHeight * 2 || y - turn.current < DOWN || inUse()) return
      turn.current = y
      setFolded(!isFolded)
    }
    window.addEventListener('scroll', scrolled, { passive: true })
    return () => window.removeEventListener('scroll', scrolled)
  }, [still])

  const unfold = () => {
    turn.current = window.scrollY
    rests.current = performance.now() + REST
    setFolded(false)
  }

  return (
    <div ref={lane} id="masthead" className="bar-lane" data-still={still || undefined} data-folded={folded || undefined}>
      <header className="masthead bar border-b border-line bg-surface">
        <div ref={inside} tabIndex={-1} onFocus={() => { if (folded) unfold() }}
          className="bar-inside flex min-h-(--masthead) flex-wrap items-stretch gap-x-2.5 px-5 outline-none sm:gap-x-3 sm:px-8 lg:flex-nowrap min-[75rem]:gap-x-5 min-[87.5rem]:gap-x-6">
          {children}
        </div>
        {!still && <FoldedTab folded={folded} open={() => { unfold(); inside.current!.focus({ preventScroll: true }) }} />}
      </header>
    </div>
  )
}

/** What is left of the bar: where one is and whether the AI can answer. */
function FoldedTab({ folded, open }: { folded: boolean; open: () => void }) {
  const { prefs } = usePrefs()
  const side = useSide()
  const models = useModels()
  const system = systems.find((s) => s.id === prefs.system) ?? systems[0]
  return (
    <button type="button" className="bar-tab" aria-expanded={!folded} aria-controls="masthead" title="Show the top bar" onClick={open}>
      <span className="sr-only">Show the top bar. </span>
      <i aria-hidden />
      <span className="shrink-0">{side === 'operations' ? 'Operations' : <><span className="max-[100rem]:hidden">{system.name}</span><span className="min-[100rem]:hidden">{system.short}</span></>}</span>
      {models && (
        <span className="bar-model">
          <Cpu size={16} aria-hidden className={cn('shrink-0', models.current && !models.loading && 'text-good')} />
          <span className="sr-only">AI model: </span>
          <span className="truncate max-sm:sr-only">{modelLabel(models)}</span>
        </span>
      )}
      <ChevronDown size={16} aria-hidden className="ml-auto shrink-0" />
    </button>
  )
}
