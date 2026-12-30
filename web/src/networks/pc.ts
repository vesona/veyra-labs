/** The command line of the computers in a practice network: enough of Linux to try what reaches what. */
import { bash, type Done, type Shell } from '../terminal/bash'
import { bad, ok, read, textPrograms } from '../terminal/text'
import { remember, traced } from './ios'
import { baseOf, maskOf, numberOf, prefixText, textOf } from './ip'
import { host, type World } from './model'
import { attempt, PING, reaches, tcp, udp, type Attempt } from './packets'

export type Desk = Shell & { world: World; at: string }
type J = { s: Desk; words: string[]; input?: string }
const usage = (text: string) => bad(`Usage: ${text}`)

/** The address behind a name. A name needs a name server that answers. */
function find(s: Desk, name: string): number | undefined {
  const ip = numberOf(name), { dns } = host(s.world, s.at)
  return ip ?? (dns !== undefined && s.world.names[name] && reaches(s.world, s.at, dns, udp(53)) ? numberOf(s.world.names[name]) : undefined)
}
const failure: Partial<Record<Attempt['how'], string>> = { filtered: 'Packet filtered', unreachable: 'Destination Host Unreachable' }
function open(s: Desk, to: number, flow: ReturnType<typeof tcp>) { const a = attempt(s.world, s.at, to, flow); remember(s.world, a, flow.proto === 'icmp' ? 3 : flow.proto === 'tcp' ? 4 : 1); return a }

function ping({ s, words }: J): Done {
  const { given, loose: [name] } = read(words, ['-c', '-W', '-w', '-i', '-s']), count = Math.min(20, Math.max(1, Number(given['-c']) || 3))
  if (!name) return usage('ping [-c count] address')
  const to = find(s, name)
  if (to === undefined) return bad(`ping: ${name}: Temporary failure in name resolution`)
  const a = open(s, to, PING), ip = textOf(to), all = Array.from({ length: count }, (_, i) => i + 1)
  const answers = all.flatMap((n) => (a.how === 'open' ? [`64 bytes from ${ip}: icmp_seq=${n} ttl=${64 - a.back!.steps.length} time=1.${n % 10} ms`] : a.by === undefined ? [] : [`From ${textOf(a.by)} icmp_seq=${n} ${failure[a.how]}`]))
  const done = a.how === 'open'
  return { out: [`PING ${name} (${ip}) 56(84) bytes of data.`, ...answers, '', `--- ${name} ping statistics ---`, `${count} packets transmitted, ${done ? count : 0} received,${a.by === undefined ? '' : ` +${count} errors,`} ${done ? 0 : 100}% packet loss`], failed: !done }
}

function traceroute({ s, words }: J): Done {
  const { loose: [name] } = read(words, ['-m', '-w', '-q'])
  if (!name) return usage('traceroute address')
  const to = find(s, name)
  if (to === undefined) return bad(`${name}: Temporary failure in name resolution`)
  const { hops, arrived, stopped } = traced(s.world, s.at, to), shown = arrived || stopped === 'list' ? hops : [...hops, undefined, undefined]
  return ok(`traceroute to ${name} (${textOf(to)}), 30 hops max, 60 byte packets`, ...shown.map((h, i) => `${String(i + 1).padStart(2)}  ${h === undefined ? '* * *' : i === hops.length - 1 && stopped === 'list' ? `${h}  1.${i} ms !X * !X` : `${h}  1.${i} ms  1.${i} ms  1.${i} ms`}`))
}

