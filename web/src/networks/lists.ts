/** Access lists: read from the top, and the first line that fits decides. They remember nothing about earlier packets. */
import { fits } from './ip'
import type { Ace, List, Ports } from './model'

export type Packet = {
  proto: string; from: number; fromPort?: number; to: number; toPort?: number
  /** Part of a conversation that has begun: for TCP, a packet with ACK or RST set. */
  answer?: boolean
  icmp?: string
}

export function portFits(ports: Ports | undefined, port: number | undefined) {
  if (!ports) return true
  if (port === undefined) return false
  switch (ports.op) {
    case 'eq': return ports.list.includes(port)
    case 'neq': return !ports.list.includes(port)
    case 'gt': return port > ports.port
    case 'lt': return port < ports.port
    case 'range': return port >= ports.from && port <= ports.to
  }
}
const lineFits = (l: Ace, p: Packet) => l.remark === undefined && (l.proto === 'ip' || l.proto === p.proto)
  && fits(l.from, p.from) && fits(l.to, p.to) && portFits(l.fromPorts, p.fromPort) && portFits(l.toPorts, p.toPort)
  && (!l.established || !!p.answer) && (!l.icmp || l.icmp === p.icmp)

export const deciding = (list: List, p: Packet) => list.lines.find((l) => lineFits(l, p))

/** A list that does not exist, or has no lines, lets everything through. Any other ends in an unwritten "deny". */
export function judge(lists: Record<string, List>, name: string | undefined, p: Packet): { allow: boolean; line?: Ace } {
  const list = name === undefined ? undefined : lists[name]
  if (!list?.lines.some((l) => l.remark === undefined)) return { allow: true }
  const line = deciding(list, p)
  return { allow: !!line?.allow, line }
}
