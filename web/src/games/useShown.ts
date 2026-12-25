/**
 * Whether something is really on screen. A game uses this to stop its clock and its movement while its window is
 * minimized or hidden, or the whole tab is. It only listens, so a hidden game does nothing at all.
 */
import { useEffect, useRef, useState, type RefObject } from 'react'

export function useShown(ref: RefObject<HTMLElement | null>, onHide?: () => void) {
  const [shown, setShown] = useState(true)
  const hide = useRef(onHide)
  useEffect(() => { hide.current = onHide })
  useEffect(() => {
    const element = ref.current!
    const look = () => {
      const now = !document.hidden && !element.closest('[inert], [hidden]') && element.checkVisibility({ visibilityProperty: true })
      setShown(now)
      if (!now) hide.current?.()
    }
    // A window is hidden by something around the game, so every element above it is watched.
    const changes = new MutationObserver(look)
    for (let above: HTMLElement | null = element; above; above = above.parentElement) {
      changes.observe(above, { attributes: true, attributeFilter: ['inert', 'hidden', 'class', 'style'] })
    }
    const size = new ResizeObserver(look)
    size.observe(element)
    document.addEventListener('visibilitychange', look)
    look()
    return () => { changes.disconnect(); size.disconnect(); document.removeEventListener('visibilitychange', look) }
  }, [ref])
  return shown
}

/** Whether the desktop window around something is the one in front. Outside a window it always is. */
export function useFront(ref: RefObject<HTMLElement | null>) {
  const [front, setFront] = useState(true)
  useEffect(() => {
    const around = ref.current!.closest('.os-window')
    if (!around) return
    const look = () => setFront(around.classList.contains('os-front'))
    const changes = new MutationObserver(look)
    changes.observe(around, { attributes: true, attributeFilter: ['class'] })
    look()
    return () => changes.disconnect()
  }, [ref])
  return front
}

/** When the window around something is given the keyboard, as from the taskbar, it is passed on to that thing. */
export function useWindowKeys(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = ref.current!, around = element.closest<HTMLElement>('.os-window')
    if (!around) return
    const take = () => element.focus({ preventScroll: true })
    // The window may have been given it before the game had loaded.
    if (document.activeElement === around) take()
    around.addEventListener('focus', take)
    return () => around.removeEventListener('focus', take)
  }, [ref])
}
