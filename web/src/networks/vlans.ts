/**
 * Where a frame gets to: along cables, and through switches by their VLAN and trunk settings. It is the rule of the
 * warehouse and builder switches (site/wired.ts), with a trunk's allowed list and native VLAN added.
 */
import { bundles, tree } from './layer2'
import { router, switchAt, type Security, type Switch, type SwitchPort, type Wire, type World } from './model'

export const wireAt = (w: World, node: string, iface?: string): Wire | undefined => w.wires.find((l) => l.ends.some((e) => e.node === node && e.iface === (iface && parentOf(iface))))
/** `GigabitEthernet0/0.10` is a subinterface of `GigabitEthernet0/0`. */
export const parentOf = (iface: string) => iface.split('.')[0]

/** Whether a cable gives a link: it is whole, and neither end is a port that is switched off. */
export function linked(w: World, wire: Wire) {
  return !wire.cut && wire.ends.every((e) => {
    const n = w.nodes[e.node]
    return n.kind === 'switch' ? portUp(n, e.iface!) : n.kind !== 'router' || !!n.running.ifaces[e.iface!]?.up
  })
}
/** A port is off when somebody shut it down, or port security did. */
export const portUp = (s: Switch, port: string) => s.running.ports[port].up && !s.errored?.[port]

/** The hardware address of a computer or router, made from its place in the network. */
export const macOf = (w: World, node: string) => `0200.4c00.${String(Object.keys(w.nodes).indexOf(node) + 1).padStart(4, '0')}`

/** Whether a secure port takes this address: one it knows, or a new one while there is room. */
export function welcome(s: Security, learned: string[], mac: string) {
  const known = [...s.macs.map((m) => m.mac), ...learned]
  return known.includes(mac) || known.length < s.max
}

/** Whether a port works as a trunk or as an access port now. */
export function modeOf(w: World, node: string, port: string): 'access' | 'trunk' {
  const set = switchAt(w, node).running.ports[port].mode
  if (set) return set
  // Nobody has set this side. A switch at the other end that is set to trunk brings this one along.
  const far = wireAt(w, node, port)?.ends.find((e) => e.node !== node && w.nodes[e.node].kind === 'switch')
  return far && switchAt(w, far.node).running.ports[far.iface!].mode === 'trunk' ? 'trunk' : 'access'
}
export const carries = (p: SwitchPort, vlan: number) => !p.allowed || p.allowed.includes(vlan)

/** The VLAN a frame is in once it has come in at a port, or nothing when the port drops it. */
function entering(p: SwitchPort, mode: 'access' | 'trunk', tag: number | undefined) {
  if (mode === 'access') return tag === undefined ? p.vlan : undefined
  const vlan = tag ?? p.native
  return carries(p, vlan) ? vlan : undefined
}
/** Whether a port sends a VLAN's frames, and with which tag. */
function leaving(p: SwitchPort, mode: 'access' | 'trunk', vlan: number): { tag?: number } | undefined {
  if (mode === 'access') return p.vlan === vlan ? {} : undefined
  return carries(p, vlan) ? { tag: vlan === p.native ? undefined : vlan } : undefined
}

/** The tag a router's interface puts on what it sends. Nothing for a port or a native subinterface; `false` when it cannot send. */
function tagOf(w: World, node: string, iface?: string): number | undefined | false {
  if (!iface?.includes('.')) return undefined
  const { encap } = router(w, node).running.ifaces[iface]
  return !encap ? false : encap.native ? undefined : encap.vlan
}
/** The interface of a router that takes a frame with this tag. */
function receiving(w: World, node: string, port: string, tag: number | undefined): string | undefined {
  const subs = Object.entries(router(w, node).running.ifaces).filter(([name]) => name.startsWith(`${port}.`))
  if (tag === undefined) return subs.find(([, i]) => i.encap?.native)?.[0] ?? port
  return subs.find(([, i]) => i.encap && !i.encap.native && i.encap.vlan === tag)?.[0]
}

export type Reach = { node: string; iface?: string; /** The cables on the way. */ wires: string[] }
/** What a switch notes on the way: the sender is behind this port, in this VLAN. */
export type Learnt = { node: string; vlan: number; port: string }
type Frame = { from: { node: string; iface?: string }; wire: Wire; tag?: number; wires: string[] }

/** One broadcast from a device: who hears it, and what the switches learn from it. `forced` is a tag the sender adds itself. */
export function flood(w: World, from: { node: string; iface?: string }, forced?: number, unguarded?: boolean): { reached: Reach[]; learnt: Learnt[] } {
  const reached: Reach[] = [], learnt: Learnt[] = [], seen = new Set<string>(), tag = forced ?? tagOf(w, from.node, from.iface)
  const first = wireAt(w, from.node, from.iface)
  if (!first || tag === false) return { reached, learnt }
  const start = { node: from.node, iface: from.iface && parentOf(from.iface) }, mac = macOf(w, from.node)
  const groups = bundles(w), trees = new Map<number, ReturnType<typeof tree>>()
  const treeOf = (vlan: number) => trees.get(vlan) ?? trees.set(vlan, tree(w, vlan, groups)).get(vlan)!
  const queue: Frame[] = [{ from: start, wire: first, tag, wires: [first.id] }]
  while (queue.length) {
    const { from: sender, wire, tag, wires } = queue.shift()!
    if (wire.cut) continue
    for (const end of wire.ends) {
      if (end.node === sender.node && end.iface === sender.iface) continue
      const n = w.nodes[end.node]
      if (n.kind === 'host') { if (tag === undefined) reached.push({ node: end.node, wires }); continue }
      if (n.kind === 'router') {
        const iface = receiving(w, end.node, end.iface!, tag)
        if (iface) reached.push({ node: end.node, iface, wires })
        continue
      }
      const here = `${end.node}/${end.iface}`, port = n.running.ports[end.iface!], bundle = groups.get(here)
      if (!portUp(n, end.iface!) || bundle?.suspended) continue
      if (!unguarded && port.security?.on && !welcome(port.security, n.learned?.[end.iface!] ?? [], mac)) continue
      const vlan = entering(port, modeOf(w, end.node, end.iface!), tag)
      if (vlan === undefined || !(vlan in n.running.vlans) || seen.has(`${end.node} ${vlan}`)) continue
      const spanning = treeOf(vlan)
      if (spanning.storm || spanning.blocked.has(here)) continue
      seen.add(`${end.node} ${vlan}`)
      learnt.push({ node: end.node, vlan, port: end.iface! })
      // A bundle is one link: nothing goes back into the one it came from, and one copy goes out of each.
      const used = new Set(bundle ? [bundle.n] : [])
      for (const [name, out] of Object.entries(n.running.ports)) {
        const at = `${end.node}/${name}`, group = groups.get(at)
        if (name === end.iface || !portUp(n, name) || group?.suspended || spanning.blocked.has(at) || (group && used.has(group.n))) continue
        const next = wireAt(w, end.node, name), sent = next && leaving(out, modeOf(w, end.node, name), vlan)
        if (next && sent && group && !next.cut) used.add(group.n)
        if (next && sent && !next.cut) queue.push({ from: { node: end.node, iface: name }, wire: next, tag: sent.tag, wires: [...wires, next.id] })
      }
    }
  }
  return { reached, learnt }
}
