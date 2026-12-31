/**
 * Full screen in a walked place: the app's bar goes, and the browser is asked for the whole screen too. A page cannot
 * tell whether the browser is already full screen by F11, so the bar is hidden here either way.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { feel } from './feel'

let on = false, ours = false
const heard = new Set<() => void>()

/** The browser gives the whole screen only after a key or button press, so Resume asks again after an Esc took it. */
export function fillScreen() {
  if (on && !document.fullscreenElement) void document.documentElement.requestFullscreen?.().then(() => { ours = true }).catch(() => {})
}

export function setFull(next: boolean) {
  if (next === on) return
  on = next
  document.documentElement.toggleAttribute('data-room-full', on)
  if (on) fillScreen()
  else {
    if (ours && document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    ours = false
  }
  heard.forEach((hear) => hear())
  // The room's height is measured from under the bar (lib/useFill.ts).
  window.dispatchEvent(new Event('resize'))
}
export const toggleFull = () => setFull(!on)

const listen = (hear: () => void) => {
  heard.add(hear)
  return () => void heard.delete(hear)
}
export const useFull = () => useSyncExternalStore(listen, () => on)

/** Its key, only while in a place, and never while something is typed. Leaving the places brings the bar back. */
export function useFullScreenKey(walked: boolean) {
  useEffect(() => {
    if (!walked) return setFull(false)
    const press = (e: KeyboardEvent) => {
      if (e.repeat || feel.binding || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.key.toLowerCase() !== feel.keyFull) return
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable=true], .xterm')) return
      e.preventDefault()
      toggleFull()
    }
    window.addEventListener('keydown', press, true)
    return () => window.removeEventListener('keydown', press, true)
  }, [walked])
}
