/** The programs of the cloud jobs' terminal, on the laptop and on the servers. */
import { decide } from './access'

import { aws as awsCommand } from './cli'
import { REGION, distributionArn, imageOf, named, roleOf, subnetOf, type Instance } from './model'
import { reach, type End } from './reach'
import { OFFICE, execute, tidy, type Done, type Job, type Session } from './shell'

const ok = (...out: string[]): Done => ({ out })
const bad = (...out: string[]): Done => ({ out, failed: true })
const lines = (text: string) => (text ? text.replace(/\n$/, '').split('\n') : [])
/** Where a program's packets start: a server, or the office's own address. */
const from = (j: Job): End => j.server ?? OFFICE
const isAddress = (text: string) => /^\d+\.\d+\.\d+\.\d+$/.test(text) && text.split('.').every((n) => Number(n) < 256)
/** Any address that is not ours stands for the rest of the internet. */
const ELSEWHERE = '192.0.2.10'
const reachesInternet = (j: Job) => !j.server || reach(j.session.desk.cloud, j.server, ELSEWHERE, 443).open

/** Splits options that take a value from what stands alone. */
function read(words: string[], withValue: string[]) {
  const given: Record<string, string> = {}, loose: string[] = []
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    if (!w.startsWith('-') || w === '-') loose.push(w)
    else if (withValue.includes(w)) given[w] = words[++i] ?? ''
    else if (w.startsWith('--') || w.length === 2) given[w] = ''
    // -zv is -z and -v, and -w3 is -w 3.
    else if (withValue.includes(w.slice(0, 2))) given[w.slice(0, 2)] = w.slice(2)
    else for (const c of w.slice(1, -1)) given[`-${c}`] = ''
    if (!w.startsWith('--') && w.startsWith('-') && w.length > 2 && !withValue.includes(w.slice(0, 2))) { const last = `-${w.at(-1)}`; given[last] = withValue.includes(last) ? words[++i] ?? '' : '' }
  }
  return { given, loose }
}

const aws = (j: Job): Done => {
  const { cloud } = j.session.desk
  const local = !j.words[0] || j.words.includes('help') || j.words[0] === '--version' || j.words[0] === 'configure'
  if (local || !j.server) return awsCommand({ cloud, files: j.files, caller: { kind: 'admin' } }, j.words)
  const role = roleOf(cloud, j.server)
  if (!role) return bad('', 'Unable to locate credentials. You can configure credentials by running "aws configure".')
  const service = j.words.find((w) => /^[a-z0-9]+$/.test(w)) ?? 's3', host = service === 'iam' ? 'iam' : `${service.replace('api', '')}.${REGION}`
  if (!reachesInternet(j)) return bad('', `Connect timeout on endpoint URL: "https://${host}.amazonaws.com/"`)
  return awsCommand({ cloud, files: j.files, caller: { kind: 'role', role, session: j.server.id } }, j.words)
}

type Page = { status: number; type: string; body: string }
const refused: Page = { status: 403, type: 'application/xml', body: '<?xml version="1.0" encoding="UTF-8"?>\n<Error><Code>AccessDenied</Code><Message>Access Denied</Message></Error>' }

/** The site on a server. It has its numbers from the database, so it needs that to answer. */
export function site(s: Session['desk'], server: Instance): Page | undefined {
  const { site: shown } = imageOf(server)
  if (!shown) return
  const page = (status: number, text: string): Page => ({ status, type: 'text/html', body: `<html>\n<h1>${shown.title}</h1>\n<p>${text}</p>\n</html>` })
  const vpc = subnetOf(s.cloud, server).vpc
  const database = s.cloud.instances.find((i) => i.state !== 'terminated' && i.tags.Name === shown.database && subnetOf(s.cloud, i).vpc === vpc)
  return database && reach(s.cloud, server, database.privateIp, 5432).answers ? page(200, shown.shows) : page(500, 'The database does not answer.')
}

