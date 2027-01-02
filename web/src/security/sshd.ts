/**
 * The SSH server of the job about guessed passwords: how OpenSSH reads its settings, who may sign in, what it writes
 * down, and the password prompt. Only the keywords that decide who may sign in here are followed.
 */
import { bad, ok } from '../terminal/text'
import { OFFICE, STRANGERS, USER, within, type Machine } from './machine'
import type { Program, Session } from './work'
import { connect, type World } from './world'

export const MAIN = '/etc/ssh/sshd_config', DROPS = '/etc/ssh/sshd_config.d/', AUTH = '/var/log/auth.log'
export const TESTBOX = '198.51.100.23', SERVER = 'files-1'
/** The account with a password that can be guessed: the office scanner's. */
export const WEAK = 'scans'
export const GOT_IN = 'got-in', REFUSED = 'refused-after'

export const configFiles = (m: Machine) => Object.keys(m.files).filter((f) => f === MAIN || (f.startsWith(DROPS) && f.endsWith('.conf'))).sort()

type Settings = Record<string, string[]>
type Block = { match: [string, string][]; set: Settings }
type Config = { global: Settings; blocks: Block[]; error?: string }

const simulated = ['passwordauthentication', 'pubkeyauthentication', 'kbdinteractiveauthentication', 'permitrootlogin', 'allowusers', 'denyusers', 'maxauthtries', 'x11forwarding', 'usepam', 'printmotd', 'acceptenv', 'subsystem']
const real = ['port', 'listenaddress', 'allowgroups', 'denygroups', 'authenticationmethods', 'logingracetime', 'maxstartups', 'persourcepenalties', 'usedns', 'ciphers', 'macs', 'kexalgorithms', 'authorizedkeysfile', 'permitemptypasswords', 'clientaliveinterval', 'banner', 'syslogfacility', 'loglevel', 'hostkey']
const yesNo = ['passwordauthentication', 'pubkeyauthentication', 'kbdinteractiveauthentication', 'x11forwarding', 'usepam', 'printmotd']

