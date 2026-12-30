/** Every router's routing table, worked out from its interfaces, its static routes, OSPF and BGP. */
import { bgpRoutes, type BgpView } from './bgp'
import { baseOf, within } from './ip'
import { router, routers, type World } from './model'
import { ospfRoutes, type External } from './ospf'
import { tunnelStates } from './tunnels'
import { works, type Tunnels } from './wiring'

export type Hop = { via?: number; iface: string }
/** `code` is the letters a router shows: C, L, S, O, O IA, O E2 or B. */
export type Route = { base: number; length: number; code: string; distance: number; metric: number; hops: Hop[] }
export type Table = Record<string, Route[]>
export type View = { w: World; tunnels: Tunnels; tables: Table; bgp: BgpView }

/** The most exact route that covers an address. */
export const lookup = (table: Route[], ip: number) => table.filter((r) => within(ip, r.base, r.length)).reduce<Route | undefined>((best, r) => (best && best.length >= r.length ? best : r), undefined)

function connectedRoutes(w: World, tunnels: Tunnels, node: string): Route[] {
  return Object.entries(router(w, node).running.ifaces).flatMap(([iface, i]) => i.ip === undefined || !works(w, tunnels, node, iface) ? [] : [
    { base: baseOf(i.ip, i.length!), length: i.length!, code: 'C', distance: 0, metric: 0, hops: [{ iface }] },
    ...(i.length! < 32 ? [{ base: i.ip, length: 32, code: 'L', distance: 0, metric: 0, hops: [{ iface }] }] : []),
  ])
}

/** Of several sources for the same network, the one with the lowest distance goes in the table. */
function merged(routes: Route[]): Route[] {
  const best = new Map<string, Route>()
  for (const r of routes) {
    const key = `${r.base}/${r.length}`, had = best.get(key)
    if (!had || r.distance < had.distance) best.set(key, { ...r, hops: [...r.hops] })
    else if (r.distance === had.distance && r.code === had.code && r.code === 'S') had.hops.push(...r.hops)
  }
  return [...best.values()].sort((a, b) => a.base - b.base || a.length - b.length)
}

/** Static routes count only while their way out works. */
function staticRoutes(w: World, tunnels: Tunnels, node: string, known: Route[]): Route[] {
  const { running: c } = router(w, node), added: Route[] = []
  // A next router can itself be behind another static route.
  for (let round = 0; round < 3; round++) {
    for (const s of c.routes) {
      const hop: Hop | undefined = s.iface === 'Null0' ? { iface: 'Null0' }
        : s.iface ? (works(w, tunnels, node, s.iface) ? { via: s.via, iface: s.iface } : undefined)
          : [lookup([...known, ...added].filter((r) => r.length > 0), s.via!)].flatMap((r) => (r && r.hops[0].iface !== 'Null0' ? [{ via: s.via, iface: r.hops[0].iface }] : []))[0]
      if (hop && !added.some((r) => r.base === s.base && r.length === s.length && r.distance === s.distance && r.hops[0].via === s.via && r.hops[0].iface === hop.iface)) {
        added.push({ base: s.base, length: s.length, code: 'S', distance: s.distance, metric: 0, hops: [hop] })
      }
    }
  }
  return added
}

function build(w: World, tunnels: Tunnels): View {
  const all = routers(w)
  const fixed: Table = Object.fromEntries(all.map((id) => { const own = connectedRoutes(w, tunnels, id); return [id, merged([...own, ...staticRoutes(w, tunnels, id, own)])] }))
  const statics: Table = Object.fromEntries(all.map((id) => [id, [...connectedRoutes(w, tunnels, id), ...staticRoutes(w, tunnels, id, connectedRoutes(w, tunnels, id))]]))
  let tables = fixed, bgp: BgpView = { sessions: [], paths: {}, told: {} }
  // OSPF can pass on what BGP found, and the other way round, so both are asked until nothing changes.
  for (let round = 0; round < 4; round++) {
    const outside: Record<string, External[]> = Object.fromEntries(all.flatMap((id) => {
      const { ospf } = router(w, id).running
      if (!ospf) return []
      const mine = tables[id].filter((r) => !r.code.startsWith('O') && r.code !== 'L'), letters: Record<string, string> = { connected: 'C', static: 'S', bgp: 'B' }
      return [[id, [
        ...(ospf.originate && (ospf.originate.always || mine.some((r) => r.length === 0)) ? [{ base: 0, length: 0, metric: 1 }] : []),
        ...mine.filter((r) => r.length > 0 && ospf.redistribute.some((from) => letters[from] === r.code)).map((r) => ({ base: r.base, length: r.length, metric: r.code === 'B' ? 1 : 20 })),
      ]]]
    }))
    const inner = ospfRoutes(w, tunnels, outside)
    const before = Object.fromEntries(all.map((id) => [id, merged([...statics[id], ...inner[id] ?? []])]))
    const outer = bgpRoutes(w, tunnels, before)
    bgp = outer.view
    const next = Object.fromEntries(all.map((id) => [id, merged([...statics[id], ...inner[id] ?? [], ...outer.routes[id] ?? []])]))
    const same = JSON.stringify(next) === JSON.stringify(tables)
    tables = next
    if (same) break
  }
  return { w, tunnels, tables, bgp }
}

const views = new WeakMap<World, View>()
/** The network as it works now. Worked out once for each state of the world. */
export function view(w: World): View {
  const had = views.get(w)
  if (had) return had
  // Tunnels need a way across that does not itself run through a tunnel, so they come after everything else.
  let made = build(w, {})
  const tunnels = tunnelStates(made)
  if (Object.values(tunnels).some((t) => t.up)) {
    made = build(w, tunnels)
    // A tunnel whose far end is now reached through the tunnel itself falls over at once.
    const looped = Object.entries(tunnels).filter(([key, t]) => {
      const [node, iface] = key.split('/'), to = router(w, node).running.ifaces[iface].tunnel?.to
      return t.up && to !== undefined && lookup(made.tables[node], to)?.hops[0].iface.startsWith('Tunnel')
    })
    if (looped.length) made = build(w, { ...tunnels, ...Object.fromEntries(looped.map(([key]) => [key, { up: false, why: 'The way to the far end leads through the tunnel itself', reason: 'loop' as const }])) })
  } else made.tunnels = tunnels
  views.set(w, made)
  return made
}