/** A file in a bucket, asked for by its web address: straight from S3, or through CloudFront. */
export function fetched(desk: Session['desk'], url: URL, ip: string): Page | undefined {
  const { cloud } = desk, key = decodeURIComponent(url.pathname.slice(1))
  const through = cloud.distributions.find((d) => [d.alias, d.domain].includes(url.hostname))
  const direct = /^(.+)\.s3[.-](?:eu-west-2\.)?amazonaws\.com$/.exec(url.hostname)?.[1]
  const name = through?.bucket ?? direct
  if (name === undefined) return
  const bucket = cloud.buckets.find((b) => b.name === name)
  if (!bucket) return { status: 404, type: 'application/xml', body: refused.body.replace('AccessDenied', 'NoSuchBucket').replace('Access Denied', 'The specified bucket does not exist') }
  const caller = through ? { kind: 'service' as const, service: 'cloudfront.amazonaws.com', source: distributionArn(through.id) } : { kind: 'nobody' as const, ip }
  const may = (action: string, resource: string) => decide(cloud, { caller, action, resource }, bucket) === 'allowed'
  if (!may('s3:GetObject', `arn:aws:s3:::${name}/${key}`)) return refused
  const found = bucket.objects[key]
  if (found) return { status: 200, type: found.type, body: found.body }
  return may('s3:ListBucket', `arn:aws:s3:::${name}`) ? { status: 404, type: 'application/xml', body: refused.body.replace('AccessDenied', 'NoSuchKey').replace('Access Denied', 'The specified key does not exist.') } : refused
}

