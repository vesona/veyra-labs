/** The commands of the security jobs' terminal that every server has. The rest are in the files imported here. */
import { bad, lines, ok, read, textPrograms } from '../terminal/text'
import type { Done } from '../terminal/bash'
import { dkimPrograms, dnsPrograms, loadZone } from './dns'
import { packagePrograms } from './packages'
import { parcelinePrograms } from './parceline'
import { redisPrograms } from './redis'
import { accountPrograms, idOf } from './accounts'
import { HOME, USER, isAddress, isFolder, parentOf, readFile, writeFile, type Machine } from './machine'
import { begin, kinds, listeners, reboot, wrongWith } from './services'
import { homeNow, run } from './shell'
import { MAIN, YOUR_KEY, inGroup, log, signIn, sshdPrograms, turnedAway } from './sshd'
import { visit } from './sites'
import { DESK, connect, serverAt } from './world'
import { addressOf, halted, needsRoot, type Program, type Work } from './work'

const desk = (m: Machine) => m.name === DESK
const server = (m: Machine) => m.name !== DESK

const looseOf = (w: Work) => w.words.filter((x) => !x.startsWith('-') || x === '-')
const month = 'Jan  4 18:20'
const letters = (mode: string) => [...mode.slice(-3)].map((d) => `${Number(d) & 4 ? 'r' : '-'}${Number(d) & 2 ? 'w' : '-'}${Number(d) & 1 ? 'x' : '-'}`).join('')

function ls(w: Work): Done {
  const { given, loose } = read(w.words, []), typed = loose[0] ?? '.', path = w.path(typed), long = '-l' in given
  const row = (name: string, at: string) => { const f = w.m.files[at]; return f ? `-${letters(f.mode)} 1 ${f.owner.padEnd(8)} ${f.owner.padEnd(8)} ${String(f.text.length).padStart(6)} ${month} ${name}` : `drwxr-xr-x 2 root     root       4096 ${month} ${name}` }
  if (w.m.files[path]) return ok(long ? row(typed, path) : typed)
  if (!isFolder(w.m, path)) return bad(`ls: cannot access '${typed}': No such file or directory`)
  const under = path === '/' ? '/' : `${path}/`
  const names = [...new Set(Object.keys(w.m.files).filter((f) => f.startsWith(under) && f !== under).map((f) => f.slice(under.length).split('/')[0]))].filter((n) => '-a' in given || !n.startsWith('.')).sort()
  return ok(...(long ? names.map((n) => row(n, `${under}${n}`)) : names.length ? [names.join('  ')] : []))
}

/** Changes files one by one and stops at the first that fails. */
function each(w: Work, name: string, paths: string[], work: (path: string, typed: string) => string | undefined): Done {
  const wrong = paths.flatMap((p) => { const said = work(w.path(p), p); return said ? [`${name}: ${said}`] : [] })
  return wrong.length ? bad(...wrong) : ok()
}
const mayChange = (w: Work, path: string) => w.root || path.startsWith(`${HOME}/`) || path.startsWith('/tmp/')

function copy(w: Work, name: 'cp' | 'mv'): Done {
  const [a, b] = looseOf(w)
  if (!a || !b) return bad(`${name}: missing ${a ? `destination file operand after '${a}'` : 'file operand'}`)
  const from = w.path(a), text = readFile(w.m, from, w.root), into = isFolder(w.m, w.path(b)) ? `${w.path(b)}/${from.split('/').at(-1)}` : w.path(b)
  if (typeof text !== 'string') return bad(`${name}: ${text.wrong === 'Is a directory' ? `-r not specified; omitting directory '${a}'` : `cannot ${text.wrong === 'Permission denied' ? 'open' : 'stat'} '${a}'${text.wrong === 'Permission denied' ? ' for reading' : ''}: ${text.wrong}`}`)
  if (name === 'mv' && !mayChange(w, from)) return bad(`mv: cannot move '${a}' to '${b}': Permission denied`)
  if (from === into) return bad(`${name}: '${a}' and '${b}' are the same file`)
  const old = w.m.files[from], wrong = writeFile(w.m, into, text, w.root)
  if (wrong) return bad(`${name}: cannot create regular file '${b}': ${wrong}`)
  // A copy keeps the mode of what it is made from. A moved file keeps its owner too.
  w.m.files[into] = name === 'mv' ? { ...old } : { ...w.m.files[into], mode: old.mode }
  if (name === 'mv') delete w.m.files[from]
  return ok()
}

