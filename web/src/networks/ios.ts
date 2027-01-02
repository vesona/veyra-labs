/**
 * The router's command line: a part of Cisco's IOS, enough for access lists, NAT, OSPF, BGP and IPsec. Each command is
 * one line in a table, with its form and what it does. How lines are read is in grammar.ts, and what is printed in show.ts.
 */
import { firewallConfig, firewallModes, firewallText, policyCounts, zoneMember, zonePairs, zones } from './firewall'
import { addLine, kindOf, lineText, readLine } from './aces'
import { policiesOf } from './bgp'
import { caret, joinNumber, piped, split, unread } from './cli'
import { ask, endings, ifaceName, read, type Form } from './grammar'
import { configText, ifaceText } from './iosText'
import { baseOf, lengthOf, numberOf, rangeOf, textOf, within } from './ip'
import { chooseId, host, restart, router, type Iface, type List, type MapEntry, type NatRule, type Router, type RouterConfig, type World } from './model'
import { neighboursOf } from './ospf'
import { attempt, carry, memory, PING, sourceOf, type Attempt } from './packets'
import { view } from './routes'
import { parentOf } from './vlans'
import * as show from './show'

export type Mode =
  | { at: 'exec' | 'config' | 'ospf' | 'bgp' | 'vty' }
  | { at: 'pclass'; name: string; cls: string }
  | { at: 'cmap' | 'pmap' | 'zpair' | 'zone' | 'if' | 'proposal' | 'policy' | 'keyring' | 'profile' | 'transform' | 'ipsec' | 'acl'; name: string }
  | { at: 'peer'; name: string; peer: string } | { at: 'map'; name: string; seq: number }
const PROMPT: Record<Mode['at'], string> = {
  exec: '', config: '(config)', if: '(config-if)', ospf: '(config-router)', bgp: '(config-router)', vty: '(config-line)', acl: '(config-ext-nacl)', map: '(config-route-map)',
  cmap: '(config-cmap)', pmap: '(config-pmap)', pclass: '(config-pmap-c)', zpair: '(config-sec-zone-pair)', zone: '(config-sec-zone)',
  proposal: '(config-ikev2-proposal)', policy: '(config-ikev2-policy)', keyring: '(config-ikev2-keyring)', peer: '(config-ikev2-keyring-peer)', profile: '(config-ikev2-profile)', transform: '(cfg-crypto-trans)', ipsec: '(ipsec-profile)',
}
export const routerPrompt = (r: Router, mode: Mode) => (r.look ? `${r.running.hostname}>` : `${r.running.hostname}${mode.at === 'acl' && r.running.lists[mode.name]?.standard ? '(config-std-nacl)' : PROMPT[mode.at]}#`)

export type C = {
  /** A copy to change, and in `at` the network before this line, for looking. */
  w: World; id: string; r: Router; c: RouterConfig; mode: Mode; at: { w: World; id: string }
  /** Counted from the end: the word of an access list line that is wrong. */
  wrong?: number
}
type F = Form<C>
const ip = (text: string) => numberOf(text)!, mask = (text: string) => lengthOf(ip(text))!
const cmd = (form: string, help: string, does: F['does'], undo?: F['undo']): F => ({ form, help, does, undo })
const drop = <T>(all: Record<string, T>, key: string, none: string): string[] | void => { if (!(key in all)) return [none]; delete all[key] }

/** Pings and connections leave traces: counted lines, translations and sealed packets. */
export function remember(w: World, a: Attempt, packets: number) {
  w.trail = a.how === 'open' ? [...new Set([...a.there.wires, ...a.back!.wires])] : undefined
  for (const { router: id, key } of a.memory.hits) { const r = router(w, id); r.hits[key] = (r.hits[key] ?? 0) + packets }
  for (const { router: id, text } of a.memory.logs) { const r = router(w, id); r.log = [...(r.log ?? []), text].slice(-20) }
  for (const [id, made] of Object.entries(a.memory.nat)) {
    const r = router(w, id)
    r.translations = [...r.translations.filter((t) => !made.some((m) => m.proto === t.proto && m.global === t.global && m.globalPort === t.globalPort && m.far === t.far && m.farPort === t.farPort)), ...made].slice(-20)
  }
}

function ping(s: C, target: string, source?: string) {
  const to = ip(target), from = source === undefined ? undefined : ip(source), a = attempt(s.w, s.id, to, PING, from)
  const mark = a.how === 'open' ? '!' : a.by !== undefined ? 'U' : '.', shown = mark === 'U' ? 'U.U.U' : mark.repeat(5)
  remember(s.w, a, 5)
  return ['Type escape sequence to abort.', `Sending 5, 100-byte ICMP Echos to ${target}, timeout is 2 seconds:`, ...(from === undefined ? [] : [`Packet sent with a source address of ${source} `]), shown,
    a.how === 'open' ? 'Success rate is 100 percent (5/5), round-trip min/avg/max = 1/2/4 ms' : 'Success rate is 0 percent (0/5)']
}

/** The routers on the way, as far as each can answer. `*` stands for one that cannot. */
export function traced(w: World, from: string, to: number, source?: number): { hops: (string | undefined)[]; arrived: boolean; stopped?: 'list' | 'other' } {
  const v = view(w), src = source ?? sourceOf(v, from, to)
  if (src === undefined) return { hops: [], arrived: false }
  const m = memory(), trip = carry(v, m, from, { proto: 'udp', from: src, fromPort: 40000, to, toPort: 33434 })
  const steps = trip.steps.filter((s) => s.ip !== undefined)
  const answers = (node: string, own: number) => carry(v, m, node, { proto: 'icmp', from: own, to: src, icmp: 'time-exceeded', fromPort: 1, toPort: 1 }).arrived === from
  const hops = steps.map((s) => (answers(s.node, s.ip!) || natBack(s.node, s.ip!) ? textOf(s.ip!) : undefined))
  // What left with a translated address gets its answers through the same translation.
  function natBack(node: string, own: number) {
    const seen = Object.values(m.nat).flat().find((t) => t.inside === src && t.far === to)
    return !!seen && carry(v, m, node, { proto: 'udp', from: own, to: seen.global, icmp: 'time-exceeded', fromPort: 33434, toPort: seen.globalPort }).arrived !== undefined
  }
  if (trip.arrived && w.nodes[trip.arrived].kind === 'host') return { hops: [...hops, attempt(w, from, to, PING, src).how === 'open' ? textOf(to) : undefined], arrived: true }
  return { hops, arrived: !!trip.arrived, stopped: trip.arrived ? undefined : trip.lost === 'list' ? 'list' : 'other' }
}
function traceroute(s: C, target: string, source?: string) {
  const { hops, arrived, stopped } = traced(s.w, s.id, ip(target), source === undefined ? undefined : ip(source))
  const lines = hops.map((h, i) => `${String(i + 1).padStart(3)} ${h === undefined ? ' *  *  * ' : i === hops.length - 1 && stopped === 'list' ? `${h} !A  *  !A` : `${h} 4 msec 4 msec 4 msec`}`)
  return ['Type escape sequence to abort.', `Tracing the route to ${target}`, ...lines, ...(arrived || stopped === 'list' ? [] : [`${String(hops.length + 1).padStart(3)}  *  *  * `, `${String(hops.length + 2).padStart(3)}  *  *  * `])]
}
const nameToSource = (s: C, name: string) => { const i = s.c.ifaces[ifaceName(name)!]; return i?.ip === undefined ? undefined : textOf(i.ip) }
const fromIface = (does: (s: C, to: string, from?: string) => string[]) => (s: C, [to, name]: string[]) => { const from = nameToSource(s, name); return from ? does(s, to, from) : ['% Invalid source interface - IP not enabled or interface is down'] }

