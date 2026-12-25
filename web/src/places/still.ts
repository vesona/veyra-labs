/**
 * Behind the menu a place stands still: one finished picture stays on screen, and it is drawn again only when something
 * that shows in it has changed, such as a setting or the size of the window.
 */
import { feel } from './feel'

export function stillness(canvas: HTMLCanvasElement, what: () => string) {
  let shown = ''
  return {
    /** Whether the picture being kept is out of date. It is taken that the caller then draws. */
    outdated() {
      const now = `${canvas.width}x${canvas.height} ${canvas.clientWidth}x${canvas.clientHeight} ${JSON.stringify(feel)} ${what()}`
      if (now === shown) return false
      shown = now
      return true
    },
    /** The place is moving again, so the next pause starts with a fresh picture. */
    moved: () => { shown = '' },
  }
}
