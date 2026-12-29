/**
 * A network somebody builds: any number of switches, the cables between everything, and a router with its own networks
 * and firewall rules. The one-switch places use model.ts; this shares its switch settings, so the simulated switch
 * console (cases/warehouse/cli.ts) configures these switches too. Plain data, and every change returns a new network.
 */
import { emptySite, type Config, type Site, type Switch } from './model'

export const PORTS = 12
/** A router's ports. The third, to another office, is there only where the router has a `line`. */
export const LAN = 1, WAN = 2, LINE = 3

export type Kind = 'pc' | 'printer' | 'switch' | 'router' | 'socket'
export const PORT_COUNT: Record<Kind, number> = { pc: 1, printer: 1, switch: PORTS, router: 2, socket: 1 }

/** Where else a router sends things. `to` is a network such as `192.168.2.0/24`, or `default` for everything else. */
export type Route = { to: string; via: string }
/**
 * `fixed` things belong to the place: they cannot be moved or taken away. `x` and `y` are the middle, on the plan.
 * `line` is a router's address on the link to another office, empty until somebody gives it one.
 */
export type Node = { id: string; kind: Kind; name: string; x: number; y: number; fixed?: boolean; sw?: Switch; line?: string; routes?: Route[] }
export const portCount = (n: Node) => n.kind === 'router' && n.line !== undefined ? LINE : PORT_COUNT[n.kind]
export type End = { node: string; port: number }
export type Link = { id: string; a: End; b: End }
/** One network a router looks after. VLAN 1 travels untagged. `router` is left out where there is only one. */
export type Network = { name: string; vlan: number; ip: string; dhcp: boolean; router?: string }
export const routerOf = (n: Network) => n.router ?? 'router'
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

// Addresses. Every network here is a /24: the first three numbers name it.

const isAddress = (ip: string) => { const parts = ip.split('.'); return parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) < 256) }
const bits = (ip: string) => ip.split('.').reduce((n, p) => n * 256 + Number(p), 0)
const within = (ip: string, base: string, length: number) => Math.floor(bits(ip) / 2 ** (32 - length)) === Math.floor(bits(base) / 2 ** (32 - length))
export const sameNetwork = (a: string, b: string) => isAddress(a) && isAddress(b) && within(a, b, 24)

/** What is wrong with an address somebody gives a router, or nothing. */
function addressFault(ip: string): string | undefined {
  if (!isAddress(ip)) return `${ip || 'That'} is not an address. It is four numbers from 0 to 255 with dots between.`
  const [a, b, , d] = ip.split('.').map(Number)
  if (!(a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31))) return 'Use a private address, one starting 192.168. or 10.'
  if (d === 0 || d === 255) return 'The last number cannot be 0 or 255.'
}

/** What is wrong with a network somebody wants to add, or nothing. */
export function networkFault(w: Wired, net: Network): string | undefined {
  if (!net.name || net.name === 'Internet') return 'Give the network a name.'
  if (w.nets.some((n) => n.name === net.name)) return `There is already a network called ${net.name}.`
  if (!Number.isInteger(net.vlan) || net.vlan < 1 || net.vlan > 4094) return 'A VLAN is a number from 1 to 4094.'
  if (w.nets.some((n) => routerOf(n) === routerOf(net) && n.vlan === net.vlan)) return 'The router already has a network there. One is enough for this.'
  const wrong = addressFault(net.ip)
  if (wrong) return wrong
  if (w.nets.some((n) => sameNetwork(n.ip, net.ip)) || w.nodes.some((n) => n.line && sameNetwork(n.line, net.ip))) return 'Another network already starts with those three numbers. Each network needs its own.'
}

/** What is wrong with a router's address on the link between offices, or nothing. */
export const lineFault = (w: Wired, ip: string) =>
  addressFault(ip) ?? (w.nets.some((n) => sameNetwork(n.ip, ip)) ? 'An office network already starts with those numbers. The link is a network of its own.'
    : w.nodes.some((n) => n.line === ip) ? 'The other router already has that address.' : undefined)

/** A destination as a route keeps it, or nothing when it is not one. */
export function destination(text: string): { to: string; base: string; length: number } | undefined {
  const typed = text.trim().toLowerCase()
  if (typed === 'default' || typed === '0.0.0.0/0') return { to: 'default', base: '0.0.0.0', length: 0 }
  const [base, after] = typed.split('/'), length = after === undefined ? 24 : Number(after)
  if (!isAddress(base) || !Number.isInteger(length) || length < 8 || length > 32 || bits(base) % 2 ** (32 - length)) return
  return { to: `${base}/${length}`, base, length }
}

/** What is wrong with a route somebody wants to add, or nothing. */
export function routeFault(w: Wired, router: string, route: Route): string | undefined {
  const to = destination(route.to)
  if (!to) return 'Write a whole network, such as 192.168.5.0/24, or default.'
  const line = node(w, router).line
  if (!line) return 'Give this router its address on the office link first.'
  if (!sameNetwork(line, route.via) || line === route.via) return `The next router has to be on the link: an address that starts like ${line}, and is not this router's own.`
  if (node(w, router).routes?.some((r) => r.to === to.to)) return `There is already a route to ${to.to}.`
}