/** sed -i 's/old/new/' file, and the same without -i, which only prints. Deleting lines works too. */
function sed(w: Work): Done {
  const { given, loose } = read(w.words, ['-e']), rule = given['-e'] ?? loose.shift() ?? '', inPlace = '-i' in given
  const swap = /^(?:\/(.+?)\/)?s([/|#,])((?:\\.|(?!\2).)*)\2((?:\\.|(?!\2).)*)\2(g?)$/.exec(rule), drop = /^\/(.+)\/d$/.exec(rule)
  if (!swap && !drop) return bad("sed here does s/old/new/ and /text/d. For anything else, open the file with nano.")
  const plain = (text: string) => ('-E' in given || '-r' in given ? text : text.replace(/\\([|()+?{}])/g, '\0$1').replace(/(?<!\0)[|()+?{}]/g, '\\$&').replaceAll('\0', ''))
  let change: (line: string) => string[]
  try {
    const at = new RegExp(plain(swap?.[1] ?? drop?.[1] ?? '')), what = swap && new RegExp(plain(swap[3]), swap[5]), by = swap?.[4].replace(/\$/g, '$$$$').replace(/(?<!\\)&/g, '$$&').replace(/\\(\d)/g, '$$$1').replace(/\\(.)/g, '$1') ?? ''
    change = (line) => (!at.test(line) ? [line] : swap ? [line.replace(what!, by)] : [])
  } catch { return bad(`sed: -e expression #1, char ${rule.length}: Invalid regular expression`) }
  if (!loose.length) return ok(...lines(w.input ?? '').flatMap(change))
  const out: string[] = []
  const done = each(w, 'sed', loose, (path, typed) => {
    const text = readFile(w.m, path, w.root)
    if (typeof text !== 'string') return `can't read ${typed}: ${text.wrong}`
    const after = lines(text).flatMap(change)
    if (!inPlace) { out.push(...after); return undefined }
    // It writes a new file beside the old one, so the folder decides who may.
    if (!mayChange(w, path)) return `couldn't open temporary file ${parentOf(path)}/sedXk2p9A: Permission denied`
    w.m.files[path].text = after.map((l) => `${l}\n`).join('')
    return undefined
  })
  return done.failed ? done : ok(...out)
}

function systemctl(w: Work): Done {
  const { given, loose: [what = '', ...units] } = read(w.words, ['-n']), names = units.map((u) => u.replace(/\.service$/, '').replace(/^sshd$/, 'ssh'))
  if (what === 'daemon-reload') return ok()
  if (what === 'list-units' || what === '' || what === 'list-unit-files') return ok('UNIT                      ACTIVE   STARTS BY ITSELF', ...Object.entries(w.m.services).map(([n, s]) => `${`${n}.service`.padEnd(25)} ${(s.active ? 'active' : s.trouble ? 'failed' : 'inactive').padEnd(8)} ${s.enabled ? 'enabled' : 'disabled'}`))
  if (!names.length) return bad('Too few arguments.')
  const gone = names.find((n) => !w.m.services[n])
  if (gone) return bad(what === 'status' || what.startsWith('is-') ? `Unit ${gone}.service could not be found.` : `Failed to ${what} ${gone}.service: Unit ${gone}.service not found.`)
  if (what === 'is-active' || what === 'is-enabled') { const says = names.map((n) => { const s = w.m.services[n]; return what === 'is-active' ? (s.active ? 'active' : s.trouble ? 'failed' : 'inactive') : s.enabled ? 'enabled' : 'disabled' }); return { out: says, failed: says.some((x) => !['active', 'enabled'].includes(x)) } }
  if (what === 'status') return ok(...names.flatMap((n) => { const s = w.m.services[n]; return [
    `${s.active ? '●' : s.trouble ? '×' : '○'} ${n}.service - ${s.about}`, `     Loaded: loaded (/usr/lib/systemd/system/${n}.service; ${s.enabled ? 'enabled' : 'disabled'}; preset: enabled)`,
    `     Active: ${s.active ? 'active (running)' : s.trouble ? "failed (Result: exit-code)" : 'inactive (dead)'}`, ...(s.trouble ? ['', `Jan 04 18:20:11 ${w.m.name} ${n}[2210]: ${s.trouble}`] : [])] }))
  if (!['start', 'stop', 'restart', 'reload', 'enable', 'disable', 'try-restart', 'reload-or-restart'].includes(what)) return bad(`systemctl ${what} is not simulated here.`)
  if (!w.root) return bad(`Failed to ${what} ${names[0]}.service: Interactive authentication required.`, 'Put sudo in front of it.')
  const out: string[] = []
  let failed = false
  for (const n of names) {
    const s = w.m.services[n], now = '--now' in given
    if (what === 'enable' || what === 'disable') {
      const link = `/etc/systemd/system/multi-user.target.wants/${n}.service`
      if (s.enabled !== (what === 'enable')) out.push(what === 'enable' ? `Created symlink ${link} → /usr/lib/systemd/system/${n}.service.` : `Removed "${link}".`)
      s.enabled = what === 'enable'
      if (!now) continue
    }
    if (what === 'stop' || what === 'disable') { s.active = false; delete s.trouble; halted(w, n); continue }
    if (what === 'reload' && !kinds[n]?.reloads) { out.push(`Failed to reload ${n}.service: Job type reload is not applicable for unit ${n}.service.`); failed = true; continue }
    if (what === 'reload' && !s.active) { out.push(`${n}.service is not active, cannot reload.`); failed = true; continue }
    if ((what === 'start' || what === 'enable') && s.active) continue
    if (what === 'reload' && n === 'named') { loadZone(w.m); continue }
    // A reload with a broken file is refused, and the service goes on with what it had.
    if (what === 'reload' && wrongWith(w.m, n)) { out.push(`Job for ${n}.service failed.`, `See "systemctl status ${n}.service" and "journalctl -xeu ${n}.service" for details.`); w.m.journal.push(`${n}[2210]: ${wrongWith(w.m, n)}`); failed = true; continue }
    if (what !== 'start' && what !== 'reload') halted(w, n)
    if (!begin(w.m, n)) { out.push(`Job for ${n}.service failed because the control process exited with error code.`, `See "systemctl status ${n}.service" and "journalctl -xeu ${n}.service" for details.`); failed = true }
  }
  return { out, failed }
}
function journalctl(w: Work): Done {
  const { given, loose } = read(w.words, ['-u', '-n', '--since', '--unit', '-g']), unit = (given['-u'] ?? given['--unit'])?.replace(/\.service$/, '').replace(/^sshd$/, 'ssh')
  if (loose.length) return bad(`Failed to add match '${loose[0]}': Invalid argument`)
  const all = w.m.journal.filter((l) => !unit || l.startsWith('--') || l.startsWith(`${unit}[`) || l.includes(`${unit}.service`) || (unit === 'ssh' && l.includes(' sshd['))).filter((l) => !given['-g'] || l.includes(given['-g']))
  const shown = given['-n'] ? all.slice(-Number(given['-n'])) : all
  return ok(...(shown.length ? shown.map((l) => (l.startsWith('--') || /^[A-Z][a-z]{2} \d\d /.test(l) ? l : `Jan 04 18:20:11 ${w.m.name} ${l}`)) : ['-- No entries --']))
}

const processes: Record<string, string> = { ssh: 'sshd', apache2: 'apache2', postgresql: 'postgres', 'redis-server': 'redis-server', nginx: 'nginx', parceline: 'parceline', postfix: 'master', named: 'named' }
function ss(w: Work): Done {
  const named = w.root && w.words.some((x) => /^-\w*p/.test(x))
  return ok(`State  Recv-Q Send-Q Local Address:Port  Peer Address:Port${named ? ' Process' : ''}`,
    ...listeners(w.m).flatMap((l) => l.on.map((a) => `LISTEN 0      511    ${`${a.includes(':') ? `[${a}]` : a}:${l.port}`.padEnd(18)} ${a.includes(':') ? '[::]:*' : '0.0.0.0:*'}${named ? `         users:(("${processes[l.service] ?? l.service}",pid=${900 + l.port % 97},fd=6))` : ''}`)))
}

function ssh(w: Work): Done {
  const { given, loose } = read(w.words, ['-i', '-p', '-o', '-l']), [target, ...command] = loose
  if (!target) return bad('usage: ssh you@server')
  const [user, name] = target.includes('@') ? target.split('@') : [w.session.user ?? USER, target], m = serverAt(w.session.world, name)
  if (!m) return bad(`ssh: Could not resolve hostname ${name}: Name or service not known`)
  // A server that takes passwords can also be tried from elsewhere than the laptop, where your key is.
  const guarded = !!m.files[MAIN]
  if (!desk(w.m) && !guarded) return bad(`${user}@${name}: Permission denied (publickey).`, 'Your key is on the laptop. Type exit, and sign in from there.')
  const from = addressOf(w.m), way = connect(w.session.world, from, m, 22)
  if (guarded && typeof way !== 'object') turnedAway(w.session.world, from, user, given['-i'] === undefined ? 'password' : 'key')
  if (typeof way !== 'object') return bad(`ssh: connect to host ${name} port 22: Connection ${way === 'late' ? 'timed out' : 'refused'}`, ...(way === 'late' ? [`If you shut yourself out, the hosting company has a screen for each server: console ${m.name}`] : []))
  if (guarded) {
    // The key named with -i, or your own when you are at the laptop.
    const named = given['-i'], text = named === undefined ? undefined : readFile(w.m, w.path(named), w.root)
    const key = named === undefined ? (user === USER && desk(w.m) ? YOUR_KEY : undefined) : typeof text === 'string' ? w.session.world.keys?.[text.trim()] : undefined
    const warning = named !== undefined && typeof text !== 'string' ? [`Warning: Identity file ${named} not accessible: ${text!.wrong}.`] : []
    const answer = signIn(w.session, user, from, key)
    const done = answer.done === 'asks' ? ok() : answer.done === 'no' ? bad(answer.said) : enter(w, m, command, user)
    return { ...done, out: [...warning, ...done.out] }
  }
  if (user !== USER) return bad(`${user}@${name}: Permission denied (publickey).`)
  return enter(w, m, command)
}
function enter(w: Work, m: Machine, command: string[] = [], user = USER): Done {
  if (command.length) return bad(`Sign in first with ssh ${m.name}, then type the command there.`)
  // From a server, exit comes back to it.
  Object.assign(w.session, { before: w.session.at, at: m.name, root: false, user: user === USER ? undefined : user })
  w.session.cwd = homeNow(w.session)
  return ok(`Welcome to Ubuntu 24.04.5 LTS (GNU/Linux ${m.kernel.runs} x86_64)`, ...(m.kernel.runs !== m.kernel.next ? ['', '*** System restart required ***'] : []), '')
}

function ufw(w: Work): Done {
  const { ufw: u } = w.m, words = w.words.filter((x) => x !== '--force'), [what = 'status', ...rest] = words
  const no = needsRoot(w, 'ERROR: You need to be root to run this script')
  if (no) return no
  const show = (r: (typeof u.rules)[number]) => `${(r.port ? `${r.port}${r.proto ? `/${r.proto}` : ''}` : 'Anywhere').padEnd(26)} ${r.action.padEnd(5)} IN    ${r.from === 'any' ? 'Anywhere' : r.from}`
  if (what === 'status') return ok(`Status: ${u.on ? 'active' : 'inactive'}`, ...(u.on ? [`Default: ${u.incoming} (incoming), allow (outgoing), disabled (routed)`, '', '     To                         Action      From', '     --                         ------      ----', ...u.rules.map((r, i) => `${rest[0] === 'numbered' ? `[${String(i + 1).padStart(2)}] ` : '     '}${show(r)}`)] : []))
  if (what === 'show') return ok("Added user rules (see 'ufw status' for running firewall):", ...u.rules.map((r) => `ufw ${r.action.toLowerCase()} from ${r.from} to any${r.port ? ` port ${r.port}` : ''}${r.proto ? ` proto ${r.proto}` : ''}`))
  if (what === 'enable') {
    if (!w.words.includes('--force') && !u.on) { w.session.ask = { text: 'Command may disrupt existing ssh connections. Proceed with operation (y|n)?', line: 'sudo ufw --force enable', no: ['Aborted'] }; return ok() }
    u.on = true
    return ok('Firewall is active and enabled on system startup')
  }
  if (what === 'disable') { u.on = false; return ok('Firewall stopped and disabled on system startup') }
  if (what === 'default') { const [way] = rest; if (!['allow', 'deny', 'reject'].includes(way) || (rest[1] ?? 'incoming') !== 'incoming') return bad('Only ufw default allow, or deny, incoming is simulated here.'); u.incoming = way === 'allow' ? 'allow' : 'deny'; return ok(`Default incoming policy changed to '${way}'`, "(be sure to update your rules accordingly)") }
  const removing = what === 'delete', at = what === 'insert' ? Number(rest.shift()) - 1 : removing && /^\d+$/.test(rest[0] ?? '') ? Number(rest[0]) - 1 : undefined
  if (removing && at !== undefined) { if (!u.rules[at]) return bad(`ERROR: Could not find rule '${at + 1}'`); u.rules.splice(at, 1); return ok('Rule deleted') }
  const words2 = removing || what === 'insert' ? rest : words, rule = readRule(words2)
  if (typeof rule === 'string') return bad(rule)
  const same = u.rules.findIndex((r) => r.from === rule.from && r.port === rule.port && r.proto === rule.proto)
  if (removing) { if (same < 0 || u.rules[same].action !== rule.action) return bad('Could not delete non-existent rule'); u.rules.splice(same, 1); return ok('Rule deleted') }
  if (same >= 0) { if (u.rules[same].action === rule.action) return ok('Skipping adding existing rule'); u.rules[same] = rule; return ok(u.on ? 'Rule updated' : 'Rules updated') }
  u.rules.splice(at ?? u.rules.length, 0, rule)
  return ok(u.on ? 'Rule added' : 'Rules updated')
}
/** allow 22/tcp, allow OpenSSH, or allow from ADDRESS to any port 22 proto tcp. */
function readRule([way = '', ...rest]: string[]): Machine['ufw']['rules'][number] | string {
  if (!['allow', 'deny', 'reject'].includes(way)) return 'ERROR: Invalid syntax'
  const action = way === 'allow' ? 'ALLOW' : 'DENY', names: Record<string, number> = { OpenSSH: 22, ssh: 22, http: 80, https: 443, 'Nginx HTTP': 80, 'Nginx HTTPS': 443 }
  if (rest[0] === 'in') rest.shift()
  if (rest.length === 1 && rest[0] !== 'from') {
    const [port, proto] = rest[0].split('/'), n = names[rest[0]] ?? Number(port)
    return Number.isInteger(n) && n > 0 && n < 65536 ? { action, port: n, ...(proto || names[rest[0]] ? { proto: proto ?? 'tcp' } : {}), from: 'any' } : `ERROR: Could not find a profile matching '${rest[0]}'`
  }
  const rule: Machine['ufw']['rules'][number] = { action, from: 'any' }
  for (let i = 0; i < rest.length; i++) {
    const word = rest[i], next = rest[i + 1]
    if (word === 'from' && next && (next === 'any' || isAddress(next.split('/')[0]))) { rule.from = next; i++ } else if (word === 'to' && next) i++
    else if (word === 'port' && Number.isInteger(names[next] ?? Number(next))) { rule.port = names[next] ?? Number(next); i++ } else if (word === 'proto' && ['tcp', 'udp'].includes(next)) { rule.proto = next; i++ } else if (word === 'comment') break
    else return word === 'from' ? 'ERROR: Bad source address' : 'ERROR: Wrong number of arguments'
  }
  return rule
}

const said: Record<number, string> = { 200: 'OK', 201: 'Created', 401: 'Unauthorized', 403: 'Forbidden', 404: 'Not Found', 500: 'Internal Server Error', 502: 'Bad Gateway' }
function curl(w: Work): Done {
  const { given, loose } = read(w.words, ['-o', '--output', '-w', '--write-out', '-m', '--max-time', '-H', '--header', '-X', '--request', '-d', '--data', '-u'])
  if (!loose.length) return bad("curl: try 'curl --help' for more information")
  let url: URL
  try { url = new URL(/^\w+:\/\//.test(loose[0]) ? loose[0] : `http://${loose[0]}`) } catch { return bad('curl: (3) URL rejected: Malformed input to a URL function') }
  // new URL already works out /../, as curl does.
  const local = ['localhost', '127.0.0.1'].includes(url.hostname), port = Number(url.port || (url.protocol === 'https:' ? 443 : 80)), quiet = '-s' in given && !('-S' in given)
  const m = local ? w.m : serverAt(w.session.world, url.hostname) ?? byName(w, url.hostname)
  if (!m) return bad(...(quiet ? [] : [`curl: (6) Could not resolve host: ${url.hostname}`]))
  const method = given['-X'] ?? given['--request'] ?? ('-d' in given || '--data' in given ? 'POST' : '-I' in given ? 'HEAD' : 'GET')
  const page = visit(w.session.world, { from: local ? '127.0.0.1' : addressOf(w.m), to: m, port, path: url.pathname + url.search, method, token: /token\s*[:=]?\s*(\S+)$/i.exec(given['-H'] ?? given['--header'] ?? '')?.[1] })
  if (page === 'late') return bad(...(quiet ? [] : [`curl: (28) Failed to connect to ${url.hostname} port ${port} after 135021 ms: Couldn't connect to server`]))
  if (page === 'refused') return bad(...(quiet ? [] : [`curl: (7) Failed to connect to ${url.hostname} port ${port} after 2 ms: Couldn't connect to server`]))
  const head = [`HTTP/1.1 ${page.status} ${said[page.status] ?? ''}`, `Server: ${page.server}`, ''], file = given['-o'] ?? given['--output'], format = given['-w'] ?? given['--write-out']
  if ('-f' in given && page.status >= 400) return bad(...(quiet ? [] : [`curl: (22) The requested URL returned error: ${page.status}`]))
  if (file && file !== '/dev/null') { const wrong = writeFile(w.m, w.path(file), `${page.body}\n`, w.root); if (wrong) return bad(`curl: (23) Failure writing output to destination`) }
  return ok(...(file ? [] : method === 'HEAD' && '-I' in given ? head : [...('-i' in given || '-v' in given ? head : []), ...lines(page.body)]), ...(format ? lines(format.replaceAll('%{http_code}', String(page.status)).replaceAll('\\n', '\n')) : []))
}
/** The public names of the companies' sites. */
const byName = (w: Work, name: string) => serverAt(w.session.world, ({ 'shop.marlowprints.example': 'web-1', 'track.kestrel.example': 'track-1' } as Record<string, string>)[name] ?? '')

function nc(w: Work): Done {
  const { loose: [name, port] } = read(w.words, ['-w']), m = name === 'localhost' || name === '127.0.0.1' ? w.m : serverAt(w.session.world, name ?? '')
  if (!name || !Number(port)) return bad('usage: nc -zv [-w seconds] <server> <port>')
  if (!m) return bad(`nc: getaddrinfo for host "${name}" port ${port}: Name or service not known`)
  const way = connect(w.session.world, m === w.m ? '127.0.0.1' : addressOf(w.m), m, Number(port))
  return typeof way === 'object' ? ok(`Connection to ${name} ${port} port [tcp/*] succeeded!`) : bad(`nc: connect to ${name} port ${port} (tcp) ${way === 'late' ? 'timed out: Operation now in progress' : 'failed: Connection refused'}`)
}

function sudo(w: Work): Done {
  const [name, ...rest] = w.words[0] === '-u' && w.words[1] === 'root' ? w.words.slice(2) : w.words
  if (desk(w.m)) return bad('You have no administrator rights on this laptop. The work is on the servers.')
  if (!name) return bad('usage: sudo command')
  const shellAsked = ['-i', '-s', 'su', 'bash'].includes(name)
  if (!shellAsked && name.startsWith('-')) return bad(`sudo ${name} is not simulated here.`)
  // A server that keeps /etc/shadow writes down every use of sudo, and lets only the sudo group use it.
  if (w.m.files['/etc/shadow'] && !w.root) {
    const user = w.session.user ?? USER, may = inGroup(w.m, user, 'sudo')
    const command = shellAsked ? '/bin/bash' : [`${['useradd', 'usermod', 'userdel', 'chpasswd', 'deluser', 'adduser', 'ufw', 'sshd', 'reboot'].includes(name) ? '/usr/sbin' : '/usr/bin'}/${name}`, ...rest].join(' ')
    log(w.session.world, `${user.padStart(8)} : ${may ? '' : 'user NOT in sudoers ; '}TTY=pts/0 ; PWD=${w.session.cwd} ; USER=root ; COMMAND=${command}`, undefined, 18, 'sudo')
    if (!may) return bad(`${user} is not in the sudoers file.`)
  }
  if (shellAsked) { w.session.root = true; return ok() }
  return run(w.session, [name, ...rest], w.input, true)
}
const exit = (w: Work): Done => {
  if (w.session.root) { w.session.root = false; return ok('exit') }
  if (!w.session.at) return bad('This is your own laptop. There is nothing to sign out of.')
  const name = w.session.at
  Object.assign(w.session, { at: w.session.before, before: undefined, user: undefined })
  w.session.cwd = HOME
  return ok('logout', `Connection to ${name} closed.`)
}

/** Commands that only root may use, with what they say to anybody else. */
const asRoot = (message: string, work: (w: Work) => Done) => (w: Work) => needsRoot(w, message) ?? work(w)
const all = (work: (w: Work) => Done, only?: Program['only']): Program => ({ run: work, only })

export const programs: Record<string, Program> = {
  ...Object.fromEntries(Object.entries(textPrograms<Work>((w, path) => readFile(w.m, w.path(path), w.root))).map(([name, work]) => [name, all(work)])),
  ls: all(ls), ll: all((w) => ls({ ...w, words: ['-l', ...w.words] })),
  cd: all((w) => { const to = w.words[0] ? w.path(w.words[0]) : homeNow(w.session); if (!isFolder(w.m, to)) return bad(`-bash: cd: ${w.words[0]}: ${w.m.files[to] ? 'Not a directory' : 'No such file or directory'}`); w.session.cwd = to; return ok() }),
  pwd: all((w) => ok(w.session.cwd)),
  mkdir: all((w) => each(w, 'mkdir', looseOf(w), (path, typed) => { if (isFolder(w.m, path)) return w.words.includes('-p') ? undefined : `cannot create directory '${typed}': File exists`; if (!mayChange(w, path)) return `cannot create directory '${typed}': Permission denied`; w.m.files[`${path}/`] = { text: '', owner: w.root ? 'root' : USER, mode: '755' }; return undefined })),
  rm: all((w) => each(w, 'rm', looseOf(w), (path, typed) => {
    const inside = Object.keys(w.m.files).filter((f) => f.startsWith(`${path}/`)), whole = w.words.some((x) => /^-\w*r/i.test(x))
    if (inside.length && !whole) return `cannot remove '${typed}': Is a directory`
    if (!w.m.files[path] && !inside.length) return w.words.some((x) => /^-\w*f/.test(x)) ? undefined : `cannot remove '${typed}': No such file or directory`
    if (!mayChange(w, path)) return `cannot remove '${typed}': Permission denied`
    for (const f of [path, ...inside]) delete w.m.files[f]
    return undefined
  })),
  cp: all((w) => copy(w, 'cp')), mv: all((w) => copy(w, 'mv')),
  touch: all((w) => each(w, 'touch', looseOf(w), (path, typed) => { const wrong = w.m.files[path] ? undefined : writeFile(w.m, path, '', w.root); return wrong && `cannot touch '${typed}': ${wrong}` })),
  tee: all((w) => { const add = w.words.includes('-a'), done = each(w, 'tee', looseOf(w), (path, typed) => { const wrong = writeFile(w.m, path, (add ? w.m.files[path]?.text ?? '' : '') + (w.input ?? ''), w.root); return wrong && `${typed}: ${wrong}` }); return { out: [...lines(w.input ?? ''), ...done.out], failed: done.failed } }),
  chmod: all((w) => { const [mode = '', ...paths] = looseOf(w).length ? w.words.filter((x) => !x.startsWith('-') || /^-[rwx]+$/.test(x)) : []; return each(w, 'chmod', paths, (path, typed) => {
    const f = w.m.files[path]
    if (!f) return `cannot access '${typed}': No such file or directory`
    if (!w.root && f.owner !== USER) return `changing permissions of '${typed}': Operation not permitted`
    const next = newMode(f.mode, mode)
    if (!next) return `invalid mode: '${mode}'`
    f.mode = next
    return undefined
  }) }),
  chown: all((w) => { const [who = '', ...paths] = looseOf(w); return each(w, 'chown', paths, (path, typed) => { const f = w.m.files[path]; if (!f) return `cannot access '${typed}': No such file or directory`; if (!w.root) return `changing ownership of '${typed}': Operation not permitted`; f.owner = who.split(':')[0] || f.owner; return undefined }) }),
  sed: all(sed),
  nano: all((w) => {
    const path = looseOf(w)[0]
    if (!path) return bad('Name the file to open, such as nano notes.txt.')
    const at = w.path(path), text = readFile(w.m, at, w.root)
    if (typeof text !== 'string' && text.wrong !== 'No such file or directory') return bad(`${path}: ${text.wrong}`)
    // The editor would only find out when it saves. Said at once, nothing typed is lost.
    const probe = structuredClone(w.m), wrong = writeFile(probe, at, '', w.root)
    if (wrong) return bad(`${path}: ${wrong}. You could read it but not save it. Open it with sudo nano.`)
    w.session.editing = at
    return ok()
  }),
  sudo: all(sudo),
  exit: all(exit), logout: all(exit),
  ssh: all(ssh),
  console: all((w) => { const m = serverAt(w.session.world, w.words[0] ?? ''); return m ? enter(w, m) : bad('Name a server, such as console web-1. It opens its own screen, past every firewall.') }, desk),
  whoami: all((w) => ok(w.root ? 'root' : w.session.user ?? USER)), hostname: all((w) => ok(w.m.name)),
  id: all((w) => {
    const asked = looseOf(w)[0] ?? (w.root ? 'root' : w.session.user ?? USER), found = w.m.files['/etc/group'] ? idOf(w.m, asked) : undefined
    if (found) return ok(found)
    if (asked !== 'root' && asked !== USER) return bad(`id: ‘${asked}’: no such user`)
    return ok(asked === 'root' ? 'uid=0(root) gid=0(root) groups=0(root)' : `uid=1000(${USER}) gid=1000(${USER}) groups=1000(${USER}),27(sudo)`)
  }),
  uname: all((w) => ok(w.words[0] === '-r' ? w.m.kernel.runs : w.words[0] === '-a' ? `Linux ${w.m.name} ${w.m.kernel.runs} #163-Ubuntu SMP PREEMPT_DYNAMIC x86_64 x86_64 x86_64 GNU/Linux` : 'Linux')),
  curl: all(curl), nc: all(nc),
  ping: all(() => bad('Many networks drop ping, so it says little here. Try the port itself, with nc -zv or curl.')),
  systemctl: all(systemctl, server), journalctl: all(journalctl, server), ss: all(ss, server), ufw: all(ufw, server),
  reboot: all(asRoot('Call to Reboot failed: Interactive authentication required.', (w) => {
    const name = w.m.name
    for (const [n, s] of Object.entries(w.m.services)) if (s.active) halted(w, n)
    reboot(w.m)
    Object.assign(w.session, { at: undefined, before: undefined, user: undefined, root: false, cwd: HOME })
    return ok('Broadcast message from root: The system will reboot now!', `Connection to ${name} closed by remote host.`, 'It is back after a minute.')
  }), server),
  shutdown: all((w) => (w.words[0] === '-r' ? run(w.session, ['reboot'], undefined, w.root) : bad('Only shutdown -r now is simulated here. A server that is off cannot be reached.')), server),
  nginx: all(asRoot('nginx: [alert] could not open error log file: open() "/var/log/nginx/error.log" failed (13: Permission denied)', (w) => {
    if (w.words[0] === '-s' && w.words[1] === 'reload') return run(w.session, ['systemctl', 'reload', 'nginx'], undefined, true)
    if (w.words[0] !== '-t') return bad('nginx -t checks the settings, and nginx -s reload loads them.')
    const wrong = wrongWith(w.m, 'nginx')
    return wrong ? bad(wrong, 'nginx: configuration file /etc/nginx/nginx.conf test failed') : ok('nginx: the configuration file /etc/nginx/nginx.conf syntax is ok', 'nginx: configuration file /etc/nginx/nginx.conf test is successful')
  }), (m) => !!m.services.nginx),
  ...Object.fromEntries(['vi', 'vim', 'vim.tiny'].map((name) => [name, all((w: Work) => run(w.session, ['nano', ...w.words], undefined, w.root))])),
  ...packagePrograms, ...redisPrograms, ...parcelinePrograms, ...dnsPrograms, ...dkimPrograms, ...sshdPrograms, ...accountPrograms,
}

/** 640, u=rw,g=r,o= or go-r: the mode a file gets. */
function newMode(had: string, asked: string): string | undefined {
  if (/^[0-7]{3,4}$/.test(asked)) return asked.slice(-3)
  const digits = [...had.slice(-3)].map(Number)
  for (const part of asked.split(',')) {
    const found = /^([ugoa]*)([-+=])([rwx]*)$/.exec(part)
    if (!found) return undefined
    const bits = [...found[3]].reduce((n, c) => n | { r: 4, w: 2, x: 1 }[c as 'r' | 'w' | 'x'], 0)
    for (const [i, who] of ['u', 'g', 'o'].entries()) if (!found[1] || found[1].includes('a') || found[1].includes(who)) digits[i] = found[2] === '=' ? bits : found[2] === '+' ? digits[i] | bits : digits[i] & ~bits
  }
  return digits.join('')
}
