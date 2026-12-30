/**
 * OSPF: which routers become neighbours, and the shortest way each finds to every network. Follows RFC 2328 for one
 * link type (Ethernet), several areas, and routes brought in from outside.
 */
import { baseOf, numberOf } from './ip'
import { judge } from './lists'
import { router, routers, type Iface, type World } from './model'
import type { Hop, Route, Table } from './routes'
import { heard, works, type Tunnels } from './wiring'

const EVERY_ROUTER = numberOf('224.0.0.5')!

/** The area an interface is in, or nothing when OSPF does not run on it. The narrowest network statement counts. */
export function areaOf(w: World, node: string, name: string): number | undefined {
  const { running: c } = router(w, node), i = c.ifaces[name]
  if (!c.ospf || i?.ip === undefined) return
  if (i.ospf?.process === c.ospf.process) return i.ospf.area
  return c.ospf.networks.filter((n) => ((i.ip! ^ n.range.net) & ~n.range.wild) === 0).sort((a, b) => a.range.wild - b.range.wild)[0]?.area
}
export function isPassive(w: World, node: string, name: string) {
  const { ospf } = router(w, node).running
  return ospf!.passive.includes(name) !== ospf!.quiet
}
export const hello = (i: Iface) => i.hello ?? 10
export const dead = (i: Iface) => i.dead ?? hello(i) * 4
/** Ethernet at a gigabit, tunnels at the 100 kbit/s a router assumes for them. */
export const costOf = (i: Iface, name: string, reference: number) =>
  i.cost ?? (name.startsWith('Loopback') ? 1 : Math.min(65535, Math.max(1, Math.floor(reference / (name.startsWith('Tunnel') ? 0.1 : 1000)))))

export type Adjacency = { iface: string; node: string; peer: string; id: number; ip: number; state: string; full: boolean; /** False when both ends disagree about the kind of link: neighbours, but no routes. */ useful: boolean }

/** Whether one side takes another's hello for good. */
function takes(w: World, tunnels: Tunnels, a: { node: string; iface: string }, b: { node: string; iface: string }) {
  const [ra, rb] = [router(w, a.node), router(w, b.node)], [i, j] = [ra.running.ifaces[a.iface], rb.running.ifaces[b.iface]]
  const area = areaOf(w, a.node, a.iface)
  if (area === undefined || area !== areaOf(w, b.node, b.iface) || !works(w, tunnels, a.node, a.iface)) return false
  if (isPassive(w, a.node, a.iface) || isPassive(w, b.node, b.iface)) return false
  if (i.length !== j.length || baseOf(i.ip!, i.length!) !== baseOf(j.ip!, j.length!)) return false
  if (hello(i) !== hello(j) || dead(i) !== dead(j) || ra.ospfId === undefined || ra.ospfId === rb.ospfId) return false
  return judge(ra.running.lists, i.in, { proto: 'ospf', from: j.ip!, to: EVERY_ROUTER }).allow
}

/** The neighbours a router lists, in the state it lists them. */
export function neighboursOf(w: World, tunnels: Tunnels, node: string): Adjacency[] {
  const { running: c, ospfId } = router(w, node)
  if (!c.ospf || ospfId === undefined) return []
  return Object.keys(c.ifaces).flatMap((iface) => {
    if (areaOf(w, node, iface) === undefined) return []
    const here = c.ifaces[iface]
    const all = heard(w, tunnels, node, iface).filter((h) => w.nodes[h.node].kind === 'router')
    // Two on an Ethernet are chosen to speak for the rest. With equal priorities, those with the highest ids.
    const chosen = [...all.filter((h) => takes(w, tunnels, { node, iface }, { node: h.node, iface: h.iface! })).map((h) => router(w, h.node).ospfId!), ospfId].sort((a, b) => b - a)
    const role = (id: number) => (chosen[0] === id ? 'DR' : chosen[1] === id ? 'BDR' : 'DROTHER')
    return all.flatMap((h): Adjacency[] => {
      const there = { node: h.node, iface: h.iface! }, far = router(w, h.node), j = far.running.ifaces[h.iface!]
      if (!takes(w, tunnels, { node, iface }, there)) return []
      const base = { iface, node, peer: h.node, id: far.ospfId!, ip: j.ip! }
      if (!takes(w, tunnels, there, { node, iface })) return [{ ...base, state: 'INIT/DROTHER', full: false, useful: false }]
      const both = judge(c.lists, here.in, { proto: 'ospf', from: j.ip!, to: here.ip! }).allow && judge(far.running.lists, j.in, { proto: 'ospf', from: here.ip!, to: j.ip! }).allow
      const end = here.point ? '  -' : role(far.ospfId!)
      if (!both || (here.mtu ?? 1500) !== (j.mtu ?? 1500)) return [{ ...base, state: `EXSTART/${end}`, full: false, useful: false }]
      if (!here.point && role(ospfId) === 'DROTHER' && end === 'DROTHER') return [{ ...base, state: '2WAY/DROTHER', full: false, useful: true }]
      return [{ ...base, state: `FULL/${end}`, full: true, useful: !!here.point === !!j.point }]
    })
  })
}

