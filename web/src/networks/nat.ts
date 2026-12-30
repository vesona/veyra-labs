/** Address translation on a router: what leaves gets an outside address, and what comes back finds its way in again. */
import { judge, type Packet } from './lists'
import { router, type NatRule, type Router, type RouterConfig, type Translation, type World } from './model'

type Static = Extract<NatRule, { kind: 'static' }>
const globalOf = (c: RouterConfig, n: Static) => n.global ?? (n.iface ? c.ifaces[n.iface]?.ip : undefined)

/** The outside addresses a router answers for besides its own. */
export const extraAddresses = (c: RouterConfig) => c.nat.flatMap((n) => {
  if (n.kind === 'static') return n.global === undefined ? [] : [n.global]
  const pool = n.pool ? c.pools[n.pool] : undefined
  return pool ? Array.from({ length: Math.min(256, pool.to - pool.from + 1) }, (_, i) => pool.from + i) : []
})

const fresh = (p: Packet, global: number, globalPort: number): Translation =>
  ({ proto: p.proto, inside: p.from, insidePort: p.fromPort ?? 0, global, globalPort, far: p.to, farPort: p.toPort ?? 0 })
const changed = (p: Packet, t: Translation): Packet => ({ ...p, from: t.global, fromPort: t.globalPort })

/** A packet on its way out. Nothing when it has to be dropped because no address is left. */
export function goingOut(w: World, id: string, p: Packet, made: Translation[]): Packet | undefined {
  const c = router(w, id).running
  const had = made.find((t) => t.proto === p.proto && t.inside === p.from && t.insidePort === p.fromPort && t.far === p.to && t.farPort === p.toPort)
  if (had) return changed(p, had)
  const keep = (t: Translation) => { made.push(t); return changed(p, t) }
  for (const n of c.nat) {
    if (n.kind !== 'static' || n.inside !== p.from || (n.proto && (n.proto !== p.proto || n.insidePort !== p.fromPort))) continue
    const global = globalOf(c, n)
    if (global !== undefined) return keep(fresh(p, global, n.globalPort ?? p.fromPort ?? 0))
  }
  for (const n of c.nat) {
    // A list that was never written picks out nobody here.
    if (n.kind !== 'dynamic' || !c.lists[n.list]?.lines.length || !judge(c.lists, n.list, p).allow) continue
    const pool = n.pool ? c.pools[n.pool] : undefined
    if (n.pool && !pool) continue
    if (pool && !n.overload) {
      // One outside address for each computer, until they run out.
      const waiting = Object.values(w.nodes).flatMap((h) => (h.kind === 'host' && judge(c.lists, n.list, { ...p, from: h.ip }).allow ? [h.ip] : [])).sort((a, b) => a - b)
      const global = pool.from + waiting.indexOf(p.from)
      return global <= pool.to ? keep(fresh(p, global, p.fromPort ?? 0)) : undefined
    }
    const global = pool ? pool.from : c.ifaces[n.iface!]?.ip
    if (global === undefined) continue
    let port = p.fromPort ?? 0
    while (made.some((t) => t.proto === p.proto && t.global === global && t.globalPort === port)) port++
    return keep(fresh(p, global, port))
  }
  return p
}

/** A packet from outside, with the inside address in it if the router knows one. */
export function comingIn(r: Router, p: Packet, made: Translation[]): Packet {
  const c = r.running
  const known = made.find((t) => t.proto === p.proto && t.global === p.to && t.globalPort === p.toPort && t.far === p.from)
  if (known) return { ...p, to: known.inside, toPort: known.insidePort }
  for (const n of c.nat) {
    if (n.kind !== 'static' || globalOf(c, n) !== p.to || (n.proto && (n.proto !== p.proto || n.globalPort !== p.toPort))) continue
    const toPort = n.insidePort ?? p.toPort
    made.push({ proto: p.proto, inside: n.inside, insidePort: toPort ?? 0, global: p.to, globalPort: p.toPort ?? 0, far: p.from, farPort: p.fromPort ?? 0 })
    return { ...p, to: n.inside, toPort }
  }
  return p
}
