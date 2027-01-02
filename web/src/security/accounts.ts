/**
 * Accounts and groups on a server that keeps /etc/shadow: useradd, usermod, passwd, chage, userdel and the rest. Only the
 * options that matter to who can sign in and who has administrator rights are followed. What each writes down is what
 * Ubuntu 24.04 writes to /var/log/auth.log.
 */
import { bad, lines, ok, read } from '../terminal/text'
import type { Done } from '../terminal/bash'
import { file, type Machine } from './machine'
import { TODAY, exists, homeOf, inGroup, log, shellOf } from './sshd'
import type { Program, Work } from './work'

const PASSWD = '/etc/passwd', GROUP = '/etc/group', SHADOW = '/etc/shadow'
type Rows = string[][]
const rows = (m: Machine, path: string): Rows => lines(m.files[path].text).map((l) => l.split(':'))
const put = (m: Machine, path: string, all: Rows) => { m.files[path].text = all.map((r) => `${r.join(':')}\n`).join('') }
const change = (m: Machine, path: string, name: string, work: (row: string[]) => void) => { const all = rows(m, path); for (const r of all) if (r[0] === name) work(r); put(m, path, all) }

/** A note in the log, as one of these programs writes it. */
const note = (w: Work, program: string, message: string) => log(w.session.world, message, 2400 + w.session.world.past.length + w.m.files['/var/log/auth.log'].text.length % 500, 18, program)
const mark = (w: Work, what: string) => { const { past } = w.session.world; if (!past.includes(what)) past.push(what) }
/** What the job's test leaves behind is remembered: accounts made while signed in as the account the job is about. */
const inTest = (w: Work) => w.session.user !== undefined && w.session.user === w.session.world.watched

const needRoot = (w: Work, name: string) => (w.root ? undefined : bad(`${name}: Permission denied.`))
const noUser = (name: string, user: string) => bad(`${name}: user '${user}' does not exist`)

function addMember(w: Work, user: string, group: string) {
  if (inGroup(w.m, user, group)) return
  change(w.m, GROUP, group, (r) => { r[3] = [...r[3].split(',').filter(Boolean), user].join(',') })
  note(w, 'usermod', `add '${user}' to group '${group}'`)
  note(w, 'usermod', `add '${user}' to shadow group '${group}'`)
  if (group === 'sudo' && inTest(w)) mark(w, `promoted:${user}`)
}
function removeMember(w: Work, user: string, group: string) {
  change(w.m, GROUP, group, (r) => { r[3] = r[3].split(',').filter((u) => u && u !== user).join(',') })
}
const groupsAsked = (w: Work, value: string) => { const asked = value.split(','), gone = asked.find((g) => !rows(w.m, GROUP).some((r) => r[0] === g)); return { asked, gone } }

function useradd(w: Work): Done {
  const { given, loose: [name] } = read(w.words, ['-s', '--shell', '-G', '--groups', '-c', '--comment', '-d', '--home-dir'])
  const no = needRoot(w, 'useradd')
  if (no) return no
  if (!name || !/^[a-z_][a-z0-9_-]*$/.test(name)) return bad(name ? `useradd: invalid user name '${name}'` : 'Usage: useradd [options] LOGIN')
  if (exists(w.m, name)) return bad(`useradd: user '${name}' already exists`)
  const groups = given['-G'] ?? given['--groups'], wanted = groups ? groupsAsked(w, groups) : undefined
  if (wanted?.gone) return bad(`useradd: group '${wanted.gone}' does not exist`)
  const id = Math.max(999, ...rows(w.m, PASSWD).map((r) => Number(r[2])).filter((n) => n < 60000)) + 1
  const home = given['-d'] ?? given['--home-dir'] ?? `/home/${name}`, shell = given['-s'] ?? given['--shell'] ?? '/bin/sh'
  put(w.m, PASSWD, [...rows(w.m, PASSWD), [name, 'x', `${id}`, `${id}`, given['-c'] ?? '', home, shell]])
  put(w.m, SHADOW, [...rows(w.m, SHADOW), [name, '!', `${TODAY}`, '0', '99999', '7', '', '', '']])
  put(w.m, GROUP, [...rows(w.m, GROUP), [name, 'x', `${id}`, '']])
  note(w, 'useradd', `new group: name=${name}, GID=${id}`)
  note(w, 'useradd', `new user: name=${name}, UID=${id}, GID=${id}, home=${home}, shell=${shell}, from=none`)
  if ('-m' in given || '--create-home' in given) w.m.files[`${home}/.profile`] = file('# ~/.profile', name)
  if (inTest(w)) mark(w, `made:${name}`)
  for (const g of wanted?.asked ?? []) addMember(w, name, g)
  return ok()
}

