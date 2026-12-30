/** Which interfaces work, and who is on the same wire. */

import { host, router, type Iface, type Wire, type World } from './model'

/** A tunnel as it stands: up, or the reason it is not. Worked out in tunnels.ts. */
export type TunnelState = { up: boolean; peer?: string; peerIface?: string; encrypted?: boolean; wires?: string[]; why?: string; reason?: Reason; agreed?: Agreed }
export type Reason = 'unfinished' | 'path' | 'peer' | 'proposal' | 'identity' | 'key' | 'transform' | 'mode' | 'loop'
export type Agreed = { encryption: string; integrity: string; group: string; cipher: string; hash?: string }
export type Tunnels = Record<string, TunnelState>
export const tunnelKey = (node: string, iface: string) => `${node}/${iface}`

export const wireAt = (w: World, node: string, iface?: string): Wire | undefined => w.wires.find((l) => l.ends.some((e) => e.node === node && e.iface === iface))

/** Whether an interface is switched on, and whether its other side answers. Both have to be up. */
export function state(w: World, tunnels: Tunnels, node: string, name: string): { on: boolean; line: boolean } {
  const i: Iface | undefined = router(w, node).running.ifaces[name]
  if (!i?.up) return { on: false, line: false }
  if (name.startsWith('Loopback')) return { on: true, line: true }
  if (name.startsWith('Tunnel')) return { on: true, line: !!tunnels[tunnelKey(node, name)]?.up }
  const wire = wireAt(w, node, name)
  if (!wire || (wire.cut && !wire.silent)) return { on: true, line: false }
  // A line straight to another router goes dark when that router's side is switched off.
  const far = wire.line && !wire.silent ? wire.ends.find((e) => e.node !== node) : undefined
  const farOn = !far?.iface || w.nodes[far.node].kind === 'host' || router(w, far.node).running.ifaces[far.iface].up
  return { on: true, line: farOn }
}
export const works = (w: World, tunnels: Tunnels, node: string, name: string) => state(w, tunnels, node, name).line

/** Everybody else an interface hears, with the address each has there. */
export type Heard = { node: string; iface?: string; ip?: number }
export function heard(w: World, tunnels: Tunnels, node: string, name?: string): Heard[] {
  if (name?.startsWith('Tunnel')) {
    const t = tunnels[tunnelKey(node, name)]
    return t?.up ? [{ node: t.peer!, iface: t.peerIface, ip: router(w, t.peer!).running.ifaces[t.peerIface!].ip }] : []
  }
  const wire = wireAt(w, node, name)
  if (!wire || wire.cut) return []
  return wire.ends.filter((e) => e.node !== node || e.iface !== name).flatMap((e): Heard[] => {
    if (w.nodes[e.node].kind === 'host') return [{ node: e.node, ip: host(w, e.node).ip }]
    return works(w, tunnels, e.node, e.iface!) ? [{ ...e, ip: router(w, e.node).running.ifaces[e.iface!].ip }] : []
  })
}
