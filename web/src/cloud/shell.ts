/**
 * The terminal of the cloud jobs: a laptop at the office, and the servers it can sign in to. It reads a line as Bash
 * does (../terminal/bash.ts). The programs themselves are in programs.ts.
 */
import type { Cloud, Instance } from './model'
import { bash, type Done, type Shell } from '../terminal/bash'
import { programs } from './programs'

/** One step of being signed in to a server. `agent` is set when the key was lent to it, with ssh -A. */
export type SignedIn = { id: string; agent: boolean }
/** Everything a job starts with and leaves behind. It is plain data, and it is what is saved. */
export type Desk = {
  cloud: Cloud
  /** The files on the laptop, and on each server by its id. */
  files: Record<string, string>
  disks: Record<string, Record<string, string>>
}
export type Session = Shell & {
  desk: Desk
  /** The servers signed in to, one from the other. Empty on the laptop. */
  at: SignedIn[]
}

/** What a program is given, and what it leaves. */
export type Job = {
  session: Session
  words: string[]
  /** What the pipe or a file handed over. */
  input?: string
  /** The server this runs on, or nothing on the laptop. */
  server?: Instance
  files: Record<string, string>
}
export type { Done }

export const OFFICE = '203.0.113.40'
export const newSession = (desk: Desk): Session => ({ desk, vars: {}, at: [] })
export const serverAt = (s: Session) => { const here = s.at.at(-1); return here && s.desk.cloud.instances.find((i) => i.id === here.id) }
export const filesAt = (s: Session) => { const here = s.at.at(-1); return here ? (s.desk.disks[here.id] ??= {}) : s.desk.files }
const plainPrompt = (server?: Instance) => (server ? `[ec2-user@ip-${server.privateIp.replaceAll('.', '-')} ~]$` : 'you@laptop:~$')
export const prompt = (s: Session) => (s.begun === undefined ? plainPrompt(serverAt(s)) : '>')

/** ./file, ~/file and file are the same one: there is one folder. */
export const tidy = (path: string) => path.replace(/^(~|\/home\/(ec2-user|you))\//, '').replace(/^(\.\/)+/, '')

function start(s: Session, all: string[], input?: string): Done {
  const name = all[0], files = filesAt(s), job: Job = { session: s, words: all.slice(1), input, server: serverAt(s), files }
  if (name === 'bash' || name === 'sh' || /^(\.|~)?\//.test(name)) {
    const path = tidy(name === 'bash' || name === 'sh' ? all[1] ?? '' : name)
    if (!(path in files)) return { out: [`-bash: ${all[1] ?? name}: No such file or directory`], failed: true }
    return script(s, files[path])
  }
  const program = Object.hasOwn(programs, name) ? programs[name] : undefined
  if (!program) return { out: [['for', 'while', 'if', 'function', 'case'].includes(name) ? `Loops and tests such as ${name} are not simulated here. Type the commands one by one.` : `-bash: ${name}: command not found`], failed: true }
  return program(job)
}

/** `execute` runs a whole line or many, `script` a file of commands, and `type` one line as typed, on a copy of the session. */
export const { execute, script, type } = bash<Session>({
  read: (s, path) => filesAt(s)[tidy(path)] ?? { wrong: 'No such file or directory' },
  write: (s, path, text, add) => { const files = filesAt(s), name = tidy(path); files[name] = (add ? files[name] ?? '' : '') + text; return undefined },
  run: start,
})
