/**
 * The terminal of the security jobs: a laptop at the office, and the servers it can sign in to. Lines are read by
 * ../terminal/bash.ts. The commands are in programs.ts and the files beside it.
 */
import { bash, type Done } from '../terminal/bash'
import { HOME, readFile, whole, writeFile, type Machine } from './machine'
import { programs } from './programs'
import { homeOf, password, serverOf } from './sshd'
import type { Session } from './work'
import { spread } from './senders'
import { DESK, type World } from './world'

export type { Session, Work } from './work'
export const newSession = (world: World): Session => ({ world, vars: {}, cwd: HOME })
export const here = (s: Session): Machine => s.world.machines[s.at ?? DESK]
export const homeNow = (s: Session) => (s.user ? homeOf(here(s), s.user) : HOME)
const place = (s: Session) => s.cwd.replace(new RegExp(`^${homeNow(s)}(?=/|$)`), '~')
export const prompt = (s: Session) => (s.login ? `${s.login.user}@${serverOf(s.world).name}'s password:` : s.ask ? s.ask.text : s.begun !== undefined ? '>' : `${s.root ? 'root' : s.user ?? 'you'}@${here(s).name}:${s.root && s.cwd === '/root' ? '~' : place(s)}${s.root ? '#' : '$'}`)

export function run(s: Session, words: string[], input?: string, root = !!s.root): Done {
  const [name, ...rest] = words, program = Object.hasOwn(programs, name) ? programs[name] : undefined
  if (['for', 'while', 'if', 'function', 'case', 'until'].includes(name)) return { out: [`Loops and tests such as ${name} are not simulated here. Type the commands one by one.`], failed: true }
  if (!program || (program.only && !program.only(here(s)))) return { out: [`${name}: command not found`], failed: true }
  return program.run({ session: s, m: here(s), words: rest, input, root, path: (typed) => whole(s.cwd, typed.replace(/^~(?=\/|$)/, homeNow(s))) })
}

const { execute, type: typeLine } = bash<Session>({
  read: (s, path) => readFile(here(s), whole(s.cwd, path), !!s.root),
  write: (s, path, text, add) => {
    const m = here(s), at = whole(s.cwd, path), had = m.files[at]?.text ?? ''
    // The shell opens the file itself, before sudo has a say. That is why sudo echo > /etc/file fails.
    return writeFile(m, at, add ? had + text : text, !!s.root)
  },
  run,
})
export { execute }

/** One line as typed, or the answer to a question. The session given is left as it was. */
export function type(before: Session, line: string): { session: Session; out: string[] } {
  if (before.login) {
    const session = structuredClone(before)
    return { out: password(session, line), session }
  }
  if (!before.ask) return settled(typeLine(before, line))
  const { ask, ...rest } = structuredClone(before)
  // apt takes Enter for yes, because its question ends in [Y/n]. The others want a y.
  const yes = /^y(es)?$/i.test(line.trim()) || (line.trim() === '' && ask!.text.includes('[Y/n]'))
  return yes ? settled(typeLine(rest, ask!.line)) : { session: rest, out: ask!.no }
}
/** What the servers do by themselves after a command: a second name server takes over a zone that has changed. */
function settled(done: { session: Session; out: string[] }) { spread(done.session.world); return done }
