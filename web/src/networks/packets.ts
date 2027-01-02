/**
 * What happens to one packet, router by router, and whether a conversation works. An answer is followed back like any
 * other packet, because access lists and routes treat it as one.
 *
 * A router works in Cisco's order. From inside to outside: list on the way in, route, NAT, list on the way out.
 * From outside to inside: list on the way in, NAT, route, list on the way out.
 */
import { numberOf, within, baseOf } from './ip'
import { decide, dropMessage, hitsOf } from './firewall'
import { judge, type Packet } from './lists'
import { host, router, type Translation, type World } from './model'
import { comingIn, extraAddresses, goingOut } from './nat'
import { lookup, view, type Hop, type View } from './routes'
import { heard, tunnelKey, works } from './wiring'

export type { Packet }
/** What the routers remember while one conversation runs, and which list lines it met. */
export type Memory = {
  nat: Record<string, Translation[]>; hits: { router: string; key: string }[]
  /** Firewalls that keep watch over this conversation, so that its answers pass. */
  watched: string[]; logs: { router: string; text: string }[]
}
export const memory = (): Memory => ({ nat: {}, hits: [], watched: [], logs: [] })
/** The name a list line is counted under. */
export const hitKey = (list: string, seq: number) => `${list} ${seq}`

export type Step = { node: string; /** The address it came in at. */ ip?: number }
export type Trip = {
  arrived?: string
  /** The packet as it was when it arrived, or when it was dropped. */
  p: Packet
  lost?: 'list' | 'route' | 'nobody' | 'loop' | 'nat' | 'firewall'
  at?: { node: string; iface?: string }
  /** The interface it arrived at, for a router. */
  iface?: string
  wires: string[]; steps: Step[]
  /** Whether it crossed a line inside an encrypted tunnel, or a tunnel without encryption. */
  sealed?: boolean; tunnelled?: boolean
}

/** The same two addresses always take the same of several equally good ways. */
const pick = (hops: Hop[], p: Packet) => hops[(p.from ^ p.to ^ (p.to >>> 8) ^ (p.from >>> 8)) % hops.length >>> 0] ?? hops[0]

/** Who on a wire answers for an address: whoever has it, or a router that uses it for NAT. */
function owner(v: View, node: string, iface: string | undefined, ip: number, final: number) {
  const all = heard(v.w, v.tunnels, node, iface)
  if (iface?.startsWith('Tunnel')) return all[0]
  return all.find((h) => h.ip === ip)
    ?? all.find((h) => h.iface && router(v.w, h.node).running.ifaces[h.iface].nat === 'outside' && extraAddresses(router(v.w, h.node).running).includes(ip))
    // A route that names only an interface asks for the far address itself. A router that knows the way answers for it.
    ?? (ip === final ? all.find((h) => h.iface && [lookup(v.tables[h.node], ip)].some((r) => r && r.hops[0].iface !== h.iface)) : undefined)
}

const own = (v: View, node: string, ip: number) => Object.entries(router(v.w, node).running.ifaces).some(([name, i]) => i.ip === ip && works(v.w, v.tunnels, node, name))

/** Follows one packet from where it starts. `source` is the interface address a router was told to use. */
export function carry(v: View, m: Memory, from: string, packet: Packet): Trip {
  const { w } = v, wires: string[] = [], steps: Step[] = []
  let p = packet, node = from, iface: string | undefined, sealed = false, tunnelled = false
  const lost = (why: Trip['lost'], at: Trip['at'] = { node, iface }): Trip => ({ p, lost: why, at, wires, steps, sealed, tunnelled })
  const passes = (id: string, list: string | undefined) => {
    const said = judge(router(w, id).running.lists, list, p)
    if (said.line) m.hits.push({ router: id, key: hitKey(list!, said.line.seq) })
    return said.allow
  }

  const start = w.nodes[from]
  if (start.kind === 'host') {
    const near = within(p.to, baseOf(start.ip, start.length), start.length), next = near ? p.to : start.gateway
    const there = owner(v, from, undefined, next, p.to)
    if (!there) return lost('nobody')
    wires.push(...there.wires)
    if (w.nodes[there.node].kind === 'host') return { arrived: there.node, p, wires, steps, sealed, tunnelled }
    node = there.node
    iface = there.iface
  }
  for (let hop = 0; hop < 16; hop++) {
    const r = router(w, node), made = (m.nat[node] ??= []), entered = iface ? r.running.ifaces[iface] : undefined
    if (entered) {
      steps.push({ node, ip: entered.ip })
      if (!passes(node, entered.in)) return lost('list')
      if (entered.nat === 'outside') p = comingIn(r, p, made)
    }
    if (own(v, node, p.to)) return { arrived: node, iface, p, wires, steps, sealed, tunnelled }
    const route = lookup(v.tables[node], p.to)
    if (!route || route.hops[0].iface === 'Null0') return lost('route')
    const way = pick(route.hops, p), leaves = r.running.ifaces[way.iface]
    // The firewall looks at what crosses the router. What is for the router itself, or from it, is let be.
    if (entered && r.running.fw && !(p.answer && m.watched.includes(node))) {
      const said = decide(r, entered.zone, leaves.zone, p)
      if (said.pair) m.hits.push({ router: node, key: hitsOf(said.pair, said.cls!) })
      if (said.action === 'drop') {
        if (said.log || (r.running.logDrops && said.pair)) m.logs.push({ router: node, text: dropMessage(p, said) })
        return lost('firewall')
      }
      if (said.action === 'inspect') m.watched.push(node)
    }
    if (entered?.nat === 'inside' && leaves.nat === 'outside') {
      const out = goingOut(w, node, p, made)
      if (!out) return lost('nat')
      p = out
    }
    // A router's own packets are not held against the list on the way out.
    if (entered && !passes(node, leaves.out)) return lost('list')
    const there = owner(v, node, way.iface, way.via ?? p.to, p.to)
    if (!there) return lost('nobody', { node, iface: way.iface })
    if (way.iface.startsWith('Tunnel')) {
      const t = v.tunnels[tunnelKey(node, way.iface)]
      wires.push(...t.wires ?? [])
      tunnelled = true
      m.hits.push({ router: node, key: `${way.iface} out` }, { router: there.node, key: `${there.iface} in` })
      sealed ||= !!t.encrypted
    } else wires.push(...there.wires)
    if (w.nodes[there.node].kind === 'host') return { arrived: there.node, p, wires, steps, sealed, tunnelled }
    node = there.node
    iface = there.iface
  }
  return lost('loop')
}

