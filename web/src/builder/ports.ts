/** What each port is for, and what a new cable does, in one plain sentence each. */
import { LAN, LINE, node, WAN, type End, type Kind, type Wired } from '../site/wired'

/** How large each thing is drawn on the plan. */
export const sizeOf = (kind: Kind) => kind === 'switch' ? { w: 308, h: 86 } : kind === 'router' ? { w: 230, h: 114 } : kind === 'socket' ? { w: 172, h: 56 } : { w: 172, h: 86 }

/** `Switch port 3`, `Router LAN port`, or the name of the thing with one port. */
export function portName(w: Wired, end: End) {
  const n = node(w, end.node)
  return n.kind === 'switch' ? `${n.name} port ${end.port}` : n.kind === 'router' ? `${n.name} ${end.port === LAN ? 'LAN' : end.port === WAN ? 'internet' : 'office link'} port` : n.name
}

export function portHelp(w: Wired, end: End) {
  const n = node(w, end.node)
  if (n.kind === 'switch') return `Port ${end.port}. What is cabled here can talk to the rest of the switch.`
  if (n.kind === 'router' && end.port === LINE) return 'Office link: a private line to your other office. Goes to the other router.'
  if (n.kind === 'router') return end.port === LAN ? 'LAN: the inside of your network. Goes to the switch.' : 'Internet: the outside. Goes to the provider’s socket.'
  if (n.kind === 'socket') return 'The provider’s socket. Goes to the router’s internet port.'
  return `${n.name}: its network port. Goes to the switch.`
}

/** Said when a cable goes in, so that a right move is confirmed and a wrong one explained. */
export function cableEffect(w: Wired, a: End, b: End): string {
  // Each end as one word: the kind, with the router's two sides told apart.
  const side = (e: End) => { const kind = node(w, e.node).kind; return kind === 'router' ? (e.port === LAN ? 'lan' : e.port === WAN ? 'wan' : 'line') : kind }
  const [one, two] = [a, b].sort((x, y) => side(x).localeCompare(side(y)))
  const both = `${side(one)}+${side(two)}`, name = (e: End) => node(w, e.node).name
  if (both === 'pc+switch') return `${name(one)} is on the switch.`
  if (both === 'printer+switch') return 'The printer is on the switch.'
  if (both === 'lan+switch') return 'The router is joined to the office.'
  if (both === 'line+line') return 'The two offices are joined. Each router still has to be told where to send things.'
  if (both === 'socket+wan') return 'The router is joined to the provider.'
  if (both === 'lan+socket') return 'The provider is on the LAN port, which faces the office. Nothing gets out that way.'
  if (both === 'switch+wan') return 'The switch is on the internet port, which faces outwards. The office cannot use the router there.'
  if (both === 'socket+switch') return 'The provider is plugged into the switch, with no router in between.'
  return `${portName(w, a)} is cabled to ${portName(w, b)}.`
}
