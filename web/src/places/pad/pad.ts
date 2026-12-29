/**
 * A game controller. In a 3D place the sticks walk and look and the buttons do what the keys do. Over the room (menu,
 * phone, computer, talk) and on every ordinary page it works the screen instead: see screen.ts. It is only read while
 * one is plugged in.
 */
import { drive, rest, turnBy } from '../drive'
import { actions, feel, onFeel, padUse } from '../feel'
import { BACK, BUTTONS, MENU, type Button } from './buttons'
import * as screen from './screen'
import { push } from './sticks'
import { padPlace } from './connect'
import './pad.css'

// ---------------------------------------------------------------------------------------------------------------------
// Numbers you can change
// ---------------------------------------------------------------------------------------------------------------------

/** Turning with the right stick all the way, at the middle speed, in radians a second. */
const TURN_SPEED = 2.6
/** Looking up and down is slower than turning. */
const TILT_SPEED = 1.7
/** A D-pad direction held down repeats after the first wait, then at the second (in milliseconds). */
const REPEAT_AFTER = 400
const REPEAT_EVERY = 140
/** How long a note stays (milliseconds). */
const NOTE_FOR = 7000

const HINT_KEY = 'veyralabs.pad.hint'
const HINT = 'Controller on. Left stick walks, right stick looks, A uses, Start opens the menu. Typing needs a keyboard.'
const PAGE_HINT_KEY = 'veyralabs.pad.hint.pages'
const PAGE_HINT = 'Controller on. Left stick moves the pointer, A presses, B goes back, LB and RB change page. Typing needs a keyboard.'
const DIRECTIONS = [['up', 0, -1], ['down', 0, 1], ['left', -1, 0], ['right', 1, 0]] as const

type Down = Record<Button, boolean>

function buttonsDown(controller?: Gamepad | null) {
  const names = Object.keys(BUTTONS) as Button[]
  return Object.fromEntries(names.map((name) => [name, Boolean(controller?.buttons[BUTTONS[name]]?.pressed)])) as Down
}

/** A key, pressed and let go where the room and its pages listen for it. */
function press(key: string, target: EventTarget = document.querySelector('main canvas') ?? document.body) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
  target.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }))
}

let note: HTMLElement | undefined
let noteTimer = 0
function say(text: string) {
  note ??= Object.assign(document.createElement('p'), { className: 'pad-note', role: 'status' })
  const home = document.querySelector('dialog[open]') ?? document.body
  home.append(note)
  note.textContent = text
  window.clearTimeout(noteTimer)
  noteTimer = window.setTimeout(() => note?.remove(), NOTE_FOR)
}

/** Closes what is on top, by its own close button where it has one. */
function back(top: HTMLElement) {
  // Only the sheet's own: a simulated desktop inside it has windows with close buttons of their own.
  const close = top.querySelector<HTMLElement>(':scope > header > button[aria-label^="Close"], button[aria-label="Close the report"]')
  if (close) return close.click()
  // The night office's screens listen for Escape from outside themselves.
  if (top.dataset.padScreen === 'outside') return press('Escape', document.body)
  const focused = document.activeElement
  press('Escape', focused && top.contains(focused) ? focused : top)
}

/** A panel open beside the page or room, such as the lab partner: B closes it before it does anything else. */
function closePanel() {
  const button = screen.onTop('[data-pad-closes]')
  button?.click()
  return Boolean(button)
}

/** LB and RB on an ordinary page: the page before or after this one in the app's top menu. */
function turnPage(by: number) {
  const links = [...document.querySelectorAll<HTMLElement>('nav[aria-label="Main"] a')]
  if (!links.length) return
  const here = links.findIndex((link) => link.getAttribute('aria-current') === 'page')
  const next = here < 0 ? (by > 0 ? 0 : links.length - 1) : (here + by + links.length) % links.length
  screen.put()
  links[next].click()
}

