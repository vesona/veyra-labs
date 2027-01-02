/**
 * The practice networks: routers, the computers behind them, and the cables between them. Everything is plain data, so
 * it can be saved and compared. What reaches what is worked out from it in packets.ts and never stored.
 */
import type { Port } from '../site/model'
import type { Range } from './ip'

/** `Gi0/0` is written out in full, as a router keeps it. */
export type Iface = {
  ip?: number; length?: number; up: boolean; about?: string
  /** Access lists on what comes in and what goes out. */
  in?: string; out?: string
  nat?: 'inside' | 'outside'
  mtu?: number
  ospf?: { process: number; area: number }; cost?: number; hello?: number; dead?: number; point?: boolean
  tunnel?: Tunnel
  /** The firewall zone the interface is in. */
  zone?: string
  /** On a subinterface: the VLAN whose frames it takes. `native` frames carry no tag. */
  encap?: { vlan: number; native?: boolean }
}
export type Tunnel = { source?: string; to?: number; ipsec?: boolean; profile?: string }

export type Ports = { op: 'eq' | 'neq'; list: number[] } | { op: 'gt' | 'lt'; port: number } | { op: 'range'; from: number; to: number }
export type Ace = {
  seq: number; remark?: string
  allow: boolean; proto: string; from: Range; fromPorts?: Ports; to: Range; toPorts?: Ports
  /** Only TCP packets of a conversation that has begun. */
  established?: boolean
  icmp?: string; log?: boolean
}
/** A standard list looks only at where a packet comes from. */
export type List = { standard: boolean; lines: Ace[] }

export type Static = { base: number; length: number; via?: number; iface?: string; distance: number }
export type NatRule =
  | { kind: 'dynamic'; list: string; iface?: string; pool?: string; overload: boolean }
  | { kind: 'static'; inside: number; global?: number; iface?: string; proto?: 'tcp' | 'udp'; insidePort?: number; globalPort?: number }
export type Pool = { from: number; to: number; length: number }

export type Ospf = {
  process: number; id?: number
  networks: { range: Range; area: number }[]
  /** `passive` lists the exceptions to `quiet`, which says what an interface does unless it is listed. */
  quiet: boolean; passive: string[]
  originate?: { always: boolean }
  reference: number
  redistribute: string[]
}

export type Neighbour = {
  as?: number; about?: string; source?: string; self?: boolean; multihop?: boolean; off?: boolean; weight?: number
  /** Policies on what is learned (in) and what is told (out). */
  maps: Way; prefixes: Way; paths: Way
}
export type Way = { in?: string; out?: string }
export type Bgp = { as: number; id?: number; networks: { base: number; length: number }[]; neighbours: Record<string, Neighbour>; redistribute: string[] }
export type PrefixLine = { seq: number; allow: boolean; base: number; length: number; ge?: number; le?: number }
export type MapEntry = { seq: number; allow: boolean; prefixes: string[]; paths: string[]; preference?: number; prepend?: number[]; metric?: number; weight?: number }

export type Proposal = { encryption: string[]; integrity: string[]; group: string[] }
export type Peer = { name: string; address?: number; length?: number; local?: string; remote?: string }
export type Profile = { remote?: { ip: number; length: number }; local?: string; accepts?: string; keyring?: string }
export type Transform = { cipher: string; hash?: string; transport: boolean }
export type Crypto = {
  proposals: Record<string, Proposal>; policies: Record<string, string[]>; keyrings: Record<string, Peer[]>
  profiles: Record<string, Profile>; transforms: Record<string, Transform>
  ipsec: Record<string, { transforms: string[]; profile?: string; group?: string }>
}

export type RouterConfig = {
  hostname: string
  ifaces: Record<string, Iface>
  routes: Static[]
  lists: Record<string, List>
  nat: NatRule[]; pools: Record<string, Pool>
  ospf?: Ospf
  bgp?: Bgp; prefixLists: Record<string, PrefixLine[]>; pathLists: Record<string, { allow: boolean; pattern: string }[]>; maps: Record<string, MapEntry[]>
  crypto: Crypto
  /** Who may sign in to the router over the network. */
  vty: { in?: string; ssh: boolean; telnet: boolean }
  fw?: Firewall
  /** Every drop by the firewall goes to the log, whatever the policy says. */
  logDrops?: boolean
}
export type Firewall = {
  zones: string[]
  /** A match is `protocol http` or `group LISTNAME`. */
  classes: Record<string, { all: boolean; matches: string[] }>
  policies: Record<string, { cls: string; action?: 'inspect' | 'pass' | 'drop'; log?: boolean }[]>
  pairs: Record<string, { from: string; to: string; policy?: string }>
}

export type Policies = Pick<RouterConfig, 'maps' | 'prefixLists' | 'pathLists'> & { neighbours: Bgp['neighbours'] }

/** One conversation that NAT has changed: inside address and port, and what the outside sees. */
export type Translation = { proto: string; inside: number; insidePort: number; global: number; globalPort: number; far: number; farPort: number }

