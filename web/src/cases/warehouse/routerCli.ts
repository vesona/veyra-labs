/** The simulated router's command line: the part of Cisco's IOS that shows interfaces and writes access lists. */
import { record, type Site } from '../../site/model'
import { ANY, numberOf, textOf, type Line, type List, type Match, type Proto, type RouterConfig } from '../../site/router'
import { is, match } from './cli'

export type RouterMode = { at: 'exec' } | { at: 'config' } | { at: 'if'; vlan: number } | { at: 'list'; list: string }
export const routerPrompt = (site: Site, mode: RouterMode) =>
  `${site.router!.name}${{ exec: '', config: '(config)', if: '(config-subif)', list: site.router!.running.lists[(mode as { list: string }).list]?.standard ? '(config-std-nacl)' : '(config-ext-nacl)' }[mode.at]}#`

/** Services that can be written by name, with the names a real router shows them under. */
const NAMES: Record<string, number> = { ftp: 21, telnet: 23, smtp: 25, domain: 53, bootps: 67, bootpc: 68, tftp: 69, www: 80, pop3: 110, ntp: 123, snmp: 161 }
const portNumber = (word = '') => NAMES[word] ?? (/^\d+$/.test(word) && Number(word) < 65536 ? Number(word) : undefined)
const portText = (n: number) => Object.entries(NAMES).find(([, port]) => port === n)?.[0] ?? String(n)

const matchText = (m: Match) => m.wild === ANY.wild ? 'any' : m.wild === 0 ? `host ${textOf(m.net)}` : `${textOf(m.net)} ${textOf(m.wild)}`
const portsText = (ports?: [number, number]) => !ports ? '' : ports[0] === ports[1] ? ` eq ${portText(ports[0])}` : ` range ${ports.map(portText).join(' ')}`
const lineText = (l: Line, standard?: boolean) => standard ? `${l.allow ? 'permit' : 'deny'} ${matchText(l.from).replace('host ', '')}`
  : `${l.allow ? 'permit' : 'deny'} ${l.proto} ${matchText(l.from)}${portsText(l.fromPorts)} ${matchText(l.to)}${portsText(l.toPorts)}${l.established ? ' established' : ''}`

/** Takes an address off the front of the words: any, host A, or A with its wildcard mask. */
function address(words: string[], alone = false): Match | undefined {
  const first = words.shift()
  if (first === 'any') return ANY
  const host = first === 'host', net = numberOf(host ? words.shift() ?? '' : first ?? '')
  if (net === undefined) return
  if (host || (alone && !words.length)) return { net, wild: 0 }
  const wild = numberOf(words.shift() ?? '')
  // As a real router does, the bits that will not be looked at are cleared.
  return wild === undefined ? undefined : { net: (net & ~wild) >>> 0, wild }
}

function ports(words: string[]): [number, number] | undefined | 'bad' {
  const how = words[0]
  if (!['eq', 'range', 'gt', 'lt'].includes(how)) return
  words.shift()
  const a = portNumber(words.shift())
  if (a === undefined) return 'bad'
  if (how === 'eq') return [a, a]
  if (how === 'gt') return [a + 1, 65535]
  if (how === 'lt') return [0, a - 1]
  const b = portNumber(words.shift())
  return b === undefined || b < a ? 'bad' : [a, b]
}