function lock(w: Work, program: string, user: string, on: boolean) {
  change(w.m, SHADOW, user, (r) => { r[1] = on ? (r[1].startsWith('!') ? r[1] : `!${r[1]}`) : r[1].replace(/^!/, '') })
  note(w, program, program === 'passwd' ? `password for '${user}' changed by 'root'` : `${on ? 'lock' : 'unlock'} user '${user}' password`)
}
/** A date as chage and usermod take it: a day since 1970, YYYY-MM-DD, or empty or -1 for never. */
function dayOf(value: string): string | undefined {
  if (value === '' || value === '-1') return ''
  if (/^\d+$/.test(value)) return value
  const at = /^\d{4}-\d\d-\d\d$/.test(value) ? Date.parse(`${value}T00:00:00Z`) : NaN
  return Number.isNaN(at) ? undefined : `${at / 86400000}`
}
const shown = (day: string) => (day ? new Date(Number(day) * 86400000).toISOString().slice(0, 10) : 'never')
function expire(w: Work, program: string, user: string, value: string): Done {
  const day = dayOf(value)
  if (day === undefined) return bad(`${program}: invalid date '${value}'`)
  change(w.m, SHADOW, user, (r) => { const before = shown(r[7]); r[7] = day; note(w, program, `change user '${user}' expiration from '${before}' to '${shown(day)}'`) })
  return ok()
}

function usermod(w: Work): Done {
  const { given, loose } = read(w.words.flatMap((x) => (x === '-aG' || x === '-Ga' ? ['-a', '-G'] : [x])), ['-G', '--groups', '-e', '--expiredate', '-s', '--shell'])
  const no = needRoot(w, 'usermod'), user = loose.at(-1)
  if (no) return no
  const unknown = Object.keys(given).find((o) => !['-a', '--append', '-G', '--groups', '-e', '--expiredate', '-s', '--shell', '-L', '--lock', '-U', '--unlock'].includes(o))
  if (unknown) return bad(`usermod: invalid option -- '${unknown.replace(/^-+/, '')}'`)
  if (!user) return bad('Usage: usermod [options] LOGIN')
  if (!exists(w.m, user)) return noUser('usermod', user)
  const groups = given['-G'] ?? given['--groups'], shell = given['-s'] ?? given['--shell'], end = given['-e'] ?? given['--expiredate']
  const locking = '-L' in given || '--lock' in given, unlocking = '-U' in given || '--unlock' in given
  if (groups === undefined && shell === undefined && end === undefined && !locking && !unlocking) return bad('usermod here does -aG, -G, -L, -U, -e and -s.')
  if (groups !== undefined) {
    const { asked, gone } = groupsAsked(w, groups)
    if (gone) return bad(`usermod: group '${gone}' does not exist`)
    // Without -a the list replaces every extra group the account had.
    if (!('-a' in given) && !('--append' in given)) for (const r of rows(w.m, GROUP)) if (!asked.includes(r[0]) && r[3].split(',').includes(user)) removeMember(w, user, r[0])
    for (const g of asked.filter(Boolean)) addMember(w, user, g)
  }
  if (shell !== undefined) { note(w, 'usermod', `change user '${user}' shell from '${shellOf(w.m, user)}' to '${shell}'`); change(w.m, PASSWD, user, (r) => { r[6] = shell }) }
  if (locking || unlocking) lock(w, 'usermod', user, locking)
  return end === undefined ? ok() : expire(w, 'usermod', user, end)
}

function passwd(w: Work): Done {
  const { given, loose: [user] } = read(w.words, []), locking = '-l' in given || '--lock' in given
  if (!locking && !('-u' in given) && !('--unlock' in given)) return bad('passwd here does -l and -u. To set a password: echo "name:password" | sudo chpasswd')
  const no = needRoot(w, 'passwd')
  if (no) return no
  if (!user || !exists(w.m, user)) return noUser('passwd', user ?? '')
  lock(w, 'passwd', user, locking)
  return ok('passwd: password expiry information changed.')
}

function chpasswd(w: Work): Done {
  const no = needRoot(w, 'chpasswd')
  if (no) return no
  const given = lines(w.input ?? '').filter(Boolean)
  if (!given.length) return bad('Give it lines of name:password, such as: echo "name:password" | sudo chpasswd')
  for (const line of given) {
    const [user, ...rest] = line.split(':')
    if (!exists(w.m, user) || !rest.length) return bad(`chpasswd: line 1: user '${user}' does not exist`)
    const accounts = (w.session.world.accounts ??= {})
    accounts[user] = rest.join(':')
    change(w.m, SHADOW, user, (r) => { r[1] = '$y$j9T$newly.set' })
    note(w, 'chpasswd', `pam_unix(chpasswd:chauthtok): password changed for ${user}`)
  }
  return ok()
}

