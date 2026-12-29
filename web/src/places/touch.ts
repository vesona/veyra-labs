/**
 * Walking a place with fingers: a stick to walk, a drag anywhere else to look, and a tap or the Use button to use what
 * is in front. Nothing here does anything for a mouse or a keyboard. The stick writes to the same place a controller's
 * does (drive.ts), so every walked place already reads it.
 */
import { drive, rest } from './drive'
import { keyName } from './feel'
import './touch.css'

/** True where the main pointer is a finger. */
export const fingers = () => matchMedia('(pointer: coarse)').matches

/** " (P)" after something that has a key. A finger has none to be told about. */
export const keyAfter = (key: string) => fingers() ? '' : ` (${keyName(key)})`

/** How far the stick travels in pixels, and how far of that before it counts. */
const REACH = 48, DEAD = 14
/** A press that moves less than this and lifts sooner than this is a tap. */
const TAP_PIXELS = 12, TAP_MS = 350
/** A finger turns the eye further than a mouse does for the same distance. */
const TURN = 2.2

export function touchControls(host: HTMLElement, canvas: HTMLCanvasElement, on: {
  still: () => boolean
  /** Turns the eye by a drag. Left out by a place that already looks and takes taps by touch on its own. */
  look?: (dx: number, dy: number) => void
  /** Uses what is under the tap, or with no place given what is aimed at. */
  use: (at?: { x: number; y: number }) => void
}) {
  const make = <T extends 'div' | 'button'>(tag: T, className: string, parent: HTMLElement): HTMLElementTagNameMap[T] => parent.appendChild(Object.assign(document.createElement(tag), { className }))
  const layer = make('div', 'touch-layer', host)
  const stick = make('div', 'touch-stick', layer), knob = make('div', 'touch-knob', stick)
  const use = make('button', 'touch-use', layer)
  use.type = 'button'
  use.textContent = 'Use'
  use.hidden = true
  stick.setAttribute('aria-label', 'Walk')
  // Shown from the start on a tablet or phone, and on anything else from the first touch.
  const show = () => host.classList.add('by-touch')
  if (fingers()) show()

  let walking: number | undefined
  const steer = (e: PointerEvent) => {
    const box = stick.getBoundingClientRect()
    let x = e.clientX - box.left - box.width / 2, y = e.clientY - box.top - box.height / 2
    const far = Math.hypot(x, y)
    if (far > REACH) { x *= REACH / far; y *= REACH / far }
    knob.style.transform = `translate(${x}px, ${y}px)`
    // Pushed part of the way walks slowly.
    const part = (v: number) => Math.abs(v) < DEAD ? 0 : v / REACH
    drive.side = part(x)
    drive.forward = -part(y)
  }
  const stop = () => {
    if (walking === undefined) return
    walking = undefined
    knob.style.transform = ''
    rest()
  }
  stick.addEventListener('pointerdown', (e) => {
    e.preventDefault()
    if (on.still()) return
    walking = e.pointerId
    stick.setPointerCapture(e.pointerId)
    steer(e)
  })
  stick.addEventListener('pointermove', (e) => { if (e.pointerId === walking) steer(e) })
  stick.addEventListener('pointerup', stop)
  stick.addEventListener('pointercancel', stop)
  use.addEventListener('click', () => { if (!on.still()) on.use() })

  let looking: { id: number; x: number; y: number; from: { x: number; y: number }; at: number } | undefined
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return
    show()
    if (!on.look || on.still() || looking) return
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    canvas.setPointerCapture(e.pointerId)
    looking = { id: e.pointerId, x: e.clientX, y: e.clientY, from: { x: e.clientX, y: e.clientY }, at: e.timeStamp }
  })
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== looking?.id || on.still()) return
    on.look?.((e.clientX - looking.x) * TURN, (e.clientY - looking.y) * TURN)
    looking.x = e.clientX
    looking.y = e.clientY
  })
  const lift = (e: PointerEvent) => {
    if (e.pointerId !== looking?.id) return
    if (e.type === 'pointerup' && !on.still() && e.timeStamp - looking.at < TAP_MS && Math.hypot(e.clientX - looking.from.x, e.clientY - looking.from.y) < TAP_PIXELS) on.use({ x: e.clientX, y: e.clientY })
    looking = undefined
  }
  canvas.addEventListener('pointerup', lift)
  canvas.addEventListener('pointercancel', lift)

  return {
    /** Each frame: the Use button is there only when something is in front, and nothing is while a sheet is up. */
    frame(aimed: boolean) {
      const still = on.still()
      if (layer.hidden !== still) { layer.hidden = still; if (still) stop() }
      if (use.hidden === aimed) use.hidden = !aimed
    },
    dispose: () => { stop(); layer.remove() },
  }
}
