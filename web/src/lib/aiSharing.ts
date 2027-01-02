// Whether an AI server that is not on this computer may also get terminal text, app records, pictures and the screen.
// One answer for each server address, used by the lab partner, the change record, Settings and the privacy page.
import { useSyncExternalStore } from 'react'

const KEY = 'veyralabs.partner.allowed-records'
/** Raise this when more kinds of data would be sent, and the question is asked again. */
const KINDS = 1
type Saved = { kinds: number; servers: Record<string, boolean> }

function read(): Saved {
  try {
    let saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    // Before 0.6.9 only the one server that had been allowed was kept.
    if (typeof saved === 'string' && saved) saved = { kinds: 1, servers: { [saved]: true } }
    if (saved?.kinds === KINDS) return saved as Saved
  } catch { /* Anything unreadable counts as not asked. */ }
  return { kinds: KINDS, servers: {} }
}

let cache: Saved | undefined
const listeners = new Set<() => void>()
const now = () => (cache ??= read())
const changed = () => listeners.forEach((listener) => listener())
// An answer given in another tab counts here too.
window.addEventListener('storage', (e) => { if (e.key === KEY || e.key === null) { cache = undefined; changed() } })

/** True or false once answered, undefined until then. */
export const sharingWith = (server: string | undefined): boolean | undefined => (server ? now().servers[server] : undefined)

export function setSharing(server: string, allow: boolean) {
  cache = { kinds: KINDS, servers: { ...now().servers, [server]: allow } }
  localStorage.setItem(KEY, JSON.stringify(cache))
  changed()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
export const useSharing = (server: string | undefined) => useSyncExternalStore(subscribe, () => sharingWith(server))