function chage(w: Work): Done {
  const { given, loose: [user] } = read(w.words, ['-E', '--expiredate']), end = given['-E'] ?? given['--expiredate']
  const no = needRoot(w, 'chage')
  if (no) return no
  if (!user || !exists(w.m, user)) return noUser('chage', user ?? '')
  if (end !== undefined) return expire(w, 'chage', user, end)
  if (!('-l' in given)) return bad('chage here does -l and -E.')
  return ok(`Account expires\t\t\t\t\t\t: ${shown(rows(w.m, SHADOW).find((r) => r[0] === user)?.[7] ?? '')}`)
}

function remove(w: Work, program: string, user: string, withFiles: boolean): Done {
  const home = homeOf(w.m, user), groups = rows(w.m, GROUP).filter((r) => r[3].split(',').includes(user)).map((r) => r[0])
  note(w, program, `delete user '${user}'`)
  for (const g of groups) { removeMember(w, user, g); note(w, program, `delete '${user}' from group '${g}'`) }
  put(w.m, PASSWD, rows(w.m, PASSWD).filter((r) => r[0] !== user))
  put(w.m, SHADOW, rows(w.m, SHADOW).filter((r) => r[0] !== user))
  put(w.m, GROUP, rows(w.m, GROUP).filter((r) => r[0] !== user))
  if (withFiles) for (const f of Object.keys(w.m.files)) if (f.startsWith(`${home}/`)) delete w.m.files[f]
  return ok()
}
function userdel(w: Work): Done {
  const { given, loose: [user] } = read(w.words, []), no = needRoot(w, 'userdel')
  if (no) return no
  if (!user || !exists(w.m, user)) return noUser('userdel', user ?? '')
  return remove(w, 'userdel', user, '-r' in given || '--remove' in given)
}
function deluser(w: Work): Done {
  const { given, loose: [user, group] } = read(w.words, []), no = needRoot(w, 'deluser')
  if (no) return no
  if (!user || !exists(w.m, user)) return bad(`fatal: The user \`${user ?? ''}' does not exist.`)
  if (!group) return remove(w, 'userdel', user, '--remove-home' in given)
  if (!inGroup(w.m, user, group)) return bad(`fatal: The user \`${user}' is not a member of group \`${group}'.`)
  removeMember(w, user, group)
  note(w, 'gpasswd', `user ${user} removed by root from group ${group}`)
  return ok(`info: Removing user \`${user}' from group \`${group}' ...`)
}
function gpasswd(w: Work): Done {
  const { given, loose: [group] } = read(w.words, ['-d', '--delete', '-a', '--add']), out = given['-d'] ?? given['--delete'], in_ = given['-a'] ?? given['--add']
  const no = needRoot(w, 'gpasswd'), user = out ?? in_
  if (no) return no
  if (!group || !user) return bad('gpasswd here does -a <user> <group> and -d <user> <group>.')
  if (!rows(w.m, GROUP).some((r) => r[0] === group)) return bad(`gpasswd: group '${group}' does not exist in /etc/group`)
  if (!exists(w.m, user)) return noUser('gpasswd', user)
  if (in_) { addMember(w, user, group); return ok(`Adding user ${user} to group ${group}`) }
  if (!inGroup(w.m, user, group)) return bad(`gpasswd: user '${user}' is not a member of '${group}'`)
  removeMember(w, user, group)
  note(w, 'gpasswd', `user ${user} removed by root from group ${group}`)
  return ok(`Removing user ${user} from group ${group}`)
}

/** As `id` prints it, for any account of the server. */
export function idOf(m: Machine, user: string) {
  const own = rows(m, PASSWD).find((r) => r[0] === user)
  if (!own) return undefined
  const all = rows(m, GROUP), primary = all.find((g) => g[2] === own[3])
  const groups = [primary, ...all.filter((g) => g !== primary && g[3].split(',').includes(user))].filter((g) => !!g).map((g) => `${g[2]}(${g[0]})`)
  return `uid=${own[2]}(${user}) gid=${groups[0]} groups=${groups.join(',')}`
}
function getent(w: Work): Done {
  const [what, name] = w.words, path = what === 'passwd' ? PASSWD : what === 'group' ? GROUP : undefined
  if (!path) return bad('getent passwd and getent group are simulated here.')
  const found = lines(w.m.files[path].text).filter((l) => !name || l.startsWith(`${name}:`))
  return { out: found, failed: !found.length }
}

const here = (run: (w: Work) => Done): Program => ({ run, only: (m) => !!m.files[SHADOW] })
export const accountPrograms: Record<string, Program> = {
  useradd: here(useradd), usermod: here(usermod), userdel: here(userdel), deluser: here(deluser),
  passwd: here(passwd), chpasswd: here(chpasswd), chage: here(chage), gpasswd: here(gpasswd), getent: here(getent),
  adduser: here(() => bad('adduser asks its questions one by one, which is not simulated here. Use useradd, with -m for a home folder.')),
}
