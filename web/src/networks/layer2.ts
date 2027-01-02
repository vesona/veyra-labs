/**
 * What the switches agree on among themselves before they pass frames: which ports form one bundle (EtherChannel), and
 * which ports spanning tree holds back so that no frame can go round in a circle. Nothing is stored: both are worked
 * out from the configurations and the cables.
 */
import { switchAt, type Switch, type SwitchPort, type World } from './model'
import { carries, macOf, modeOf, portUp, wireAt } from './vlans'

const switches = (w: World) => Object.keys(w.nodes).filter((id) => w.nodes[id].kind === 'switch')
/** The switch port at the other end of a port's cable, when a switch is there. */
export function farPort(w: World, id: string, port: string) {
  return wireAt(w, id, port)?.ends.find((e) => (e.node !== id || e.iface !== port) && w.nodes[e.node].kind === 'switch')
}
const linkUp = (w: World, id: string, port: string) => {
  const wire = wireAt(w, id, port), far = farPort(w, id, port)
  return !!wire && !wire.cut && portUp(switchAt(w, id), port) && (!far || portUp(switchAt(w, far.node), far.iface!))
}

export type Member = { n: number; suspended: boolean }
const agrees = (a: string, b: string) => (a === 'on' ? b === 'on' : b !== 'on' && (a === 'active' || b === 'active'))
const settings = (w: World, id: string, port: string) => { const p = switchAt(w, id).running.ports[port]; return JSON.stringify([modeOf(w, id, port), p.vlan, p.native, p.allowed ?? null]) }

/**
 * Every port that has a channel group, by `switch/port`. A port is bundled when the far side has a group too, the two
 * sides agree (active with active or passive, or on with on), both are trunks or both access, and it is set up like the
 * group's first working port on the same switch.
 * Otherwise it is suspended and carries nothing. A real switch has more states than this.
 */
export function bundles(w: World): Map<string, Member> {
  const found = new Map<string, Member>()
  for (const id of switches(w)) {
    const first = new Map<number, { far: string; like: string }>()
    for (const [port, p] of Object.entries(switchAt(w, id).running.ports)) {
      if (!p.group) continue
      const far = farPort(w, id, port), other = far && switchAt(w, far.node).running.ports[far.iface!]
      let suspended = !far || !other?.group || !agrees(p.group.mode, other.group.mode) || modeOf(w, id, port) !== modeOf(w, far.node, far.iface!)
      if (!suspended && linkUp(w, id, port)) {
        const to = `${far!.node} ${other!.group!.n}`, like = settings(w, id, port), lead = first.get(p.group.n)
        if (!lead) first.set(p.group.n, { far: to, like })
        else suspended = lead.far !== to || lead.like !== like
      }
      found.set(`${id}/${port}`, { n: p.group.n, suspended })
    }
  }
  // Both ends of a cable leave the bundle together.
  for (const [at, member] of found) {
    if (!member.suspended) continue
    const [id, port] = [at.slice(0, at.indexOf('/')), at.slice(at.indexOf('/') + 1)], far = farPort(w, id, port), other = far && found.get(`${far.node}/${far.iface}`)
    if (other) other.suspended = true
  }
  return found
}

/** One side of a link as spanning tree sees it: a port, or all working ports of a bundle. */
export type Side = { node: string; ports: string[]; n?: number; role: 'root' | 'designated' | 'alternate' | 'edge'; cost: number; number: number }
export type Tree = {
  root?: string; /** The root's cost and side, by switch. */ cost: Record<string, number>; sides: Side[]
  blocked: Set<string>
  /** Frames go round for ever and nothing gets through: a circle that spanning tree was told to leave alone. */
  storm: boolean
}
export const runsTree = (s: Switch, vlan: number) => !s.running.noTree?.includes(vlan)
export const priorityOf = (s: Switch, vlan: number) => s.running.priority?.[vlan] ?? 32768
/** What is compared to choose: the priority plus the VLAN number, then the lowest hardware address. */
const bridge = (w: World, id: string, vlan: number) => `${String(priorityOf(switchAt(w, id), vlan) + vlan).padStart(5, '0')} ${macOf(w, id)}`
/** The port's number in the switch, which settles a tie. A bundle's comes after the single ports. */
const numberOfPort = (s: Switch, port: string) => Object.keys(s.running.ports).indexOf(port) + 1
/** IEEE's short cost for 1 Gbit/s, and for a bundle of that speed. */
const costOf = (members: number) => (members === 1 ? 4 : members < 5 ? 3 : 2)

