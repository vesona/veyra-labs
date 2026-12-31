import { buttonNames, type Button } from './pad/buttons'
/**
 * The settings the 3D places read while they run. PrefsProvider fills it in, so a change made anywhere, the built-in
 * AI included, is felt at once without building the room again.
 */
export type Feel = {
  nightLook: number; nightWalk: number; invertLook: boolean; fieldOfView: number; keyForward: string; keyBack: string; keyLeft: string; keyRight: string; keyRun: string; keyUse: string; keyThrow: string; keyPhone: string; keyHint: string; keyCheck: string; keyTask: string; keyMusic: string; keyLarge: string; keyFull: string; placeShadows: boolean; /** Set while a new key is being chosen. */ binding: boolean
  brightness: number; crosshair: boolean; aimOutline: boolean; nightFps: boolean; evenMouse: boolean; nightQuality: 'auto' | 'high' | 'medium' | 'low'; frameCap: 'off' | '30' | '60' | '120'
  /** Every sound of the app, and the key clicks alone. */
  sound: boolean; typingSound: boolean
  nightSound: boolean; nightVolume: number; roomVolume: number; callVolume: number; nightMusic: boolean; nightMusicVolume: number
  incidentPace: 'calm' | 'normal' | 'fast'; pauseHidden: boolean
  /** A game controller: whether it is read, how fast it turns and points, and which button does what. */
  padOn: boolean; padLook: number; padPointer: number
  padUse: Button; padThrow: Button; padPhone: Button; padNotebook: Button; padTask: Button; padHint: Button; padCheck: Button; padMusic: Button; padRun: Button; padFull: Button
}

export const feel: Feel = {
  nightLook: 1, nightWalk: 1, invertLook: false, fieldOfView: 72, keyForward: 'w', keyBack: 's', keyLeft: 'a', keyRight: 'd', keyRun: 'shift', keyUse: 'e', keyThrow: 'f', keyPhone: 'p', keyHint: 'h', keyCheck: 'c', keyTask: 'j', keyMusic: 'm', keyLarge: 'l', keyFull: 'f9', placeShadows: true, binding: false, brightness: 100, crosshair: true, aimOutline: true,
  nightFps: false, evenMouse: true, nightQuality: 'auto', frameCap: 'off', sound: true, typingSound: true, nightSound: true, nightVolume: 50, roomVolume: 60, callVolume: 80, nightMusic: true, nightMusicVolume: 20,
  incidentPace: 'normal', pauseHidden: true,
  padOn: true, padLook: 5, padPointer: 5,
  padUse: 'a', padThrow: 'x', padPhone: 'y', padNotebook: 'view', padTask: 'lb', padHint: 'rb', padCheck: 'up', padMusic: 'down', padRun: 'rt', padFull: 'left',
}

/** Whether the controller was what was touched last, so that prompts name its buttons. */
export const padUse = { now: false }

/** How many rooms with sound are open: inside one, its Sound switch silences typing as well. */
export const room = { open: 0 }

const heard = new Set<() => void>()
/** Told after every change. Returns how to stop. */
export const onFeel = (hear: () => void) => {
  heard.add(hear)
  return () => void heard.delete(hear)
}
export function setFeel(from: Partial<Feel>) {
  let changed = false
  for (const key of Object.keys(feel) as (keyof Feel)[]) {
    if (from[key] === undefined || from[key] === feel[key]) continue
    Object.assign(feel, { [key]: from[key] })
    changed = true
  }
  if (changed) heard.forEach((hear) => hear())
}

const asked = new Set<(patch: Partial<Feel>) => void>()
export const onAsked = (keep: (patch: Partial<Feel>) => void) => {
  asked.add(keep)
  return () => void asked.delete(keep)
}
/** A change made inside a place, felt at once and kept with the other settings. */
export function choose(patch: Partial<Feel>) {
  setFeel(patch)
  asked.forEach((keep) => keep(patch))
}

/** What has a key of its own, each known to the rest of the code by the letter it starts with. */
export const actions = [
  { id: 'keyForward', name: 'Walk forward', letter: 'w', pad: undefined },
  { id: 'keyBack', name: 'Walk back', letter: 's', pad: undefined },
  { id: 'keyLeft', name: 'Walk left', letter: 'a', pad: undefined },
  { id: 'keyRight', name: 'Walk right', letter: 'd', pad: undefined },
  { id: 'keyRun', name: 'Run (hold)', letter: 'shift', pad: 'padRun' },
  { id: 'keyUse', name: 'Read or use', letter: 'e', pad: 'padUse' },
  { id: 'keyThrow', name: 'Pick up or put down', letter: 'f', pad: 'padThrow' },
  { id: 'keyPhone', name: 'Work phone', letter: 'p', pad: 'padPhone' },
  { id: 'keyHint', name: 'Ask for a hint', letter: 'h', pad: 'padHint' },
  { id: 'keyCheck', name: 'Check your fix, or take a call', letter: 'c', pad: 'padCheck' },
  { id: 'keyTask', name: 'Show the task', letter: 'j', pad: 'padTask' },
  { id: 'keyMusic', name: 'Music on or off', letter: 'm', pad: 'padMusic' },
  // A controller presses the button on the phone itself, so it needs none of its own.
  { id: 'keyLarge', name: 'Make the phone larger or smaller', letter: 'l', pad: undefined },
  { id: 'keyFull', name: 'Full screen', letter: 'f9', pad: 'padFull' },
] as const