const WHY = { refused: 'Connection refused', filtered: 'No route to host', unreachable: 'No route to host', timeout: 'Connection timed out', open: '' }
function curl({ s, words }: J): Done {
  const { given, loose: [url] } = read(words, ['-o', '-m', '-H', '-X', '--max-time', '--connect-timeout'])
  if (!url) return bad("curl: try 'curl --help' for more information")
  const found = /^(?:(https?):\/\/)?([^/:]+)(?::(\d+))?(?:\/.*)?$/.exec(url)
  if (!found) return bad('curl: (3) URL rejected: Malformed input to a URL function')
  const [, scheme = 'http', name, given2] = found, port = Number(given2 ?? (scheme === 'https' ? 443 : 80)), to = find(s, name)
  if (to === undefined) return bad(`curl: (6) Could not resolve host: ${name}`)
  const a = open(s, to, tcp(port))
  if (a.how !== 'open') return bad(a.how === 'timeout' ? `curl: (28) Failed to connect to ${name} port ${port} after 10001 ms: Timeout was reached` : `curl: (7) Failed to connect to ${name} port ${port} after 3 ms: Could not connect to server`)
  const n = s.world.nodes[a.there.arrived!], what = n.kind === 'host' ? n.serves.find((x) => x.proto === 'tcp' && x.port === a.there.p.toPort)!.what : ''
  if (n.kind === 'router' || a.there.p.toPort === 22) return bad('curl: (1) Received HTTP/0.9 when not allowed')
  return ok(...('-I' in given || '-i' in given ? ['HTTP/1.1 200 OK', 'Content-Type: text/plain', ''] : []), ...('-I' in given || '-o' in given ? [] : [what]))
}
function nc({ s, words }: J): Done {
  const { given, loose: [name, text] } = read(words, ['-w', '-p']), port = Number(text)
  if (!name || !(port > 0 && port < 65536)) return usage('nc -zv [-u] [-p source port] address port')
  const to = find(s, name)
  if (to === undefined) return bad(`nc: getaddrinfo for host "${name}" port ${text}: Temporary failure in name resolution`)
  const proto = '-u' in given ? 'udp' : 'tcp', from = given['-p'] ? Number(given['-p']) : undefined, a = open(s, to, (proto === 'udp' ? udp : tcp)(port, from))
  // Nobody has to answer a UDP packet, so silence does not mean that it arrived.
  if (proto === 'udp' && a.how === 'timeout') return bad(`nc: no answer from ${name} port ${port} (udp)`)
  return a.how === 'open' ? ok(`Connection to ${name} ${port} port [${proto}/*] succeeded!`) : bad(`nc: connect to ${name} port ${port} (${proto}) failed: ${WHY[a.how]}`)
}
function ssh({ s, words }: J): Done {
  const name = read(words, ['-p', '-i', '-l']).loose[0]?.replace(/^.*@/, '')
  if (!name) return usage('ssh address')
  const to = find(s, name)
  if (to === undefined) return bad(`ssh: Could not resolve hostname ${name}: Temporary failure in name resolution`)
  const a = open(s, to, tcp(22))
  return a.how === 'open' ? ok(`${s.world.nodes[a.there.arrived!].name} answers and asks for a password. To work on a router, choose it on the map.`) : bad(`ssh: connect to host ${name} port 22: ${WHY[a.how]}`)
}
function dig({ s, words }: J): Done {
  const { loose } = read(words, ['-t']), name = loose.find((x) => !x.startsWith('@') && !x.startsWith('+')), server = loose.find((x) => x.startsWith('@')), dns = server ? numberOf(server.slice(1)) : host(s.world, s.at).dns
  if (!name) return usage('dig name')
  if (dns === undefined || open(s, dns, udp(53)).how !== 'open') return bad(';; communications error: timed out', ';; no servers could be reached')
  const answer = s.world.names[name]
  if (loose.includes('+short')) return ok(...(answer ? [answer] : []))
  return ok(`;; ->>HEADER<<- opcode: QUERY, status: ${answer ? 'NOERROR' : 'NXDOMAIN'}, id: 4121`, '', ';; QUESTION SECTION:', `;${name}.\t\tIN\tA`, ...(answer ? ['', ';; ANSWER SECTION:', `${name}.\t300\tIN\tA\t${answer}`] : []), '', `;; SERVER: ${textOf(dns)}#53(${textOf(dns)}) (UDP)`)
}
function ip({ s, words }: J): Done {
  const n = host(s.world, s.at), what = words.find((x) => !x.startsWith('-')) ?? '', is = (full: string) => what && full.startsWith(what)
  if (is('address')) return ok('2: eth0: <BROADCAST,MULTICAST,UP,LOWER_UP> mtu 1500 state UP', `    inet ${textOf(n.ip)}/${n.length} brd ${textOf((baseOf(n.ip, n.length) | ~maskOf(n.length)) >>> 0)} scope global eth0`)
  if (is('route')) return ok(`default via ${textOf(n.gateway)} dev eth0`, `${prefixText(baseOf(n.ip, n.length), n.length)} dev eth0 proto kernel scope link src ${textOf(n.ip)}`)
  return usage('ip address | ip route')
}

const own: Record<string, (j: J) => Done> = { ping, traceroute, curl, nc, ssh, dig, ip, hostname: ({ s }) => ok(host(s.world, s.at).name) }
const programs: Record<string, (j: J) => Done> = { ...textPrograms<J>(() => ({ wrong: 'No such file or directory' })), ...own }
const shell = bash<Desk>({
  read: () => ({ wrong: 'No such file or directory' }),
  write: () => 'Read-only file system',
  run: (s, [name, ...words], input) => (Object.hasOwn(programs, name) ? programs[name]({ s, words, input }) : bad(`${name}: command not found`)),
})
export const pcPrompt = (w: World, at: string) => `you@${host(w, at).name.toLowerCase().replaceAll(' ', '-')}:~$`
export const typeOnPc = shell.type