/** Starts listening for a controller. Returns what stops it. */
export function startPad() {
  let frame = 0
  let lastTime = 0
  let was = buttonsDown()
  let repeatAt = 0
  /** The screen with a command line that has already been told about. */
  let told: Element | undefined

  const find = () => navigator.getGamepads?.().find((controller) => controller)

  const turnOn = (yes: boolean) => {
    if (yes === padUse.now) return
    padUse.now = yes
    document.documentElement.toggleAttribute('data-pad', yes)
    if (!yes) screen.put()
  }

  /** Said once for the 3D places, and once for the pages. */
  const hint = () => {
    const [key, text] = padPlace.walked ? [HINT_KEY, HINT] : [PAGE_HINT_KEY, PAGE_HINT]
    if (localStorage.getItem(key)) return
    localStorage.setItem(key, 'shown')
    say(text)
  }

  const walking = (controller: Gamepad, down: Down, fresh: (b: Button) => boolean, seconds: number) => {
    screen.put()
    const move = push(controller.axes[0], controller.axes[1])
    const look = push(controller.axes[2], controller.axes[3])
    drive.side = move.x
    drive.forward = -move.y
    drive.run = down[feel.padRun]
    const speed = (feel.padLook / 5) * seconds
    turnBy(look.x * TURN_SPEED * speed, look.y * TILT_SPEED * speed)

    if (fresh(BACK) && closePanel()) return
    if (fresh(MENU)) press('Escape')
    else if (fresh(feel.padNotebook)) press('Tab')
    else {
      // The other buttons press the key the same action has on the keyboard.
      const action = actions.find((a) => a.pad && a.pad !== 'padRun' && fresh(feel[a.pad]))
      if (action) press(feel[action.id])
    }
  }

  const over = (top: HTMLElement, controller: Gamepad, down: Down, fresh: (b: Button) => boolean, time: number, seconds: number) => {
    rest()
    const page = top === document.body
    const commandLine = top.querySelector(screen.COMMAND_LINE) ?? undefined
    if (commandLine && commandLine !== told) say(screen.TYPING_NOTE)
    told = commandLine
    screen.sticks(top, push(controller.axes[0], controller.axes[1]), push(0, controller.axes[3]).y, seconds)
    for (const [name, stepX, stepY] of DIRECTIONS) {
      if (!down[name] || (was[name] && time < repeatAt)) continue
      repeatAt = time + (was[name] ? REPEAT_EVERY : REPEAT_AFTER)
      screen.move(top, stepX, stepY)
    }
    if (fresh('a')) screen.pressA(top, say)
    if (was.a && !down.a) screen.releaseA()

    if (fresh(BACK)) {
      if (!page) back(top)
      else if (!closePanel()) history.back()
    } else if (page) {
      // An ordinary page: no phone and no pause menu here.
      if (fresh('lb')) turnPage(-1)
      else if (fresh('rb')) turnPage(1)
    }
    else if (fresh(MENU)) press('Escape', top)
    // The phone: its own button puts it away, and LB and RB change its page.
    else if (fresh(feel.padPhone)) press(feel.keyPhone, top)
    else if (fresh('lb')) press('ArrowLeft', top)
    else if (fresh('rb')) press('ArrowRight', top)
  }

  const tick = (time: number) => {
    const controller = find()
    if (!controller || !feel.padOn) {
      frame = 0
      rest()
      turnOn(false)
      return
    }
    const seconds = Math.min(0.05, (time - lastTime) / 1000)
    lastTime = time
    const down = buttonsDown(controller)
    const fresh = (button: Button) => down[button] && !was[button]
    const touched = Object.values(down).some(Boolean) || [0, 1, 2, 3].some((i) => Math.abs(controller.axes[i] ?? 0) > 0.5)
    if (touched) turnOn(true)
    if (padUse.now) {
      hint()
      const top = padPlace.walked ? screen.onTop() : (screen.onTop(screen.DIALOGS) ?? document.body)
      if (top) over(top, controller, down, fresh, time, seconds)
      else {
        told = undefined
        walking(controller, down, fresh, seconds)
      }
    }
    was = down
    frame = requestAnimationFrame(tick)
  }

  const start = () => {
    if (frame || !feel.padOn || !find()) return
    lastTime = performance.now()
    // Whatever is already held down does nothing until it is pressed again.
    was = buttonsDown(find())
    frame = requestAnimationFrame(tick)
  }

  // The mouse or a real key: back to keyboard names and pointer.
  const real = (e: Event) => { if (e.isTrusted && padUse.now) turnOn(false) }
  window.addEventListener('gamepadconnected', start)
  window.addEventListener('keydown', real, true)
  window.addEventListener('pointerdown', real, true)
  window.addEventListener('blur', rest)
  // Switched back on in the settings.
  const offFeel = onFeel(start)
  start()

  return () => {
    offFeel()
    cancelAnimationFrame(frame)
    frame = 0
    window.removeEventListener('gamepadconnected', start)
    window.removeEventListener('keydown', real, true)
    window.removeEventListener('pointerdown', real, true)
    window.removeEventListener('blur', rest)
    note?.remove()
    rest()
    turnOn(false)
  }
}
