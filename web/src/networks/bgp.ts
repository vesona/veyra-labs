/**
 * BGP: which sessions come up, what each router tells its neighbours after its policies, and which path it picks.
 * Follows RFC 4271 and Cisco's order of choosing a path, without communities, reflectors and confederations.
 */
import { baseOf, within } from './ip'
import { judge } from './lists'
import { router, routers, type Neighbour, type Policies, type PrefixLine, type Router, type RouterConfig, type World } from './model'
import { lookup, type Route, type Table } from './routes'
import { heard, works, type Tunnels } from './wiring'

export type Path = {
  base: number; length: number; as: number[]
  /** The next router. 0 for what this router put in itself. */
  next: number
  preference: number; metric: number; weight: number; origin: 'i' | '?'
  /** The neighbour it came from, with that router's id, and whether that is inside our own AS. */
  from?: number; fromId: number; internal?: boolean
}
export type Session = { node: string; neighbour: string; peer?: string; up: boolean; /** What a router shows for a session that is not up. */ state: string }
export type BgpView = { sessions: Session[]; /** Every path each router holds, the best of each network first. */ paths: Record<string, Path[][]>; /** What each neighbour told it, before its own policy. */ told: Record<string, Record<string, Path[]>> }

/** The highest loopback address, or else the highest address, unless one is set. */
export const bgpId = (c: RouterConfig) => c.bgp?.id
  ?? Math.max(...(Object.entries(c.ifaces).some(([n, i]) => n.startsWith('Loopback') && i.ip) ? Object.entries(c.ifaces).filter(([n]) => n.startsWith('Loopback')) : Object.entries(c.ifaces)).map(([, i]) => i.ip ?? 0), 0)

const connected = (w: World, tunnels: Tunnels, node: string, ip: number) => Object.entries(router(w, node).running.ifaces)
  .find(([name, i]) => i.ip !== undefined && works(w, tunnels, node, name) && within(ip, baseOf(i.ip, i.length!), i.length!))?.[0]

/** The address a router speaks to a neighbour from. */
function speaksFrom(w: World, tunnels: Tunnels, tables: Table, node: string, ip: number, n: Neighbour) {
  const c = router(w, node).running
  const iface = n.source ?? connected(w, tunnels, node, ip) ?? lookup(tables[node], ip)?.hops[0].iface
  return iface ? c.ifaces[iface]?.ip : undefined
}

function sessions(w: World, tunnels: Tunnels, tables: Table): Session[] {
  const all = routers(w).filter((id) => router(w, id).running.bgp)
  const owner = (ip: number) => all.find((id) => Object.entries(router(w, id).running.ifaces).some(([name, i]) => i.ip === ip && works(w, tunnels, id, name)))
  const passes = (to: string, from: number, at: number) => {
    const c = router(w, to).running, iface = connected(w, tunnels, to, from)
    return judge(c.lists, iface && c.ifaces[iface].in, { proto: 'tcp', from, fromPort: 50123, to: at, toPort: 179 }).allow
      || judge(c.lists, iface && c.ifaces[iface].in, { proto: 'tcp', from, fromPort: 179, to: at, toPort: 50123, answer: true }).allow && 'answers'
  }
  return all.flatMap((node) => {
    const { bgp } = router(w, node).running
    return Object.entries(bgp!.neighbours).map(([text, n]): Session => {
      const ip = Number(text), none = (state: string): Session => ({ node, neighbour: text, up: false, state })
      if (n.off) return none('Idle (Admin)')
      if (n.as === undefined) return none('Idle')
      const outside = n.as !== bgp!.as, link = connected(w, tunnels, node, ip)
      if (outside && !n.multihop && !link) return none('Idle')
      const peer = owner(ip), here = speaksFrom(w, tunnels, tables, node, ip, n)
      if (!peer || here === undefined || !(link ? heard(w, tunnels, node, link).some((h) => h.node === peer) : lookup(tables[node], ip))) return none('Active')
      const far = router(w, peer).running, back = far.bgp!.neighbours[here]
      if (!back || back.off || back.as !== bgp!.as || far.bgp!.as !== n.as || speaksFrom(w, tunnels, tables, peer, here, back) !== ip) return none(back && !back.off && far.bgp!.as !== n.as ? 'Idle' : 'Active')
      const there = passes(peer, here, ip), home = passes(node, ip, here)
      // One side opens the connection, and the other side's answers have to come back.
      if (!there || !home || (there === 'answers' && home === 'answers')) return none('Active')
      return { node, neighbour: text, peer, up: true, state: 'Established' }
    })
  })
}

