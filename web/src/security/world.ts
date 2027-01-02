/** Everything a security job starts with and leaves behind: plain data, so it can be saved as it is. */
import { letsIn, within, type Machine } from './machine'
import type { Parceline } from './parceline'
import type { Mail } from './mail'
import { answersOn } from './services'

export type World = {
  machines: Record<string, Machine>
  /** What the hosting company's firewall lets through to each server. A server without an entry gets everything. */
  edge: Record<string, { port: number | 'any'; from: string }[]>
  /** How the learner sorted the findings of a scan, by their id, and what the last scan found. */
  sorted: Record<string, string>
  found: string[]
  /** How often the job's own step was taken, such as waiting for a week. */
  steps: number
  /** What has happened that cannot be undone, by a short name. */
  past: string[]
  /** Messages that came in, the newest last. */
  told: string[]
  parceline?: Parceline
  mail?: Mail
  /** Passwords by account, on a server where signing in is the job. */
  accounts?: Record<string, string>
  /** The server that is signed in to, the account the job is about, and whether a sign-in gives a session there. */
  signInAt?: string
  watched?: string
  enters?: boolean
  /** The private keys that exist, by the text of their file, with the public line each one matches. */
  keys?: Record<string, string>
}

export const DESK = 'desk'
export const world = (parts: Partial<World> & Pick<World, 'machines'>): World => ({ edge: {}, sorted: {}, found: [], steps: 0, past: [], told: [], ...parts })

export const serverAt = (w: World, address: string): Machine | undefined => Object.values(w.machines).find((m) => m.name !== DESK && (m.ip === address || m.name === address))

/** What happens to a connection: a service takes it, nothing listens, or a firewall drops it without a word. */
export type Way = { service: string } | 'refused' | 'late'
export function connect(w: World, from: string, m: Machine, port: number, proto = 'tcp'): Way {
  const inside = from === m.ip || from === '127.0.0.1', edge = w.edge[m.name]
  if (!inside && edge && !edge.some((e) => (e.port === 'any' || e.port === port) && within(from, e.from))) return 'late'
  if (!letsIn(m, from, port, proto)) return 'late'
  const service = answersOn(m, port, inside)
  return service ? { service } : 'refused'
}
export const reaches = (w: World, from: string, m: Machine, port: number) => typeof connect(w, from, m, port) === 'object'