/** Reads the files as sshd does: the first value of a keyword counts, and a Match block wins over what stands outside. */
export function readConfig(files: Record<string, string>): Config {
  const config: Config = { global: {}, blocks: [] }
  const wrong = (said: string) => { config.error ??= said }
  const read = (path: string, inside?: Block) => {
    let block = inside
    for (const [n, line] of (files[path] ?? '').split('\n').entries()) {
      const found = /^\s*([A-Za-z]\w*)(?:\s*=\s*|\s+)?(.*?)\s*$/.exec(line.replace(/(^|\s)#.*$/, ''))
      if (!found) { if (line.trim() && !line.trim().startsWith('#')) wrong(`${path}: line ${n + 1}: Bad configuration option: ${line.trim().split(/\s+/)[0]}`); continue }
      const key = found[1].toLowerCase(), value = found[2].replace(/^"(.*)"$/, '$1'), at = `${path}: line ${n + 1}:`
      if (key === 'include') {
        const under = value.endsWith('*.conf') ? value.slice(0, -6) : undefined
        for (const file of Object.keys(files).sort()) if (under !== undefined ? file.startsWith(under) && file.endsWith('.conf') : file === value) read(file, block)
      } else if (key === 'match') {
        const words = value.split(/\s+/), match: [string, string][] = []
        if (words[0]?.toLowerCase() !== 'all') {
          for (let i = 0; i < words.length; i += 2) {
            const what = words[i].toLowerCase()
            if (!['user', 'address'].includes(what) || !words[i + 1]) wrong(`${at} Unsupported Match attribute ${words[i]} (here: User, Address or all)`)
            else match.push([what, words[i + 1]])
          }
        }
        block = { match, set: {} }
        config.blocks.push(block)
      } else if (!simulated.includes(key)) wrong(`${at} ${real.includes(key) ? `${found[1]} is not simulated here.` : `Bad configuration option: ${found[1]}`}`)
      else if (!value) wrong(`${at} missing argument.`)
      else if (yesNo.includes(key) && !['yes', 'no'].includes(value.toLowerCase())) wrong(`${at} unsupported option "${value}".`)
      else if (block && ['usepam', 'printmotd', 'acceptenv', 'subsystem'].includes(key)) wrong(`${at} Directive '${found[1]}' is not allowed within a Match block`)
      else {
        const set = block?.set ?? config.global
        if (key === 'allowusers' || key === 'denyusers') (set[key] ??= []).push(...value.split(/\s+/))
        else set[key] ??= [value.toLowerCase()]
      }
    }
  }
  read(MAIN)
  return config
}

/** A list such as 10.0.0.0/8,!10.0.0.5: one of them fits, and none of those with ! does. */
function fits(list: string, test: (pattern: string) => boolean) {
  const all = list.split(',')
  return !all.some((p) => p.startsWith('!') && test(p.slice(1))) && all.some((p) => !p.startsWith('!') && test(p))
}
const glob = (pattern: string, value: string) => new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*').replaceAll('?', '.')}$`).test(value)
const fromFits = (pattern: string, from: string) => (pattern.includes('/') ? within(from, pattern) : glob(pattern, from))

/** What counts for one user coming from one address. Without them, no Match block counts, as with sshd -T. */
export function effective(config: Config, user?: string, from?: string) {
  const set: Settings = {}
  for (const b of config.blocks) {
    const holds = b.match.every(([what, list]) => (what === 'user' ? !!user && fits(list, (p) => glob(p, user)) : !!from && fits(list, (p) => fromFits(p, from))))
    if (holds && (user || from)) for (const [key, value] of Object.entries(b.set)) set[key] ??= value
  }
  for (const [key, value] of Object.entries(config.global)) set[key] ??= value
  const one = (key: string, otherwise: string) => set[key]?.[0] ?? otherwise
  return {
    password: one('passwordauthentication', 'yes') === 'yes', pubkey: one('pubkeyauthentication', 'yes') === 'yes',
    root: one('permitrootlogin', 'prohibit-password'), tries: one('maxauthtries', '6'), allow: set.allowusers ?? [], deny: set.denyusers ?? [], one,
  }
}
export function allowed(e: ReturnType<typeof effective>, user: string, from: string) {
  const named = (pattern: string) => { const [who, where] = pattern.split('@'); return glob(who, user) && (where === undefined || fromFits(where, from)) }
  return !e.deny.some(named) && (!e.allow.length || e.allow.some(named))
}
const liveOf = (m: Machine) => readConfig(m.services.ssh.live)
const reachable = (w: World, m: Machine, from: string) => typeof connect(w, from, m, 22) === 'object'

/** Whether a password sign-in for this account, from this address, would get as far as being checked. */
export function takesPassword(w: World, user: string, from: string) {
  const m = w.machines[SERVER]
  if (!reachable(w, m, from)) return false
  const e = effective(liveOf(m), user, from)
  return e.password && allowed(e, user, from)
}
/** Somebody on the internet can try the weak password. */
export const guessable = (w: World) => [TESTBOX, ...STRANGERS].some((from) => takesPassword(w, WEAK, from))
export const keySignIn = (w: World) => {
  const m = w.machines[SERVER], e = effective(liveOf(m), USER, OFFICE)
  return reachable(w, m, OFFICE) && e.pubkey && allowed(e, USER, OFFICE)
}

/* What it writes down: the same line in /var/log/auth.log and in the journal. */

const month = ['Jan', 'Feb'], two = (n: number) => String(n).padStart(2, '0')
/** Writes a line, a few seconds after the last one of that day. `hour` is used for the first of the day. */
export function log(w: World, message: string, pid: number, hour = 18) {
  const m = w.machines[SERVER], day = 4 + w.steps, date = `2027-01-${two(day)}`
  const last = m.files[AUTH].text.split('\n').filter((l) => l.startsWith(date)).at(-1)?.slice(11, 19)
  const [h, min, s] = (last ?? '00:00:00').split(':').map(Number)
  const at = Math.max(h * 3600 + min * 60 + s + 3, hour * 3600 + 20 * 60)
  const time = `${two(Math.floor(at / 3600))}:${two(Math.floor(at / 60) % 60)}:${two(at % 60)}`
  m.files[AUTH].text += `${date}T${time}+00:00 ${SERVER} sshd[${pid}]: ${message}\n`
  m.journal.push(`${month[0]} ${two(day)} ${time} ${SERVER} sshd[${pid}]: ${message}`)
}
/** The lines of /var/log/auth.log as the log search takes them. */
export const sshLines = (m: Machine) => m.files[AUTH].text.split('\n').flatMap((line) => {
  const found = /^(\S+) (\S+) sshd\[(\d+)\]: (.*)$/.exec(line)
  return found ? [{ time: found[1], computer: found[2], processId: Number(found[3]), message: found[4] }] : []
})
const connection = (w: World) => { const n = w.machines[SERVER].files[AUTH].text.split('\n').length; return { pid: 2100 + n * 3, port: 40000 + ((n * 137) % 20000) } }

/* Signing in. */

export type Login = { user: string; from: string; left: number; pid: number; port: number }
const exists = (m: Machine, user: string) => m.files['/etc/passwd'].text.split('\n').some((l) => l.startsWith(`${user}:`))
const noted = (w: World, what: string) => { if (!w.past.includes(what)) w.past.push(what) }
/** An attempt from the test box that did not get in, once strangers can no longer guess, is the check that it is closed. */
export const turnedAway = (w: World, from: string) => { if (from === TESTBOX && !guessable(w)) noted(w, REFUSED) }

/** Somebody connects. It ends at once, or asks for a password. `key` is set where the right key is at hand. */
export function signIn(s: Session, user: string, from: string, key: boolean): { done: 'in' } | { done: 'asks' } | { done: 'no'; said: string } {
  const w = s.world, m = w.machines[SERVER], e = effective(liveOf(m), user, from), { pid, port } = connection(w)
  const may = allowed(e, user, from), known = exists(m, user) && may, who = `${known ? 'authenticating' : 'invalid'} user ${user} ${from} port ${port} [preauth]`
  if (key && e.pubkey && known) { log(w, `Accepted publickey for ${user} from ${from} port ${port} ssh2`, pid); return { done: 'in' } }
  if (!exists(m, user)) log(w, `Invalid user ${user} from ${from} port ${port}`, pid)
  else if (!may) log(w, `User ${user} from ${from} not allowed because not listed in AllowUsers`, pid)
  if (!e.password) { log(w, `Connection closed by ${who}`, pid); turnedAway(w, from); return { done: 'no', said: `${user}@${SERVER}: Permission denied (publickey).` } }
  s.login = { user, from, left: 3, pid, port }
  return { done: 'asks' }
}
/** The answer to the password prompt. */
export function password(s: Session, typed: string): string[] {
  const w = s.world, m = w.machines[SERVER], login = s.login!, { user, from, pid, port } = login, e = effective(liveOf(m), user, from)
  const known = exists(m, user) && allowed(e, user, from), name = known ? user : `invalid user ${user}`
  const right = known && e.password && (user !== 'root' || e.root === 'yes') && w.accounts?.[user] === typed
  log(w, `${right ? 'Accepted' : 'Failed'} password for ${name} from ${from} port ${port} ssh2`, pid)
  if (right) {
    delete s.login
    if (from === TESTBOX) noted(w, GOT_IN)
    log(w, `Received disconnect from ${from} port ${port}:11: disconnected by user`, pid)
    log(w, `Disconnected from user ${user} ${from} port ${port}`, pid)
    return [`Welcome to Ubuntu 24.04.5 LTS (GNU/Linux ${m.kernel.runs} x86_64)`, '', `You are in, as ${user}. A test stops here.`, `Connection to ${SERVER} closed.`]
  }
  turnedAway(w, from)
  if (--login.left > 0) return ['Permission denied, please try again.']
  delete s.login
  log(w, `Connection closed by ${known ? 'authenticating' : 'invalid'} user ${user} ${from} port ${port} [preauth]`, pid)
  return [`${user}@${SERVER}: Permission denied (publickey,password).`]
}

/** sshd -t checks the files, and sshd -T prints what counts. */
export const sshdPrograms: Record<string, Program> = {
  sshd: {
    only: (m) => !!m.files[MAIN],
    run: (w) => {
      if (!w.root) return bad('sshd: no hostkeys available -- exiting.')
      const [flag, ...rest] = w.words
      if (flag !== '-t' && flag !== '-T') return bad('sshd -t checks the settings, and sshd -T prints the ones that count.')
      const config = readConfig(Object.fromEntries(configFiles(w.m).map((f) => [f, w.m.files[f].text])))
      if (config.error) return bad(config.error, `${config.error.split(':')[0]}: terminating, 1 bad configuration options`)
      if (flag === '-t') return ok()
      const asked = Object.fromEntries((rest[0] === '-C' ? rest[1] ?? '' : '').split(',').map((p) => p.split('=')))
      const e = effective(config, asked.user, asked.addr)
      return ok('port 22', `permitrootlogin ${e.root === 'prohibit-password' ? 'without-password' : e.root}`, `pubkeyauthentication ${e.one('pubkeyauthentication', 'yes')}`,
        `passwordauthentication ${e.one('passwordauthentication', 'yes')}`, `kbdinteractiveauthentication ${e.one('kbdinteractiveauthentication', 'yes')}`,
        `usepam ${e.one('usepam', 'no')}`, `x11forwarding ${e.one('x11forwarding', 'no')}`, `maxauthtries ${e.tries}`,
        ...e.allow.map((a) => `allowusers ${a}`), ...e.deny.map((a) => `denyusers ${a}`))
    },
  },
}