/** A line from "permit" or "deny" on, or what is wrong with it. */
function lineOf(given: string[], standard: boolean | undefined): Omit<Line, 'seq'> | string {
  const words = [...given], action = words.shift()!
  const allow = 'permit'.startsWith(action)
  if (words.at(-1) === 'log') words.pop()
  if (standard) {
    const from = address(words, true)
    return from && !words.length ? { allow, proto: 'ip', from, to: ANY } : '% A standard list takes only a source: any, host A, or A and a wildcard mask.'
  }
  const proto = words.shift() as Proto | undefined
  if (!proto || !['ip', 'tcp', 'udp', 'icmp'].includes(proto)) return '% Give a protocol after permit or deny: ip, tcp, udp or icmp.'
  const from = address(words)
  if (!from) return '% Source not understood: any, host A, or A and a wildcard mask.'
  const fromPorts = ports(words), to = address(words)
  if (!to) return '% Destination not understood: any, host A, or A and a wildcard mask.'
  const toPorts = ports(words)
  if (fromPorts === 'bad' || toPorts === 'bad') return '% Port not understood: eq 443, eq www, or range 5000 5010.'
  if ((fromPorts || toPorts) && proto !== 'tcp' && proto !== 'udp') return '% Only tcp and udp have ports.'
  const established = words[0] === 'established'
  if (established) words.shift()
  if (established && proto !== 'tcp') return '% Only tcp has “established”.'
  if (words.length) return `% Not understood here: ${words.join(' ')}`
  return { allow, proto, from, to, ...(fromPorts ? { fromPorts } : {}), ...(toPorts ? { toPorts } : {}), ...(established ? { established } : {}) }
}

const listText = (name: string, list: List) => [`${list.standard ? 'Standard' : 'Extended'} IP access list ${name}`, ...list.lines.map((l) => `    ${l.seq} ${lineText(l, list.standard)}`)]
const portName = (vlan: number) => `GigabitEthernet0/0.${vlan}`

function configText(site: Site, c: RouterConfig) {
  return [`hostname ${site.router!.name}`, ...c.ports.flatMap((p) => [`interface ${portName(p.vlan)}`, ` encapsulation dot1Q ${p.vlan}`, ` ip address ${p.address} 255.255.255.0`,
    ...(p.in ? [` ip access-group ${p.in} in`] : []), ...(p.out ? [` ip access-group ${p.out} out`] : [])]),
  ...Object.entries(c.lists).flatMap(([name, list]) => [`ip access-list ${list.standard ? 'standard' : 'extended'} ${name}`, ...list.lines.map((l) => ` ${l.seq} ${lineText(l, list.standard)}`)])]
}

const HELP: Record<RouterMode['at'], string[]> = {
  exec: ['show ip interface brief', 'show ip interface gi0/0.10', 'show ip route', 'show access-lists', 'show running-config', 'show startup-config', 'configure terminal', 'write memory'],
  config: ['ip access-list extended NAME', 'ip access-list standard NAME', 'no ip access-list extended NAME', 'ip access-list resequence NAME 10 10', 'interface gi0/0.10', 'exit', 'end'],
  if: ['ip access-group NAME in | out', 'no ip access-group NAME in | out', 'exit', 'end'],
  list: ['permit | deny  ip | tcp | udp | icmp  SOURCE [eq PORT]  DESTINATION [eq PORT] [established]', '   SOURCE and DESTINATION: any, host 10.1.1.5, or 10.1.1.0 0.0.0.255', '15 permit ...   puts a line between 10 and 20', 'no 15           removes a line', 'exit', 'end'],
}

