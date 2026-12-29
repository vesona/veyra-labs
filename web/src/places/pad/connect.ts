/**
 * A game controller works everywhere in the app. Its code (pad.ts) is only fetched once a controller is there, so
 * nobody else downloads it.
 */

/** Set by the app: whether a walked 3D place is open. On every other page the whole page is the screen. */
export const padPlace = { walked: false }

/** Waits for a controller, then starts reading it. Returns what stops it. */
export function watchForPad() {
  let stop: (() => void) | undefined
  let gone = false
  const load = () => {
    window.removeEventListener('gamepadconnected', load)
    void import('./pad').then((pad) => { if (!gone) stop = pad.startPad() })
  }
  if (navigator.getGamepads?.().some(Boolean)) load()
  else window.addEventListener('gamepadconnected', load)
  return () => {
    gone = true
    window.removeEventListener('gamepadconnected', load)
    stop?.()
  }
}
