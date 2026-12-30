/**
 * A controller on a screen: an ordinary page, or whatever lies over a room (menu, phone, computer, talk, report). The left stick is
 * a pointer, the D-pad goes from one button to the next, A presses and B closes. The same ideas as the website's own
 * controller support (src/scripts/os-pad.ts there).
 */
import { feel } from '../feel'

// ---------------------------------------------------------------------------------------------------------------------
// Numbers you can change
// ---------------------------------------------------------------------------------------------------------------------

/** How long a full push of the stick takes to cross the window, at the middle speed. Smaller is faster. */
const SECONDS_TO_CROSS = 1.5
/** Scrolling with the right stick all the way, in pixels a second. */
const SCROLL_SPEED = 1100
/** How far the D-pad scrolls a page when there is no button further that way, in pixels. */
const DPAD_SCROLL = 200
/** Two presses on the same thing this close together open it, as a double click does (milliseconds). */
const DOUBLE_PRESS = 500
/** A press that moves less than this many pixels is a click. More is a drag. */
const CLICK_SLACK = 8

// ---------------------------------------------------------------------------------------------------------------------
// Fixed things
// ---------------------------------------------------------------------------------------------------------------------

const PRESSABLE = 'button, a[href], input, select, textarea, summary, label, [role="button"], [tabindex="0"]'
/** What needs letters typed into it. */
const TYPED = 'textarea, .xterm, input:not([type=checkbox], [type=radio], [type=range], [type=button], [type=submit])'
/** A box laid over a page or a room. */
export const DIALOGS = 'dialog[open], [role="dialog"], [role="alertdialog"]'
const OVER_THE_ROOM = `${DIALOGS}, [data-pad-screen]`

export const TYPING_NOTE = 'Typing needs a keyboard.'
/** A terminal or console: something that is no use without letters. */
export const COMMAND_LINE = '.xterm, input[aria-label="Command"]'

/** The topmost thing over the room or page, if there is one. */
export function onTop(which = OVER_THE_ROOM): HTMLElement | undefined {
  const found = [...document.querySelectorAll<HTMLElement>(which)].filter(canBeSeen)
  // A modal dialog is above everything, wherever it is in the page.
  return found.find((element) => element.matches('dialog[open]')) ?? found[found.length - 1]
}

function canBeSeen(element: HTMLElement) {
  const box = element.getBoundingClientRect()
  if (box.width <= 1 || box.height <= 1) return false
  if (element.closest('[inert]') || (element as HTMLButtonElement).disabled) return false
  return element.checkVisibility({ visibilityProperty: true })
}

// Where the pointer is, and the dot that shows it.
let x = innerWidth / 2
let y = innerHeight / 2
let dot: HTMLElement | undefined
let pointing = false

/** What the D-pad has highlighted. */
let current: HTMLElement | undefined
/** What A is holding, how far it has moved since, and what was clicked last. */
let held: Element | undefined
let heldDistance = 0
let last: { element: Element; at: number } | undefined

function placeDot(home: HTMLElement) {
  dot ??= Object.assign(document.createElement('i'), { className: 'pad-pointer' })
  // Inside a modal dialog, or it would be drawn underneath.
  const where = home.matches('dialog') ? home : document.body
  if (dot.parentElement !== where) where.append(dot)
  dot.style.left = `${x}px`
  dot.style.top = `${y}px`
  dot.hidden = !pointing
}

function clearHighlight() {
  current?.removeAttribute('data-pad-lit')
  current = undefined
}

/** Forgets the pointer and the highlight, when the room is walked again. */
export function put() {
  clearHighlight()
  pointing = false
  if (dot) dot.hidden = true
  held = undefined
}

function highlight(element: HTMLElement) {
  clearHighlight()
  current = element
  element.setAttribute('data-pad-lit', '')
  element.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  element.focus({ preventScroll: true })
  pointing = false
}

function send(target: EventTarget, type: string) {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }))
}

/** What A would press: the highlight, or what is under the pointer, or what has the keyboard. */
function aim(top: HTMLElement) {
  if (current?.isConnected) return current
  if (pointing) {
    const found = document.elementFromPoint(x, y)
    return found?.closest(PRESSABLE) ?? found ?? undefined
  }
  const focused = document.activeElement
  return focused && focused !== top && top.contains(focused) ? focused : undefined
}

export function pressA(top: HTMLElement, say: (text: string) => void) {
  held = aim(top)
  heldDistance = 0
  // With nothing to press, the first A only brings out the highlight.
  if (!held) return move(top, 0, 1)
  if (held.closest(TYPED)) say(TYPING_NOTE)
  send(held, 'pointerdown')
  send(held, 'mousedown')
}

export function releaseA() {
  const element = held as HTMLElement | undefined
  held = undefined
  if (!element) return
  send(element, 'pointerup')
  send(element, 'mouseup')
  if (heldDistance >= CLICK_SLACK) return
  element.focus?.({ preventScroll: true })
  element.click?.()
  const now = performance.now()
  if (last?.element === element && now - last.at < DOUBLE_PRESS) send(element, 'dblclick')
  last = { element, at: now }
}