const passes = (w: World, id: string, port: string, vlan: number) => {
  const p: SwitchPort = switchAt(w, id).running.ports[port]
  return vlan in switchAt(w, id).running.vlans && (modeOf(w, id, port) === 'access' ? p.vlan === vlan : carries(p, vlan))
}

export function tree(w: World, vlan: number, groups = bundles(w)): Tree {
  const ids = switches(w).filter((id) => vlan in switchAt(w, id).running.vlans)
  // The links between switches that this VLAN can use, with bundles counted once.
  const links = new Map<string, { ends: [Side, Side] }>()
  for (const id of ids) {
    for (const port of Object.keys(switchAt(w, id).running.ports)) {
      const far = farPort(w, id, port), here = groups.get(`${id}/${port}`), there = far && groups.get(`${far.node}/${far.iface}`)
      if (!far || !ids.includes(far.node) || here?.suspended || !linkUp(w, id, port) || !passes(w, id, port, vlan) || !passes(w, far.node, far.iface!, vlan)) continue
      const side = (node: string, at: string, group?: Member): Side => ({ node, ports: [at], n: group?.n, role: 'designated', cost: 4, number: group ? 64 + group.n : numberOfPort(switchAt(w, node), at) })
      const a = side(id, port, here), b = side(far.node, far.iface!, there)
      const key = [a, b].map((s) => `${s.node}/${s.number}`).sort().join(' ')
      const known = links.get(key)
      if (!known) links.set(key, { ends: [a, b] })
      else if (known.ends[0].node === id && !known.ends[0].ports.includes(port)) { known.ends[0].ports.push(port); known.ends[1].ports.push(far.iface!) }
    }
  }
  const all = [...links.values()]
  for (const link of all) for (const s of link.ends) s.cost = costOf(link.ends[0].ports.length)

  const takes = ids.filter((id) => runsTree(switchAt(w, id), vlan))
  const root = [...takes].sort((a, b) => bridge(w, a, vlan).localeCompare(bridge(w, b, vlan)))[0]
  const cost: Record<string, number> = root ? { [root]: 0 } : {}
  // A switch with spanning tree off passes the others' messages on, so the tree is worked out across it as well.
  const between = root ? all : []
  for (let round = 0; round < ids.length; round++) {
    for (const { ends: [a, b] } of between) {
      for (const [near, far] of [[a, b], [b, a]]) if (far.node in cost && cost[far.node] + near.cost < (cost[near.node] ?? Infinity)) cost[near.node] = cost[far.node] + near.cost
    }
  }
  // Each switch keeps one way to the root: the cheapest, then the neighbour that compares lowest, then its lowest port.
  const rootSide = new Map<string, { side: Side; key: string }>()
  for (const { ends: [a, b] } of between) {
    for (const [near, far] of [[a, b], [b, a]]) {
      if (near.node === root || !(far.node in cost) || cost[far.node] + near.cost !== cost[near.node]) continue
      const key = `${bridge(w, far.node, vlan)} ${String(far.number).padStart(3, '0')} ${String(near.number).padStart(3, '0')}`, best = rootSide.get(near.node)
      if (!best || key < best.key) rootSide.set(near.node, { side: near, key })
    }
  }
  for (const { side } of rootSide.values()) side.role = 'root'
  // On every other link the side nearer the root forwards, and the other one holds back.
  const rank = (s: Side) => `${String(cost[s.node] ?? 999).padStart(3, '0')} ${bridge(w, s.node, vlan)} ${String(s.number).padStart(3, '0')}`
  const blocked = new Set<string>()
  for (const { ends: [a, b] } of between) {
    if (a.role === 'root' || b.role === 'root') continue
    // A switch that takes no part holds nothing back, so the other end has to. With neither, the circle stays.
    const loses = (rank(a) < rank(b) ? [b, a] : [a, b]).find((s) => takes.includes(s.node))
    if (!loses) continue
    loses.role = 'alternate'
    for (const port of loses.ports) blocked.add(`${loses.node}/${port}`)
  }
  // Is there still a circle among the links that forward?
  const group: Record<string, string> = Object.fromEntries(ids.map((id) => [id, id]))
  const top = (id: string): string => (group[id] === id ? id : top(group[id]))
  let storm = false
  for (const { ends: [a, b] } of all) {
    if (a.role === 'alternate' || b.role === 'alternate') continue
    const [x, y] = [top(a.node), top(b.node)]
    if (x === y) storm = true
    else group[x] = y
  }
  return { root, cost, sides: all.flatMap((l) => l.ends), blocked, storm }
}
