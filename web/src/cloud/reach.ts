/**
 * What can reach what. A connection is followed the way AWS documents it: the route out, the network ACLs in both
 * directions (they do not remember a connection, so the reply is checked too), and the security groups (they do
 * remember, so only the first packet is).
 */
import { holds, network } from './addresses'
import { aclOf, imageOf, subnetOf, tableOf, type AclEntry, type Cloud, type Instance, type Subnet } from './model'

/** Somewhere on the internet, by address, or a server. */
export type End = string | Instance
export type Way = {
  /** Whether the packets get there and back. */
  open: boolean
  /** Whether something listens there. A port nobody listens on refuses at once. A blocked one keeps you waiting. */
  answers: boolean
  /** The server that was reached. */
  server?: Instance
}

const blocked: Way = { open: false, answers: false }
const numbers: Record<string, string> = { tcp: '6', udp: '17', icmp: '1' }
/** The ports a client may be answered on: the lowest and highest that Linux and Windows use (AWS's "Ephemeral ports"). */
const CLIENT_PORTS = [32768, 65535]
/** A NAT gateway uses a wider range. */
const NAT_PORTS = [1024, 65535]

/** The target of the most specific route that matches, "local" inside the network, or nothing. */
export function route(cloud: Cloud, subnet: Subnet, ip: string): string | undefined {
  const vpc = cloud.vpcs.find((v) => v.id === subnet.vpc)!
  const matching = [{ to: vpc.cidr, target: 'local' }, ...tableOf(cloud, subnet).routes].filter((r) => holds(r.to, ip))
  return matching.sort((a, b) => network(b.to)!.bits - network(a.to)!.bits)[0]?.target
}

/** The internet gateway a subnet sends traffic for this address to. It has to exist and be attached to the same network. */
const internetGateway = (cloud: Cloud, subnet: Subnet, ip: string) => {
  const target = route(cloud, subnet, ip)
  return cloud.internetGateways.find((g) => g.id === target && g.vpc === subnet.vpc)
}
/** Whether a subnet is a public one for this address: its route leads to an internet gateway. */
export const isPublic = (cloud: Cloud, subnet: Subnet, ip = '203.0.113.200') => !!internetGateway(cloud, subnet, ip)

const portMatches = (e: AclEntry, port: number) => e.protocol === '-1' || e.from === undefined || (port >= e.from && port <= (e.to ?? e.from))
/** The lowest numbered rule that matches decides. When none does, the answer is no. */
export function aclAllows(cloud: Cloud, subnet: Subnet, egress: boolean, protocol: string, other: string, port: number) {
  const entries = aclOf(cloud, subnet).entries.filter((e) => e.egress === egress).sort((a, b) => a.number - b.number)
  return !!entries.find((e) => (e.protocol === '-1' || e.protocol === numbers[protocol]) && holds(e.cidr, other) && portMatches(e, port))?.allow
}
/** Both directions of one connection through a subnet's ACL. `inward` when the connection comes into the subnet. */
const aclPasses = (cloud: Cloud, subnet: Subnet, inward: boolean, protocol: string, other: string, port: number, clientPorts: number[]) =>
  aclAllows(cloud, subnet, !inward, protocol, other, port) && clientPorts.every((p) => aclAllows(cloud, subnet, inward, protocol, other, p))

/** Any rule of any of the server's groups that matches lets it through. A group as the other end means the private addresses of its members. */
export const groupsAllow = (cloud: Cloud, server: Instance, egress: boolean, protocol: string, other: string, port: number, otherGroups: string[] = []) =>
  cloud.groups.some((g) => server.groups.includes(g.id) && g.rules.some((r) => r.egress === egress
    && (r.protocol === '-1' || (r.protocol === protocol && (protocol === 'icmp' ? r.from === -1 || r.from === 8 : port >= r.from && port <= r.to)))
    && (r.group ? otherGroups.includes(r.group) : !!r.cidr && holds(r.cidr, other))))

