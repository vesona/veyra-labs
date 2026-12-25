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

export function leave<T>(desk: string, how: T, lasting?: boolean) {
  open.set(desk, how)
  if (lasting) localStorage.setItem(KEPT + desk, JSON.stringify(how))
}