const needs = (what: 'ospf' | 'bgp', does: (s: C, given: string[]) => string[]) => (s: C, given: string[]) => (s.c[what] ? does(s, given) : what === 'bgp' ? ['% BGP not active'] : [])
const looks: F[] = [
  cmd('show ip interface brief', 'Every interface with its address and state', (s) => show.interfaceBrief(s.at)),
  cmd('show ip interface', 'Addresses, access lists and NAT on each interface', (s) => show.interfaceIp(s.at)),
  cmd('show ip interface IFACE', 'The same for one interface', (s, [i]) => show.interfaceIp(s.at, ifaceName(i))),
  cmd('show interfaces description', 'What each interface is for', (s) => show.descriptions(s.at)),
  cmd('show ip route', 'The routing table', (s) => show.routeTable(s.at)),
  cmd('show ip route connected|static|ospf|bgp', 'Only the routes from one source', (s, [k]) => show.routeTable(s.at, k)),
  cmd('show ip route A.B.C.D', 'The route that one address takes', (s, [a]) => show.routeTo(s.at, ip(a))),
  cmd('show access-lists', 'Every access list, and how often each line matched', (s) => show.accessLists(s.at)),
  cmd('show access-lists WORD', 'One access list', (s, [n]) => show.accessLists(s.at, n)),
  cmd('show ip access-lists', 'Every access list', (s) => show.accessLists(s.at)),
  cmd('show ip access-lists WORD', 'One access list', (s, [n]) => show.accessLists(s.at, n)),
  cmd('show ip nat translations', 'Which inside address is seen as which outside address', (s) => show.translations(s.r)),
  cmd('show ip nat statistics', 'Which interfaces are inside and outside, and the rules', (s) => show.natStatistics(s.r)),
  cmd('show ip protocols', 'Which routing protocols run, and where', needs('ospf', (s) => show.ospfSummary(s.at))),
  cmd('show ip ospf neighbor', 'The OSPF neighbors and their state', needs('ospf', (s) => show.ospfNeighbours(s.at))),
  cmd('show ip ospf interface', 'Area, cost and timers of each interface', needs('ospf', (s) => show.ospfInterfaces(s.at, false))),
  cmd('show ip ospf interface brief', 'The same in one line each', needs('ospf', (s) => show.ospfInterfaces(s.at, true))),
  cmd('show ip ospf interface IFACE', 'One interface', needs('ospf', (s, [i]) => show.ospfInterfaces(s.at, false, ifaceName(i)))),
  cmd('show ip bgp', 'Every path BGP knows, the best marked >', needs('bgp', (s) => show.bgpTable(s.at))),
  cmd('show ip bgp summary', 'The BGP neighbors and how many networks each sent', needs('bgp', (s) => show.bgpSummary(s.at))),
  cmd('show ip bgp A.B.C.D', 'Every path to one network, in detail', needs('bgp', (s, [a]) => show.bgpFor(s.at, ip(a)))),
  cmd('show ip bgp PREFIX', 'Every path to one network, in detail', needs('bgp', (s, [a]) => show.bgpFor(s.at, ip(a.split('/')[0]), Number(a.split('/')[1])))),
  cmd('show ip bgp neighbors A.B.C.D advertised-routes|routes', 'What a neighbor is told, or what it told us', needs('bgp', (s, [a, what]) => show.bgpNeighbour(s.at, ip(a), what as 'routes'))),
  cmd('ping A.B.C.D', 'Asks an address for an answer', (s, [a]) => ping(s, a)),
  cmd('traceroute A.B.C.D', 'Lists the routers on the way', (s, [a]) => traceroute(s, a)),
]
const exec: F[] = [
  ...looks,
  cmd('ping A.B.C.D source A.B.C.D', 'Asks from another of the router’s addresses', (s, [a, b]) => (Object.values(s.c.ifaces).some((i) => i.ip === ip(b)) ? ping(s, a, b) : ['% Invalid source address- IP address not on any of our up interfaces'])),
  cmd('ping A.B.C.D source IFACE', 'Asks from the address of an interface', fromIface(ping)),
  cmd('traceroute A.B.C.D source IFACE', 'Lists the way from another interface', fromIface(traceroute)),
  cmd('enable', '', () => []), cmd('terminal length <0-512>', '', () => []),
  cmd('configure terminal', 'Changes the configuration', (s) => { s.mode = { at: 'config' }; return ['Enter configuration commands, one per line.  End with CNTL/Z.'] }),
  cmd('show running-config', 'The configuration in use now', (s) => configText(s.r, s.c)),
  cmd('show running-config interface IFACE', 'One interface of it', (s, [i]) => (s.c.ifaces[ifaceName(i)!] ? ['Building configuration...', '', ...ifaceText(ifaceName(i)!, s.c.ifaces[ifaceName(i)!]), 'end'] : ['% Invalid interface'])),
  cmd('show startup-config', 'The configuration a restart would load', (s) => configText(s.r, s.r.startup).slice(1)),
  cmd('show logging', 'Messages about what does not work', (s) => {
    // Whoever keeps trying has tried again since anybody last looked.
    for (const t of s.w.background ?? []) remember(s.w, attempt(s.w, t.from, host(s.w, t.to).ip, { proto: t.proto, port: t.port }), 1)
    return [...show.logging(s.at), ...(router(s.w, s.id).log ?? [])]
  }),
  cmd('show zone security', 'The zones and their interfaces', (s) => zones(s.r)),
  cmd('show zone-pair security', 'The pairs of zones and their policies', (s) => zonePairs(s.r)),
  cmd('show policy-map type inspect zone-pair', 'What each zone pair did with its traffic', (s) => policyCounts(s.r)),
  cmd('show class-map type inspect', 'The kinds of traffic', (s) => firewallText(s.c.fw && { ...s.c.fw, policies: {}, zones: [], pairs: {} }).flat()),
  cmd('show policy-map type inspect', 'The policies', (s) => firewallText(s.c.fw && { ...s.c.fw, classes: {}, zones: [], pairs: {} }).flat()),
  cmd('show ip prefix-list', 'The prefix lists', (s) => show.prefixLists(s.at)),
  cmd('show route-map', 'The route maps', (s) => configText(s.r, { ...s.c }).filter((_, i, all) => { let at = i; while (all[at].startsWith(' ')) at--; return all[at].startsWith('route-map') })),
  cmd('show crypto ikev2 sa', 'Tunnels whose two ends have agreed', (s) => show.ikeSessions(s.at)),
  cmd('show crypto ipsec sa', 'Packets sealed and opened by each tunnel', (s) => show.ipsecSessions(s.at)),
  cmd('show crypto session', 'Whether each tunnel is up', (s) => show.cryptoSession(s.at)),
  cmd('write memory', 'Saves the running configuration', save), cmd('write', '', save), cmd('copy running-config startup-config', 'Saves the running configuration', save),
  cmd('reload', 'Restarts the router with what was saved', (s) => {
    const lost = JSON.stringify(s.c) !== JSON.stringify(s.r.startup)
    Object.assign(s.r, restart(s.r))
    return [...(lost ? ['The configuration had changes that were not saved. They are gone.'] : []), 'The router has restarted.']
  }),
  cmd('clear ip nat translation *', 'Forgets the translations', (s) => { s.r.translations = [] }),
  cmd('clear access-list counters', 'Counts from zero again', (s) => { s.r.hits = Object.fromEntries(Object.entries(s.r.hits).filter(([k]) => k.startsWith('Tunnel'))) }),
  cmd('clear ip ospf process', 'Starts OSPF again, for example with a new router id', (s) => { if (s.c.ospf) s.r.ospfId = chooseId(s.c) }),
  cmd('clear ip bgp *', 'Ends every BGP session and starts it again', applyPolicies), cmd('clear ip bgp A.B.C.D', 'The same for one neighbor', applyPolicies),
  cmd('clear ip bgp * soft', 'Puts new policies to work without ending a session', applyPolicies), cmd('clear ip bgp A.B.C.D soft', 'The same for one neighbor', applyPolicies),
  cmd('clear ip bgp * soft in|out', '', applyPolicies), cmd('clear ip bgp A.B.C.D soft in|out', '', applyPolicies), cmd('clear ip bgp * in|out', '', applyPolicies), cmd('clear ip bgp A.B.C.D in|out', '', applyPolicies),
  cmd('clear crypto session', 'Ends the tunnels, so that they are agreed again', () => []), cmd('clear crypto ikev2 sa', '', () => []), cmd('clear crypto sa', '', () => []),
]
function save(s: C) { s.r.startup = structuredClone(s.c); return ['Building configuration...', '[OK]'] }
function applyPolicies(s: C, given: string[]) {
  const one = numberOf(given[0]), waiting = s.r.applied
  // For one neighbour, the others keep the policies they had.
  if (waiting && one !== undefined && Object.keys(waiting.neighbours).some((n) => n !== String(one))) delete waiting.neighbours[one]
  else delete s.r.applied
}