/** Whether a connection from the internet comes through to a server, by its public address. */
function comesIn(cloud: Cloud, from: string, server: Instance, protocol: string, port: number, clientPorts = CLIENT_PORTS) {
  const subnet = subnetOf(cloud, server)
  return server.state === 'running' && !!server.publicIp && isPublic(cloud, subnet, from)
    && aclPasses(cloud, subnet, true, protocol, from, port, clientPorts)
    && groupsAllow(cloud, server, false, protocol, from, port)
}

/** The public address a server's traffic leaves with, or nothing when it cannot get out. */
function goesOut(cloud: Cloud, server: Instance, to: string, protocol: string, port: number): string | undefined {
  const subnet = subnetOf(cloud, server)
  if (server.state !== 'running' || !groupsAllow(cloud, server, true, protocol, to, port)) return
  if (isPublic(cloud, subnet, to)) return server.publicIp && aclPasses(cloud, subnet, false, protocol, to, port, CLIENT_PORTS) ? server.publicIp : undefined
  const nat = cloud.natGateways.find((n) => n.id === route(cloud, subnet, to))
  if (!nat?.publicIp) return
  const outside = subnetOf(cloud, nat)
  // Out of its own subnet, into the gateway's, and from there to the internet. Each step passes that subnet's ACL.
  const crosses = outside.id === subnet.id || (aclPasses(cloud, subnet, false, protocol, to, port, CLIENT_PORTS) && aclPasses(cloud, outside, true, protocol, server.privateIp, port, CLIENT_PORTS))
  return crosses && isPublic(cloud, outside, to) && aclPasses(cloud, outside, false, protocol, to, port, NAT_PORTS) ? nat.publicIp : undefined
}

/** Whether one server reaches another by its private address. */
function goesAcross(cloud: Cloud, from: Instance, to: Instance, protocol: string, port: number) {
  const a = subnetOf(cloud, from), b = subnetOf(cloud, to)
  if (a.vpc !== b.vpc || from.state !== 'running' || to.state !== 'running') return false
  const sameSubnet = a.id === b.id
  return groupsAllow(cloud, from, true, protocol, to.privateIp, port, to.groups)
    && (sameSubnet || (aclPasses(cloud, a, false, protocol, to.privateIp, port, CLIENT_PORTS) && aclPasses(cloud, b, true, protocol, from.privateIp, port, CLIENT_PORTS)))
    && groupsAllow(cloud, to, false, protocol, from.privateIp, port, from.groups)
}

/** Follows a connection from one end to an address. Somewhere on the internet that is not ours answers on every port. */
export function reach(cloud: Cloud, from: End, to: string, port: number, protocol = 'tcp'): Way {
  const found = (server: Instance): Way => ({ open: true, answers: protocol === 'icmp' || imageOf(server).listens.includes(port), server })
  const inPublic = cloud.instances.find((i) => i.publicIp === to && i.state !== 'terminated')
  if (typeof from === 'string') return inPublic && comesIn(cloud, from, inPublic, protocol, port) ? found(inPublic) : blocked
  if (from.privateIp === to) return found(from)
  const vpc = subnetOf(cloud, from).vpc
  const inside = cloud.instances.find((i) => i.privateIp === to && i.state !== 'terminated' && subnetOf(cloud, i).vpc === vpc)
  if (inside) return goesAcross(cloud, from, inside, protocol, port) ? found(inside) : blocked
  if (holds(cloud.vpcs.find((v) => v.id === vpc)!.cidr, to)) return blocked
  const as = goesOut(cloud, from, to, protocol, port)
  if (!as) return blocked
  if (!inPublic) return { open: true, answers: true }
  return comesIn(cloud, as, inPublic, protocol, port) ? found(inPublic) : blocked
}

/** A server that is not there, to ask what another one in that subnet could reach. */
export const visitor = (cloud: Cloud, subnet: string, privateIp: string): Instance => {
  const vpc = cloud.subnets.find((s) => s.id === subnet)!.vpc
  return { id: 'i-visitor', image: 'ami-0c1f7a2be48d95013', type: 't3.micro', subnet, privateIp, groups: cloud.groups.filter((g) => g.vpc === vpc && g.name === 'default').map((g) => g.id), state: 'running', card: '', launched: '', tags: {} }
}
