/** Access list lines as text: read from what is typed, and written as a router shows them. */
import { ANY, numberOf, rangeOf, textOf, type Range } from './ip'
import type { Ace, List, Ports } from './model'

/** Services a router knows by name. It shows these ports by name too. */
const TCP: Record<string, number> = { ftp: 21, telnet: 23, smtp: 25, domain: 53, www: 80, pop3: 110, bgp: 179 }
const UDP: Record<string, number> = { domain: 53, bootps: 67, bootpc: 68, tftp: 69, ntp: 123, snmp: 161, isakmp: 500, 'non500-isakmp': 4500, syslog: 514 }
const PROTOCOLS = ['ip', 'tcp', 'udp', 'icmp', 'ospf', 'gre', 'esp', 'ahp']
const ICMP = ['echo', 'echo-reply', 'unreachable', 'time-exceeded', 'packet-too-big', 'administratively-prohibited']

/** A line that could not be read: which word is wrong, or that something is missing. */
export type Unread = { at: number } | 'incomplete'

export function readLine(words: string[], standard: boolean): Omit<Ace, 'seq'> | Unread {
  let i = 0
  const word = () => words[i]?.toLowerCase(), action = word()
  if (action === 'remark') return { remark: words.slice(1).join(' '), allow: false, proto: 'ip', from: ANY, to: ANY }
  if (!action) return 'incomplete'
  if (!'permit'.startsWith(action) && !'deny'.startsWith(action)) return { at: 0 }
  const allow = 'permit'.startsWith(action)
  i++
  const address = (last: boolean): Range | Unread => {
    const first = word()
    if (first === undefined) return 'incomplete'
    if (first === 'any') { i++; return ANY }
    if (first === 'host') i++
    const net = numberOf(word())
    if (net === undefined) return word() === undefined ? 'incomplete' : { at: i }
    i++
    if (first === 'host') return rangeOf(net, 0)
    const wild = numberOf(word())
    if (wild === undefined) return last && (word() === undefined || word() === 'log') ? rangeOf(net, 0) : word() === undefined ? 'incomplete' : { at: i }
    i++
    return rangeOf(net, wild)
  }
  const failed = (x: unknown): x is Unread => x === 'incomplete' || (typeof x === 'object' && x !== null && 'at' in x)
  if (standard) {
    const from = address(true)
    if (failed(from)) return from
    const log = word() === 'log'
    if (log) i++
    return i < words.length ? { at: i } : { allow, proto: 'ip', from, to: ANY, ...(log ? { log } : {}) }
  }
  const proto = word() && PROTOCOLS.find((p) => p === word() || (word()!.length > 1 && p.startsWith(word()!)))
  if (!proto) return word() === undefined ? 'incomplete' : { at: i }
  i++
  const names = proto === 'udp' ? UDP : TCP, port = () => { const text = word(), n = text === undefined ? undefined : names[text] ?? (/^\d+$/.test(text) && Number(text) < 65536 ? Number(text) : undefined); if (n !== undefined) i++; return n }
  const ports = (): Ports | Unread | undefined => {
    const op = word()
    if ((proto !== 'tcp' && proto !== 'udp') || !['eq', 'neq', 'gt', 'lt', 'range'].includes(op ?? '')) return
    i++
    const a = port()
    if (a === undefined) return word() === undefined ? 'incomplete' : { at: i }
    if (op === 'gt' || op === 'lt') return { op, port: a }
    if (op === 'range') {
      const b = port()
      return b === undefined ? (word() === undefined ? 'incomplete' : { at: i }) : { op, from: Math.min(a, b), to: Math.max(a, b) }
    }
    const list = [a]
    for (let n = port(); n !== undefined && list.length < 10; n = port()) list.push(n)
    return { op: op as 'eq' | 'neq', list }
  }
  const from = address(false)
  if (failed(from)) return from
  const fromPorts = ports()
  if (failed(fromPorts)) return fromPorts
  const to = address(false)
  if (failed(to)) return to
  const toPorts = ports()
  if (failed(toPorts)) return toPorts
  const line: Omit<Ace, 'seq'> = { allow, proto, from, to, ...(fromPorts ? { fromPorts } : {}), ...(toPorts ? { toPorts } : {}) }
  while (word()) {
    if (word()!.length > 2 && 'established'.startsWith(word()!) && proto === 'tcp') line.established = true
    else if (word() === 'log') line.log = true
    else if (proto === 'icmp' && ICMP.includes(word()!)) line.icmp = word()
    else return { at: i }
    i++
  }
  return line
}

const addressText = (r: Range, bare = false) => (r.wild === ANY.wild ? 'any' : r.wild === 0 ? `${bare ? '' : 'host '}${textOf(r.net)}` : `${textOf(r.net)} ${textOf(r.wild)}`)
function portsText(ports: Ports | undefined, proto: string) {
  if (!ports) return ''
  const name = (n: number) => Object.entries(proto === 'udp' ? UDP : TCP).find(([, port]) => port === n)?.[0] ?? String(n)
  return ` ${ports.op} ${'list' in ports ? ports.list.map(name).join(' ') : 'port' in ports ? name(ports.port) : `${name(ports.from)} ${name(ports.to)}`}`
}
export function lineText(l: Omit<Ace, 'seq'>, standard: boolean) {
  if (l.remark !== undefined) return `remark ${l.remark}`
  const start = l.allow ? 'permit' : 'deny', end = l.log ? ' log' : ''
  if (standard) return `${start} ${addressText(l.from, true)}${end}`
  return `${start} ${l.proto} ${addressText(l.from)}${portsText(l.fromPorts, l.proto)} ${addressText(l.to)}${portsText(l.toPorts, l.proto)}${l.icmp ? ` ${l.icmp}` : ''}${l.established ? ' established' : ''}${end}`
}

/** Whether a list called by a number is a standard one. Nothing for a number that is no list, and for a name. */
export function kindOf(name: string): boolean | undefined {
  const n = Number(name)
  if ((n >= 1 && n <= 99) || (n >= 1300 && n <= 1999)) return true
  if ((n >= 100 && n <= 199) || (n >= 2000 && n <= 2699)) return false
}

/** Adds a line to a list, or says why not. */
export function addLine(list: List, line: Omit<Ace, 'seq'>, seq?: number): string[] {
  const text = lineText(line, list.standard)
  if (seq !== undefined && list.lines.some((l) => l.seq === seq)) return ['% Duplicate sequence number']
  // The same line twice changes nothing.
  if (line.remark === undefined && list.lines.some((l) => lineText(l, list.standard) === text)) return seq === undefined ? [] : ['% Duplicate permit statement ignored.'.replace('permit', line.allow ? 'permit' : 'deny')]
  list.lines = [...list.lines, { ...line, seq: seq ?? (list.lines.at(-1)?.seq ?? 0) + 10 }].sort((a, b) => a.seq - b.seq)
  return []
}
/** For writing a job's start: one line for each string. */
export function listOf(kind: 'standard' | 'extended', ...text: string[]): List {
  const list: List = { standard: kind === 'standard', lines: [] }
  for (const t of text) {
    const line = readLine(t.split(' '), list.standard)
    if (line === 'incomplete' || 'at' in line) throw new Error(`Not an access list line: ${t}`)
    addLine(list, line)
  }
  return list
}
