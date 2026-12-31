import { useLocation, useNavigationType } from 'react-router'
import type Lenis from 'lenis'
import { useEffect, useLayoutEffect } from 'react'
import { usePrefs } from './prefs'

// How quickly the page catches up with the wheel: higher is snappier.
const lerp = { light: 0.18, medium: 0.11, heavy: 0.065 }
let smooth: Lenis | undefined

/** Jumps to the top at once, dropping any glide still under way. */
export function jumpToTop() {
  if (smooth) smooth.scrollTo(0, { immediate: true, force: true })
  else window.scrollTo(0, 0)
}

export function glideToTop() {
  if (smooth) smooth.scrollTo(0)
  else window.scrollTo(0, 0)
}

/**
 * Smooth wheel scrolling for the page itself. The library is only downloaded when it is switched on, and it only
 * runs frames while the page is moving. The terminal, logs and other inner lists keep their native scrolling.
 */
/** How far down each entry of the history was left. */
const places = new Map<string, number>()
const entry = () => (window.history.state?.key as string | undefined) ?? 'default'

/** Back and Forward return to where the page was left, once what was on it has loaded again. */
export function useKeptPlace() {
  const { key } = useLocation()
  const type = useNavigationType()
  useEffect(() => {
    window.history.scrollRestoration = 'manual'
    const note = () => places.set(entry(), window.scrollY)
    window.addEventListener('scroll', note, { passive: true })
    return () => window.removeEventListener('scroll', note)
  }, [])
  useLayoutEffect(() => {
    const wanted = type === 'POP' ? places.get(key) : undefined
    if (!wanted) return
    let frame = 0
    const until = performance.now() + 2000
    // Scrolling by hand takes over at once.
    const stop = () => { cancelAnimationFrame(frame); ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((e) => window.removeEventListener(e, stop)) }
    const go = () => {
      const reached = document.documentElement.scrollHeight - window.innerHeight >= wanted
      if (reached || performance.now() > until) {
        smooth?.resize()
        if (smooth) smooth.scrollTo(wanted, { immediate: true, force: true })
        else window.scrollTo(0, wanted)
        stop()
      } else frame = requestAnimationFrame(go)
    }
    ;['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach((e) => window.addEventListener(e, stop, { passive: true }))
    frame = requestAnimationFrame(go)
    return stop
  }, [key, type])
}

/** Goes to the section a link names after `#`, once the page has loaded what is in it. */
export function useLinkedSection() {
  const { hash, key } = useLocation()
  const type = useNavigationType()
  useEffect(() => {
    if (!hash || hash === '#main' || (type === 'POP' && places.get(key))) return
    let tries = 0
    const timer = window.setInterval(() => {
      const section = document.getElementById(hash.slice(1))
      // Sections above may still be loading, so it is brought into view again for a moment.
      // A folded one opens, or the link would lead to its name only.
      section?.querySelector<HTMLDetailsElement>(':scope > details')?.setAttribute('open', '')
      section?.scrollIntoView()
      if (++tries >= 8) window.clearInterval(timer)
    }, 120)
    return () => window.clearInterval(timer)
  }, [hash, key])
}

export function useSmoothScrolling() {
  const { prefs } = usePrefs()
  const on = prefs.scrolling === 'smooth' && !prefs.reduceMotion

  useEffect(() => {
    if (!on) return
    let dropped = false
    let instance: Lenis | undefined
    void import('lenis').then(({ default: Smooth }) => {
      if (dropped) return
      instance = smooth = new Smooth({
        lerp: lerp[prefs.scrollFeel] ?? lerp.medium,
        autoRaf: true,
        allowNestedScroll: true,
        stopInertiaOnNavigate: true,
        // An open dialog locks the page behind it, which has to stay still.
        virtualScroll: () => !document.body.hasAttribute('data-scroll-locked'),
      })
    })
    return () => {
      dropped = true
      instance?.destroy()
      smooth = undefined
    }
  }, [on, prefs.scrollFeel])
}
