/**
 * A network somebody builds: any number of switches, the cables between everything, and a router with its own networks
 * and firewall rules. The one-switch places use model.ts; this shares its switch settings, so the simulated switch
 * console (cases/warehouse/cli.ts) configures these switches too. Plain data, and every change returns a new network.
 */
import { emptySite, type Config, type Site, type Switch } from './model'

export const PORTS = 12
/** A router's two ports. */
export const LAN = 1, WAN = 2

export type Kind = 'pc' | 'printer' | 'switch' | 'router' | 'socket'
export const PORT_COUNT: Record<Kind, number> = { pc: 1, printer: 1, switch: PORTS, router: 2, socket: 1 }

/** `fixed` things belong to the place: they cannot be moved or taken away. `x` and `y` are the middle, on the plan. */
export type Node = { id: string; kind: Kind; name: string; x: number; y: number; fixed?: boolean; sw?: Switch }
export type End = { node: string; port: number }
export type Link = { id: string; a: End; b: End }
/** One network the router looks after. VLAN 1 travels untagged. */
export type Network = { name: string; vlan: number; ip: string; dhcp: boolean }
/** `to` is a network's name or `Internet`. The first rule that fits decides, and what no rule fits is blocked. */
export type Rule = { from: string; to: string; action: 'Allow' | 'Block' }
export type Wired = { nodes: Node[]; links: Link[]; nets: Network[]; rules: Rule[] }

export const wired = (nodes: Node[]): Wired => ({ nodes, links: [], nets: [], rules: [] })

export const node = (w: Wired, id: string) => w.nodes.find((n) => n.id === id)!
export const linkAt = (w: Wired, id: string, port: number) =>
  w.links.find((l) => (l.a.node === id && l.a.port === port) || (l.b.node === id && l.b.port === port))
export const farEnd = (l: Link, id: string, port: number) => (l.a.node === id && l.a.port === port ? l.b : l.a)

/** A switch as it comes out of its box: every port on, all in one network. */
export function newSwitch(name: string): Switch {
  const running: Config = { vlans: { 1: 'default' }, stp: true, ports: Array.from({ length: PORTS }, () => ({ vlan: 1, mode: 'access' as const, up: true, secure: false })) }
  return { name, running, startup: structuredClone(running), learnt: {}, tripped: [] }
}

// Changes.

export const add = (w: Wired, n: Node): Wired => ({ ...w, nodes: [...w.nodes, n] })
export const move = (w: Wired, id: string, x: number, y: number): Wired => ({ ...w, nodes: w.nodes.map((n) => n.id === id ? { ...n, x, y } : n) })
export const remove = (w: Wired, id: string): Wired =>
  node(w, id).fixed ? w : { ...w, nodes: w.nodes.filter((n) => n.id !== id), links: w.links.filter((l) => l.a.node !== id && l.b.node !== id) }

/** A cable between two free ports. Anything else leaves the network as it is. */
export function connect(w: Wired, a: End, b: End): Wired {
  if (a.node === b.node || linkAt(w, a.node, a.port) || linkAt(w, b.node, b.port)) return w
  let n = w.links.length + 1
  while (w.links.some((l) => l.id === `c${n}`)) n++
  return { ...w, links: [...w.links, { id: `c${n}`, a, b }] }
}
export const unplug = (w: Wired, id: string): Wired => ({ ...w, links: w.links.filter((l) => l.id !== id) })

export const configureSwitch = (w: Wired, id: string, sw: Switch): Wired => ({ ...w, nodes: w.nodes.map((n) => n.id === id ? { ...n, sw } : n) })

/** A new network lets its people out to the internet, as a router does when it comes. */
export const addNetwork = (w: Wired, net: Network): Wired =>
  ({ ...w, nets: [...w.nets, net], rules: [...w.rules, { from: net.name, to: 'Internet', action: 'Allow' }] })
export const removeNetwork = (w: Wired, name: string): Wired =>
  ({ ...w, nets: w.nets.filter((n) => n.name !== name), rules: w.rules.filter((r) => r.from !== name && r.to !== name) })

/** What is wrong with a network somebody wants to add, or nothing. */
export function networkFault(w: Wired, net: Network): string | undefined {
  if (!net.name || net.name === 'Internet') return 'Give the network a name.'
  if (w.nets.some((n) => n.name === net.name)) return `There is already a network called ${net.name}.`
  if (w.nets.some((n) => n.vlan === net.vlan)) return 'The router already has a network there. One is enough for this.'
  const parts = net.ip.split('.')
  if (parts.length !== 4 || !parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) < 256)) return `${net.ip || 'That'} is not an address. It is four numbers from 0 to 255 with dots between.`
  const [a, b] = parts.map(Number)
  if (!(a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31))) return 'Use a private address, one starting 192.168. or 10.'
  if (parts[3] === '0' || parts[3] === '255') return 'The last number cannot be 0 or 255.'
}