const iface = (s: C) => s.c.ifaces[(s.mode as { name: string }).name]
const named = (s: C) => (s.mode as { name: string }).name
const setIface = (form: string, help: string, does: (i: Iface, given: string[], s: C) => string[] | void, undo?: (i: Iface, given: string[], s: C) => string[] | void) => cmd(form, help, (s, g) => does(iface(s), g, s), undo && ((s, g) => undo(iface(s), g, s)))
const onTunnel = (does: (t: NonNullable<Iface['tunnel']>, given: string[], s: C) => string[] | void) => (i: Iface, given: string[], s: C) => (i.tunnel ? does(i.tunnel, given, s) : ['% This is not a tunnel interface'])

const ifaceForms: F[] = [
  zoneMember,
  setIface('ip address A.B.C.D MASK', 'Gives the interface its address', (i, [a, m], s) => {
    const length = mask(m), at = ip(a), name = named(s)
    if (name.includes('.') && !i.encap) return ['% Configuring IP routing on a LAN subinterface is only allowed if that', 'subinterface is already configured as part of an IEEE 802.10, IEEE 802.1Q,', 'or ISL vLAN.']
    if (length < 31 && (at === baseOf(at, length) || at === (baseOf(at, length) | ~(0xffffffff << (32 - length))) >>> 0)) return [`Bad mask /${length} for address ${a}`]
    const clash = Object.entries(s.c.ifaces).find(([n, o]) => n !== name && o.ip !== undefined && (within(at, baseOf(o.ip, o.length!), o.length!) || within(o.ip, baseOf(at, length), length)))
    if (clash) return [`% ${textOf(baseOf(at, length))} overlaps with ${clash[0]}`]
    Object.assign(i, { ip: at, length })
  }, (i) => { delete i.ip; delete i.length }),
  setIface('encapsulation dot1q <1-4094>', 'Takes the frames of one VLAN, by their 802.1Q tag', (i, [n], s) => encapsulate(s, i, Number(n)), (i) => { delete i.encap }),
  setIface('encapsulation dot1q <1-4094> native', 'The same for the VLAN that has no tag', (i, [n], s) => encapsulate(s, i, Number(n), true), (i) => { delete i.encap }),
  setIface('shutdown', 'Switches the interface off', (i) => { i.up = false }, (i) => { i.up = true }),
  setIface('description LINE', 'Says what the interface is for', (i, [t]) => { i.about = t }, (i) => { delete i.about }),
  setIface('ip access-group WORD in|out', 'Puts an access list on what comes in or goes out', (i, [n, way]) => { i[way as 'in' | 'out'] = n }, (i, [n, way]) => { if (way) delete i[way as 'in' | 'out']; else for (const w of ['in', 'out'] as const) if (i[w] === n) delete i[w] }),
  setIface('ip nat inside|outside', 'Says which side of NAT this is', (i, [side]) => { i.nat = side as 'inside' }, (i, [side]) => { if (!side || i.nat === side) delete i.nat }),
  setIface('ip mtu <68-1500>', 'The largest packet', (i, [n]) => { i.mtu = Number(n) === 1500 ? undefined : Number(n) }, (i) => { delete i.mtu }),
  setIface('ip tcp adjust-mss <500-1460>', 'Keeps TCP segments small enough for a tunnel', () => [], () => []),
  setIface('ip ospf <1-65535> area <0-4294967295>', 'Runs OSPF on this interface', (i, [p, a], s) => {
    if (s.c.ospf && s.c.ospf.process !== Number(p)) return ['% This router has one OSPF process here, with another number.']
    s.c.ospf ??= newOspf(Number(p))
    i.ospf = { process: Number(p), area: Number(a) }
  }, (i) => { delete i.ospf }),
  setIface('ip ospf cost <1-65535>', 'What the way through this interface costs', (i, [n]) => { i.cost = Number(n) }, (i) => { delete i.cost }),
  setIface('ip ospf hello-interval <1-65535>', 'Seconds between hellos', (i, [n]) => { i.hello = Number(n) === 10 ? undefined : Number(n) }, (i) => { delete i.hello }),
  setIface('ip ospf dead-interval <1-65535>', 'Seconds until a silent neighbor is given up', (i, [n]) => { i.dead = Number(n) }, (i) => { delete i.dead }),
  setIface('ip ospf network point-to-point|broadcast', 'The kind of link', (i, [k]) => { i.point = k === 'point-to-point' || undefined }, (i) => { delete i.point }),
  setIface('tunnel source IFACE', 'Where the tunnel starts', onTunnel((t, [n], s) => { if (!s.c.ifaces[ifaceName(n)!]) return ['% Invalid interface']; t.source = ifaceName(n) }), onTunnel((t) => { delete t.source })),
  setIface('tunnel source A.B.C.D', 'Where the tunnel starts', onTunnel((t, [a], s) => { const n = Object.keys(s.c.ifaces).find((x) => s.c.ifaces[x].ip === ip(a)); if (!n) return ['% That address is on none of this router’s interfaces.']; t.source = n })),
  setIface('tunnel destination A.B.C.D', 'The outside address of the far end', onTunnel((t, [a]) => { t.to = ip(a) }), onTunnel((t) => { delete t.to })),
  setIface('tunnel mode ipsec ipv4', 'IPsec alone, without GRE inside', onTunnel((t) => { t.ipsec = true }), onTunnel((t) => { delete t.ipsec })),
  setIface('tunnel mode gre ip', 'GRE', onTunnel((t) => { delete t.ipsec })),
  setIface('tunnel protection ipsec profile WORD', 'Encrypts the tunnel', onTunnel((t, [n]) => { t.profile = n }), onTunnel((t) => { delete t.profile })),
]

