import type { Study } from '../../lib/labContext'
// The lab partner's conversations and what may go with a question. Kept here and not in the chat, so that the panel,
// a desktop's window and the phone all show the same ones, and a reply goes on arriving when its window is closed.
import { useSyncExternalStore } from 'react'
import type { Proposal } from '../../lib/settings'

export type Msg = { id: string; role: 'user' | 'assistant'; text: string; running?: boolean; mode?: string; used?: string[]; settings?: Proposal; wish?: string; sent?: Sent; leftOut?: number; study?: Study }
/** What went with a question about the screen or a picture: shown under it, and never stored. */
export type Sent = { text: string; picture: string; note: string; added?: boolean }
export type Include = { ticket: boolean; hypothesis: boolean; terminal: boolean; records?: boolean; succinct?: boolean }
type State = {
  threads: Record<string, Msg[]>
  include: Include
  /** The AI server the learner has agreed may receive text from the screen, when it is not this computer. */
  allowed: string
  /** The conversation whose reply is being written, or empty. */
  running: string
  /** Tokens used by each conversation, as the server reported them. Cleared with the conversation. */
  spent?: Record<string, Spent>
}
export type Usage = { reported: boolean; sent: number; cached: number; received: number }
export type Spent = { sent: number; cached: number; received: number; silent: number; answers: number }

const THREADS = 'veyralabs.partner.threads'
const SPENT = 'veyralabs.partner.spent'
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
  spent: stored<Record<string, Spent>>(sessionStorage, SPENT, {}),
})

export function put(change: Partial<State>) {
  state = { ...now(), ...change }
  // A reply still being written is saved once it ends.
  if (!state.running) sessionStorage.setItem(THREADS, JSON.stringify(state.threads, (name, value) => (name === 'sent' ? undefined : value)))
  if (change.spent) sessionStorage.setItem(SPENT, JSON.stringify(state.spent))
  if (change.include) localStorage.setItem(INCLUDE, JSON.stringify(state.include))
  if (change.allowed !== undefined) localStorage.setItem(ALLOWED, JSON.stringify(state.allowed))
  listeners.forEach((listener) => listener())
}

// Old messages are dropped sixteen at a time, so that where the server starts reading stays put between questions.
const newest = (list: Msg[]) => list.slice(Math.ceil(Math.max(0, list.length - 48) / 16) * 16)

export const update = (thread: string, change: (list: Msg[]) => Msg[]) =>
  put({ threads: { ...now().threads, [thread]: newest(change(now().threads[thread] ?? [])) } })

export function count(thread: string, reply: string, used: Usage) {
  // A chat cleared since the question was asked stays empty.
  if (!now().threads[thread]?.some((m) => m.id === reply)) return
  const spent = now().spent ?? {}
  const before = spent[thread] ?? { sent: 0, cached: 0, received: 0, silent: 0, answers: 0 }
  put({ spent: { ...spent, [thread]: {
    sent: before.sent + used.sent, cached: before.cached + used.cached, received: before.received + used.received,
    silent: before.silent + (used.reported ? 0 : 1), answers: before.answers + 1,
  } } })
}

export function clear(thread: string) {
  const { [thread]: _, ...spent } = now().spent ?? {}
  put({ spent })
  update(thread, () => [])
}

/** Stops the reply being written, from whichever window is showing it. */
export const turn: { stop?: AbortController } = {}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
export const useConversations = () => useSyncExternalStore(subscribe, now)
