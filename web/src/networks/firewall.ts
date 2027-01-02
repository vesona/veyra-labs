/**
 * The zone-based firewall of Cisco's IOS: interfaces belong to zones, and what crosses from one zone to another is
 * dropped unless a zone pair has a policy that says otherwise. This file has the rule, the commands and what they print.
 */
import type { Form } from './grammar'
import type { C } from './ios'
import { shortName } from './iosText'
import { textOf } from './ip'
import { judge, type Packet } from './lists'
import type { Firewall, Router, RouterConfig } from './model'

/** What `match protocol` knows: the transport and the ports. */
const PROTOCOLS: Record<string, [proto: string, ...ports: number[]]> = {
  tcp: ['tcp'], udp: ['udp'], icmp: ['icmp'], http: ['tcp', 80], https: ['tcp', 443], dns: ['udp', 53], ssh: ['tcp', 22],
  telnet: ['tcp', 23], ftp: ['tcp', 21], smtp: ['tcp', 25], ntp: ['udp', 123],
}
const fitsMatch = (c: RouterConfig, match: string, p: Packet) => {
  const [kind, value] = match.split(' ')
  if (kind === 'group') return !!c.lists[value] && judge(c.lists, value, p).allow
  const [proto, ...ports] = PROTOCOLS[value]
  // A name server is also asked over TCP.
  return (p.proto === proto || (value === 'dns' && p.proto === 'tcp')) && (!ports.length || ports.includes(p.toPort ?? 0))
}
function fitsClass(c: RouterConfig, name: string, p: Packet) {
  const map = c.fw!.classes[name]
  if (!map?.matches.length) return false
  return map.all ? map.matches.every((m) => fitsMatch(c, m, p)) : map.matches.some((m) => fitsMatch(c, m, p))
}

export type Verdict = {
  action: 'inspect' | 'pass' | 'drop'
  /** The zone pair and class that decided, for the counters, and whether the drop is written to the log. */
  pair?: string; cls?: string; log?: boolean
}
/** What happens to a new packet that comes in on one interface and would leave by another. */
export function decide(r: Router, from: string | undefined, to: string | undefined, p: Packet): Verdict {
  const c = r.running
  if (from === to) return { action: 'pass' }
  if (from === undefined || to === undefined) return { action: 'drop' }
  const pair = Object.entries(c.fw!.pairs).find(([, x]) => x.from === from && x.to === to)
  const policy = pair && c.fw!.policies[pair[1].policy ?? '']
  if (!pair || !policy) return { action: 'drop' }
  const found = policy.find((e) => e.cls !== 'class-default' && fitsClass(c, e.cls, p)) ?? policy.find((e) => e.cls === 'class-default')
  return { action: found?.action ?? 'drop', pair: pair[0], cls: found?.cls ?? 'class-default', log: found?.log }
}
export const dropMessage = (p: Packet, v: Verdict) =>
  `%FW-6-DROP_PKT: Dropping ${p.proto} session ${textOf(p.from)}:${p.fromPort ?? 0} ${textOf(p.to)}:${p.toPort ?? 0} on zone-pair ${v.pair} class ${v.cls} due to  DROP action found in policy-map with ip ident 0`
export const hitsOf = (pair: string, cls: string) => `FW ${pair} ${cls}`

// The configuration as text.

export function firewallText(f: Firewall | undefined): string[][] {
  if (!f) return []
  return [
    ...Object.entries(f.classes).map(([n, x]) => [`class-map type inspect ${x.all ? 'match-all' : 'match-any'} ${n}`, ...x.matches.map((m) => (m.startsWith('group ') ? ` match access-group name ${m.slice(6)}` : ` match ${m}`))]),
    ...Object.entries(f.policies).map(([n, x]) => [`policy-map type inspect ${n}`, ...x.flatMap((e) => [e.cls === 'class-default' ? ' class class-default' : ` class type inspect ${e.cls}`, ...(e.action ? [`  ${e.action}${e.log ? ' log' : ''}`] : [])])]),
    f.zones.map((z) => `zone security ${z}`),
    Object.entries(f.pairs).flatMap(([n, x]) => [`zone-pair security ${n} source ${x.from} destination ${x.to}`, ...(x.policy ? [` service-policy type inspect ${x.policy}`] : [])]),
  ].filter((b) => b.length)
}

// The commands.

type F = Form<C>
const cmd = (form: string, help: string, does: F['does'], undo?: F['undo']): F => ({ form, help, does, undo })
const fw = (c: RouterConfig): Firewall => (c.fw ??= { zones: [], classes: {}, policies: {}, pairs: {} })
const named = (s: C) => (s.mode as { name: string }).name
const NONE = '% There is nothing by that name.'