const setNode = (w: Wired, id: string, change: Partial<Node>): Wired => ({ ...w, nodes: w.nodes.map((n) => n.id === id ? { ...n, ...change } : n) })
export const setLine = (w: Wired, router: string, ip: string) => setNode(w, router, { line: ip })
export const addRoute = (w: Wired, router: string, route: Route) =>
  setNode(w, router, { routes: [...node(w, router).routes ?? [], { to: destination(route.to)!.to, via: route.via }] })
export const removeRoute = (w: Wired, router: string, to: string) => setNode(w, router, { routes: node(w, router).routes?.filter((r) => r.to !== to) })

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
  return at && { router: at.node, net: w.nets.find((n) => routerOf(n) === at.node && n.vlan === (at.tag ?? 1)), path: at.path }
}

export type Address = { ip: string; /** The network that gave it. Left out, the device made the address up. */ net?: Network }

/** Whether a device's cable is alive: plugged in, and the switch port at its far end is on. A port that is off gives no link. */
export function lit(w: Wired, id: string, saved = false) {
  const link = linkAt(w, id, 1)
  if (!link) return false
  const far = farEnd(link, id, 1), sw = node(w, far.node).sw
  return !sw || (saved ? sw.startup : sw.running).ports[far.port - 1].up
}

/** A computer or printer's address: the router's, or else one it made up for itself. None without a link. */
export function addressOf(w: Wired, id: string, saved = false): Address | undefined {
  if (!lit(w, id, saved)) return
  const net = gatewayOf(w, id, saved)?.net
  const hosts = w.nodes.filter((n) => n.kind === 'pc' || n.kind === 'printer')
  const at = hosts.findIndex((n) => n.id === id)
  return net?.dhcp ? { ip: net.ip.replace(/\d+$/, String(100 + at)), net } : { ip: `169.254.${10 + at}.7` }
}

const allowed = (w: Wired, from: string, to: string) => w.rules.find((r) => r.from === from && r.to === to)?.action === 'Allow'

/**
 * Carries something from a router towards an address, or towards the internet, one router at a time. The answer is
 * where it arrives and the cables on the way. Nothing when some router on the way does not know where to send it.
 */
export function travel(w: Wired, router: string, to: string): { router: string; net?: Network; path: string[] } | undefined {
  const path: string[] = []
  let at = router
  // A few hops are enough here, and stop two routers passing something back and forth for ever.
  for (let hop = 0; hop < 4; hop++) {
    const net = w.nets.find((n) => routerOf(n) === at && sameNetwork(n.ip, to))
    if (net) return { router: at, net, path }
    const out = linkAt(w, at, WAN)
    if (to === 'internet' && out && node(w, farEnd(out, at, WAN).node).kind === 'socket') return { router: at, path: [...path, out.id] }
    // The route with the longest prefix that covers the address wins. Only `default` covers the internet.
    const best = (node(w, at).routes ?? []).map((r) => ({ ...destination(r.to)!, via: r.via }))
      .filter((r) => r.length === 0 || (to !== 'internet' && within(to, r.base, r.length)))
      .sort((a, b) => b.length - a.length)[0]
    const link = linkAt(w, at, LINE)
    if (!best || !link) return
    const next = node(w, farEnd(link, at, LINE).node)
    if (next.line !== best.via || !sameNetwork(node(w, at).line ?? '', best.via)) return
    path.push(link.id)
    at = next.id
  }
}

/** The cables a connection runs over, or nothing when it does not get through. `to` is a device or `internet`. */
export function reach(w: Wired, from: string, to: string, saved = false): string[] | undefined {
  const a = addressOf(w, from, saved)
  if (!a) return
  if (to === 'internet') {
    const way = gatewayOf(w, from, saved)
    if (!a.net || !way || !allowed(w, a.net.name, 'Internet')) return
    const out = travel(w, way.router, 'internet')
    // The answer has to find its way back as well.
    return out && travel(w, out.router, a.ip)?.net === a.net ? [...way.path, ...out.path] : undefined
  }
  // On the same piece of network, devices find each other even with addresses they made up.
  const direct = flood(w, { node: from, port: 1 }, saved).find((x) => x.node === to && x.tag === undefined)
  if (direct) return direct.path
  const b = addressOf(w, to, saved)
  if (!b?.net || !a.net || a.net === b.net) return
  // A router's own networks are kept apart unless a rule allows it. What comes from the other office is your own.
  if (routerOf(a.net) === routerOf(b.net) && !allowed(w, a.net.name, b.net.name)) return
  const near = gatewayOf(w, from, saved)!, far = gatewayOf(w, to, saved)!
  const there = travel(w, near.router, b.ip)
  if (there?.net !== b.net || travel(w, far.router, a.ip)?.net !== a.net) return
  return [...near.path, ...there.path, ...far.path]
}