/** The D-pad: to the nearest button in a direction, where right is (1, 0) and down is (0, 1). */
export function move(top: HTMLElement, stepX: number, stepY: number) {
  // Left and right change a slider or a list of choices.
  if (stepX && current instanceof HTMLInputElement && current.type === 'range') return slide(current, stepX)
  if (stepX && current instanceof HTMLSelectElement) return choose(current, stepX)
  // Something that moves sideways itself, such as the phone by its grip.
  if (stepX && current?.hasAttribute('data-pad-slides')) return void current.dispatchEvent(new KeyboardEvent('keydown', { key: stepX < 0 ? 'ArrowLeft' : 'ArrowRight', bubbles: true, cancelable: true }))

  // A label around a box or slider is not a second stop.
  const all = [...top.querySelectorAll<HTMLElement>(PRESSABLE)].filter((element) => canBeSeen(element) && !element.matches('label:has(input, select)'))
  if (!current || !all.includes(current)) {
    const focused = all.find((element) => element === document.activeElement)
    // On a long page, start with what is in view, in the page itself before the menu above it.
    const start = focused ?? all.find((element) => inView(element) && element.closest('.partner-room')) ?? all.find(inView) ?? all[0]
    if (start) highlight(start)
    return
  }
  // Along a row of tabs, also when it wraps onto a second line.
  const tab = stepX && current.closest('[role="group"]') ? (stepX > 0 ? current.nextElementSibling : current.previousElementSibling) : null
  if (tab instanceof HTMLButtonElement) return highlight(tab)

  const from = current.getBoundingClientRect()
  let best: HTMLElement | undefined
  let bestScore = Infinity
  for (const element of all) {
    if (element === current) continue
    const to = element.getBoundingClientRect()
    const acrossX = (to.left + to.right - from.left - from.right) / 2
    const acrossY = (to.top + to.bottom - from.top - from.bottom) / 2
    if (acrossX * stepX + acrossY * stepY <= 4) continue
    // The space between the two that way, and how far out of line it is.
    const ahead = stepX
      ? Math.max(0, stepX > 0 ? to.left - from.right : from.left - to.right)
      : Math.max(0, stepY > 0 ? to.top - from.bottom : from.top - to.bottom)
    const aside = stepX
      ? Math.max(0, to.top - from.bottom, from.top - to.bottom)
      : Math.max(0, to.left - from.right, from.left - to.right)
    const off = stepX ? Math.abs(acrossY) : Math.abs(acrossX)
    const score = ahead + aside * 3 + off * 0.1
    if (score < bestScore) {
      best = element
      bestScore = score
    }
  }
  if (best) highlight(best)
  // Nothing further that way on a page: scroll on, to what only needs reading.
  else if (stepY && top === document.body) window.scrollBy({ top: stepY * DPAD_SCROLL, behavior: 'instant' })
}

function inView(element: Element) {
  const box = element.getBoundingClientRect()
  return box.top >= 0 && box.bottom <= innerHeight
}

/** Changed this way, React hears of it when told, as if a person had moved it. */
function slide(slider: HTMLInputElement, by: number) {
  if (by > 0) slider.stepUp()
  else slider.stepDown()
  changed(slider)
}

function choose(list: HTMLSelectElement, by: number) {
  const next = Math.min(list.options.length - 1, Math.max(0, list.selectedIndex + by))
  if (next === list.selectedIndex) return
  list.selectedIndex = next
  changed(list)
}

function changed(element: Element) {
  element.dispatchEvent(new Event('input', { bubbles: true }))
  element.dispatchEvent(new Event('change', { bubbles: true }))
}

/** One frame of the sticks: `stick` moves the pointer, `scroll` is the right stick up and down. */
export function sticks(top: HTMLElement, stick: { x: number; y: number }, scroll: number, seconds: number) {
  if (stick.x || stick.y) {
    const distance = (innerWidth / SECONDS_TO_CROSS) * (feel.padPointer / 5) * seconds
    const before = { x, y }
    x = Math.min(innerWidth - 1, Math.max(0, x + stick.x * distance))
    y = Math.min(innerHeight - 1, Math.max(0, y + stick.y * distance))
    clearHighlight()
    pointing = true
    if (held) {
      heldDistance += Math.abs(x - before.x) + Math.abs(y - before.y)
      send(held, 'pointermove')
    }
  }
  if (scroll) scrollBy(top, scroll * SCROLL_SPEED * seconds)
  placeDot(top)
}

/** Scrolls what is under the pointer, or else the first thing in the window that can scroll. */
function scrollBy(top: HTMLElement, amount: number) {
  const scrolls = (element: Element) => element.scrollHeight > element.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(element).overflowY)
  const under = pointing ? document.elementFromPoint(x, y) : current
  let element = under && top.contains(under) ? under : undefined
  while (element && !scrolls(element)) element = element.parentElement ?? undefined
  // An ordinary page scrolls as a whole, before any list inside it.
  if (!element && top === document.body) return window.scrollBy({ top: amount, behavior: 'instant' })
  element ??= [top, ...top.querySelectorAll('*')].find(scrolls)
  element?.scrollBy({ top: amount, behavior: 'instant' })
}