const classMap = (form: string, help: string, all: boolean) => cmd(form, help, (s, [n]) => {
  const map = (fw(s.c).classes[n] ??= { all, matches: [] })
  map.all = all
  s.mode = { at: 'cmap', name: n }
}, (s, [n]) => { if (!s.c.fw?.classes[n]) return [NONE]; delete s.c.fw.classes[n] })

export const firewallConfig: F[] = [
  classMap('class-map type inspect match-any WORD', 'A kind of traffic: anything that fits one of its lines', false),
  classMap('class-map type inspect match-all WORD', 'A kind of traffic: only what fits all of its lines', true),
  classMap('class-map type inspect WORD', '', true),
  cmd('policy-map type inspect WORD', 'What to do with each kind of traffic', (s, [n]) => { fw(s.c).policies[n] ??= []; s.mode = { at: 'pmap', name: n } },
    (s, [n]) => { if (!s.c.fw?.policies[n]) return [NONE]; delete s.c.fw.policies[n] }),
  cmd('ip inspect log drop-pkt', 'Writes every packet the firewall drops to the log', (s) => { s.c.logDrops = true }, (s) => { delete s.c.logDrops }),
  cmd('zone security WORD', 'Makes a zone, which interfaces can then join', (s, [n]) => {
    if (n === 'self') return ['% The zone self is the router itself and is always there.']
    if (!fw(s.c).zones.includes(n)) s.c.fw!.zones.push(n)
    s.mode = { at: 'zone', name: n }
  }, (s, [n]) => {
    const f = s.c.fw
    if (!f?.zones.includes(n)) return [NONE]
    if (Object.values(s.c.ifaces).some((i) => i.zone === n) || Object.values(f.pairs).some((p) => p.from === n || p.to === n)) return [`% Zone ${n} is still in use by an interface or a zone pair.`]
    f.zones = f.zones.filter((z) => z !== n)
  }),
  cmd('zone-pair security WORD source WORD destination WORD', 'One direction between two zones', (s, [n, from, to]) => {
    for (const z of [from, to]) if (!s.c.fw?.zones.includes(z)) return [`% zone ${z} does not exist`]
    if (from === to) return ['% Source and destination are the same zone.']
    const other = Object.entries(s.c.fw!.pairs).find(([k, p]) => k !== n && p.from === from && p.to === to)
    if (other) return [`% Zone pair ${other[0]} already goes from ${from} to ${to}.`]
    s.c.fw!.pairs[n] = { ...s.c.fw!.pairs[n], from, to }
    s.mode = { at: 'zpair', name: n }
  }, (s, [n]) => { if (!s.c.fw?.pairs[n]) return [NONE]; delete s.c.fw.pairs[n] }),
  cmd('zone-pair security WORD', '', (s, [n]) => { if (!s.c.fw?.pairs[n]) return ['% Incomplete command.']; s.mode = { at: 'zpair', name: n } }, (s, [n]) => { if (!s.c.fw?.pairs[n]) return [NONE]; delete s.c.fw.pairs[n] }),
]

const match = (form: string, help: string, of: (s: C, word: string) => string | string[]) => cmd(form, help, (s, [w]) => {
  const m = of(s, w), map = s.c.fw!.classes[named(s)]
  if (Array.isArray(m)) return m
  if (!map.matches.includes(m)) map.matches.push(m)
}, (s, [w]) => { const m = of(s, w), map = s.c.fw!.classes[named(s)]; if (Array.isArray(m)) return m; map.matches = map.matches.filter((x) => x !== m) })

const classForms: F[] = [
  match('match protocol WORD', `Traffic of one protocol: ${Object.keys(PROTOCOLS).join(', ')}`, (_, w) => (Object.hasOwn(PROTOCOLS, w.toLowerCase()) ? `protocol ${w.toLowerCase()}` : [`% Protocols here: ${Object.keys(PROTOCOLS).join(' ')}`])),
  match('match access-group name WORD', 'Traffic that an access list permits', (_, w) => `group ${w}`),
]