type Reach = { cost: number; hops: Hop[] }
/** The shortest way from one router to the others of an area, with every equally short first step. */
function shortest(w: World, links: Adjacency[], from: string): Map<string, Reach> {
  const done = new Map<string, Reach>(), open = new Map<string, Reach>([[from, { cost: 0, hops: [] }]])
  while (open.size) {
    const [at, reach] = [...open].reduce((a, b) => (b[1].cost < a[1].cost ? b : a))
    open.delete(at)
    done.set(at, reach)
    for (const l of links.filter((x) => x.node === at && !done.has(x.peer))) {
      const c = router(w, at).running, cost = reach.cost + costOf(c.ifaces[l.iface], l.iface, c.ospf!.reference)
      const hops = at === from ? [{ via: l.ip, iface: l.iface }] : reach.hops, had = open.get(l.peer)
      if (!had || cost < had.cost) open.set(l.peer, { cost, hops })
      else if (cost === had.cost) open.set(l.peer, { cost, hops: joined(had.hops, hops) })
    }
  }
  return done
}
const joined = (a: Hop[], b: Hop[]) => [...a, ...b.filter((h) => !a.some((x) => x.via === h.via && x.iface === h.iface))]

/** What is known about each destination: a network, or a router that brings in routes from outside (`router ...`). */
type Known = Map<string, Reach & { between?: boolean }>
function better(known: Known, key: string, cost: number, hops: Hop[], between?: boolean) {
  const had = known.get(key)
  // A route inside the area beats one from another area, whatever it costs.
  if (!had || (!!had.between === !!between ? cost < had.cost : !between)) known.set(key, { cost, hops, between })
  else if (!!had.between === !!between && cost === had.cost) had.hops = joined(had.hops, hops)
}

export type External = { base: number; length: number; metric: number }

/** Every router's OSPF routes. `outside` is what each brings in from elsewhere. */
export function ospfRoutes(w: World, tunnels: Tunnels, outside: Record<string, External[]>): Table {
  const all = routers(w).filter((id) => router(w, id).running.ospf && router(w, id).ospfId !== undefined)
  const links = all.flatMap((id) => neighboursOf(w, tunnels, id).filter((n) => n.useful))
  const areas = new Map<number, { node: string; key: string; cost: number }[]>(), inAreas = new Map<string, Set<number>>()
  for (const node of all) {
    const c = router(w, node).running
    for (const [name, i] of Object.entries(c.ifaces)) {
      const area = areaOf(w, node, name)
      if (area === undefined || !works(w, tunnels, node, name)) continue
      const length = name.startsWith('Loopback') && !i.point ? 32 : i.length!
      areas.set(area, [...areas.get(area) ?? [], { node, key: `${baseOf(i.ip!, length)}/${length}`, cost: costOf(i, name, c.ospf!.reference) }])
      inAreas.set(node, (inAreas.get(node) ?? new Set()).add(area))
    }
    if (outside[node]?.length) for (const area of inAreas.get(node) ?? []) areas.set(area, [...areas.get(area)!, { node, key: `router ${node}`, cost: 0 }])
  }
  const linksIn = (area: number) => links.filter((l) => areaOf(w, l.node, l.iface) === area)
  const ways = new Map([...areas.keys()].map((area) => [area, new Map(all.map((id) => [id, shortest(w, linksIn(area), id)]))]))

  // First what each router finds inside its own areas, then what those on the border pass on: to area 0, and from it.
  const inside = (node: string, area: number) => {
    const known: Known = new Map(), way = ways.get(area)!.get(node)!
    if (inAreas.get(node)?.has(area)) for (const x of areas.get(area)!) { const r = way.get(x.node); if (r) better(known, x.key, r.cost + x.cost, r.hops) }
    return known
  }
  const border = all.filter((id) => inAreas.get(id)?.has(0) && inAreas.get(id)!.size > 1)
  const passed = (node: string, area: number, told: (b: string) => Known): Known => {
    const known: Known = new Map(), way = ways.get(area)?.get(node)
    if (way && inAreas.get(node)?.has(area)) for (const b of border) {
      const r = b === node ? undefined : way.get(b)
      if (r && inAreas.get(b)!.has(area)) for (const [key, x] of told(b)) better(known, key, r.cost + x.cost, r.hops, true)
    }
    return known
  }
  const merge = (...parts: Known[]) => { const known: Known = new Map(); for (const part of parts) for (const [k, r] of part) better(known, k, r.cost, r.hops, r.between); return known }
  const others = (id: string) => [...inAreas.get(id) ?? []].filter((a) => a !== 0)
  const backbone = new Map(all.map((id) => [id, merge(inside(id, 0), passed(id, 0, (b) => merge(...others(b).map((a) => inside(b, a)))))]))

  return Object.fromEntries(all.map((id) => {
    const isBorder = border.includes(id)
    const known = merge(backbone.get(id)!, ...others(id).map((a) => inside(id, a)), ...(isBorder ? [] : others(id).map((a) => passed(id, a, (b) => merge(backbone.get(b)!, ...others(b).filter((x) => x !== a).map((x) => inside(b, x)))))))
    const routes: Route[] = []
    const best = new Map<string, { route: Route; far: number }>()
    for (const [key, r] of known) {
      if (!key.startsWith('router ')) {
        const [base, length] = key.split('/').map(Number)
        if (r.hops.length) routes.push({ base, length, code: r.between ? 'O IA' : 'O', distance: 110, metric: r.cost, hops: r.hops })
        continue
      }
      for (const x of outside[key.slice(7)] ?? []) {
        const at = `${x.base}/${x.length}`, had = best.get(at)
        // Type 2: the metric is the outside one, and the way to the router that brought it in only breaks a tie.
        if (r.hops.length && (!had || x.metric < had.route.metric || (x.metric === had.route.metric && r.cost < had.far))) best.set(at, { far: r.cost, route: { ...x, code: 'O E2', distance: 110, hops: r.hops } })
        else if (had && r.hops.length && x.metric === had.route.metric && r.cost === had.far) had.route.hops = joined(had.route.hops, r.hops)
      }
    }
    const own = new Set(routes.map((r) => `${r.base}/${r.length}`))
    return [id, [...routes, ...[...best].filter(([k]) => !own.has(k)).map(([, b]) => b.route)]]
  }))
}
