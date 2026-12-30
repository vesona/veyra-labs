/**
 * The router between a site's networks: its addresses, its access lists and what they let through. A list is read from
 * the top and the first line that fits decides. It remembers nothing, so an answer has to be let through as well.
 */
import type { Site } from './model'

export type Proto = 'ip' | 'tcp' | 'udp' | 'icmp'
/** An address and its wildcard mask, both as 32-bit numbers. A 1 in the mask means that bit is ignored. */
export type Match = { net: number; wild: number }
export type Line = { seq: number; allow: boolean; proto: Proto; from: Match; fromPorts?: [number, number]; to: Match; toPorts?: [number, number]; established?: boolean }
/** A standard list looks only at where a packet comes from. */
export type List = { standard?: boolean; lines: Line[] }
export type RouterPort = { vlan: number; address: string; in?: string; out?: string }
export type RouterConfig = { ports: RouterPort[]; lists: Record<string, List> }
export type Router = { name: string; running: RouterConfig; startup: RouterConfig }

export type Packet = { proto: Proto; from: string; fromPort?: number; to: string; toPort?: number; /** Part of a conversation that has begun: a TCP packet with ACK set. */ answer?: boolean }
export type Flow = { proto: Proto; port?: number }

export const ANY: Match = { net: 0, wild: 0xffffffff }
/** An address as a number, or nothing when it is not one. */
export function numberOf(ip: string): number | undefined {
  const parts = ip.split('.')
  if (parts.length !== 4 || !parts.every((p) => /^\d{1,3}$/.test(p) && Number(p) < 256)) return
  return parts.reduce((n, p) => n * 256 + Number(p), 0)
}
export const textOf = (n: number) => [24, 16, 8, 0].map((shift) => (n >>> shift) & 255).join('.')

const fits = (match: Match, ip: string) => ((numberOf(ip)! ^ match.net) & ~match.wild) === 0
const inside = (range: [number, number] | undefined, port: number | undefined) => !range || (port !== undefined && port >= range[0] && port <= range[1])

/** The line that decides about a packet, if any does. */
export const deciding = (list: List, p: Packet) => list.lines.find((l) =>
  (l.proto === 'ip' || l.proto === p.proto) && fits(l.from, p.from) && fits(l.to, p.to)
  && inside(l.fromPorts, p.fromPort) && inside(l.toPorts, p.toPort) && (!l.established || !!p.answer))

/** A list that does not exist, or has no lines, lets everything through. Any other ends in an unwritten "deny". */
function lets(router: Router, name: string | undefined, p: Packet) {
  const list = name ? router.running.lists[name] : undefined
  return !list?.lines.length || !!deciding(list, p)?.allow
}

/** An address on the internet, for trying what gets out. */
export const OUTSIDE = '203.0.113.80'
/** A port the client picks for itself. */
const CLIENT = 50123

const portOf = (site: Site, ip: string) => site.router!.running.ports.find((p) => ip.startsWith(p.address.slice(0, p.address.lastIndexOf('.') + 1)))

/** Whether the router passes one packet on: the list on the way in, then the one on the way out. */
export function forwards(site: Site, p: Packet) {
  const enters = portOf(site, p.from), leaves = portOf(site, p.to)
  return lets(site.router!, enters?.in, p) && lets(site.router!, leaves?.out, p)
}

const request = (from: string, to: string, flow: Flow): Packet => ({ proto: flow.proto, from, to, ...(flow.port === undefined ? {} : { fromPort: CLIENT, toPort: flow.port }) })

/** Whether a first packet gets there, whatever happens to the answer. */
export const arrives = (site: Site, from: string, to: string, flow: Flow) => forwards(site, request(from, to, flow))

/** Whether a conversation works: the question gets there and the answer comes back. */
export function talks(site: Site, from: string, to: string, flow: Flow) {
  const ask = request(from, to, flow)
  return forwards(site, ask) && forwards(site, { proto: ask.proto, from: to, to: from, fromPort: ask.toPort, toPort: ask.fromPort, answer: true })
}

/** What somebody might try against a device: remote control, web pages, files, pictures, printing, a ping. */
export const PROBES: Flow[] = [...[22, 80, 443, 445, 554, 3389, 9100].map((port): Flow => ({ proto: 'tcp', port })), { proto: 'udp', port: 161 }, { proto: 'icmp' }]

/** Whether a device asking for an address is heard. A list on the way in also filters what is meant for the router itself. */
export const heardForAddress = (site: Site, vlan: number) =>
  lets(site.router!, site.router!.running.ports.find((p) => p.vlan === vlan)?.in, { proto: 'udp', from: '0.0.0.0', fromPort: 68, to: '255.255.255.255', toPort: 67 })

export const unsavedRouter = (site: Site) => JSON.stringify(site.router!.running) !== JSON.stringify(site.router!.startup)