export type Flow = { proto: 'tcp' | 'udp' | 'icmp'; port?: number; /** The port the asking side uses, when it matters. */ from?: number }
export type Attempt = {
  how: 'open' | 'refused' | 'filtered' | 'unreachable' | 'timeout'
  /** Who said that it was filtered or not reachable. */
  by?: number
  there: Trip; back?: Trip
  memory: Memory
}
const CLIENT = 50123

/** The address a router sends from when nobody says otherwise: that of the interface it sends through. */
export function sourceOf(v: View, node: string, to: number) {
  const n = v.w.nodes[node]
  if (n.kind === 'host') return n.ip
  const route = lookup(v.tables[node], to)
  return route && router(v.w, node).running.ifaces[route.hops[0].iface]?.ip
}

/** Whether somebody on the network may sign in to a router. */
function letsIn(v: View, node: string, p: Packet) {
  const { vty, lists } = router(v.w, node).running
  return ((p.toPort === 22 && vty.ssh) || (p.toPort === 23 && vty.telnet)) && judge(lists, vty.in, p).allow
}

/** Whether an SSH question with this source, sent by `from`, is let in by the router it arrives at. The source can be one
 * that no computer has yet, so no answer is looked for. */
export function signsInFrom(w: World, from: string, source: number, to: number) {
  const v = view(w), trip = carry(v, memory(), from, { proto: 'tcp', from: source, fromPort: CLIENT, to, toPort: 22 })
  return !!trip.arrived && w.nodes[trip.arrived].kind !== 'host' && letsIn(v, trip.arrived, trip.p)
}

/** One try to reach an address: the question, and the answer all the way back. */
export function attempt(w: World, from: string, to: number, flow: Flow, source?: number): Attempt {
  const v = view(w), m = memory(), src = source ?? sourceOf(v, from, to)
  const none: Trip = { p: { proto: flow.proto, from: 0, to }, lost: 'route', at: { node: from }, wires: [], steps: [] }
  if (src === undefined) return { how: 'timeout', there: none, memory: m }
  // Pings have no ports. Their number takes its place, so that NAT can tell them apart.
  const p: Packet = flow.proto === 'icmp' ? { proto: 'icmp', from: src, fromPort: 1, to, toPort: 1, icmp: 'echo' } : { proto: flow.proto, from: src, fromPort: flow.from ?? CLIENT, to, toPort: flow.port }
  const there = carry(v, m, from, p), home = (t: Trip) => t.arrived === from
  const told = (at: string, iface: string | undefined, icmp: string) => {
    const ip = iface ? router(w, at).running.ifaces[iface].ip : undefined
    if (ip === undefined) return
    return home(carry(v, m, at, { proto: 'icmp', from: ip, fromPort: there.p.toPort, to: there.p.from, toPort: there.p.fromPort, icmp })) ? ip : undefined
  }
  if (!there.arrived) {
    const at = there.at!, entry = there.steps.at(-1)
    // The router that drops it says so to whoever sent it, from the side it came in on.
    const side = at.node !== from && entry ? Object.entries(router(w, at.node).running.ifaces).find(([, i]) => i.ip === entry.ip)?.[0] : undefined
    const by = (there.lost === 'list' || there.lost === 'route' || there.lost === 'nobody') && side ? told(at.node, side, 'unreachable') : undefined
    return { how: by === undefined ? 'timeout' : there.lost === 'list' ? 'filtered' : 'unreachable', by, there, memory: m }
  }
  const n = w.nodes[there.arrived]
  const taken = flow.proto === 'icmp' || (n.kind === 'host' ? n.serves.some((s) => s.proto === flow.proto && s.port === there.p.toPort) : letsIn(v, there.arrived, there.p))
  const answer: Packet = { proto: there.p.proto, from: there.p.to, fromPort: there.p.toPort, to: there.p.from, toPort: there.p.fromPort, answer: true, ...(flow.proto === 'icmp' ? { icmp: 'echo-reply' } : {}) }
  const back = carry(v, m, there.arrived, answer)
  // An answer from another address than the one that was asked is thrown away.
  const heardBack = home(back) && back.p.from === to && back.p.toPort === p.fromPort
  return { how: !heardBack ? 'timeout' : taken ? 'open' : 'refused', there, back, memory: m }
}

export const reaches = (w: World, from: string, to: number | string, flow: Flow) => attempt(w, from, typeof to === 'number' ? to : numberOf(to) ?? host(w, to).ip, flow).how === 'open'
export const tcp = (port: number, from?: number): Flow => ({ proto: 'tcp', port, from })
export const udp = (port: number, from?: number): Flow => ({ proto: 'udp', port, from })
export const PING: Flow = { proto: 'icmp' }
