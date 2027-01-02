/** The programs of the cloud jobs' terminal, on the laptop and on the servers. */
import { bad, lines, ok, read, textPrograms } from '../terminal/text'
import { decide } from './access'
import { aws as awsCommand } from './cli'
import { NotSimulated, call } from './operations'
import { query } from './vault'
import { REGION, distributionArn, imageOf, named, roleOf, subnetOf, type Instance } from './model'
import { reach, type End } from './reach'
import { OFFICE, execute, tidy, type Done, type Job, type Session } from './shell'

/** Where a program's packets start: a server, or the office's own address. */
const from = (j: Job): End => j.server ?? OFFICE
const isAddress = (text: string) => /^\d+\.\d+\.\d+\.\d+$/.test(text) && text.split('.').every((n) => Number(n) < 256)
/** Any address that is not ours stands for the rest of the internet. */
const ELSEWHERE = '192.0.2.10'
const reachesInternet = (j: Job) => !j.server || reach(j.session.desk.cloud, j.server, ELSEWHERE, 443).open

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
/** The link in the mail that confirms a subscription. */
function confirming(j: Job, url: URL): Done | undefined {
  if (url.hostname !== `sns.${REGION}.amazonaws.com` || url.searchParams.get('Action') !== 'ConfirmSubscription') return
  try { call(j.session.desk.cloud, { kind: 'admin' }, 'sns', 'ConfirmSubscription', { TopicArn: url.searchParams.get('TopicArn'), Token: url.searchParams.get('Token') }) } catch { return ok('<ErrorResponse><Error><Code>InvalidParameter</Code><Message>Invalid token</Message></Error></ErrorResponse>') }
  return ok('<ConfirmSubscriptionResponse>', '  <Result>Subscription confirmed.</Result>', '</ConfirmSubscriptionResponse>')
}

/** The security team's mailbox, which the laptop can read. */
export const TEAM_MAIL = 'security@fernside.example'
const mail = (j: Job): Done => {
  if (j.server) return bad('mail: command not found. Read the mail on the laptop.')
  const found = (j.session.desk.cloud.watch?.mail ?? []).filter((m) => m.to === TEAM_MAIL), [wanted] = j.words
  if (!found.length) return ok(`No mail for ${TEAM_MAIL}.`)
  if (wanted === undefined) return ok(`Mail for ${TEAM_MAIL}:`, ...found.map((m, i) => `${String(i + 1).padStart(3)}  ${m.time.slice(0, 16).replace('T', ' ')}  ${m.subject}`), 'mail <number> opens one.')
  const one = found[Number(wanted) - 1]
  return one ? ok(`From: ${one.from}`, `To: ${one.to}`, `Subject: ${one.subject}`, '', ...lines(one.body)) : bad(`mail: no message ${wanted}`)
}

const curl = (j: Job): Done => {
  const { given, loose } = read(j.words, ['-o', '--output', '-w', '--write-out', '-m', '--max-time', '--connect-timeout', '-H', '--header', '-X', '--request', '-A']), { desk } = j.session
  if (!loose.length) return bad("curl: try 'curl --help' for more information")
  let url: URL
  try { url = new URL(/^\w+:\/\//.test(loose[0]) ? loose[0] : `http://${loose[0]}`) } catch { return bad('curl: (3) URL rejected: Malformed input to a URL function') }
  if (!['http:', 'https:'].includes(url.protocol)) return bad(`curl: (1) Protocol "${url.protocol.slice(0, -1)}" not supported`)
  const confirmed = confirming(j, url)
  if (confirmed) return confirmed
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

/** The client of PostgreSQL, as far as a script needs it: one statement, with the password from PGPASSWORD. */
const psql = (j: Job): Done => {
  const { given } = read(j.words, ['-h', '--host', '-U', '--username', '-d', '--dbname', '-c', '--command', '-p', '--port'])
  const host = given['-h'] ?? given['--host'], user = given['-U'] ?? given['--username'] ?? (j.server ? 'ec2-user' : 'you'), sql = given['-c'] ?? given['--command']
  if (!j.server) return bad('psql: command not found. The database is reached from the servers.')
  if (!host) return bad('psql: error: connection to server on socket "/var/run/postgresql/.s.PGSQL.5432" failed: No such file or directory')
  const way = reach(j.session.desk.cloud, j.server, host, 5432), refused = (why: string) => bad(`psql: error: connection to server at "${host}", port 5432 failed: ${why}`)
  if (!way.open) return refused('Connection timed out')
  const users = way.server && way.answers ? j.session.desk.cloud.vault?.databases[way.server.id] : undefined
  if (!users) return refused('Connection refused')
  const password = j.session.vars.PGPASSWORD
  if (!password) return refused('fe_sendauth: no password supplied')
  if (users[user] !== password) return refused(`FATAL:  password authentication failed for user "${user}"`)
  if (sql === undefined) return bad('An interactive psql is not simulated here. Give one statement with -c.')
  try {
    const out = query(users, user, sql, 7)
    return { out, failed: out[0].startsWith('ERROR') }
  } catch (error) {
    if (error instanceof NotSimulated) return bad(`${error.message} is not simulated here.`)
    throw error
  }
}

const edit = (j: Job): Done => {
  const [path] = j.words.filter((w) => !w.startsWith('-'))
  if (!path) return bad('Name the file to open, such as nano policy.json.')
  j.session.editing = tidy(path)
  return ok()
}

export const programs: Record<string, (j: Job) => Done> = {
  ...textPrograms<Job>((j, path) => j.files[tidy(path)] ?? { wrong: 'No such file or directory' }),
  aws, curl, mail, psql, nc, ncat: nc, ping, ssh, dnf, yum: dnf,
  nano: edit, vi: edit, vim: edit,
  sudo: (j) => { const [name, ...words] = j.words; return name && Object.hasOwn(programs, name) ? programs[name]({ ...j, words }) : bad(`sudo: ${name ?? ''}: command not found`) },
  exit: (j) => { if (!j.session.at.length) return bad('This is your own laptop. There is nothing to sign out of.'); j.session.at.pop(); return ok('logout') },
  logout: (j) => programs.exit(j),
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
  chmod: () => ok(),
  export: (j) => { for (const w of j.words) { const [, name, value] = /^(\w+)=(.*)$/s.exec(w) ?? []; if (name) j.session.vars[name] = value } return ok() },
  pwd: ({ server }) => ok(server ? '/home/ec2-user' : '/home/you'),
  whoami: ({ server }) => ok(server ? 'ec2-user' : 'you'),
  hostname: ({ server }) => ok(server ? `ip-${server.privateIp.replaceAll('.', '-')}.${REGION}.compute.internal` : 'laptop'),
  jq: () => bad('jq is not installed here. The aws command picks values itself, with --query.'),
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