function encapsulate(s: C, i: Iface, vlan: number, native?: boolean) {
  const name = named(s)
  if (!name.includes('.')) return ['% Encapsulation is set on a subinterface, such as gi0/0.10.']
  const taken = Object.entries(s.c.ifaces).find(([n, o]) => n !== name && parentOf(n) === parentOf(name) && o.encap?.vlan === vlan)
  if (taken) return [`% VLAN ${vlan} is already used by ${taken[0]}.`]
  i.encap = { vlan, ...(native ? { native } : {}) }
}

const newOspf = (process: number): NonNullable<RouterConfig['ospf']> => ({ process, networks: [], quiet: false, passive: [], reference: 100, redistribute: [] })
const ospfForms: F[] = [
  cmd('router-id A.B.C.D', 'The name this router has in OSPF', (s, [a]) => {
    s.c.ospf!.id = ip(a)
    if (neighboursOf(s.w, view(s.at.w).tunnels, s.id).length) return ['% OSPF: Reload or use "clear ip ospf process" command, for this to take effect']
    s.r.ospfId = ip(a)
  }, (s) => { delete s.c.ospf!.id }),
  cmd('network A.B.C.D WILD area <0-4294967295>', 'Runs OSPF on every interface with an address in this range', (s, [a, x, area]) => {
    const range = rangeOf(ip(a), ip(x)), o = s.c.ospf!
    o.networks = [...o.networks.filter((n) => n.range.net !== range.net || n.range.wild !== range.wild), { range, area: Number(area) }]
  }, (s, [a, x]) => { const range = rangeOf(ip(a), ip(x ?? '0.0.0.0')), o = s.c.ospf!, left = o.networks.filter((n) => n.range.net !== range.net || n.range.wild !== range.wild); if (left.length === o.networks.length) return ['% There is no such network statement.']; o.networks = left }),
  cmd('passive-interface default', 'Sends hellos nowhere, unless an interface is named with "no"', (s) => { Object.assign(s.c.ospf!, { quiet: true, passive: [] }) }, (s) => { Object.assign(s.c.ospf!, { quiet: false, passive: [] }) }),
  cmd('passive-interface IFACE', 'Announces the network of an interface without looking for neighbors there', (s, [i]) => passive(s, i, true), (s, [i]) => passive(s, i, false)),
  cmd('default-information originate', 'Tells the others about this router’s default route', (s) => { s.c.ospf!.originate = { always: false } }, (s) => { delete s.c.ospf!.originate }),
  cmd('default-information originate always', 'The same, even without a default route of its own', (s) => { s.c.ospf!.originate = { always: true } }),
  cmd('auto-cost reference-bandwidth <1-4294967>', 'The speed in Mbit/s that costs 1', (s, [n]) => { s.c.ospf!.reference = Number(n); return ['% OSPF: Reference bandwidth is changed.', '        Please ensure reference bandwidth is consistent across all routers.'] }, (s) => { s.c.ospf!.reference = 100 }),
  cmd('redistribute connected|static|bgp', '', redistribute, unredistribute), cmd('redistribute connected|static|bgp subnets', 'Passes on routes from elsewhere', redistribute, unredistribute),
  cmd('redistribute bgp <1-4294967295> subnets', 'Passes on what BGP has learned', (s) => redistribute(s, ['bgp']), (s) => unredistribute(s, ['bgp'])),
]
function passive(s: C, text: string, on: boolean) {
  const o = s.c.ospf!, name = ifaceName(text)!
  if (!s.c.ifaces[name]) return ['% Invalid interface']
  o.passive = o.passive.filter((x) => x !== name)
  if (on !== o.quiet) o.passive.push(name)
}
function redistribute(s: C, [from]: string[]) { const o = (s.mode.at === 'bgp' ? s.c.bgp : s.c.ospf)!; if (!o.redistribute.includes(from)) o.redistribute.push(from) }
function unredistribute(s: C, [from]: string[]) { const o = (s.mode.at === 'bgp' ? s.c.bgp : s.c.ospf)!; o.redistribute = o.redistribute.filter((x) => x !== from) }

const MISSING = '% Specify remote-as or peer-group commands first'
const setNeighbour = (rest: string, help: string, does: (n: NonNullable<RouterConfig['bgp']>['neighbours'][string], given: string[]) => string[] | void, undo: (n: NonNullable<RouterConfig['bgp']>['neighbours'][string], given: string[]) => void) =>
  cmd(`neighbor A.B.C.D ${rest}`, help, (s, [a, ...g]) => { const n = s.c.bgp!.neighbours[ip(a)]; return n ? does(n, g) : [MISSING] }, (s, [a, ...g]) => { const n = s.c.bgp!.neighbours[ip(a)]; if (!n) return [MISSING]; undo(n, g) })
const policy = (word: string, help: string, key: 'maps' | 'prefixes' | 'paths') => setNeighbour(`${word} ${key === 'paths' ? '<1-500>' : 'WORD'} in|out`, help, (n, [name, way]) => { n[key][way as 'in'] = name }, (n, [, way]) => { if (way) delete n[key][way as 'in']; else n[key] = {} })
const bgpForms: F[] = [
  cmd('neighbor A.B.C.D remote-as <1-4294967295>', 'A router to speak BGP with, and its AS number', (s, [a, as]) => {
    if (Object.values(s.c.ifaces).some((i) => i.ip === ip(a))) return ['% Cannot configure the local system as neighbor']
    s.c.bgp!.neighbours[ip(a)] = { ...s.c.bgp!.neighbours[ip(a)] ?? { maps: {}, prefixes: {}, paths: {} }, as: Number(as) }
  }, (s, [a]) => { delete s.c.bgp!.neighbours[ip(a)] }),
  { form: 'neighbor A.B.C.D', does: () => ['% Incomplete command.'], undo: (s, [a]) => { delete s.c.bgp!.neighbours[ip(a)] } },
  setNeighbour('description LINE', 'Who the neighbor is', (n, [t]) => { n.about = t }, (n) => { delete n.about }),
  setNeighbour('shutdown', 'Ends the session and keeps its settings', (n) => { n.off = true }, (n) => { delete n.off }),
  setNeighbour('activate', '', () => [], () => {}),
  policy('route-map', 'A route map for what is learned (in) or told (out)', 'maps'), policy('prefix-list', 'Only the networks a prefix list permits', 'prefixes'), policy('filter-list', 'Only the paths an AS path list permits', 'paths'),
  setNeighbour('next-hop-self', 'Names this router as the way to what it learned outside', (n) => { n.self = true }, (n) => { delete n.self }),
  setNeighbour('update-source IFACE', 'Speaks from the address of an interface', (n, [i]) => { n.source = ifaceName(i) }, (n) => { delete n.source }),
  setNeighbour('ebgp-multihop <1-255>', 'Lets the neighbor be further than one router away', (n) => { n.multihop = true }, (n) => { delete n.multihop }), setNeighbour('ebgp-multihop', '', (n) => { n.multihop = true }, (n) => { delete n.multihop }),
  setNeighbour('weight <0-65535>', 'Prefers paths from this neighbor, on this router only', (n, [x]) => { n.weight = Number(x) }, (n) => { delete n.weight }),
  cmd('network A.B.C.D mask MASK', 'Announces a network that is in the routing table exactly like this', (s, [a, m]) => {
    const length = mask(m), base = baseOf(ip(a), length), b = s.c.bgp!
    if (!b.networks.some((n) => n.base === base && n.length === length)) b.networks.push({ base, length })
  }, (s, [a, m]) => { const b = s.c.bgp!, length = m ? mask(m) : undefined; b.networks = b.networks.filter((n) => n.base !== ip(a) || (length !== undefined && n.length !== length)) }),
  cmd('network A.B.C.D', '', (s, [a]) => { const at = ip(a), first = at >>> 24, length = first < 128 ? 8 : first < 192 ? 16 : 24; s.c.bgp!.networks.push({ base: baseOf(at, length), length }) }),
  cmd('bgp router-id A.B.C.D', 'The name this router has in BGP', (s, [a]) => { s.c.bgp!.id = ip(a) }, (s) => { delete s.c.bgp!.id }),
  cmd('bgp log-neighbor-changes', '', () => [], () => []),
  cmd('redistribute connected|static|ospf', 'Announces routes from elsewhere', redistribute, unredistribute),
  cmd('address-family ipv4', '', () => []), cmd('address-family ipv4 unicast', '', () => []), cmd('exit-address-family', '', () => []),
]

