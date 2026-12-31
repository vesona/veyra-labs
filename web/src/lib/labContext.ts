// What is on screen that the lab partner may read. The terminal registers itself here, so the partner
// does not import the terminal library and nothing is read until it asks.

export type TerminalSource = { host: HTMLElement; lines: () => string; selection: () => string }

let terminal: TerminalSource | undefined
const listeners = new Set<() => void>()

export const terminalSelectionChanged = () => listeners.forEach((listener) => listener())

export function registerTerminal(source: TerminalSource) {
  terminal = source
  return () => {
    if (terminal === source) terminal = undefined
    terminalSelectionChanged()
  }
}

export const readTerminal = () => terminal?.lines() ?? ''

export function onTerminalSelection(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

const ASK = 'veyralabs:ask'
/** The lab partner as a program on an open desktop, which everything that would open the app's own panel goes to. */
export type DeskPartner = {
  /** False while its desktop is kept but out of sight. */
  here: () => boolean
  show: (words?: string) => void
  /** What the keyboard shortcut does: opens it, or closes it from inside. */
  toggle: () => void
}

const desks = new Set<DeskPartner>()
export const deskPartner = () => [...desks].find((desk) => desk.here())
export function onDesk(desk: DeskPartner) {
  desks.add(desk)
  return () => void desks.delete(desk)
}

/** Answers already given, or a whole lesson, to talk about. The server finds what is right and why. */
export type Study = { kind: 'explain' | 'summary' | 'recap'; picks?: { id: string; choice: string }[]; revealed?: boolean }
export type Asking = { text: string; study?: Study }

/**
 * Puts words in the lab partner's message box and opens it; nothing is sent until the learner sends it. With
 * `study`, the button pressed said what it asks, so it is sent at once.
 */
export function askPartner(text: string, study?: Study) {
  const desk = deskPartner()
  if (desk && !study) desk.show(text)
  else window.dispatchEvent(new CustomEvent<Asking>(ASK, { detail: { text, study } }))
}
export function onAskPartner(listener: (asking: Asking) => void) {
  const heard = (event: Event) => listener((event as CustomEvent<Asking>).detail)
  window.addEventListener(ASK, heard)
  return () => window.removeEventListener(ASK, heard)
}

export type Picked = { text: string; x: number; y: number }

/** The selected text in the terminal or on the page, and where to put a button beside it. */
export function pickedText(): Picked | null {
  const inTerminal = terminal?.selection().trim()
  if (terminal && inTerminal) {
    const box = terminal.host.getBoundingClientRect()
    return { text: inTerminal, x: box.right - 160, y: box.bottom - 52 }
  }
  const selection = window.getSelection()
  const text = selection?.toString().trim()
  if (!selection || !text || !selection.rangeCount) return null
  const from = selection.anchorNode instanceof Element ? selection.anchorNode : selection.anchorNode?.parentElement
  // Only what the page shows: not the partner's own words, and not something being typed.
  if (!from?.closest('main') || from.closest('input, textarea, .xterm')) return null
  const box = selection.getRangeAt(0).getBoundingClientRect()
  return { text, x: box.right, y: box.bottom }
}