// Policies. A route map, a prefix list and an AS path list that do not exist stop nothing.

export const prefixFits = (l: PrefixLine, base: number, length: number) => within(base, l.base, l.length)
  && (l.ge === undefined && l.le === undefined ? length === l.length : length >= (l.ge ?? l.length) && length <= (l.le ?? 32))
const prefixAllows = (list: PrefixLine[] | undefined, p: Path) => !list?.length || !!list.find((l) => prefixFits(l, p.base, p.length))?.allow
/** An underscore stands for a space, or either end. */
export const pathPattern = (text: string) => new RegExp(text.replaceAll('_', '(?:^|$|[ ,{}()])'))
const pathAllows = (list: { allow: boolean; pattern: string }[] | undefined, p: Path) => !list?.length || !!list.find((l) => pathPattern(l.pattern).test(p.as.join(' ')))?.allow

export const policiesOf = (c: RouterConfig): Policies => structuredClone({ maps: c.maps, prefixLists: c.prefixLists, pathLists: c.pathLists, neighbours: c.bgp?.neighbours ?? {} })
/** A neighbour that came later than the change works by the new policies from the start. */
const inForce = (r: Router, neighbour: string): Policies => r.applied?.neighbours[neighbour] ? r.applied : { ...r.running, neighbours: r.running.bgp?.neighbours ?? {} }

function filtered(r: Router, neighbour: string, way: 'in' | 'out', p: Path): Path | undefined {
  const c = inForce(r, neighbour), n = c.neighbours[neighbour]
  const [prefixes, paths, map] = [n.prefixes[way], n.paths[way], n.maps[way]]
  if (prefixes && !prefixAllows(c.prefixLists[prefixes], p)) return
  if (paths && !pathAllows(c.pathLists[paths], p)) return
  if (!map) return p
  const entries = c.maps[map]
  if (!entries?.length) return p
  const e = entries.find((x) => (!x.prefixes.length || x.prefixes.some((l) => prefixAllows(c.prefixLists[l], p))) && (!x.paths.length || x.paths.some((l) => pathAllows(c.pathLists[l], p))))
  if (!e?.allow) return
  return { ...p, preference: e.preference ?? p.preference, metric: e.metric ?? p.metric, weight: e.weight ?? p.weight, as: [...e.prepend ?? [], ...p.as] }
}

/** Which of two paths to the same network a router prefers: below 0 for the first. */
function choose(a: Path, b: Path) {
  return b.weight - a.weight || b.preference - a.preference || Number(a.from !== undefined) - Number(b.from !== undefined) || a.as.length - b.as.length
    || Number(a.origin === '?') - Number(b.origin === '?') || (a.as[0] === b.as[0] ? a.metric - b.metric : 0) || Number(!!a.internal) - Number(!!b.internal)
    || a.fromId - b.fromId || (a.from ?? 0) - (b.from ?? 0)
}
const keyOf = (p: { base: number; length: number }) => `${p.base}/${p.length}`