const entry = (s: C) => { const m = s.mode as { name: string; seq: number }; return s.c.maps[m.name].find((e) => e.seq === m.seq)! }
const setMap = (form: string, help: string, does: (e: MapEntry, given: string[]) => void, undo: (e: MapEntry) => void) => cmd(form, help, (s, g) => does(entry(s), g), (s) => undo(entry(s)))
const mapForms: F[] = [
  setMap('match ip address prefix-list WORD', 'Only for the networks a prefix list permits', (e, [n]) => { e.prefixes.push(n) }, (e) => { e.prefixes = [] }),
  setMap('match as-path <1-500>', 'Only for the paths an AS path list permits', (e, [n]) => { e.paths.push(n) }, (e) => { e.paths = [] }),
  setMap('set local-preference <0-4294967295>', 'How much this AS prefers the path. Higher wins, 100 is usual', (e, [n]) => { e.preference = Number(n) }, (e) => { delete e.preference }),
  setMap('set as-path prepend LINE', 'Makes the path longer by naming an AS again', (e, [t]) => { const all = t.split(/\s+/).map(Number); if (all.every((n) => n > 0)) e.prepend = all }, (e) => { delete e.prepend }),
  setMap('set metric <0-4294967295>', 'A hint for the neighbor. Lower wins', (e, [n]) => { e.metric = Number(n) }, (e) => { delete e.metric }),
  setMap('set weight <0-65535>', 'Prefers the path on this router only', (e, [n]) => { e.weight = Number(n) }, (e) => { delete e.weight }),
]

const CIPHERS = ['esp-aes', 'esp-gcm', 'esp-3des', 'esp-des'], HASHES = ['esp-sha256-hmac', 'esp-sha384-hmac', 'esp-sha512-hmac', 'esp-sha-hmac', 'esp-md5-hmac']
const several = (kind: 'encryption' | 'integrity' | 'group', known: string[]) => cmd(`${kind} LINE`, `One or more of ${known.join(', ')}`, (s, [t]) => {
  const all = t.toLowerCase().split(/\s+/), wrong = all.find((x) => !known.includes(x))
  if (wrong) return [`% ${wrong} is not one of: ${known.join(' ')}`]
  s.c.crypto.proposals[named(s)][kind] = all
}, (s) => { s.c.crypto.proposals[named(s)][kind] = [] })
const peer = (s: C) => { const m = s.mode as { name: string; peer: string }; return s.c.crypto.keyrings[m.name].find((p) => p.name === m.peer)! }
const profile = (s: C) => s.c.crypto.profiles[named(s)], secure = (s: C) => s.c.crypto.ipsec[named(s)]
const cryptoForms: Partial<Record<Mode['at'], F[]>> = {
  proposal: [several('encryption', ['aes-cbc-128', 'aes-cbc-192', 'aes-cbc-256', 'aes-gcm-128', 'aes-gcm-256', '3des', 'des']), several('integrity', ['md5', 'sha1', 'sha256', 'sha384', 'sha512']), several('group', ['1', '2', '5', '14', '15', '16', '19', '20', '21', '24']), cmd('prf LINE', '', () => [])],
  policy: [cmd('proposal WORD', 'A proposal to offer', (s, [n]) => { const p = s.c.crypto.policies[named(s)]; if (!p.includes(n)) p.push(n) }, (s, [n]) => { s.c.crypto.policies[named(s)] = s.c.crypto.policies[named(s)].filter((x) => x !== n) }), cmd('match fvrf any', '', () => [])],
  keyring: [cmd('peer WORD', 'A far end and its keys', (s, [n]) => { const k = s.c.crypto.keyrings[named(s)]; if (!k.some((p) => p.name === n)) k.push({ name: n }); s.mode = { at: 'peer', name: named(s), peer: n } }, (s, [n]) => { s.c.crypto.keyrings[named(s)] = s.c.crypto.keyrings[named(s)].filter((p) => p.name !== n) })],
  peer: [
    cmd('address A.B.C.D', 'The outside address of the far end', (s, [a]) => { Object.assign(peer(s), { address: ip(a), length: 32 }) }, (s) => { delete peer(s).address }), cmd('address A.B.C.D MASK', '', (s, [a, m]) => { Object.assign(peer(s), { address: baseOf(ip(a), mask(m)), length: mask(m) }) }),
    cmd('pre-shared-key WORD', 'The key that both ends know', (s, [k]) => { Object.assign(peer(s), { local: k, remote: k }) }, (s) => { const p = peer(s); delete p.local; delete p.remote }), cmd('pre-shared-key local|remote WORD', 'A different key for each direction', (s, [way, k]) => { peer(s)[way as 'local'] = k }),
  ],
  profile: [
    cmd('match identity remote address A.B.C.D', 'Which far end this is for', (s, [a]) => { profile(s).remote = { ip: ip(a), length: 32 } }, (s) => { delete profile(s).remote }), cmd('match identity remote address A.B.C.D MASK', 'Which far end this is for', (s, [a, m]) => { profile(s).remote = { ip: baseOf(ip(a), mask(m)), length: mask(m) } }),
    cmd('authentication local|remote pre-share|rsa-sig', 'How each side proves who it is', (s, [way, how]) => { profile(s)[way === 'local' ? 'local' : 'accepts'] = how }, (s, [way]) => { delete profile(s)[way === 'local' ? 'local' : 'accepts'] }),
    cmd('keyring local WORD', 'Where the keys are', (s, [n]) => { profile(s).keyring = n }, (s) => { delete profile(s).keyring }), cmd('lifetime <120-86400>', '', () => []),
  ],
  transform: [cmd('mode tunnel|transport', 'Whether the whole packet is wrapped, or only its content', (s, [m]) => { s.c.crypto.transforms[named(s)].transport = m === 'transport' })],
  ipsec: [
    cmd('set transform-set WORD', 'How packets are sealed', (s, [n]) => { if (!s.c.crypto.transforms[n]) return [`ERROR: transform set with tag "${n}" does not exist.`]; secure(s).transforms = [n] }, (s) => { secure(s).transforms = [] }),
    cmd('set ikev2-profile WORD', 'Who the far end is', (s, [n]) => { secure(s).profile = n }, (s) => { delete secure(s).profile }),
    cmd('set pfs group2|group5|group14|group15|group16|group19|group20|group21', 'New keys that do not follow from old ones', (s, [g]) => { secure(s).group = g.slice(5) }, (s) => { delete secure(s).group }),
  ],
}
const opens = (form: string, help: string, at: 'proposal' | 'policy' | 'keyring' | 'profile' | 'ipsec', all: (c: RouterConfig) => Record<string, unknown>, blank: () => unknown) =>
  cmd(`${form} WORD`, help, (s, [n]) => { all(s.c)[n] ??= blank(); s.mode = { at, name: n } }, (s, [n]) => (n ? drop(all(s.c), n, '% There is nothing by that name.') : ['% Incomplete command.']))
