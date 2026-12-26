/**
 * How each desktop was left: its windows, their order and the workspace. It is remembered until the page is reloaded,
 * or, for a desktop that lasts, in this browser.
 */
const KEPT = 'veyralabs.desk.left.'
const open = new Map<string, unknown>()

export function left<T>(desk: string, lasting?: boolean): T | undefined {
  if (!open.has(desk) && lasting) {
    try { open.set(desk, JSON.parse(localStorage.getItem(KEPT + desk) ?? '') as T) } catch { /* not used before */ }
  }
  return open.get(desk) as T | undefined
}

/** Where each program's window was last put by hand, on whichever desktop. */
export type Placed = { x: number; y: number; w: number; h: number; snap?: 'left' | 'right' | 'full' }
const PLACED = 'veyralabs.desk.window.'

export function placed(app: string): Placed | undefined {
  try { return JSON.parse(localStorage.getItem(PLACED + app) ?? '') as Placed } catch { return undefined }
}

export const keepPlaced = (app: string, { x, y, w, h, snap }: Placed) => localStorage.setItem(PLACED + app, JSON.stringify({ x, y, w, h, snap }))

export function leave<T>(desk: string, how: T, lasting?: boolean) {
  open.set(desk, how)
  if (lasting) localStorage.setItem(KEPT + desk, JSON.stringify(how))
}