/** One switch as the switch console sees a site. */
export function siteOf(w: Wired, id: string): Site {
  const devices: Site['devices'] = {}, cables: Site['cables'] = {}
  for (let port = 1; port <= PORTS; port++) {
    const link = linkAt(w, id, port)
    if (!link) continue
    const far = node(w, farEnd(link, id, port).node), key = `${far.id}-${port}`
    devices[key] = { id: key, name: far.name, kind: 'pc', mac: `001a.4c00.${String(1000 + w.nodes.indexOf(far))}`, address: { dhcp: true } }
    cables[key] = port
  }
  return { ...emptySite(), devices, cables, switch: node(w, id).sw! }
}

// What reaches what.

/** A cable's far end that is not a switch: the VLAN tag it arrives with (none when untagged) and the cables on the way. */
type Arrival = { node: string; port: number; tag?: number; path: string[] }

/** Everywhere a frame sent untagged out of one port gets to. Switches pass it on by their port settings. */
function flood(w: Wired, from: End, saved: boolean): Arrival[] {
  const found: Arrival[] = [], seen = new Set<string>()
  const queue: { end: End; tag?: number; path: string[] }[] = [{ end: from, path: [] }]
  while (queue.length) {
    const { end, tag, path } = queue.shift()!
    const link = linkAt(w, end.node, end.port)
    if (!link) continue
    const to = farEnd(link, end.node, end.port), n = node(w, to.node), way = [...path, link.id]
    if (n.kind !== 'switch') { found.push({ node: n.id, port: to.port, tag, path: way }); continue }
    const config = saved ? n.sw!.startup : n.sw!.running, entry = config.ports[to.port - 1]
    if (!entry.up || (entry.mode === 'access' && tag !== undefined)) continue
    const vlan = entry.mode === 'access' ? entry.vlan : tag ?? 1
    if (!config.vlans[vlan] || seen.has(`${n.id}/${vlan}`)) continue
    seen.add(`${n.id}/${vlan}`)
    config.ports.forEach((p, i) => {
      if (i + 1 === to.port || !p.up || (p.mode === 'access' && p.vlan !== vlan)) return
      queue.push({ end: { node: n.id, port: i + 1 }, tag: p.mode === 'trunk' && vlan !== 1 ? vlan : undefined, path: way })
    })
  }
  return found
}

/** The router port a device's traffic arrives at, with the network it finds there. */
export function gatewayOf(w: Wired, id: string, saved = false) {
  if (!linkAt(w, id, 1)) return
  const at = flood(w, { node: id, port: 1 }, saved).find((x) => node(w, x.node).kind === 'router' && x.port === LAN)
  return at && { router: at.node, net: w.nets.find((n) => n.vlan === (at.tag ?? 1)), path: at.path }
}

export type Address = { ip: string; /** The network that gave it. Left out, the device made the address up. */ net?: Network }

/** A computer or printer's address: the router's, or else one it made up for itself. None without a cable. */
export function addressOf(w: Wired, id: string, saved = false): Address | undefined {
  if (!linkAt(w, id, 1)) return
  const net = gatewayOf(w, id, saved)?.net
  const hosts = w.nodes.filter((n) => n.kind === 'pc' || n.kind === 'printer')
  const at = hosts.findIndex((n) => n.id === id)
  return net?.dhcp ? { ip: net.ip.replace(/\d+$/, String(100 + at)), net } : { ip: `169.254.${10 + at}.7` }
}

const allowed = (w: Wired, from: string, to: string) => w.rules.find((r) => r.from === from && r.to === to)?.action === 'Allow'

/** The cables a connection runs over, or nothing when it does not get through. `to` is a device or `internet`. */
export function reach(w: Wired, from: string, to: string, saved = false): string[] | undefined {
  if (!linkAt(w, from, 1)) return
  const a = addressOf(w, from, saved)!
  if (to === 'internet') {
    const way = gatewayOf(w, from, saved)
    if (!a.net || !way || !allowed(w, a.net.name, 'Internet')) return
    const out = linkAt(w, way.router, WAN)
    return out && node(w, farEnd(out, way.router, WAN).node).kind === 'socket' ? [...way.path, out.id] : undefined
  }
  // On the same piece of network, devices find each other even with addresses they made up.
  const direct = flood(w, { node: from, port: 1 }, saved).find((x) => x.node === to && x.tag === undefined)
  if (direct) return direct.path
  const b = addressOf(w, to, saved)
  if (!b?.net || !a.net || a.net === b.net || !allowed(w, a.net.name, b.net.name)) return
  return [...gatewayOf(w, from, saved)!.path, ...gatewayOf(w, to, saved)!.path]
}