export function bgpRoutes(w: World, tunnels: Tunnels, tables: Table): { view: BgpView; routes: Table } {
  const up = sessions(w, tunnels, tables), nodes = [...new Set(up.map((s) => s.node).concat(routers(w).filter((id) => router(w, id).running.bgp)))]
  const own = (node: string): Path[] => {
    const c = router(w, node).running, put = (r: Route, origin: 'i' | '?'): Path => ({ base: r.base, length: r.length, as: [], next: r.hops[0]?.via ?? 0, preference: 100, metric: 0, weight: 32768, origin, fromId: bgpId(c) })
    const table = tables[node].filter((r) => r.code !== 'L' && !r.code.startsWith('B'))
    const letters: Record<string, string[]> = { connected: ['C'], static: ['S'], ospf: ['O', 'O IA', 'O E2'] }
    return [
      // The network has to be in the routing table exactly as it is written here.
      ...c.bgp!.networks.flatMap((n) => table.filter((r) => r.base === n.base && r.length === n.length).map((r) => put(r, 'i'))),
      ...table.filter((r) => r.length > 0 && c.bgp!.redistribute.some((from) => letters[from]?.includes(r.code))).map((r) => put(r, '?')),
    ]
  }
  let told: BgpView['told'] = {}, paths: Record<string, Path[][]> = {}
  // Told again and again until nobody has anything new to say. The limit is for policies that never settle.
  for (let round = 0; round < 20; round++) {
    const next: Record<string, Path[][]> = {}
    for (const node of nodes) {
      const r = router(w, node), { as } = r.running.bgp!, groups = new Map<string, Path[]>()
      const learned = up.filter((s) => s.node === node && s.up).flatMap((s) => (told[node]?.[s.neighbour] ?? []).flatMap((p): Path[] => {
        const taken = p.as.includes(as) ? undefined : filtered(r, s.neighbour, 'in', { ...p, weight: r.running.bgp!.neighbours[s.neighbour].weight ?? 0 })
        // Without a way to the next router, a path is of no use.
        return taken && lookup(tables[node].filter((x) => !x.code.startsWith('B')), taken.next) ? [taken] : []
      }))
      for (const p of [...own(node), ...learned]) groups.set(keyOf(p), [...groups.get(keyOf(p)) ?? [], p])
      next[node] = [...groups.values()].map((g) => g.sort(choose)).sort((a, b) => a[0].base - b[0].base || a[0].length - b[0].length)
    }
    const say: BgpView['told'] = {}
    for (const s of up.filter((x) => x.up)) {
      const r = router(w, s.node), { as, neighbours } = r.running.bgp!, n = neighbours[s.neighbour], inner = n.as === as
      const here = speaksFrom(w, tunnels, tables, s.node, Number(s.neighbour), n)!
      const out = next[s.node].flatMap(([best]): Path[] => {
        // What came from inside our own AS is not told inside it again, and nothing goes back to where it came from.
        if ((inner && best.internal) || best.from === Number(s.neighbour)) return []
        // Preference stays inside an AS, and a metric that another AS set is not passed on.
        const kept = filtered(r, s.neighbour, 'out', { ...best, metric: !inner && best.from !== undefined ? 0 : best.metric })
        if (!kept) return []
        return [{ ...kept, as: inner ? kept.as : [as, ...kept.as], next: inner && !n.self && best.from !== undefined ? kept.next : here, preference: inner ? kept.preference : 100, weight: 0, from: here, fromId: bgpId(r.running), internal: inner }]
      });
      (say[s.peer!] ??= {})[here] = out
    }
    const same = JSON.stringify([say, next]) === JSON.stringify([told, paths])
    told = say
    paths = next
    if (same) break
  }
  const routes: Table = Object.fromEntries(nodes.map((node) => [node, paths[node].flatMap(([best]): Route[] => {
    if (best.from === undefined) return []
    const way = lookup(tables[node].filter((x) => !x.code.startsWith('B')), best.next)!
    return [{ base: best.base, length: best.length, code: 'B', distance: best.internal ? 200 : 20, metric: best.metric, hops: [{ via: best.next, iface: way.hops[0].iface }] }]
  })]))
  return { view: { sessions: up, paths, told }, routes }
}