/** Whether this browser would not give the mouse unfiltered; a recording says so. */
export const raw = { refused: false }

/**
 * Takes the mouse for looking about. Movement is read straight from the mouse where the browser can: otherwise, on
 * Windows, it is worked out from a pointer that keeps being put back in the middle, which drags and stutters.
 */
export async function takeMouse(el: Element) {
  // A finger has no mouse to take, and some tablets would take one all the same.
  if (matchMedia('(pointer: coarse)').matches) return
  try { await el.requestPointerLock({ unadjustedMovement: true }) } catch (e) {
    if ((e as Error).name !== 'NotSupportedError') throw e
    raw.refused = true
    await el.requestPointerLock()
  }
}

/**
 * A pressed key as the code knows it: the usual letter of whatever it is bound to now. A letter that was moved away
 * does nothing, and every other key, such as Tab or an arrow, is itself.
 */
export function keyOf(e: KeyboardEvent) {
  if (feel.binding) return ''
  const pressed = e.key.toLowerCase()
  const bound = actions.find((a) => feel[a.id] === pressed)
  return bound ? bound.letter : actions.some((a) => a.letter === pressed) ? '' : pressed
}

/** Focus is somewhere that is not the room: the lab partner, the search, the bar along the top, a chat on the phone. */
export const elsewhere = (target: EventTarget | null) => target instanceof HTMLElement && target !== document.body && (!target.closest('main') || !!target.closest('textarea, [data-own-keys]'))

/** The back button of the screen that is showing on the raised phone. While there is one, Escape belongs to it and not to the room. */
export const BACK = '.phone-up [data-page][aria-hidden=false] [data-steps-back]'

/**
 * Every key a 3D place acts on comes through here. While the focus is outside the room nothing reaches it, and Escape
 * gives the room back. Returns what stops listening.
 */
export function roomKeys(handler: (e: KeyboardEvent) => void, capture = false) {
  const press = (e: KeyboardEvent) => {
    if (elsewhere(e.target)) {
      if (e.key === 'Escape') (e.target as HTMLElement).blur()
    } else if (e.key !== 'Escape' || !document.querySelector(BACK)) handler(e)
  }
  window.addEventListener('keydown', press, capture)
  return () => window.removeEventListener('keydown', press, capture)
}

/** The key or controller button to show for an action, given its usual letter. */
export const keyName = (letter: string) => {
  const action = actions.find((a) => a.letter === letter)!
  if (padUse.now) return action.pad ? buttonNames[feel[action.pad]] : 'Left stick'
  return feel[action.id].toUpperCase()
}
/** What opens the notebook, and what steps back, on whatever is in the player's hands. */
export const notebookName = () => padUse.now ? buttonNames[feel.padNotebook] : 'Tab'
export const backName = () => padUse.now ? 'B' : 'Esc'
export const walkNames = () => padUse.now ? 'Left stick' : ['w', 'a', 's', 'd'].map(keyName).join(' ')

/**
 * `held`: the menu holds the place still; the notebook, the phone and the computers leave it running.
 * `lost`: the app has stopped answering (ServerGone.tsx), and nothing runs until it is back.
 */
let menu = false, lost = false
const waiting = new Set<(still: boolean) => void>()
const tell = () => { for (const listener of waiting) listener(menu || lost) }
export const pause = {
  get held() { return menu },
  set held(yes: boolean) { menu = yes; tell() },
  get lost() { return lost },
  set lost(yes: boolean) { lost = yes; tell() },
}
/** Told whenever the place stops or starts again. Returns how to stop being told. */
export function onPause(listener: (still: boolean) => void) {
  waiting.add(listener)
  return () => { waiting.delete(listener) }
}
/** Set while the loading screen is up (Arrival.tsx): no time passes in a place nobody has entered. */
export const arriving = { now: false }

/** A place takes a moment to load. No time passes in it before its room can be seen, or when it cannot be drawn at all. */
const seen = () => {
  const room = document.querySelector<HTMLElement>('.room-host')
  return !arriving.now && (!room?.querySelector('canvas') || room.dataset.drawn === 'true')
}

/** A second of an incident's clock, over and over, at the chosen pace. Returns how to stop. */
export function everyBeat(run: () => void) {
  let timer = 0
  const next = () => {
    timer = window.setTimeout(() => {
      if (!pause.held && !pause.lost && seen() && !(document.hidden && feel.pauseHidden)) run()
      next()
    }, { calm: 2000, normal: 1000, fast: 500 }[feel.incidentPace])
  }
  next()
  return () => window.clearTimeout(timer)
}