/** Opens a class inside the policy being changed. class-default always comes last. */
function classIn(s: C, cls: string) {
  const name = (s.mode as { name: string }).name, policy = s.c.fw!.policies[name]
  if (!policy.some((e) => e.cls === cls)) {
    const at = policy.findIndex((e) => e.cls === 'class-default')
    policy.splice(at < 0 || cls === 'class-default' ? policy.length : at, 0, { cls })
  }
  s.mode = { at: 'pclass', name, cls }
}
const leave = (s: C, cls: string) => { const name = named(s); s.c.fw!.policies[name] = s.c.fw!.policies[name].filter((e) => e.cls !== cls) }
const policyForms: F[] = [
  cmd('class type inspect WORD', 'What to do with one kind of traffic', (s, [n]) => (s.c.fw!.classes[n] ? classIn(s, n) : [`% class-map ${n} not configured`]), (s, [n]) => leave(s, n)),
  cmd('class class-default', 'Everything that no class above fits. Dropped unless you say otherwise', (s) => classIn(s, 'class-default'), (s) => leave(s, 'class-default')),
]

const action = (form: string, help: string, does: 'inspect' | 'pass' | 'drop', log?: boolean) => cmd(form, help, (s) => {
  const { name, cls } = s.mode as { name: string; cls: string }, entry = s.c.fw!.policies[name].find((e) => e.cls === cls)!
  if (does === 'inspect' && cls === 'class-default') return ['% inspect is not offered for class-default.']
  entry.action = does
  if (log) entry.log = true
  else delete entry.log
}, (s) => { const { name, cls } = s.mode as { name: string; cls: string }, entry = s.c.fw!.policies[name].find((e) => e.cls === cls)!; delete entry.action; delete entry.log })
const pclassForms: F[] = [
  action('inspect', 'Lets it through, remembers the conversation and lets the answers back', 'inspect'),
  action('pass', 'Lets it through in this direction only, and remembers nothing', 'pass'),
  action('drop', 'Throws it away without a word', 'drop'),
  action('drop log', 'Throws it away and writes it to the log', 'drop', true),
  ...policyForms,
]
const pairForms: F[] = [
  cmd('service-policy type inspect WORD', 'Puts a policy on this zone pair', (s, [n]) => { if (!s.c.fw!.policies[n]) return [`% policy-map ${n} not configured`]; s.c.fw!.pairs[named(s)].policy = n }, (s) => { delete s.c.fw!.pairs[named(s)].policy }),
]
const zoneForms: F[] = [cmd('description LINE', '', () => [])]
export const firewallModes = { cmap: classForms, pmap: policyForms, pclass: pclassForms, zpair: pairForms, zone: zoneForms }

export const zoneMember: F = cmd('zone-member security WORD', 'Puts the interface in a zone of the firewall', (s, [n]) => {
  if (!s.c.fw?.zones.includes(n)) return [`%zone ${n} does not exist`]
  s.c.ifaces[named(s)].zone = n
}, (s) => { delete s.c.ifaces[named(s)].zone })

// The show commands.

export function zones(r: Router) {
  const c = r.running
  return ['zone self', '  Description: System defined zone', ...(c.fw?.zones ?? []).flatMap((z) => ['', `zone ${z}`, '  Member Interfaces:', ...Object.entries(c.ifaces).filter(([, i]) => i.zone === z).map(([n]) => `    ${n}`)])]
}
export const zonePairs = (r: Router) => Object.entries(r.running.fw?.pairs ?? {}).flatMap(([n, p], i) => [`Zone-pair name ${n} ${i + 1}`, `    Source-Zone ${p.from}  Destination-Zone ${p.to} `, `    service-policy ${p.policy ?? 'not configured'}`])
export function policyCounts(r: Router) {
  const f = r.running.fw
  return Object.entries(f?.pairs ?? {}).flatMap(([n, p]) => {
    const policy = f!.policies[p.policy ?? '']
    if (!policy) return [`Zone-pair: ${n}`, '  No service policy.', '']
    const all = policy.some((e) => e.cls === 'class-default') ? policy : [...policy, { cls: 'class-default', action: 'drop' as const }]
    return ['policy exists on zp ' + n, `  Zone-pair: ${n}`, '', `  Service-policy inspect : ${p.policy}`, ...all.flatMap((e) => {
      const map = f!.classes[e.cls], count = r.hits[hitsOf(n, e.cls)] ?? 0, does = { inspect: 'Inspect', pass: 'Pass', drop: 'Drop' }[e.action ?? 'drop']
      return ['', `    Class-map: ${e.cls} (match-${map?.all ? 'all' : 'any'})`, ...(map ? map.matches.map((m) => `      Match: ${m.replace('group ', 'access-group name ')}`) : ['      Match: any']), `      ${does}`, `        ${count} packets`]
    }), '']
  })
}
export const interfaceZones = (c: RouterConfig) => Object.entries(c.ifaces).filter(([, i]) => i.zone).map(([n, i]) => `${shortName(n)} ${i.zone}`)