export function runRouter(before: Site, mode: RouterMode, line: string): { site: Site; mode: RouterMode; out: string[] } {
  const router = before.router!, now = router.running
  const raw = line.trim().split(/\s+/), words = raw.map((w) => w.toLowerCase())
  const done = (site: Site = before, next: RouterMode = mode, out: string[] = []) => ({ site, mode: next, out })
  const say = (...out: string[]) => done(before, mode, out)
  const bad = () => say('% Invalid input. Type ? for the commands here.')
  const set = (running: RouterConfig, next: RouterMode = mode, out: string[] = []) => done({ ...before, router: { ...router, running } }, next, out)
  const portIn = (rest: string[]) => {
    const text = rest.join('')
    if (/^(?:g[a-z]*)?0\/1$/.test(text)) return '% Gi0/1 goes to the internet provider. This simulation leaves it as it is.'
    const vlan = Number(/^(?:g[a-z]*)?0\/0\.(\d+)$/.exec(text)?.[1])
    return now.ports.find((p) => p.vlan === vlan) ?? `% No such interface. There are ${now.ports.map((p) => `gi0/0.${p.vlan}`).join(', ')}.`
  }
  const listed = (name: string) => Object.keys(now.lists).find((n) => n === name)

  if (!words[0]) return done()
  if (words[0] === '?' || words[0] === 'help') return say(...HELP[mode.at])
  if (words[0] === 'end') return done(before, { at: 'exec' })
  if (words[0] === 'exit') return done(before, mode.at === 'if' || mode.at === 'list' ? { at: 'config' } : { at: 'exec' })
  if (mode.at !== 'exec' && words[0] === 'do') return { ...runRouter(before, { at: 'exec' }, raw.slice(1).join(' ')), mode }

  let rest: string[] | undefined
  if (mode.at === 'exec') {
    if (match(words, 'enable')) return done()
    if (is(words, 'configure terminal') || is(words, 'configure')) return done(before, { at: 'config' }, ['Enter configuration commands, one per line.'])
    if (is(words, 'write') || is(words, 'write memory') || is(words, 'copy running-config startup-config')) {
      return done(record({ ...before, router: { ...router, startup: structuredClone(now) } }, { computer: router.name, kind: 'config-saved' }), mode, ['Building configuration...', '[OK]'])
    }
    if (is(words, 'show ip interface brief')) return say('Interface                 IP address      Status', ...now.ports.map((p) => portName(p.vlan).padEnd(26) + p.address.padEnd(16) + 'up'), 'GigabitEthernet0/1'.padEnd(26) + '198.51.100.2'.padEnd(16) + 'up   (internet provider)')
    if ((rest = match(words, 'show ip interface'))) {
      const port = rest.length ? portIn(rest) : undefined
      if (typeof port === 'string') return say(port)
      return say(...(port ? [port] : now.ports).flatMap((p) => [`${portName(p.vlan)} is up`, `  Internet address is ${p.address}/24`, `  Outgoing access list is ${p.out ?? 'not set'}`, `  Inbound  access list is ${p.in ?? 'not set'}`]))
    }
    if (is(words, 'show ip route')) return say('S*   0.0.0.0/0 via 198.51.100.1, GigabitEthernet0/1', ...now.ports.map((p) => `C    ${p.address.replace(/\d+$/, '0')}/24 is directly connected, ${portName(p.vlan)}`))
    if ((rest = match(words, 'show access-lists') ?? match(words, 'show ip access-lists'))) {
      const names = rest.length ? [raw.at(-1)!] : Object.keys(now.lists)
      return say(...names.flatMap((n) => now.lists[n] ? listText(n, now.lists[n]) : []))
    }
    if (is(words, 'show running-config')) return say(...configText(before, now))
    if (is(words, 'show startup-config')) return say(...configText(before, router.startup))
    if (match(words, 'show')) return say('% Try: ' + HELP.exec.filter((h) => h.startsWith('show')).join(' | '))
    return bad()
  }

  const no = words[0] === 'no'
  const asked = no ? words.slice(1) : words, said = no ? raw.slice(1) : raw
  if (!no && (rest = match(asked, 'interface'))) {
    const port = portIn(rest)
    return typeof port === 'string' ? say(port) : done(before, { at: 'if', vlan: port.vlan })
  }
  if (!no && (rest = match(asked, 'ip access-list resequence')) && rest.length === 3) {
    const name = listed(said[3]), start = Number(rest[1]), step = Number(rest[2])
    if (!name) return say('% There is no such list.')
    if (!(start > 0) || !(step > 0)) return bad()
    return set({ ...now, lists: { ...now.lists, [name]: { ...now.lists[name], lines: now.lists[name].lines.map((l, i) => ({ ...l, seq: start + i * step })) } } })
  }
  for (const kind of ['extended', 'standard'] as const) {
    if (!(rest = match(asked, `ip access-list ${kind}`)) || rest.length !== 1) continue
    const name = said[3], there = now.lists[name], standard = kind === 'standard'
    if (/^\d+$/.test(name) && (standard ? !(Number(name) < 100) : !(Number(name) > 99 && Number(name) < 200))) return say(`% A numbered ${kind} list is ${standard ? '1 to 99' : '100 to 199'}.`)
    if (there && !!there.standard !== standard) return say(`% ${name} is already a list of the other kind.`)
    if (!no) return there ? done(before, { at: 'list', list: name }) : set({ ...now, lists: { ...now.lists, [name]: { ...(standard ? { standard } : {}), lines: [] } } }, { at: 'list', list: name })
    if (!there) return say('% There is no such list.')
    const lists = { ...now.lists }
    delete lists[name]
    return set({ ...now, lists }, { at: 'config' })
  }
  // The older way, one line at a time: "access-list 110 permit ip any any".
  if ((rest = match(asked, 'access-list')) && rest.length) {
    const name = rest[0], n = Number(name), standard = n > 0 && n < 100
    if (!standard && !(n > 99 && n < 200)) return say('% A numbered list is 1 to 99 (standard) or 100 to 199 (extended).')
    if (no) {
      if (!now.lists[name]) return say('% There is no such list.')
      const lists = { ...now.lists }
      delete lists[name]
      return set({ ...now, lists }, { at: 'config' }, rest.length > 1 ? [`% This removes the whole of list ${name}, not one line.`] : [])
    }
    return { ...add(name, now.lists[name] ?? { ...(standard ? { standard } : {}), lines: [] }, rest.slice(1)), mode: { at: 'config' } }
  }
  if (mode.at === 'if') {
    if ((rest = match(asked, 'ip access-group')) && rest.length) {
      const way = rest.at(-1) as 'in' | 'out'
      if (way !== 'in' && way !== 'out') return say('% Say which way: in for what comes from this network, out for what goes to it.')
      if (!no && rest.length !== 2) return bad()
      const name = no ? undefined : said[2]
      return set({ ...now, ports: now.ports.map((p) => p.vlan === mode.vlan ? { ...p, [way]: name } : p) }, mode,
        name && !now.lists[name]?.lines.length ? [`% ${name} has no lines yet, and an empty list lets everything through.`] : [])
    }
    return bad()
  }
  if (mode.at === 'list') {
    const list = now.lists[mode.list]
    if (!list) return done(before, { at: 'config' })
    if (no && /^\d+$/.test(asked[0] ?? '') && asked.length === 1) {
      if (!list.lines.some((l) => l.seq === Number(asked[0]))) return say(`% There is no line ${asked[0]}.`)
      return set({ ...now, lists: { ...now.lists, [mode.list]: { ...list, lines: list.lines.filter((l) => l.seq !== Number(asked[0])) } } })
    }
    if (no) {
      const gone = isRule(asked) ? lineOf(asked, list.standard) : undefined
      if (!gone || typeof gone === 'string') return gone ? say(gone) : bad()
      const text = lineText({ ...gone, seq: 0 }, list.standard)
      if (!list.lines.some((l) => lineText(l, list.standard) === text)) return say('% There is no such line.')
      return set({ ...now, lists: { ...now.lists, [mode.list]: { ...list, lines: list.lines.filter((l) => lineText(l, list.standard) !== text) } } })
    }
    if (match(asked, 'remark')) return done()
    return add(mode.list, list, asked)
  }
  return bad()

  function add(name: string, list: List, given: string[]) {
    const seq = /^\d+$/.test(given[0] ?? '') ? Number(given[0]) : undefined, body = seq === undefined ? given : given.slice(1)
    if (!isRule(body)) return bad()
    const made = lineOf(body, list.standard)
    if (typeof made === 'string') return say(made)
    if (seq !== undefined && list.lines.some((l) => l.seq === seq)) return say(`% Duplicate sequence number: line ${seq} is taken.`)
    const text = lineText({ ...made, seq: 0 }, list.standard)
    if (list.lines.some((l) => lineText(l, list.standard) === text)) return say('% The list already has that line.')
    const lines = [...list.lines, { ...made, seq: seq ?? (list.lines.at(-1)?.seq ?? 0) + 10 }].sort((a, b) => a.seq - b.seq)
    return set({ ...now, lists: { ...now.lists, [name]: { ...list, lines } } })
  }
}

const isRule = (words: string[]) => words.length > 1 && words[0].length > 1 && ('permit'.startsWith(words[0]) || 'deny'.startsWith(words[0]))