const transformSet = (s: C, [name, text]: string[]) => {
  const all = text.toLowerCase().split(/\s+/), bits = /^\d+$/.test(all[1] ?? '') ? all.splice(1, 1)[0] : undefined, [first, hash] = all
  if (!CIPHERS.includes(first) || (hash && !HASHES.includes(hash)) || all.length > 2) return [`% Not understood. Ciphers: ${CIPHERS.join(' ')}, with 128, 192 or 256 after esp-aes and esp-gcm. Checks: ${HASHES.join(' ')}.`]
  if (bits && !['128', '192', '256'].includes(bits)) return ['% The key size is 128, 192 or 256.']
  const cipher = first.endsWith('des') ? first : bits && bits !== '128' ? `${first} ${bits}` : first
  s.c.crypto.transforms[name] = { cipher, ...(hash ? { hash } : {}), transport: false }
  s.mode = { at: 'transform', name }
}

const route = (s: C, base: number, length: number, way: { via?: number; iface?: string }, distance = 1, away = false): string[] | void => {
  if (baseOf(base, length) !== base) return ['%Inconsistent address and mask']
  if (way.iface && way.iface !== 'Null0' && !s.c.ifaces[way.iface]) return ['% Invalid interface']
  if (way.via !== undefined && Object.values(s.c.ifaces).some((i) => i.ip === way.via)) return ["%Invalid next hop address (it's this router)"]
  const same = (r: RouterConfig['routes'][number]) => r.base === base && r.length === length && (r.via === way.via && r.iface === way.iface)
  const left = s.c.routes.filter((r) => !same(r) && !(away && way.via === undefined && !way.iface && r.base === base && r.length === length))
  if (away && left.length === s.c.routes.length) return ['%No matching route to delete']
  s.c.routes = away ? left : [...left, { base, length, ...way, distance }]
}
const routeForm = (rest: string, help: string, way: (given: string[]) => [{ via?: number; iface?: string }, number?]) => cmd(`ip route A.B.C.D MASK${rest}`, help, (s, [a, m, ...g]) => route(s, ip(a), mask(m), ...way(g)), (s, [a, m, ...g]) => (m ? route(s, ip(a), mask(m), g.length ? way(g)[0] : {}, 1, true) : ['% Incomplete command.']))

const natRule = (s: C, n: NatRule, away?: boolean): string[] | void => {
  const id = (x: NatRule) => JSON.stringify(x.kind === 'dynamic' ? { ...x, overload: true } : x), left = s.c.nat.filter((x) => id(x) !== id(n))
  if (away) {
    if (left.length === s.c.nat.length) return ['% There is no such rule.']
    s.r.translations = []
  } else if (n.kind === 'static' && left.some((x) => x.kind === 'static' && x.global === n.global && x.iface === n.iface && x.proto === n.proto && x.globalPort === n.globalPort)) return ['% That outside address and port are already in use by another rule.']
  s.c.nat = away ? left : [...left, n]
}
const nat = (rest: string, help: string, rule: (given: string[]) => NatRule) => cmd(`ip nat inside source ${rest}`, help, (s, g) => natRule(s, rule(g)), (s, g) => (g.length === rest.split(' ').filter((t) => /^[A-Z<]|\|/.test(t)).length ? natRule(s, rule(g), true) : ['% Incomplete command.']))
const pool = (s: C, name: string, a: string, b: string, length: number): string[] | void => {
  if (ip(b) < ip(a) || !within(ip(b), baseOf(ip(a), length), length)) return ['%Pool has invalid range or crosses a subnet.']
  s.c.pools[name] = { from: ip(a), to: ip(b), length }
}
const list = (s: C, kind: string, name: string): string[] | void => {
  const standard = kind === 'standard', number = kindOf(name)
  if (/^\d+$/.test(name) && number !== standard) return ['% Invalid access list name.']
  if (s.c.lists[name] && s.c.lists[name].standard !== standard) return ['%A named IP access list with this name already exists']
  s.c.lists[name] ??= { standard, lines: [] }
  s.mode = { at: 'acl', name }
}
const prefixLine = (s: C, name: string, allow: string, prefix: string, seq?: number, ge?: number, le?: number): string[] | void => {
  const [a, l] = prefix.split('/'), length = Number(l), all = s.c.prefixLists[name] ?? []
  if ((ge !== undefined && ge <= length) || (le !== undefined && le <= length) || (ge !== undefined && le !== undefined && ge > le)) return ['% Invalid prefix range, make sure: len < ge-value <= le-value']
  const line = { seq: seq ?? (all.at(-1)?.seq ?? 0) + 5, allow: allow === 'permit', base: baseOf(ip(a), length), length, ...(ge === undefined ? {} : { ge }), ...(le === undefined ? {} : { le }) }
  s.c.prefixLists[name] = [...all.filter((x) => x.seq !== line.seq), line].sort((x, y) => x.seq - y.seq)
}
const prefixForms = ['', ' seq <1-4294967294>'].flatMap((where) => ['', ' ge <1-32>', ' le <1-32>', ' ge <1-32> le <1-32>'].map((size) => cmd(`ip prefix-list WORD${where} permit|deny PREFIX${size}`, size || where ? '' : 'Picks out networks by address and length', (s, [name, ...g]) => {
  const seq = where ? Number(g.shift()) : undefined, [allow, prefix, a, b] = g
  return prefixLine(s, name, allow, prefix, seq, size.includes('ge') ? Number(a) : undefined, size.includes('le') ? Number(b ?? a) : undefined)
}, (s, [name, ...g]) => { if (where && g.length) s.c.prefixLists[name] = (s.c.prefixLists[name] ?? []).filter((x) => x.seq !== Number(g[0])); if (!g.length || !s.c.prefixLists[name]?.length) return drop(s.c.prefixLists, name, `% Could not find ip prefix-list ${name}`) })))

