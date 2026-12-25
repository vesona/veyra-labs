// The lab partner's conversations and what may go with a question. Kept here and not in the chat, so that the panel,
// a desktop's window and the phone all show the same ones, and a reply goes on arriving when its window is closed.
import { useSyncExternalStore } from 'react'
import type { Proposal } from '../../lib/settings'

export type Msg = { id: string; role: 'user' | 'assistant'; text: string; running?: boolean; mode?: string; used?: string[]; settings?: Proposal; wish?: string; sent?: Sent }
/** What went with a question about the screen: shown under it, and never stored. */
export type Sent = { text: string; picture: string; note: string }
export type Include = { ticket: boolean; hypothesis: boolean; terminal: boolean; records?: boolean; succinct?: boolean }
type State = {
  threads: Record<string, Msg[]>
  include: Include
  /** The AI server the learner has agreed may receive text from the screen, when it is not this computer. */
  allowed: string
  /** The conversation whose reply is being written, or empty. */
  running: string
}

const THREADS = 'veyralabs.partner.threads'
const INCLUDE = 'veyralabs.partner.include'
const ALLOWED = 'veyralabs.partner.allowed-records'

function stored<T>(storage: Storage, key: string, fallback: T): T {
  try {
    return JSON.parse(storage.getItem(key) ?? 'null') ?? fallback
  } catch {
    return fallback
  }
}

let state: State | undefined
const listeners = new Set<() => void>()
// Read when first wanted: the conversations are kept for this browser tab only.
const now = (): State => (state ??= {
  threads: stored<State['threads']>(sessionStorage, THREADS, {}),
  include: stored<Include>(localStorage, INCLUDE, { ticket: true, hypothesis: true, terminal: true }),
  allowed: stored(localStorage, ALLOWED, ''),
  running: '',
})

export function put(change: Partial<State>) {
  state = { ...now(), ...change }
  // A reply still being written is saved once it ends.
  if (!state.running) sessionStorage.setItem(THREADS, JSON.stringify(state.threads, (name, value) => (name === 'sent' ? undefined : value)))
  if (change.include) localStorage.setItem(INCLUDE, JSON.stringify(state.include))
  if (change.allowed !== undefined) localStorage.setItem(ALLOWED, JSON.stringify(state.allowed))
  listeners.forEach((listener) => listener())
}

export const update = (thread: string, change: (list: Msg[]) => Msg[]) =>
  put({ threads: { ...now().threads, [thread]: change(now().threads[thread] ?? []).slice(-40) } })

/** Stops the reply being written, from whichever window is showing it. */
export const turn: { stop?: AbortController } = {}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
export const useConversations = () => useSyncExternalStore(subscribe, now)