const said: Record<number, string> = { 200: 'OK', 403: 'Forbidden', 404: 'Not Found', 500: 'Internal Server Error' }
const curl = (j: Job): Done => {
  const { given, loose } = read(j.words, ['-o', '--output', '-w', '--write-out', '-m', '--max-time', '--connect-timeout', '-H', '--header', '-X', '--request', '-A']), { desk } = j.session
  if (!loose.length) return bad("curl: try 'curl --help' for more information")
  let url: URL
  try { url = new URL(/^\w+:\/\//.test(loose[0]) ? loose[0] : `http://${loose[0]}`) } catch { return bad('curl: (3) URL rejected: Malformed input to a URL function') }
  if (!['http:', 'https:'].includes(url.protocol)) return bad(`curl: (1) Protocol "${url.protocol.slice(0, -1)}" not supported`)
  const host = url.hostname, port = Number(url.port || (url.protocol === 'https:' ? 443 : 80)), wait = given['-m'] ?? given['--max-time'] ?? given['--connect-timeout'], quiet = '-s' in given && !('-S' in given)
  const late = bad(...(quiet ? [] : [wait ? `curl: (28) Connection timed out after ${Number(wait) * 1000 + 2} milliseconds` : `curl: (28) Failed to connect to ${host} port ${port} after 135021 ms: Couldn't connect to server`]))
  let page: Page | undefined
  if (isAddress(host) || host === 'localhost') {
    const way = host === 'localhost' ? (j.server ? { open: true, answers: imageOf(j.server).listens.includes(port), server: j.server } : { open: true, answers: false, server: undefined }) : reach(desk.cloud, from(j), host, port)
    if (!way.open) return late
    page = way.server && way.answers && port === 80 ? site(desk, way.server) : undefined
    if (!way.answers) return bad(...(quiet ? [] : [`curl: (7) Failed to connect to ${host} port ${port} after 2 ms: Couldn't connect to server`]))
    if (!page) return bad(...(quiet ? [] : ['curl: (52) Empty reply from server']))
  } else {
    const ip = j.server ? j.server.publicIp ?? ELSEWHERE : OFFICE
    page = host === 'checkip.amazonaws.com' ? { status: 200, type: 'text/plain', body: outsideAddress(j) ?? '' } : fetched(desk, url, ip)
    if (!page) return bad(...(quiet ? [] : [`curl: (6) Could not resolve host: ${host}`]))
    if (!reachesInternet(j)) return late
  }
  const head = [`HTTP/1.1 ${page.status} ${said[page.status]}`, `Content-Type: ${page.type}`, `Content-Length: ${page.body.length}`, ''], file = given['-o'] ?? given['--output'], format = given['-w'] ?? given['--write-out']
  if (('-f' in given || '--fail' in given) && page.status >= 400) return bad(...(quiet ? [] : [`curl: (22) The requested URL returned error: ${page.status}`]))
  const shown = '-I' in given || '--head' in given ? head : [...('-i' in given || '-v' in given ? head : []), ...lines(page.body)]
  if (file && file !== '/dev/null') j.files[tidy(file)] = `${page.body}\n`
  return ok(...(file ? [] : shown), ...(format ? lines(format.replaceAll('%{http_code}', String(page.status)).replaceAll('%{response_code}', String(page.status)).replaceAll('\\n', '\n')) : []))
}
/** The address the internet sees a server as. */
function outsideAddress(j: Job) {
  if (!j.server) return OFFICE
  const { cloud } = j.session.desk
  return j.server.publicIp ?? cloud.natGateways.find((n) => cloud.subnets.find((s) => s.id === n.subnet)?.vpc === subnetOf(cloud, j.server!).vpc)?.publicIp
}

const services: Record<number, string> = { 22: 'ssh', 80: 'http', 443: 'https', 5432: 'postgresql' }
const nc = (j: Job): Done => {
  const { loose } = read(j.words, ['-w', '--wait']), [host, port] = loose, n = Number(port)
  if (!host || !port) return bad('usage: nc -zv [-w seconds] <address> <port>')
  if (!isAddress(host)) return bad(`nc: getaddrinfo for host "${host}" port ${port}: Name or service not known`)
  if (!Number.isInteger(n) || n < 1 || n > 65535) return bad(`nc: port number invalid: ${port}`)
  const way = reach(j.session.desk.cloud, from(j), host, n)
  if (way.answers) return ok(`Connection to ${host} ${port} port [tcp/${services[n] ?? '*'}] succeeded!`)
  return bad(`nc: connect to ${host} port ${port} (tcp) ${way.open ? 'failed: Connection refused' : 'timed out: Operation now in progress'}`)
}

const ping = (j: Job): Done => {
  const { given, loose: [host] } = read(j.words, ['-c', '-W', '-i', '-w']), count = Math.min(Number(given['-c'] ?? 4) || 4, 10)
  if (!host) return bad('ping: usage error: Destination address required')
  if (!isAddress(host)) return bad(`ping: ${host}: Name or service not known`)
  const { open } = reach(j.session.desk.cloud, from(j), host, 0, 'icmp'), replies = open ? Array.from({ length: count }, (_, i) => `64 bytes from ${host}: icmp_seq=${i + 1} ttl=${j.server ? 127 : 52} time=${j.server ? '0.6' : '11.4'} ms`) : []
  return { failed: !open, out: [`PING ${host} (${host}) 56(84) bytes of data.`, ...replies, '', `--- ${host} ping statistics ---`, `${count} packets transmitted, ${open ? count : 0} received, ${open ? 0 : 100}% packet loss, time ${(count - 1) * 1000}ms`] }
}

const ssh = (j: Job): Done => {
  const { given, loose } = splitSsh(j.words), { session } = j, { cloud } = session.desk
  if (!loose.length) return bad('usage: ssh [-i key] [-J user@jump-host] ec2-user@address [command]')
  const holdsKey = !j.server || !!session.at.at(-1)?.agent
  const hops = [...(given['-J']?.split(',') ?? []), loose[0]]
  let here: End = from(j), last: Instance | undefined
  for (const hop of hops) {
    const [user, ip] = hop.includes('@') ? hop.split('@') : [j.server ? 'ec2-user' : 'you', hop]
    if (!isAddress(ip)) return bad(`ssh: Could not resolve hostname ${ip}: Name or service not known`)
    const way = reach(cloud, here, ip, 22), through = hop === loose[0] && hops.length > 1
    if (!way.open || !way.answers || !way.server) {
      const why = way.open ? 'Connection refused' : 'Connection timed out'
      return bad(...(through ? [`channel 0: open failed: connect failed: ${why}`, 'stdio forwarding failed', 'Connection closed by UNKNOWN port 65535'] : [`ssh: connect to host ${ip} port 22: ${why}`]))
    }
    if (user !== 'ec2-user' || !holdsKey || way.server.key !== 'office') return bad(`${user}@${ip}: Permission denied (publickey,gssapi-keyex,gssapi-with-mic).`)
    here = last = way.server
  }
  const inside: Session = { ...session, at: [...session.at, { id: last!.id, agent: '-A' in given && holdsKey }], vars: {} }
  session.desk.disks[last!.id] ??= {}
  if (loose.length > 1) return execute(inside, loose.slice(1).join(' '))
  session.at = inside.at
  return ok('   ,     #_', '   ~\\_  ####_        Amazon Linux 2023', '  ~~  \\_#####\\', '  ~~     \\###|', '')
}
/** The command to run may have options of its own, so reading stops at the address. */
function splitSsh(words: string[]) {
  const at = words.findIndex((w, i) => !w.startsWith('-') && !['-i', '-J', '-o', '-p', '-l'].includes(words[i - 1] ?? ''))
  const { given } = read(at < 0 ? words : words.slice(0, at), ['-i', '-J', '-o', '-p', '-l'])
  return { given, loose: at < 0 ? [] : words.slice(at) }
}

/** The software sources are on the internet, so this shows whether a server gets out. */
const dnf = (j: Job): Done => {
  if (!j.server) return bad('dnf: command not found. The laptop does not run Amazon Linux.')
  const { loose: [what] } = read(j.words, [])
  if (!['check-update', 'update', 'upgrade', 'makecache', 'check-upgrade'].includes(what ?? '')) return bad(`dnf ${what ?? ''} is not simulated here. dnf check-update is.`)
  if (!reachesInternet(j)) return bad('Amazon Linux 2023 repository                    0.0  B/s |   0  B     02:00', "Errors during downloading metadata for repository 'amazonlinux':", `  - Curl error (28): Timeout was reached for https://al2023-repos-${REGION}.s3.dualstack.${REGION}.amazonaws.com/core/mirrors/latest/x86_64/mirror.list`, "Error: Failed to download metadata for repo 'amazonlinux': Cannot prepare internal mirrorlist: Curl error (28): Timeout was reached")
  return ok('Amazon Linux 2023 repository                     48 MB/s |  41 MB     00:00', 'Last metadata expiration check: 0:00:01 ago.', ...(what === 'check-update' || what === 'check-upgrade' || what === 'makecache' ? [] : ['Dependencies resolved.', 'Nothing to do.', 'Complete!']))
}

const missing = (name: string, path: string) => `${name}: ${path}: No such file or directory`
/** The text a filter works on: its files, or what the pipe handed over. */
function given(j: Job, name: string, paths: string[]): { text: string } | { wrong: Done } {
  const gone = paths.find((p) => !(tidy(p) in j.files))
  if (gone !== undefined) return { wrong: bad(missing(name, gone)) }
  return { text: paths.length ? paths.map((p) => j.files[tidy(p)]).join('') : j.input ?? '' }
}
const filter = (name: string, withValue: string[], loose: number, work: (all: string[], options: Record<string, string>, first: string[]) => string[] | Done) => (j: Job): Done => {
  const { given: options, loose: rest } = read(j.words, withValue), found = given(j, name, rest.slice(loose))
  if ('wrong' in found) return found.wrong
  const out = work(lines(found.text), options, rest.slice(0, loose))
  return Array.isArray(out) ? { out } : out
}

const edit = (j: Job): Done => {
  const [path] = j.words.filter((w) => !w.startsWith('-'))
  if (!path) return bad('Name the file to open, such as nano policy.json.')
  j.session.editing = tidy(path)
  return ok()
}

export const programs: Record<string, (j: Job) => Done> = {
  aws, curl, nc, ncat: nc, ping, ssh, dnf, yum: dnf,
  nano: edit, vi: edit, vim: edit,
  sudo: (j) => { const [name, ...words] = j.words; return name && Object.hasOwn(programs, name) ? programs[name]({ ...j, words }) : bad(`sudo: ${name ?? ''}: command not found`) },
  exit: (j) => { if (!j.session.at.length) return bad('This is your own laptop. There is nothing to sign out of.'); j.session.at.pop(); return ok('logout') },
  logout: (j) => programs.exit(j),
  echo: ({ words }) => { const flat = words[0] === '-e' || words[0] === '-n' ? words.slice(1) : words; return ok(...(words[0] === '-e' ? flat.join(' ').replaceAll('\\n', '\n') : flat.join(' ')).split('\n')) },
  printf: ({ words: [format = '', ...rest] }) => ok(...lines(format.replaceAll('\\n', '\n').replace(/%[sd]/g, () => rest.shift() ?? ''))),
  cat: filter('cat', [], 0, (all) => all),
  ls: (j) => {
    const wanted = j.words.filter((w) => !w.startsWith('-')), gone = wanted.find((w) => !(tidy(w) in j.files) && !/^(\.|~|~\/|\.\/)$/.test(w))
    if (gone) return bad(`ls: cannot access '${gone}': No such file or directory`)
    const names = wanted.length && !/^[.~]\/?$/.test(wanted[0]) ? wanted : Object.keys(j.files).filter((f) => !f.startsWith('/')).sort()
    return ok(...(j.words.some((w) => /^-\w*l/.test(w)) ? names.map((n) => `-rw-r--r--. 1 ${j.server ? 'ec2-user ec2-user' : 'you you'} ${String(j.files[tidy(n)].length).padStart(6)} Dec 30 09:00 ${n}`) : names.length ? [names.join('  ')] : []))
  },
  rm: (j) => { const all = j.words.filter((w) => !w.startsWith('-')), gone = all.find((w) => !(tidy(w) in j.files)); for (const w of all) delete j.files[tidy(w)]; return gone && !j.words.includes('-f') ? bad(`rm: cannot remove '${gone}': No such file or directory`) : ok() },
  cp: (j) => { const [a = '', b = ''] = j.words; if (!(tidy(a) in j.files)) return bad(`cp: cannot stat '${a}': No such file or directory`); if (!b) return bad(`cp: missing destination file operand after '${a}'`); j.files[tidy(b)] = j.files[tidy(a)]; return ok() },
  mv: (j) => { const done = programs.cp(j); if (!done.failed && tidy(j.words[0]) !== tidy(j.words[1])) delete j.files[tidy(j.words[0])]; return done },
  touch: (j) => { for (const w of j.words) j.files[tidy(w)] ??= ''; return ok() },
  chmod: () => ok(), set: () => ok(), true: () => ok(), false: () => bad(), sleep: () => ok(),
  export: (j) => { for (const w of j.words) { const [, name, value] = /^(\w+)=(.*)$/s.exec(w) ?? []; if (name) j.session.vars[name] = value } return ok() },
  pwd: ({ server }) => ok(server ? '/home/ec2-user' : '/home/you'),
  whoami: ({ server }) => ok(server ? 'ec2-user' : 'you'),
  hostname: ({ server }) => ok(server ? `ip-${server.privateIp.replaceAll('.', '-')}.${REGION}.compute.internal` : 'laptop'),
  grep: (j) => {
    const { given: o, loose } = read(j.words, ['-e', '-A', '-B', '-C']), pattern = o['-e'] ?? loose.shift()
    if (pattern === undefined) return bad('Usage: grep [OPTION]... PATTERNS [FILE]...')
    const found = given(j, 'grep', loose)
    if ('wrong' in found) return found.wrong
    let rule: RegExp
    try { rule = new RegExp('-F' in o ? pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '-E' in o ? pattern : pattern.replace(/\\([|()+?{}])/g, '\0$1').replace(/(?<!\0)[|()+?{}]/g, '\\$&').replaceAll('\0', ''), '-i' in o ? 'i' : '') } catch { return bad('grep: Invalid regular expression') }
    const all = lines(found.text), after = Number(o['-A'] ?? o['-C'] ?? 0), before = Number(o['-B'] ?? o['-C'] ?? 0), hits = all.map((l) => rule.test(l) !== '-v' in o)
    const out = '-o' in o ? all.flatMap((l) => l.match(new RegExp(rule.source, `g${rule.flags}`)) ?? []) : all.filter((_, i) => hits.some((hit, n) => hit && i >= n - before && i <= n + after))
    return { out: '-q' in o ? [] : '-c' in o ? [String(hits.filter(Boolean).length)] : out, failed: !hits.some(Boolean) }
  },
  head: filter('head', ['-n'], 0, (all, o) => all.slice(0, Number(o['-n'] ?? 10))),
  tail: filter('tail', ['-n'], 0, (all, o) => { const n = o['-n'] ?? '10'; return n.startsWith('+') ? all.slice(Number(n) - 1) : all.slice(-Number(n)) }),
  sort: filter('sort', ['-k', '-t'], 0, (all, o) => { const sorted = [...all].sort((a, b) => ('-n' in o ? Number.parseFloat(a) - Number.parseFloat(b) : a < b ? -1 : 1)); return [...('-u' in o ? new Set(sorted) : sorted)].slice()[('-r' in o ? 'reverse' : 'slice') as 'slice']() }),
  uniq: filter('uniq', [], 0, (all) => all.filter((l, i) => l !== all[i - 1])),
  wc: (j) => { const { given: o, loose } = read(j.words, []), found = given(j, 'wc', loose); if ('wrong' in found) return found.wrong; const counts = { '-l': found.text.split('\n').length - 1, '-w': found.text.split(/\s+/).filter(Boolean).length, '-c': found.text.length }, asked = (Object.keys(counts) as (keyof typeof counts)[]).filter((k) => !Object.keys(o).length || k in o); return ok([...asked.map((k) => String(counts[k])), ...loose].join(' ')) },
  cut: filter('cut', ['-d', '-f'], 0, (all, o) => all.map((l) => { const parts = l.split(o['-d'] || '\t'), wanted = (o['-f'] ?? '1').split(',').map(Number); return wanted.map((n) => parts[n - 1]).filter((p) => p !== undefined).join(o['-d'] || '\t') })),
  jq: () => bad('jq is not installed here. The aws command picks values itself, with --query.'),
  less: filter('less', [], 0, (all) => all),
  mkdir: () => bad('Folders are not simulated here. Keep your files in this one.'),
  cd: (j) => (!j.words[0] || /^[.~]\/?$/.test(j.words[0]) ? ok() : bad(`-bash: cd: ${j.words[0]}: No such file or directory`)),
}

/** What the page says a server is asked for from outside, for the picture beside the terminal. */
export const visit = (desk: Session['desk'], name: string, ip: string): Page | 'late' | 'refused' | undefined => {
  const server = named(desk.cloud, name)
  if (!server) return
  if (!server.publicIp) return 'late'
  const way = reach(desk.cloud, ip, server.publicIp, 80)
  return !way.open ? 'late' : way.answers ? site(desk, server) : 'refused'
}