const config: F[] = [
  cmd('interface IFACE', 'Chooses an interface to configure', (s, [n]) => {
    const name = ifaceName(n)!
    if (!s.c.ifaces[name]) {
      const sub = name.includes('.') && !!s.c.ifaces[parentOf(name)]
      if (!sub && !name.startsWith('Loopback') && !name.startsWith('Tunnel')) return [`% Invalid interface. This router has ${Object.keys(s.c.ifaces).filter((x) => x.startsWith('Gig') && !x.includes('.')).join(', ')}.`]
      s.c.ifaces[name] = { up: true, ...(name.startsWith('Tunnel') ? { tunnel: {} } : {}) }
      // A router lists a subinterface right after its port.
      if (sub) s.c.ifaces = s.r.running.ifaces = Object.fromEntries(Object.entries(s.c.ifaces).sort(([a], [b]) => (a.startsWith('Gig') && b.startsWith('Gig') ? a.localeCompare(b, 'en', { numeric: true }) : 0)))
    }
    s.mode = { at: 'if', name }
  }, (s, [n]) => { const name = ifaceName(n ?? '') ?? ''; if (name.startsWith('Gig') && !name.includes('.')) return ['% Physical interfaces cannot be removed.']; return drop(s.c.ifaces, name, '% Invalid interface') }),
  cmd('hostname WORD', 'Names the router', (s, [n]) => { s.c.hostname = n.slice(0, 20) }),
  routeForm(' A.B.C.D', 'A route by hand: the network, and the next router', ([a]) => [{ via: ip(a) }]), routeForm(' A.B.C.D <1-255>', 'With a distance: a higher one is used only when nothing better is left', ([a, d]) => [{ via: ip(a) }, Number(d)]),
  routeForm(' IFACE', 'Out of an interface, or to null0 to drop it', ([i]) => [{ iface: ifaceName(i) }]), routeForm(' IFACE <1-255>', '', ([i, d]) => [{ iface: ifaceName(i) }, Number(d)]),
  routeForm(' IFACE A.B.C.D', '', ([i, a]) => [{ iface: ifaceName(i), via: ip(a) }]), routeForm(' IFACE A.B.C.D <1-255>', '', ([i, a, d]) => [{ iface: ifaceName(i), via: ip(a) }, Number(d)]),
  cmd('ip access-list standard|extended WORD', 'Opens an access list: standard looks at the source, extended at everything', (s, [k, n]) => list(s, k, n), (s, [k, n]) => (n ? (k && drop(s.c.lists, n, '% There is no such list.')) || [] : ['% Incomplete command.'])),
  cmd('ip access-list resequence WORD <1-2147483647> <1-2147483647>', 'Numbers the lines again: first number, and step', (s, [n, a, b]) => { const l = s.c.lists[n]; if (!l) return ['% There is no such list.']; l.lines = l.lines.map((x, i) => ({ ...x, seq: Number(a) + i * Number(b) })); s.r.hits = {} }),
  cmd('access-list <1-2699> LINE', 'Adds a line to a list with a number', (s, [n, text]) => {
    const standard = kindOf(n)
    if (standard === undefined) return ['% A list has a number from 1 to 99 (standard) or 100 to 199 (extended).']
    return aceLine(s, s.c.lists[n] ??= { standard, lines: [] }, text.split(/\s+/)) ?? []
  }, (s, [n]) => drop(s.c.lists, n, '% There is no such list.')),
  nat('list WORD interface IFACE overload', 'Many inside addresses behind the address of an interface', ([l, i]) => ({ kind: 'dynamic', list: l, iface: ifaceName(i), overload: true })), nat('list WORD interface IFACE', '', ([l, i]) => ({ kind: 'dynamic', list: l, iface: ifaceName(i), overload: true })),
  nat('list WORD pool WORD overload', 'Many inside addresses behind a pool', ([l, p]) => ({ kind: 'dynamic', list: l, pool: p, overload: true })), nat('list WORD pool WORD', 'One outside address for each computer', ([l, p]) => ({ kind: 'dynamic', list: l, pool: p, overload: false })),
  nat('static A.B.C.D A.B.C.D', 'One inside address always has this outside address', ([a, b]) => ({ kind: 'static', inside: ip(a), global: ip(b) })),
  nat('static tcp|udp A.B.C.D <1-65535> A.B.C.D <1-65535>', 'One port of an outside address goes to one computer', ([t, a, p, b, q]) => ({ kind: 'static', proto: t as 'tcp', inside: ip(a), insidePort: Number(p), global: ip(b), globalPort: Number(q) })),
  nat('static tcp|udp A.B.C.D <1-65535> interface IFACE <1-65535>', 'The same with the address of an interface', ([t, a, p, i, q]) => ({ kind: 'static', proto: t as 'tcp', inside: ip(a), insidePort: Number(p), iface: ifaceName(i), globalPort: Number(q) })),
  cmd('ip nat pool WORD A.B.C.D A.B.C.D netmask MASK', 'Outside addresses to give out', (s, [n, a, b, m]) => pool(s, n, a, b, mask(m)), (s, [n]) => drop(s.c.pools, n, '%Pool not found')), cmd('ip nat pool WORD A.B.C.D A.B.C.D prefix-length <1-32>', '', (s, [n, a, b, l]) => pool(s, n, a, b, Number(l))),
  cmd('router ospf <1-65535>', 'Starts OSPF, or opens its settings', (s, [n]) => {
    if (s.c.ospf && s.c.ospf.process !== Number(n)) return [`% OSPF already runs here as process ${s.c.ospf.process}.`]
    s.c.ospf ??= newOspf(Number(n))
    s.mode = { at: 'ospf' }
  }, (s) => { delete s.c.ospf; delete s.r.ospfId; for (const i of Object.values(s.c.ifaces)) delete i.ospf }),
  cmd('router bgp <1-4294967295>', 'Starts BGP with your AS number, or opens its settings', (s, [n]) => {
    if (s.c.bgp && s.c.bgp.as !== Number(n)) return [`BGP is already running; AS is ${s.c.bgp.as}`]
    s.c.bgp ??= { as: Number(n), networks: [], neighbours: {}, redistribute: [] }
    s.mode = { at: 'bgp' }
  }, (s) => { delete s.c.bgp }),
  ...prefixForms,
  cmd('ip as-path access-list <1-500> permit|deny LINE', 'Picks out paths by the AS numbers in them. ^$ is what starts here', (s, [n, allow, pattern]) => { try { new RegExp(pattern) } catch { return ['% Malformed regular expression'] } (s.c.pathLists[n] ??= []).push({ allow: allow === 'permit', pattern }) }, (s, [n]) => drop(s.c.pathLists, n, '% There is no such list.')),
  cmd('route-map WORD permit|deny <0-65535>', 'A policy, in numbered steps', (s, [n, allow, seq]) => {
    const all = s.c.maps[n] ??= []
    if (!all.some((e) => e.seq === Number(seq))) s.c.maps[n] = [...all, { seq: Number(seq), allow: true, prefixes: [], paths: [] }].sort((a, b) => a.seq - b.seq)
    s.mode = { at: 'map', name: n, seq: Number(seq) }
    entry(s).allow = allow === 'permit'
  }, (s, [n, , seq]) => { if (seq) s.c.maps[n] = (s.c.maps[n] ?? []).filter((e) => e.seq !== Number(seq)); if (!seq || !s.c.maps[n].length) return drop(s.c.maps, n, `% Could not find route-map ${n}`) }),
  cmd('route-map WORD', '', (s, [n]) => config.find((f) => f.form === 'route-map WORD permit|deny <0-65535>')!.does(s, [n, 'permit', '10'])),
  opens('crypto ikev2 proposal', 'What the first messages may be sealed with', 'proposal', (c) => c.crypto.proposals, () => ({ encryption: [], integrity: [], group: [] })), opens('crypto ikev2 policy', 'Which proposals are offered', 'policy', (c) => c.crypto.policies, () => []),
  opens('crypto ikev2 keyring', 'The keys of the far ends', 'keyring', (c) => c.crypto.keyrings, () => []), opens('crypto ikev2 profile', 'Who the far end is, and how it proves it', 'profile', (c) => c.crypto.profiles, () => ({})),
  cmd('crypto ipsec transform-set WORD LINE', 'How the traffic itself is sealed', transformSet, (s, [n]) => drop(s.c.crypto.transforms, n, '% There is nothing by that name.')), opens('crypto ipsec profile', 'Joins a transform set and an IKEv2 profile', 'ipsec', (c) => c.crypto.ipsec, () => ({ transforms: [] })),
  ...firewallConfig,
  cmd('line vty <0-15> <0-15>', 'Who may sign in over the network', (s) => { s.mode = { at: 'vty' } }), cmd('line vty <0-15>', '', (s) => { s.mode = { at: 'vty' } }),
]
const vtyForms: F[] = [
  cmd('access-class WORD in', 'Lets in only the sources that a list permits', (s, [n]) => { s.c.vty.in = n }, (s) => { delete s.c.vty.in }),
  cmd('transport input ssh|telnet|all|none', 'Which ways in are open', (s, [t]) => { s.c.vty.ssh = t === 'ssh' || t === 'all'; s.c.vty.telnet = t === 'telnet' || t === 'all' }), cmd('transport input ssh telnet', '', (s) => { s.c.vty.ssh = s.c.vty.telnet = true }), cmd('login local', '', () => []), cmd('exec-timeout <0-35791> <0-2147483>', '', () => []),
]
const forms: Record<Mode['at'], F[]> = { exec, config, if: ifaceForms, ospf: ospfForms, bgp: bgpForms, map: mapForms, vty: vtyForms, acl: [], proposal: [], policy: [], keyring: [], peer: [], profile: [], transform: [], ipsec: [], ...cryptoForms, ...firewallModes }
/** The commands that work where a router's window is now. */
const formsAt = (r: Router, mode: Mode) => (r.look ? looks : mode.at === 'exec' || mode.at === 'config' ? forms[mode.at] : [...forms[mode.at], ...config])
export function completions(r: Router, mode: Mode, line: string): string[] {
  const inside = mode.at === 'exec' ? null : /^\s*do\s+(.*)$/i.exec(line)
  return inside ? endings(exec, inside[1]) : endings(formsAt(r, mode), line)
}
/** Manual pages for the commands that work here. A command without a word about it is another way to write one that has. */
export const manual = (r: Router, mode: Mode) => formsAt(r, mode).filter((f) => f.help).map((f) => ({ use: f.form.replace(/A\.B\.C\.D|MASK|WILD|PREFIX|IFACE|WORD|LINE/g, (t) => PLAIN[t]), does: `${f.help}.` }))
const PLAIN: Record<string, string> = { 'A.B.C.D': '<address>', MASK: '<mask>', WILD: '<wildcard>', PREFIX: '<network/length>', IFACE: '<interface>', WORD: '<name>', LINE: '<text>' }