type Placed = { name: string; /** The middle of its box on the drawing. */ x: number; y: number }
export type Router = Placed & {
  kind: 'router'
  running: RouterConfig; startup: RouterConfig
  /** What OSPF chose as the router's id when it started. It keeps it until it is started again. */
  ospfId?: number
  /** Not ours: nobody signs in. `look` lets anybody look and change nothing, as an internet provider's looking glass does. */
  theirs?: boolean; look?: boolean
  /** How often each access list line has matched, by list and line. */
  hits: Record<string, number>
  /** BGP policies as they were last put to work, while a change to them waits for "clear ip bgp". */
  applied?: Policies
  translations: Translation[]
  /** What the router has written to its log, forgotten at a restart. */
  log?: string[]
}
export type Service = { proto: 'tcp' | 'udp'; port: number; what: string }
export type Host = Placed & { kind: 'host'; ip: number; length: number; gateway: number; serves: Service[]; /** Who it asks for the address behind a name. */ dns?: number; /** What it is, in a word or two. */ role: string; theirs?: boolean }
/**
 * One port of a switch, with the settings the warehouse and builder switches have and what a trunk adds.
 * No `mode` means nobody has set one: the port is an access port unless the far switch asks for a trunk.
 */
export type SwitchPort = Pick<Port, 'vlan' | 'up' | 'name'> & {
  mode?: Port['mode']; /** The VLAN that crosses a trunk without a tag. */ native: number; /** What a trunk carries. Left out, every VLAN. */ allowed?: number[]
  /** The bundle the port is in, and how it agrees on it with the far side. */
  group?: { n: number; mode: 'active' | 'passive' | 'on' }
  /** Skips the wait before a port for one computer forwards. Nothing here takes that long. */
  portfast?: boolean
  security?: Security
}
/** Who may use a port. `macs` are the addresses set by hand and the sticky ones, which are part of the configuration. */
export type Security = { on?: boolean; max: number; violation: 'shutdown' | 'restrict' | 'protect'; macs: { mac: string; sticky?: boolean }[]; sticky?: boolean }
export type SwitchConfig = {
  hostname: string; vlans: Record<number, string>; ports: Record<string, SwitchPort>
  /** Spanning tree, by VLAN: a priority other than 32768, and the VLANs it is switched off for. */
  priority?: Record<number, number>; noTree?: number[]
}
export type Switch = Placed & {
  kind: 'switch'; running: SwitchConfig; startup: SwitchConfig
  /** What happened at the ports, forgotten at a restart: switched off for a violation, violations counted, addresses learned. */
  errored?: Record<string, boolean>; violations?: Record<string, number>; learned?: Record<string, string[]>
}
export type Node = Router | Host | Switch

/** A cable, or a switch with everything on it. Whatever is on one wire hears everything else on it. */
export type Wire = {
  id: string; name: string; ends: { node: string; iface?: string }[]
  /** A line between places. It can fail, and be put back. */
  line?: boolean; cut?: boolean
  /** The fault is further along, so both ends still see a working cable. */
  silent?: boolean
  about?: string
}
export type World = { nodes: Record<string, Node>; wires: Wire[]; names: Record<string, string>; /** Counts how often the job was started. */ round: number
  /** Somebody who keeps trying, whether anybody watches or not. It shows up in logs. */
  background?: { from: string; to: string; proto: 'tcp' | 'udp'; port: number }[]
  /** The wires that the last answered packet crossed, for the drawing. */ trail?: string[] }

export const router = (w: World, id: string) => w.nodes[id] as Router
export const host = (w: World, id: string) => w.nodes[id] as Host
export const switchAt = (w: World, id: string) => w.nodes[id] as Switch
export const routers = (w: World) => Object.keys(w.nodes).filter((id) => w.nodes[id].kind === 'router')

export const emptyConfig = (hostname: string): RouterConfig => ({
  hostname, ifaces: {}, routes: [], lists: {}, nat: [], pools: {}, prefixLists: {}, pathLists: {}, maps: {},
  crypto: { proposals: {}, policies: {}, keyrings: {}, profiles: {}, transforms: {}, ipsec: {} }, vty: { ssh: true, telnet: false },
})

export const cut = (w: World, wire: string, silent?: boolean): World =>
  ({ ...w, wires: w.wires.map((l) => (l.id === wire ? { ...l, cut: true, ...(silent === undefined ? {} : { silent }) } : l)) })
export const mend = (w: World, wire: string): World => ({ ...w, wires: w.wires.map((l) => (l.id === wire ? { ...l, cut: false } : l)) })

/** Every router and switch after a power cut: it starts with what was saved. */
export function restarted(w: World): World {
  const nodes = Object.fromEntries(Object.entries(w.nodes).map(([id, n]) => [id, n.kind === 'router' ? restart(n) : n.kind === 'switch' ? { ...n, running: structuredClone(n.startup), errored: undefined, violations: undefined, learned: undefined } : n]))
  return { ...w, nodes }
}
export function restart(r: Router): Router {
  const running = structuredClone(r.startup)
  return { ...r, running, ospfId: running.ospf && chooseId(running), hits: {}, translations: [], applied: undefined, log: undefined }
}
/** A router's id: the one set by hand, or its highest loopback address, or its highest address that is up. */
export function chooseId(c: RouterConfig, set = c.ospf?.id): number | undefined {
  const of = (loop: boolean) => Object.entries(c.ifaces).filter(([name, i]) => name.startsWith('Loopback') === loop && i.up && i.ip !== undefined).map(([, i]) => i.ip!)
  const pick = (list: number[]) => (list.length ? Math.max(...list) : undefined)
  return set ?? pick(of(true)) ?? pick(of(false))
}
