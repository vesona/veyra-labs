/** What the terminal's commands share: who is typing where, and what a command is given. */
import type { Done, Shell } from '../terminal/bash'
import { bad } from '../terminal/text'
import { OFFICE, type Machine } from './machine'
import type { Login } from './sshd'
import { DESK, type World } from './world'

export type Session = Shell & {
  world: World
  /** The server signed in to. The laptop when there is none. */
  at?: string
  cwd: string
  /** Set in a shell that sudo -i opened. */
  root?: boolean
  /** A question a command stopped at, and the line to run when the answer is yes. */
  ask?: { text: string; line: string; no: string[] }
  /** Set while an SSH server waits for a password. */
  login?: Login
  /** The account signed in as, where it is not your own. */
  user?: string
  /** The server that sign-in was made from, when it was not the laptop. */
  before?: string
}
/** What a command is given. `root` is set when it runs with sudo. */
export type Work = { session: Session; m: Machine; words: string[]; input?: string; root: boolean; path: (typed: string) => string }

/** `only` says on which machines a command is installed. */
export type Program = { run: (w: Work) => Done; only?: (m: Machine) => boolean }

/** The address a connection from this machine is seen as. */
export const addressOf = (m: Machine) => (m.name === DESK ? OFFICE : m.ip)
export const needsRoot = (w: Work, message: string) => (w.root ? undefined : bad(message))
/** Notes that a service was stopped for a moment. A job may have asked that this one keeps running. */
export const halted = (w: { session: Work['session']; m: Machine }, service: string) => { const what = `${service} stopped on ${w.m.name}`, { past } = w.session.world; if (!past.includes(what)) past.push(what) }