/** A line of an access list. Gives back which word is wrong, counted from the first of `words`. */
function aceLine(s: C, l: List, words: string[], seq?: number): string[] | void {
  const line = readLine(words, l.standard)
  if (line === 'incomplete') return ['% Incomplete command.']
  if ('at' in line) { s.wrong = words.length - line.at; return ['^'] }
  return addLine(l, line, seq)
}
const ACE_HELP = ['  permit|deny ip|tcp|udp|icmp SOURCE [eq PORT] DESTINATION [eq PORT] [established] [log]', '  SOURCE and DESTINATION are any, host 10.1.1.5, or 10.1.1.0 0.0.0.255', '  15 permit ...   puts a line at number 15', '  no 15           removes line 15', '  remark ...      a note for whoever reads it next']

function inList(s: C, words: string[]): string[] | void | 'other' {
  const l = s.c.lists[named(s)], no = words[0].toLowerCase() === 'no', rest = no ? words.slice(1) : words, seq = /^\d+$/.test(rest[0] ?? '') ? Number(rest[0]) : undefined, body = seq === undefined ? rest : rest.slice(1)
  const first = body[0]?.toLowerCase(), isLine = !!first && ['permit', 'deny', 'remark'].some((w) => w.startsWith(first)) && first.length > 1
  if (!l || (seq === undefined && !isLine)) return 'other'
  if (!no) return body.length ? aceLine(s, l, body, seq) : ['% Incomplete command.']
  if (seq !== undefined) { if (!l.lines.some((x) => x.seq === seq)) return ['%Entry not found.']; l.lines = l.lines.filter((x) => x.seq !== seq); delete s.r.hits[`${named(s)} ${seq}`]; return }
  const line = readLine(body, l.standard)
  if (line === 'incomplete' || 'at' in line) return ['% Invalid input detected.']
  const gone = l.lines.find((x) => lineText(x, l.standard) === lineText(line, l.standard))
  if (!gone) return ['%Entry not found.']
  l.lines = l.lines.filter((x) => x !== gone)
}

/** One line typed at a router. The world given is left as it was. */
export function typeAt(before: World, id: string, mode: Mode, asTyped: string): { w: World; mode: Mode; out: string[] } {
  const line = joinNumber(asTyped), now = router(before, id), prompt = routerPrompt(now, mode), look = !!now.look
  const { first, said, pipes } = split(line)
  const same = (out: string[] = [], next: Mode = mode) => ({ w: before, mode: next, out })
  if (!said.length || said[0].startsWith('!')) return same()
  const table = look ? looks : forms[mode.at], outer = mode.at === 'exec' || mode.at === 'config' ? [] : config
  if (/\?$/.test(line)) {
    const text = line.trimStart().slice(0, -1)
    if (mode.at === 'acl' && !text.trim()) return same(ACE_HELP)
    const mine = ask(table, text)
    return same(text.trim() || look || mode.at === 'exec' ? (mine[0]?.startsWith('% Unr') && outer.length ? ask(outer, text) : mine) : [...mine, '  exit          Goes back one level', '  end           Leaves configuration', '  do            Runs a show command from here'])
  }
  if (mode.at !== 'exec') {
    if (first === 'end') return same([], { at: 'exec' })
    if (first === 'exit') return same([], mode.at === 'config' ? { at: 'exec' } : mode.at === 'peer' ? { at: 'keyring', name: mode.name } : mode.at === 'pclass' ? { at: 'pmap', name: mode.name } : { at: 'config' })
    if (first === 'do') return { ...typeAt(before, id, { at: 'exec' }, line.trim().slice(2)), mode }
  } else if (first === 'exit' || first === 'end') return same()

  const w = structuredClone(before), r = router(w, id), s: C = { w, id, r, c: r.running, mode, at: { w: before, id } }
  let out: string[] | void
  const inner = mode.at === 'acl' ? inList(s, said) : 'other'
  if (inner !== 'other') out = inner
  else {
    let found = read(table, said)
    // From inside one part of the configuration, another part can be opened straight away.
    if (!found.ok && found.wrong === 'invalid' && outer.length) { const wider = read(outer, said); if (wider.ok || wider.wrong !== 'invalid' || wider.at > found.at) found = wider }
    if (!found.ok) return same(unread(found, line, said, prompt))
    out = (found.no ? found.form.undo! : found.form.does)(s, found.given)
  }
  if (s.wrong !== undefined) return same(caret(line, said, prompt, said.length - s.wrong))
  out ??= []
  const shown = piped(out, pipes)
  if ('wrong' in shown) return same([shown.wrong])
  settle(before, w, id)
  return { w, mode: s.mode, out: shown.out }
}

/** What a router does by itself once a line has changed something. */
function settle(before: World, w: World, id: string) {
  const r = router(w, id), had = router(before, id)
  if (r.running.ospf && r.ospfId === undefined) r.ospfId = chooseId(r.running)
  if (!r.running.bgp || r.applied || !had.running.bgp || JSON.stringify(r.running) === JSON.stringify(had.running)) return
  // Sessions that are up go on with the policies they started with.
  const policies = policiesOf(had.running), up = view(before).bgp.sessions.filter((s) => s.node === id && s.up).map((s) => s.neighbour)
  policies.neighbours = Object.fromEntries(Object.entries(policies.neighbours).filter(([n]) => up.includes(n)))
  const ways = (c: RouterConfig) => { const p = policiesOf(c); return JSON.stringify([p.maps, p.prefixLists, p.pathLists, up.map((n) => [p.neighbours[n]?.maps, p.neighbours[n]?.prefixes, p.neighbours[n]?.paths])]) }
  if (up.length && ways(r.running) !== ways(had.running)) r.applied = policies
}
