/** Networks and servers: the EC2 operations. Input and output have the names and shapes of AWS's own. */
import { address as addressOf, inside, network, number, overlap } from './addresses'
import {
  ACCOUNT, IMAGES, REGION, ZONES, freeAddress, newId, now, profileArn, publicAddress, subnetOf,
  type AclEntry, type Cloud, type GroupRule, type Instance, type NetworkAcl, type RouteTable, type SecurityGroup, type Subnet, type Tags, type Vpc,
} from './model'
import { AwsError, NotSimulated, type Input, type Json, type Service } from './operations'

const tagList = (tags: Tags): Json => Object.entries(tags).map(([Key, Value]) => ({ Key, Value }))
type Tag = { Key?: string; Value?: string }
/** The tags given while making something of this kind. */
function tagsFrom(input: Input, kind: string): Tags {
  const all = (input.TagSpecifications ?? []) as { ResourceType?: string; Tags?: Tag[] }[]
  const other = all.find((t) => t.ResourceType !== kind)
  if (other) fail('InvalidParameterValue', `'${other.ResourceType ?? ''}' is not a valid taggable resource type for this operation.`)
  return Object.fromEntries(all.flatMap((t) => (t.Tags ?? []).map((tag) => [tag.Key ?? '', tag.Value ?? ''])))
}
const fail = (code: string, message: string): never => { throw new AwsError(code, message) }
const text = (value: unknown) => (value === undefined ? '' : String(value))

/** What each kind of thing is called when it is not there. */
const missing: Record<string, [string, (id: string) => string]> = {
  vpc: ['InvalidVpcID.NotFound', (id) => `The vpc ID '${id}' does not exist`],
  subnet: ['InvalidSubnetID.NotFound', (id) => `The subnet ID '${id}' does not exist`],
  igw: ['InvalidInternetGatewayID.NotFound', (id) => `The internetGateway ID '${id}' does not exist`],
  nat: ['NatGatewayNotFound', (id) => `NatGateway ${id} was not found`],
  eipalloc: ['InvalidAllocationID.NotFound', (id) => `The allocation ID '${id}' does not exist`],
  rtb: ['InvalidRouteTableID.NotFound', (id) => `The routeTable ID '${id}' does not exist`],
  sg: ['InvalidGroup.NotFound', (id) => `The security group '${id}' does not exist`],
  acl: ['InvalidNetworkAclID.NotFound', (id) => `The networkAcl ID '${id}' does not exist`],
  i: ['InvalidInstanceID.NotFound', (id) => `The instance ID '${id}' does not exist`],
}
/** One thing by its id, or the error AWS gives for it. */
function one<T>(list: T[], id: unknown, kind: keyof typeof missing, key: (item: T) => string = (item) => (item as { id: string }).id): T {
  const found = list.find((item) => key(item) === id)
  return found ?? fail(missing[kind][0], missing[kind][1](text(id)))
}
const server = (cloud: Cloud, id: unknown) => {
  const found = one(cloud.instances, id, 'i')
  if (found.state === 'terminated') fail('IncorrectInstanceState', `The instance '${found.id}' is not in a state from which it can be changed.`)
  return found
}

type Filter = { Name?: string; Values?: string[] }
const wildcard = (pattern: string, value: string) => new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*').replaceAll('?', '.')}$`).test(value)
/**
 * Keeps what the ids and filters ask for. `facts` gives the values that each filter can look at. Every filter has to
 * match, by any of its values.
 */
function pick<T>(list: T[], input: { ids?: unknown; filters?: unknown }, kind: keyof typeof missing | undefined, id: (item: T) => string, tags: ((item: T) => Tags) | undefined, facts: Record<string, (item: T) => (string | undefined)[]>): T[] {
  const ids = input.ids as string[] | undefined
  const wanted = ids?.length ? ids.map((i) => one(list, i, kind ?? 'vpc', id)) : list
  const filters = ((input.filters ?? []) as Filter[]).map((f) => {
    const name = f.Name ?? '', tag = /^tag:(.+)$/.exec(name)?.[1]
    const values: ((item: T) => (string | undefined)[]) | undefined = tag && tags ? (item) => [tags(item)[tag]] : name === 'tag-key' && tags ? (item) => Object.keys(tags(item)) : facts[name]
    if (!values) fail('InvalidParameterValue', `The filter '${name}' is invalid`)
    return (item: T) => values!(item).some((v) => v !== undefined && (f.Values ?? []).some((p) => wildcard(p, v)))
  })
  return wanted.filter((item) => filters.every((f) => f(item)))
}

const vpcView = (v: Vpc) => ({
  OwnerId: ACCOUNT, InstanceTenancy: 'default', Ipv6CidrBlockAssociationSet: [],
  CidrBlockAssociationSet: [{ AssociationId: v.id.replace('vpc-', 'vpc-cidr-assoc-'), CidrBlock: v.cidr, CidrBlockState: { State: 'associated' } }],
  IsDefault: false, ...(Object.keys(v.tags).length ? { Tags: tagList(v.tags) } : {}), VpcId: v.id, State: 'available', CidrBlock: v.cidr, DhcpOptionsId: 'dopt-0b5e8a1f39c7d2460',
})
const free = (cloud: Cloud, s: Subnet) => { const net = network(s.cidr)!; return net.last - net.first - 4 - cloud.instances.filter((i) => i.subnet === s.id && i.state !== 'terminated').length - cloud.natGateways.filter((n) => n.subnet === s.id).length }
const subnetView = (cloud: Cloud, s: Subnet) => ({
  AssignIpv6AddressOnCreation: false, Ipv6CidrBlockAssociationSet: [], ...(Object.keys(s.tags).length ? { Tags: tagList(s.tags) } : {}),
  SubnetArn: `arn:aws:ec2:${REGION}:${ACCOUNT}:subnet/${s.id}`, SubnetId: s.id, State: 'available', VpcId: s.vpc, CidrBlock: s.cidr,
  AvailableIpAddressCount: free(cloud, s), AvailabilityZone: s.zone, AvailabilityZoneId: `euw2-az${ZONES.indexOf(s.zone) + 1}`, DefaultForAz: false, MapPublicIpOnLaunch: s.mapPublic, OwnerId: ACCOUNT,
})
const gatewayFor = (cloud: Cloud, target: string) => (target.startsWith('nat-') ? cloud.natGateways.some((n) => n.id === target) : cloud.internetGateways.some((g) => g.id === target && g.vpc))
const tableView = (cloud: Cloud, t: RouteTable) => ({
  Associations: t.associations.map((a) => ({ Main: a.main, RouteTableAssociationId: a.id, RouteTableId: t.id, ...(a.subnet ? { SubnetId: a.subnet } : {}), AssociationState: { State: 'associated' } })),
  PropagatingVgws: [], RouteTableId: t.id,
  Routes: [
    { DestinationCidrBlock: cloud.vpcs.find((v) => v.id === t.vpc)!.cidr, GatewayId: 'local', Origin: 'CreateRouteTable', State: 'active' },
    // A route to a gateway that is gone stays in the table and leads nowhere.
    ...t.routes.map((r) => ({ DestinationCidrBlock: r.to, ...(r.target.startsWith('nat-') ? { NatGatewayId: r.target } : { GatewayId: r.target }), Origin: 'CreateRoute', State: gatewayFor(cloud, r.target) ? 'active' : 'blackhole' })),
  ],
  Tags: tagList(t.tags), VpcId: t.vpc, OwnerId: ACCOUNT,
})
const ruleView = (g: SecurityGroup, r: GroupRule) => ({
  SecurityGroupRuleId: r.id, GroupId: g.id, GroupOwnerId: ACCOUNT, IsEgress: r.egress, IpProtocol: r.protocol, FromPort: r.from, ToPort: r.to,
  ...(r.cidr ? { CidrIpv4: r.cidr } : { ReferencedGroupInfo: { GroupId: r.group!, UserId: ACCOUNT } }), ...(r.description ? { Description: r.description } : {}),
})
/** Rules with the same protocol and ports are shown as one permission with several sources. */
function permissions(g: SecurityGroup, egress: boolean) {
  const groups = new Map<string, GroupRule[]>()
  for (const r of g.rules.filter((x) => x.egress === egress)) groups.set(`${r.protocol} ${r.from} ${r.to}`, [...groups.get(`${r.protocol} ${r.from} ${r.to}`) ?? [], r])
  return [...groups.values()].map((rules) => ({
    IpProtocol: rules[0].protocol, ...(rules[0].protocol === '-1' ? {} : { FromPort: rules[0].from, ToPort: rules[0].to }),
    UserIdGroupPairs: rules.filter((r) => r.group).map((r) => ({ ...(r.description ? { Description: r.description } : {}), UserId: ACCOUNT, GroupId: r.group! })),
    IpRanges: rules.filter((r) => r.cidr).map((r) => ({ ...(r.description ? { Description: r.description } : {}), CidrIp: r.cidr! })), Ipv6Ranges: [], PrefixListIds: [],
  }))
}
const groupView = (g: SecurityGroup) => ({
  GroupId: g.id, IpPermissionsEgress: permissions(g, true), ...(Object.keys(g.tags).length ? { Tags: tagList(g.tags) } : {}), VpcId: g.vpc,
  SecurityGroupArn: `arn:aws:ec2:${REGION}:${ACCOUNT}:security-group/${g.id}`, OwnerId: ACCOUNT, GroupName: g.name, Description: g.description, IpPermissions: permissions(g, false),
})
const everyone = '0.0.0.0/0'
const entryView = (e: AclEntry) => ({ CidrBlock: e.cidr, Egress: e.egress, ...(e.from === undefined ? {} : { PortRange: { From: e.from, To: e.to! } }), Protocol: e.protocol, RuleAction: e.allow ? 'allow' : 'deny', RuleNumber: e.number })
const aclView = (a: NetworkAcl) => ({
  Associations: a.associations.map((x) => ({ NetworkAclAssociationId: x.id, NetworkAclId: a.id, SubnetId: x.subnet })),
  Entries: [true, false].flatMap((egress) => [...a.entries.filter((e) => e.egress === egress).sort((x, y) => x.number - y.number).map(entryView), entryView({ number: 32767, egress, protocol: '-1', allow: false, cidr: everyone })]),
  IsDefault: a.isDefault, NetworkAclId: a.id, Tags: tagList(a.tags), VpcId: a.vpc, OwnerId: ACCOUNT,
})
const stateCode = { pending: 0, running: 16, 'shutting-down': 32, terminated: 48, stopping: 64, stopped: 80 }
const state = (name: keyof typeof stateCode) => ({ Code: stateCode[name], Name: name })
const dashed = (ip: string) => ip.replaceAll('.', '-')
function instanceView(cloud: Cloud, i: Instance, as: keyof typeof stateCode = i.state) {
  const subnet = subnetOf(cloud, i), gone = i.state === 'terminated', vpc = cloud.vpcs.find((v) => v.id === subnet.vpc)!
  const groups = i.groups.map((id) => ({ GroupId: id, GroupName: cloud.groups.find((g) => g.id === id)?.name ?? '' }))
  const publicName = i.publicIp && vpc.dnsHostnames ? `ec2-${dashed(i.publicIp)}.${REGION}.compute.amazonaws.com` : ''
  return {
    Architecture: 'x86_64', BlockDeviceMappings: [],
    ...(i.profile ? { IamInstanceProfile: { Arn: profileArn(i.profile), Id: cloud.profiles.find((p) => p.name === i.profile!.name)?.id ?? '' } } : {}),
    NetworkInterfaces: gone ? [] : [{
      ...(i.publicIp ? { Association: { IpOwnerId: cloud.addresses.some((a) => a.ip === i.publicIp) ? ACCOUNT : 'amazon', PublicDnsName: publicName, PublicIp: i.publicIp } } : {}),
      Groups: groups, NetworkInterfaceId: i.card, OwnerId: ACCOUNT, PrivateIpAddress: i.privateIp, SourceDestCheck: true, Status: 'in-use', SubnetId: i.subnet, VpcId: subnet.vpc,
    }],
    SecurityGroups: gone ? [] : groups, SourceDestCheck: true, Tags: tagList(i.tags), InstanceId: i.id, ImageId: i.image, State: state(as),
    PrivateDnsName: gone ? '' : `ip-${dashed(i.privateIp)}.${REGION}.compute.internal`, PublicDnsName: publicName, ...(i.key ? { KeyName: i.key } : {}), InstanceType: i.type, LaunchTime: i.launched,
    Placement: { GroupName: '', Tenancy: 'default', AvailabilityZone: subnet.zone }, Monitoring: { State: 'disabled' },
    ...(gone ? {} : { SubnetId: i.subnet, VpcId: subnet.vpc, PrivateIpAddress: i.privateIp }), ...(i.publicIp ? { PublicIpAddress: i.publicIp } : {}),
  }
}

/** A group's rules as they are asked for, one for each source. */
function rulesFrom(cloud: Cloud, g: SecurityGroup, input: Input, egress: boolean): GroupRule[] {
  type Permission = { IpProtocol?: string; FromPort?: number; ToPort?: number; IpRanges?: { CidrIp?: string; Description?: string }[]; UserIdGroupPairs?: { GroupId?: string; Description?: string }[] }
  const wanted = (input.IpPermissions ?? []) as Permission[]
  if (!wanted.length) fail('MissingParameter', 'The request must contain the parameter ipPermissions')
  return wanted.flatMap((p) => {
    const protocol = { 6: 'tcp', 17: 'udp', 1: 'icmp', all: '-1' }[text(p.IpProtocol)] ?? text(p.IpProtocol)
    if (!['tcp', 'udp', 'icmp', '-1'].includes(protocol)) fail('InvalidParameterValue', `Invalid value '${protocol}' for IP protocol. Unknown protocol.`)
    const from = protocol === '-1' ? -1 : p.FromPort, to = protocol === '-1' ? -1 : p.ToPort
    if (from === undefined || to === undefined) return fail('InvalidParameterValue', `Invalid value 'Must specify both from and to ports with TCP/UDP.' for portRange.`)
    if (protocol !== '-1' && protocol !== 'icmp' && (from < 0 || to > 65535 || from > to)) fail('InvalidParameterValue', `Invalid value '${from}-${to}' for portRange. Must specify both from and to ports with TCP/UDP.`)
    const base = { egress, protocol, from, to }
    const sources: Omit<GroupRule, 'id'>[] = [
      ...(p.IpRanges ?? []).map((r) => {
        const net = network(text(r.CidrIp))
        if (!net) fail('InvalidParameterValue', `CIDR block ${text(r.CidrIp)} is malformed`)
        // 10.0.0.7/24 is written down as the network it is in.
        return { ...base, cidr: `${addressOf(net!.first)}/${net!.bits}`, ...(r.Description ? { description: r.Description } : {}) }
      }),
      ...(p.UserIdGroupPairs ?? []).map((r) => {
        if (one(cloud.groups, r.GroupId, 'sg').vpc !== g.vpc) fail('InvalidGroup.NotFound', `You have specified two resources that belong to different networks.`)
        return { ...base, group: r.GroupId, ...(r.Description ? { description: r.Description } : {}) }
      }),
    ]
    if (!sources.length) fail('MissingParameter', 'Either CIDR or source group must be specified.')
    return sources.map((s) => ({ ...s, id: '' }))
  })
}
const sameRule = (a: GroupRule, b: GroupRule) => a.egress === b.egress && a.protocol === b.protocol && a.from === b.from && a.to === b.to && a.cidr === b.cidr && a.group === b.group
const authorize = (egress: boolean): Service[string] => ({
  run: ({ cloud }, input) => {
    const g = one(cloud.groups, input.GroupId, 'sg'), added = rulesFrom(cloud, g, input, egress)
    for (const r of added) {
      if (g.rules.some((had) => sameRule(had, r))) fail('InvalidPermission.Duplicate', `the specified rule "peer: ${r.cidr ?? r.group}, ${r.protocol === '-1' ? 'ALL' : `${r.protocol.toUpperCase()}, from port: ${r.from}, to port: ${r.to}`}, ALLOW" already exists`)
    }
    for (const r of added) { r.id = newId(cloud, 'sgr'); g.rules.push(r) }
    return { Return: true, SecurityGroupRules: added.map((r) => ruleView(g, r)) }
  },
})
const revoke = (egress: boolean): Service[string] => ({
  run: ({ cloud }, input) => {
    const g = one(cloud.groups, input.GroupId, 'sg'), ids = (input.SecurityGroupRuleIds ?? []) as string[]
    const gone = ids.length
      ? ids.map((id) => g.rules.find((r) => r.id === id && r.egress === egress) ?? fail('InvalidSecurityGroupRuleId.NotFound', `The security group rule ID '${id}' does not exist`))
      : rulesFrom(cloud, g, input, egress).map((r) => g.rules.find((had) => sameRule(had, r)) ?? fail('InvalidPermission.NotFound', 'The specified rule does not exist in this security group.'))
    g.rules = g.rules.filter((r) => !gone.includes(r))
    return { Return: true, RevokedSecurityGroupRules: gone.map((r) => ruleView(g, r)) }
  },
})

function entryFrom(input: Input): AclEntry {
  const n = Number(input.RuleNumber), action = text(input.RuleAction), cidr = text(input.CidrBlock)
  const protocol = { tcp: '6', udp: '17', icmp: '1', all: '-1' }[text(input.Protocol).toLowerCase()] ?? text(input.Protocol)
  if (!(n >= 1 && n <= 32766)) fail('InvalidParameterValue', `Value (${n}) for parameter ruleNumber is invalid. The rule number must be between 1 and 32766.`)
  if (action !== 'allow' && action !== 'deny') fail('InvalidParameterValue', `Value (${action}) for parameter ruleAction is invalid. Unknown action.`)
  if (!network(cidr)) fail('InvalidParameterValue', `Value (${cidr}) for parameter cidrBlock is invalid. This is not a valid CIDR block.`)
  const range = input.PortRange as { From?: number; To?: number } | undefined
  const ports = protocol === '6' || protocol === '17'
  if (ports && (range?.From === undefined || range.To === undefined)) fail('InvalidParameterValue', 'Value () for parameter portRange is invalid. A port range is needed for TCP and UDP.')
  return { number: n, egress: !!input.Egress, protocol, allow: action === 'allow', cidr, ...(ports ? { from: range!.From, to: range!.To } : {}) }
}
/** The association a table or an ACL has with a subnet, wherever it is. */
const association = <T extends { associations: { id: string }[] }>(list: T[], id: unknown): [T, T['associations'][number]] => {
  for (const item of list) { const a = item.associations.find((x) => x.id === id); if (a) return [item, a] }
  return fail('InvalidAssociationID.NotFound', `The association ID '${text(id)}' does not exist`)
}
const target = (cloud: Cloud, table: RouteTable, input: Input) => {
  if (input.NatGatewayId !== undefined) {
    const nat = one(cloud.natGateways, input.NatGatewayId, 'nat')
    if (subnetOf(cloud, nat).vpc !== table.vpc) fail('InvalidParameterValue', `route table ${table.id} and nat gateway ${nat.id} belong to different networks`)
    return nat.id
  }
  const id = text(input.GatewayId)
  if (!id) fail('MissingParameter', 'The request must contain exactly one of gatewayId, natGatewayId, networkInterfaceId, vpcPeeringConnectionId, egressOnlyInternetGatewayId, transitGatewayId, vpcEndpointId')
  if (id.startsWith('nat-')) fail('InvalidGatewayID.NotFound', `The gateway ID '${id}' does not exist`)
  const gateway = one(cloud.internetGateways, id, 'igw')
  if (gateway.vpc !== table.vpc) fail('InvalidParameterValue', `route table ${table.id} and network gateway ${id} belong to different networks`)
  return id
}
const destination = (input: Input) => {
  const to = text(input.DestinationCidrBlock)
  return network(to) ? to : fail(to ? 'InvalidParameterValue' : 'MissingParameter', to ? `Value (${to}) for parameter destinationCidrBlock is invalid. This is not a valid CIDR block.` : 'The request must contain the parameter destinationCidrBlock')
}
const stateChange = (states: Record<string, 'running' | 'stopped' | 'terminated'>, key: string, on: keyof typeof stateCode, to: Instance['state'], more?: (cloud: Cloud, i: Instance) => void): Service[string] => ({
  run: ({ cloud }, input) => {
    const servers = ((input.InstanceIds ?? []) as string[]).map((id) => one(cloud.instances, id, 'i'))
    for (const i of servers) if (!(i.state in states)) fail('IncorrectInstanceState', `The instance '${i.id}' is not in a state from which it can be ${to === 'running' ? 'started' : 'stopped'}.`)
    return { [key]: servers.map((i) => {
      const was = i.state
      if (was !== to) { i.state = to; more?.(cloud, i) }
      return { CurrentState: state(was === to ? was : on), InstanceId: i.id, PreviousState: state(was) }
    }) }
  },
})
/** A public address that was only lent goes back when the server stops. */
const giveBack = (cloud: Cloud, i: Instance) => { if (!cloud.addresses.some((a) => a.instance === i.id)) delete i.publicIp }
const depends = (kind: string, id: string) => fail('DependencyViolation', `The ${kind} '${id}' has dependencies and cannot be deleted.`)
const profileFrom = (cloud: Cloud, value: unknown) => {
  const { Name, Arn } = (value ?? {}) as { Name?: string; Arn?: string }
  const found = cloud.profiles.find((p) => p.name === Name || profileArn(p) === Arn)
  if (!found) return fail('InvalidParameterValue', `Value (${Name ?? Arn ?? ''}) for parameter iamInstanceProfile.${Arn ? 'arn' : 'name'} is invalid. Invalid IAM Instance Profile ${Arn ? 'ARN' : 'name'}`)
  return found.name
}
const profileView = (cloud: Cloud, i: Instance, State = 'associated') => ({ AssociationId: i.profile!.association, InstanceId: i.id, IamInstanceProfile: { Arn: profileArn(i.profile!), Id: cloud.profiles.find((p) => p.name === i.profile!.name)?.id ?? '' }, State })
const withProfile = (cloud: Cloud, association: unknown) => cloud.instances.find((i) => i.profile?.association === association && i.state !== 'terminated')
  ?? fail('InvalidAssociationID.NotFound', `An invalid association-id of '${text(association)}' was given`)

/** Everything that can carry tags, with its kind. */
const tagged = (cloud: Cloud): { id: string; kind: string; tags: Tags }[] => [
  ...cloud.vpcs.map((x) => ({ id: x.id, kind: 'vpc', tags: x.tags })), ...cloud.subnets.map((x) => ({ id: x.id, kind: 'subnet', tags: x.tags })),
  ...cloud.internetGateways.map((x) => ({ id: x.id, kind: 'internet-gateway', tags: x.tags })), ...cloud.natGateways.map((x) => ({ id: x.id, kind: 'natgateway', tags: x.tags })),
  ...cloud.addresses.map((x) => ({ id: x.allocation, kind: 'elastic-ip', tags: x.tags })), ...cloud.routeTables.map((x) => ({ id: x.id, kind: 'route-table', tags: x.tags })),
  ...cloud.groups.map((x) => ({ id: x.id, kind: 'security-group', tags: x.tags })), ...cloud.acls.map((x) => ({ id: x.id, kind: 'network-acl', tags: x.tags })),
  ...cloud.instances.map((x) => ({ id: x.id, kind: 'instance', tags: x.tags })),
]
const thing = (cloud: Cloud, id: string) => tagged(cloud).find((t) => t.id === id) ?? fail('InvalidID', `The ID '${id}' is not valid`)

const TYPES = ['t3.nano', 't3.micro', 't3.small', 't3.medium', 't3.large', 't2.micro', 't2.small', 'm5.large', 'm6i.large', 'c5.large', 'c6i.large']
export const KEYS = ['office']

export const ec2: Service = {
  DescribeAvailabilityZones: { run: (_, input) => ({
    AvailabilityZones: pick(ZONES, { filters: input.Filters }, undefined, (z) => z, undefined, { 'zone-name': (z) => [z], state: () => ['available'], 'region-name': () => [REGION] })
      .filter((z) => !(input.ZoneNames as string[] | undefined)?.length || (input.ZoneNames as string[]).includes(z))
      .map((z) => ({ OptInStatus: 'opt-in-not-required', Messages: [], RegionName: REGION, ZoneName: z, ZoneId: `euw2-az${ZONES.indexOf(z) + 1}`, GroupName: REGION, NetworkBorderGroup: REGION, ZoneType: 'availability-zone', State: 'available' })),
  }) },

  CreateVpc: { run: ({ cloud }, input) => {
    const cidr = text(input.CidrBlock), net = network(cidr)
    if (!cidr) fail('MissingParameter', 'Either \'cidrBlock\' or \'ipv4IpamPoolId\' should be provided.')
    if (!net) fail('InvalidParameterValue', `Value (${cidr}) for parameter cidrBlock is invalid. This is not a valid CIDR block.`)
    if (net!.bits < 16 || net!.bits > 28) fail('InvalidVpc.Range', `The CIDR '${cidr}' is invalid.`)
    const tags = tagsFrom(input, 'vpc'), clean = `${addressOf(net!.first)}/${net!.bits}`
    const v: Vpc = { id: newId(cloud, 'vpc'), cidr: clean, dnsSupport: true, dnsHostnames: false, tags }
    cloud.vpcs.push(v)
    // A network comes with a main route table, a security group and a network ACL of its own.
    cloud.routeTables.push({ id: newId(cloud, 'rtb'), vpc: v.id, routes: [], associations: [{ id: newId(cloud, 'rtbassoc'), main: true }], tags: {} })
    const g: SecurityGroup = { id: newId(cloud, 'sg'), vpc: v.id, name: 'default', description: 'default VPC security group', rules: [], tags: {} }
    g.rules.push({ id: newId(cloud, 'sgr'), egress: false, protocol: '-1', from: -1, to: -1, group: g.id }, { id: newId(cloud, 'sgr'), egress: true, protocol: '-1', from: -1, to: -1, cidr: everyone })
    cloud.groups.push(g)
    cloud.acls.push({ id: newId(cloud, 'acl'), vpc: v.id, isDefault: true, associations: [], tags: {}, entries: [true, false].map((egress) => ({ number: 100, egress, protocol: '-1', allow: true, cidr: everyone })) })
    return { Vpc: { ...vpcView(v), State: 'pending' } }
  } },
  DescribeVpcs: { run: ({ cloud }, input) => ({
    Vpcs: pick(cloud.vpcs, { ids: input.VpcIds, filters: input.Filters }, 'vpc', (v) => v.id, (v) => v.tags, { 'vpc-id': (v) => [v.id], cidr: (v) => [v.cidr], 'cidr-block-association.cidr-block': (v) => [v.cidr], state: () => ['available'], 'is-default': () => ['false'], isDefault: () => ['false'], 'owner-id': () => [ACCOUNT] }).map(vpcView),
  }) },
  DeleteVpc: { run: ({ cloud }, input) => {
    const v = one(cloud.vpcs, input.VpcId, 'vpc')
    if (cloud.subnets.some((s) => s.vpc === v.id) || cloud.internetGateways.some((g) => g.vpc === v.id) || cloud.routeTables.some((t) => t.vpc === v.id && !t.associations.some((a) => a.main))
      || cloud.groups.some((g) => g.vpc === v.id && g.name !== 'default') || cloud.acls.some((a) => a.vpc === v.id && !a.isDefault)) depends('vpc', v.id)
    cloud.vpcs = cloud.vpcs.filter((x) => x !== v)
    cloud.routeTables = cloud.routeTables.filter((t) => t.vpc !== v.id)
    cloud.groups = cloud.groups.filter((g) => g.vpc !== v.id)
    cloud.acls = cloud.acls.filter((a) => a.vpc !== v.id)
    return undefined
  } },
  ModifyVpcAttribute: { run: ({ cloud }, input) => {
    const v = one(cloud.vpcs, input.VpcId, 'vpc')
    const names = input.EnableDnsHostnames as { Value?: boolean } | undefined, support = input.EnableDnsSupport as { Value?: boolean } | undefined
    if (names && support) fail('InvalidParameterCombination', 'Fields for multiple attribute types specified: enableDnsHostnames, enableDnsSupport')
    if (names) v.dnsHostnames = !!names.Value
    if (support) v.dnsSupport = !!support.Value
    return undefined
  } },

  CreateSubnet: { run: ({ cloud }, input) => {
    const v = one(cloud.vpcs, input.VpcId, 'vpc'), cidr = text(input.CidrBlock), net = network(cidr), zone = text(input.AvailabilityZone) || ZONES[0]
    if (!net) return fail('InvalidParameterValue', `Value (${cidr}) for parameter cidrBlock is invalid. This is not a valid CIDR block.`)
    if (net.bits < 16 || net.bits > 28 || !inside(v.cidr, cidr)) fail('InvalidSubnet.Range', `The CIDR '${cidr}' is invalid.`)
    if (cloud.subnets.some((s) => s.vpc === v.id && overlap(s.cidr, cidr))) fail('InvalidSubnet.Conflict', `The CIDR '${cidr}' conflicts with another subnet`)
    if (!ZONES.includes(zone)) fail('InvalidParameterValue', `Value (${zone}) for parameter availabilityZone is invalid. Subnets can currently only be created in the following availability zones: ${ZONES.join(', ')}.`)
    const s: Subnet = { id: '', vpc: v.id, cidr: `${addressOf(net.first)}/${net.bits}`, zone, mapPublic: false, tags: tagsFrom(input, 'subnet') }
    s.id = newId(cloud, 'subnet')
    cloud.subnets.push(s)
    cloud.acls.find((a) => a.vpc === v.id && a.isDefault)!.associations.push({ id: newId(cloud, 'aclassoc'), subnet: s.id })
    return { Subnet: subnetView(cloud, s) }
  } },
  DescribeSubnets: { run: ({ cloud }, input) => ({
    Subnets: pick(cloud.subnets, { ids: input.SubnetIds, filters: input.Filters }, 'subnet', (s) => s.id, (s) => s.tags, {
      'subnet-id': (s) => [s.id], 'vpc-id': (s) => [s.vpc], 'cidr-block': (s) => [s.cidr], cidr: (s) => [s.cidr], 'availability-zone': (s) => [s.zone], state: () => ['available'], 'map-public-ip-on-launch': (s) => [String(s.mapPublic)],
    }).map((s) => subnetView(cloud, s)),
  }) },
  ModifySubnetAttribute: { run: ({ cloud }, input) => {
    const s = one(cloud.subnets, input.SubnetId, 'subnet'), map = input.MapPublicIpOnLaunch as { Value?: boolean } | undefined
    if (map) s.mapPublic = !!map.Value
    return undefined
  } },
  DeleteSubnet: { run: ({ cloud }, input) => {
    const s = one(cloud.subnets, input.SubnetId, 'subnet')
    if (cloud.instances.some((i) => i.subnet === s.id && i.state !== 'terminated') || cloud.natGateways.some((n) => n.subnet === s.id)) depends('subnet', s.id)
    cloud.subnets = cloud.subnets.filter((x) => x !== s)
    cloud.instances = cloud.instances.filter((i) => i.subnet !== s.id)
    for (const t of cloud.routeTables) t.associations = t.associations.filter((a) => a.subnet !== s.id)
    for (const a of cloud.acls) a.associations = a.associations.filter((x) => x.subnet !== s.id)
    return undefined
  } },

  CreateInternetGateway: { run: ({ cloud }, input) => {
    const g = { id: '', tags: tagsFrom(input, 'internet-gateway') }
    g.id = newId(cloud, 'igw')
    cloud.internetGateways.push(g)
    return { InternetGateway: { Attachments: [], InternetGatewayId: g.id, OwnerId: ACCOUNT, Tags: tagList(g.tags) } }
  } },
  DescribeInternetGateways: { run: ({ cloud }, input) => ({
    InternetGateways: pick(cloud.internetGateways, { ids: input.InternetGatewayIds, filters: input.Filters }, 'igw', (g) => g.id, (g) => g.tags, { 'internet-gateway-id': (g) => [g.id], 'attachment.vpc-id': (g) => [g.vpc], 'attachment.state': (g) => [g.vpc && 'available'] })
      .map((g) => ({ Attachments: g.vpc ? [{ State: 'available', VpcId: g.vpc }] : [], InternetGatewayId: g.id, OwnerId: ACCOUNT, Tags: tagList(g.tags) })),
  }) },
  AttachInternetGateway: { run: ({ cloud }, input) => {
    const g = one(cloud.internetGateways, input.InternetGatewayId, 'igw'), v = one(cloud.vpcs, input.VpcId, 'vpc')
    if (g.vpc) fail('Resource.AlreadyAssociated', `resource ${g.id} is already attached to network ${g.vpc}`)
    if (cloud.internetGateways.some((x) => x.vpc === v.id)) fail('InvalidParameterValue', `Network ${v.id} already has an internet gateway attached`)
    g.vpc = v.id
    return undefined
  } },
  DetachInternetGateway: { run: ({ cloud }, input) => {
    const g = one(cloud.internetGateways, input.InternetGatewayId, 'igw')
    if (!g.vpc || g.vpc !== input.VpcId) fail('Gateway.NotAttached', `resource ${g.id} is not attached to network ${text(input.VpcId)}`)
    const inNetwork = (s: { subnet: string }) => subnetOf(cloud, s).vpc === g.vpc
    if (cloud.instances.some((i) => i.publicIp && inNetwork(i)) || cloud.natGateways.some((n) => n.publicIp && inNetwork(n))) fail('DependencyViolation', `Network ${g.vpc} has some mapped public address(es). Please unmap those public address(es) before detaching the gateway.`)
    delete g.vpc
    return undefined
  } },
  DeleteInternetGateway: { run: ({ cloud }, input) => {
    const g = one(cloud.internetGateways, input.InternetGatewayId, 'igw')
    if (g.vpc) depends('internetGateway', g.id)
    cloud.internetGateways = cloud.internetGateways.filter((x) => x !== g)
    return undefined
  } },

  AllocateAddress: { run: ({ cloud }, input) => {
    const tags = tagsFrom(input, 'elastic-ip'), a = { allocation: newId(cloud, 'eipalloc'), ip: publicAddress(cloud), tags }
    cloud.addresses.push(a)
    return { AllocationId: a.allocation, PublicIpv4Pool: 'amazon', NetworkBorderGroup: REGION, Domain: 'vpc', PublicIp: a.ip }
  } },
  DescribeAddresses: { run: ({ cloud }, input) => ({
    Addresses: pick(cloud.addresses, { ids: input.AllocationIds, filters: input.Filters }, 'eipalloc', (a) => a.allocation, (a) => a.tags, { 'allocation-id': (a) => [a.allocation], 'public-ip': (a) => [a.ip], 'instance-id': (a) => [a.instance], 'association-id': (a) => [a.association], domain: () => ['vpc'] })
      .filter((a) => !(input.PublicIps as string[] | undefined)?.length || (input.PublicIps as string[]).includes(a.ip))
      .map((a) => {
        const card = cloud.instances.find((i) => i.id === a.instance), nat = cloud.natGateways.find((n) => n.id === a.nat)
        return { AllocationId: a.allocation, ...(a.association ? { AssociationId: a.association } : {}), Domain: 'vpc', ...(card ? { NetworkInterfaceId: card.card, NetworkInterfaceOwnerId: ACCOUNT, PrivateIpAddress: card.privateIp } : nat ? { NetworkInterfaceOwnerId: ACCOUNT, PrivateIpAddress: nat.privateIp } : {}), ...(Object.keys(a.tags).length ? { Tags: tagList(a.tags) } : {}), PublicIpv4Pool: 'amazon', NetworkBorderGroup: REGION, ...(a.instance ? { InstanceId: a.instance } : {}), PublicIp: a.ip }
      }),
  }) },
  AssociateAddress: { run: ({ cloud }, input) => {
    const a = one(cloud.addresses, input.AllocationId, 'eipalloc', (x) => x.allocation), i = server(cloud, input.InstanceId)
    if (a.association && a.instance !== i.id && !input.AllowReassociation) fail('Resource.AlreadyAssociated', `resource ${a.allocation} is already associated with associate-id ${a.association}`)
    if (!cloud.internetGateways.some((g) => g.vpc === subnetOf(cloud, i).vpc)) fail('Gateway.NotAttached', `Network ${subnetOf(cloud, i).vpc} is not attached to any internet gateway`)
    const before = cloud.instances.find((x) => x.id === a.instance)
    if (before) delete before.publicIp
    for (const other of cloud.addresses) if (other.instance === i.id) { delete other.instance; delete other.association }
    a.instance = i.id
    a.association = newId(cloud, 'eipassoc')
    i.publicIp = a.ip
    return { AssociationId: a.association }
  } },
  DisassociateAddress: { run: ({ cloud }, input) => {
    const a = cloud.addresses.find((x) => x.association === input.AssociationId) ?? fail('InvalidAssociationID.NotFound', `The association ID '${text(input.AssociationId)}' does not exist`)
    if (a.nat) fail('AuthFailure', 'You do not have permission to access the specified resource.')
    delete cloud.instances.find((i) => i.id === a.instance)?.publicIp
    delete a.instance
    delete a.association
    return undefined
  } },
  ReleaseAddress: { run: ({ cloud }, input) => {
    const a = one(cloud.addresses, input.AllocationId, 'eipalloc', (x) => x.allocation)
    if (a.association) fail('InvalidIPAddress.InUse', `Address ${a.ip} is in use.`)
    cloud.addresses = cloud.addresses.filter((x) => x !== a)
    return undefined
  } },

  CreateNatGateway: { run: ({ cloud }, input) => {
    const s = one(cloud.subnets, input.SubnetId, 'subnet'), open = text(input.ConnectivityType || 'public') === 'public', tags = tagsFrom(input, 'natgateway')
    if (open && !input.AllocationId) fail('MissingParameter', 'The request must contain the parameter AllocationId')
    if (!open && input.AllocationId) fail('InvalidParameterCombination', 'A private NAT gateway cannot have an Elastic IP address.')
    const a = open ? one(cloud.addresses, input.AllocationId, 'eipalloc', (x) => x.allocation) : undefined
    if (a?.association) fail('Resource.AlreadyAssociated', `Elastic IP address [${a.allocation}] is already associated`)
    if (open && !cloud.internetGateways.some((g) => g.vpc === s.vpc)) fail('Gateway.NotAttached', `Network ${s.vpc} has no Internet gateway attached`)
    const n = { id: newId(cloud, 'nat'), subnet: s.id, public: open, privateIp: freeAddress(cloud, s)!, ...(a ? { allocation: a.allocation, publicIp: a.ip } : {}), tags }
    cloud.natGateways.push(n)
    if (a) { a.nat = n.id; a.association = newId(cloud, 'eipassoc') }
    return { NatGateway: { CreateTime: now(cloud), NatGatewayAddresses: [a ? { AllocationId: a.allocation } : {}], NatGatewayId: n.id, State: 'pending', SubnetId: s.id, VpcId: s.vpc, ConnectivityType: open ? 'public' : 'private', ...(Object.keys(tags).length ? { Tags: tagList(tags) } : {}) } }
  } },
  DescribeNatGateways: { run: ({ cloud }, input) => ({
    NatGateways: pick(cloud.natGateways, { ids: input.NatGatewayIds, filters: input.Filter }, 'nat', (n) => n.id, (n) => n.tags, { 'nat-gateway-id': (n) => [n.id], 'subnet-id': (n) => [n.subnet], 'vpc-id': (n) => [subnetOf(cloud, n).vpc], state: () => ['available'] })
      .map((n) => ({ NatGatewayAddresses: [{ ...(n.allocation ? { AllocationId: n.allocation, PublicIp: n.publicIp } : {}), PrivateIp: n.privateIp, IsPrimary: true, Status: 'succeeded' }], NatGatewayId: n.id, State: 'available', SubnetId: n.subnet, VpcId: subnetOf(cloud, n).vpc, ...(Object.keys(n.tags).length ? { Tags: tagList(n.tags) } : {}), ConnectivityType: n.public ? 'public' : 'private' })),
  }) },
  DeleteNatGateway: { run: ({ cloud }, input) => {
    const n = one(cloud.natGateways, input.NatGatewayId, 'nat')
    cloud.natGateways = cloud.natGateways.filter((x) => x !== n)
    // The address stays yours, and is paid for, until it is released.
    for (const a of cloud.addresses) if (a.nat === n.id) { delete a.nat; delete a.association }
    return { NatGatewayId: n.id }
  } },

  CreateRouteTable: { run: ({ cloud }, input) => {
    const v = one(cloud.vpcs, input.VpcId, 'vpc'), t: RouteTable = { id: '', vpc: v.id, routes: [], associations: [], tags: tagsFrom(input, 'route-table') }
    t.id = newId(cloud, 'rtb')
    cloud.routeTables.push(t)
    return { RouteTable: tableView(cloud, t) }
  } },
  DescribeRouteTables: { run: ({ cloud }, input) => ({
    RouteTables: pick(cloud.routeTables, { ids: input.RouteTableIds, filters: input.Filters }, 'rtb', (t) => t.id, (t) => t.tags, {
      'route-table-id': (t) => [t.id], 'vpc-id': (t) => [t.vpc], 'association.main': (t) => [String(t.associations.some((a) => a.main))], 'association.subnet-id': (t) => t.associations.map((a) => a.subnet),
      'association.route-table-association-id': (t) => t.associations.map((a) => a.id), 'association.route-table-id': (t) => (t.associations.length ? [t.id] : []), 'route.gateway-id': (t) => ['local', ...t.routes.map((r) => r.target)], 'route.nat-gateway-id': (t) => t.routes.map((r) => r.target), 'route.destination-cidr-block': (t) => t.routes.map((r) => r.to),
      'route.state': (t) => ['active', ...t.routes.map((r) => (gatewayFor(cloud, r.target) ? 'active' : 'blackhole'))],
    }).map((t) => tableView(cloud, t)),
  }) },
  DeleteRouteTable: { run: ({ cloud }, input) => {
    const t = one(cloud.routeTables, input.RouteTableId, 'rtb')
    if (t.associations.length) depends('routeTable', t.id)
    cloud.routeTables = cloud.routeTables.filter((x) => x !== t)
    return undefined
  } },
  CreateRoute: { run: ({ cloud }, input) => {
    const t = one(cloud.routeTables, input.RouteTableId, 'rtb'), to = destination(input), via = target(cloud, t, input), vpc = cloud.vpcs.find((v) => v.id === t.vpc)!
    if (to === vpc.cidr || t.routes.some((r) => r.to === to)) fail('RouteAlreadyExists', `The route identified by ${to} already exists.`)
    if (inside(vpc.cidr, to)) throw new NotSimulated('A route for a part of the network’s own range')
    t.routes.push({ to, target: via })
    return { Return: true }
  } },
  ReplaceRoute: { run: ({ cloud }, input) => {
    const t = one(cloud.routeTables, input.RouteTableId, 'rtb'), to = destination(input), via = target(cloud, t, input)
    const r = t.routes.find((x) => x.to === to) ?? fail('InvalidParameterValue', `There is no route defined for '${to}' in the route table. Use CreateRoute instead.`)
    r.target = via
    return undefined
  } },
  DeleteRoute: { run: ({ cloud }, input) => {
    const t = one(cloud.routeTables, input.RouteTableId, 'rtb'), to = destination(input)
    if (to === cloud.vpcs.find((v) => v.id === t.vpc)!.cidr) fail('InvalidParameterValue', `cannot remove local route ${to} in route table ${t.id}`)
    if (!t.routes.some((r) => r.to === to)) fail('InvalidRoute.NotFound', `no route with destination-cidr-block ${to} in route table ${t.id}`)
    t.routes = t.routes.filter((r) => r.to !== to)
    return undefined
  } },
  AssociateRouteTable: { run: ({ cloud }, input) => {
    const t = one(cloud.routeTables, input.RouteTableId, 'rtb'), s = one(cloud.subnets, input.SubnetId, 'subnet')
    if (t.vpc !== s.vpc) fail('InvalidParameterValue', `Route table ${t.id} and subnet ${s.id} belong to different networks`)
    const had = cloud.routeTables.flatMap((x) => x.associations).find((a) => a.subnet === s.id)
    if (had) fail('Resource.AlreadyAssociated', `the specified association for route table ${t.id} conflicts with an existing association`)
    const id = newId(cloud, 'rtbassoc')
    t.associations.push({ id, subnet: s.id, main: false })
    return { AssociationId: id, AssociationState: { State: 'associated' } }
  } },
  DisassociateRouteTable: { run: ({ cloud }, input) => {
    const [t, a] = association(cloud.routeTables, input.AssociationId)
    if ((a as RouteTable['associations'][number]).main) fail('InvalidParameterValue', `cannot disassociate the main route table association ${a.id}`)
    t.associations = t.associations.filter((x) => x !== a)
    return undefined
  } },
  ReplaceRouteTableAssociation: { run: ({ cloud }, input) => {
    const [from, a] = association(cloud.routeTables, input.AssociationId), to = one(cloud.routeTables, input.RouteTableId, 'rtb')
    if (from.vpc !== to.vpc) fail('InvalidParameterValue', `Route table ${to.id} and the association belong to different networks`)
    from.associations = from.associations.filter((x) => x !== a)
    const next = { ...(a as RouteTable['associations'][number]), id: newId(cloud, 'rtbassoc') }
    to.associations.push(next)
    return { NewAssociationId: next.id, AssociationState: { State: 'associated' } }
  } },

  CreateSecurityGroup: { run: ({ cloud }, input) => {
    if (!input.VpcId) fail('VPCIdNotSpecified', 'No default VPC for this user')
    const v = one(cloud.vpcs, input.VpcId, 'vpc'), name = text(input.GroupName)
    if (name.toLowerCase().startsWith('sg-')) fail('InvalidParameterValue', 'Invalid value for parameter GroupName. Group names may not be in the format sg-*.')
    if (name === 'default') fail('InvalidParameterValue', 'Cannot use reserved security group name: default')
    if (cloud.groups.some((g) => g.vpc === v.id && g.name === name)) fail('InvalidGroup.Duplicate', `The security group '${name}' already exists for VPC '${v.id}'`)
    const g: SecurityGroup = { id: '', vpc: v.id, name, description: text(input.Description), rules: [], tags: tagsFrom(input, 'security-group') }
    g.id = newId(cloud, 'sg')
    // A new group lets everything out and nothing in.
    g.rules.push({ id: newId(cloud, 'sgr'), egress: true, protocol: '-1', from: -1, to: -1, cidr: everyone })
    cloud.groups.push(g)
    return { GroupId: g.id, ...(Object.keys(g.tags).length ? { Tags: tagList(g.tags) } : {}), SecurityGroupArn: `arn:aws:ec2:${REGION}:${ACCOUNT}:security-group/${g.id}` }
  } },
  DescribeSecurityGroups: { run: ({ cloud }, input) => ({
    SecurityGroups: pick(cloud.groups, { ids: input.GroupIds, filters: input.Filters }, 'sg', (g) => g.id, (g) => g.tags, {
      'group-id': (g) => [g.id], 'group-name': (g) => [g.name], 'vpc-id': (g) => [g.vpc], description: (g) => [g.description],
      'ip-permission.cidr': (g) => g.rules.filter((r) => !r.egress).map((r) => r.cidr), 'ip-permission.from-port': (g) => g.rules.filter((r) => !r.egress).map((r) => String(r.from)), 'ip-permission.to-port': (g) => g.rules.filter((r) => !r.egress).map((r) => String(r.to)), 'ip-permission.group-id': (g) => g.rules.filter((r) => !r.egress).map((r) => r.group),
    }).map(groupView),
  }) },
  DescribeSecurityGroupRules: { run: ({ cloud }, input) => ({
    SecurityGroupRules: pick(cloud.groups.flatMap((g) => g.rules.map((r) => ({ g, r, id: r.id }))), { filters: input.Filters }, undefined, (x) => x.id, undefined, { 'group-id': (x) => [x.g.id], 'security-group-rule-id': (x) => [x.id] })
      .filter((x) => !(input.SecurityGroupRuleIds as string[] | undefined)?.length || (input.SecurityGroupRuleIds as string[]).includes(x.id)).map((x) => ({ ...ruleView(x.g, x.r), Tags: [] })),
  }) },
  DeleteSecurityGroup: { run: ({ cloud }, input) => {
    const g = one(cloud.groups, input.GroupId, 'sg')
    if (g.name === 'default') fail('CannotDelete', `the specified group: "${g.id}" name: "default" cannot be deleted by a user`)
    if (cloud.instances.some((i) => i.state !== 'terminated' && i.groups.includes(g.id)) || cloud.groups.some((x) => x !== g && x.rules.some((r) => r.group === g.id))) fail('DependencyViolation', `resource ${g.id} has a dependent object`)
    cloud.groups = cloud.groups.filter((x) => x !== g)
    return { Return: true, GroupId: g.id }
  } },
  AuthorizeSecurityGroupIngress: authorize(false),
  AuthorizeSecurityGroupEgress: authorize(true),
  RevokeSecurityGroupIngress: revoke(false),
  RevokeSecurityGroupEgress: revoke(true),

  CreateNetworkAcl: { run: ({ cloud }, input) => {
    const v = one(cloud.vpcs, input.VpcId, 'vpc'), a: NetworkAcl = { id: '', vpc: v.id, isDefault: false, entries: [], associations: [], tags: tagsFrom(input, 'network-acl') }
    a.id = newId(cloud, 'acl')
    cloud.acls.push(a)
    return { NetworkAcl: aclView(a) }
  } },
  DescribeNetworkAcls: { run: ({ cloud }, input) => ({
    NetworkAcls: pick(cloud.acls, { ids: input.NetworkAclIds, filters: input.Filters }, 'acl', (a) => a.id, (a) => a.tags, { 'network-acl-id': (a) => [a.id], 'vpc-id': (a) => [a.vpc], default: (a) => [String(a.isDefault)], 'association.subnet-id': (a) => a.associations.map((x) => x.subnet), 'association.association-id': (a) => a.associations.map((x) => x.id), 'association.network-acl-id': (a) => [a.id] }).map(aclView),
  }) },
  DeleteNetworkAcl: { run: ({ cloud }, input) => {
    const a = one(cloud.acls, input.NetworkAclId, 'acl')
    if (a.isDefault) fail('InvalidParameterValue', `cannot delete default network ACL ${a.id}`)
    if (a.associations.length) depends('networkAcl', a.id)
    cloud.acls = cloud.acls.filter((x) => x !== a)
    return undefined
  } },
  CreateNetworkAclEntry: { run: ({ cloud }, input) => {
    const a = one(cloud.acls, input.NetworkAclId, 'acl'), entry = entryFrom(input)
    if (a.entries.some((e) => e.number === entry.number && e.egress === entry.egress)) fail('NetworkAclEntryAlreadyExists', `The network acl entry identified by ${entry.number} already exists.`)
    a.entries.push(entry)
    return undefined
  } },
  ReplaceNetworkAclEntry: { run: ({ cloud }, input) => {
    const a = one(cloud.acls, input.NetworkAclId, 'acl'), entry = entryFrom(input), at = a.entries.findIndex((e) => e.number === entry.number && e.egress === entry.egress)
    if (at < 0) fail('InvalidNetworkAclEntry.NotFound', `The network acl entry identified by ${entry.number} does not exist.`)
    a.entries[at] = entry
    return undefined
  } },
  DeleteNetworkAclEntry: { run: ({ cloud }, input) => {
    const a = one(cloud.acls, input.NetworkAclId, 'acl'), n = Number(input.RuleNumber)
    if (!a.entries.some((e) => e.number === n && e.egress === !!input.Egress)) fail('InvalidNetworkAclEntry.NotFound', `The network acl entry identified by ${n} does not exist.`)
    a.entries = a.entries.filter((e) => e.number !== n || e.egress !== !!input.Egress)
    return undefined
  } },
  ReplaceNetworkAclAssociation: { run: ({ cloud }, input) => {
    const [from, a] = association(cloud.acls, input.AssociationId), to = one(cloud.acls, input.NetworkAclId, 'acl')
    if (from.vpc !== to.vpc) fail('InvalidParameterValue', `Network ACL ${to.id} and the association belong to different networks`)
    from.associations = from.associations.filter((x) => x !== a)
    const next = { ...(a as NetworkAcl['associations'][number]), id: newId(cloud, 'aclassoc') }
    to.associations.push(next)
    return { NewAssociationId: next.id }
  } },

  DescribeImages: { run: (_, input) => ({
    Images: pick(IMAGES, { filters: input.Filters }, undefined, (i) => i.id, () => ({}), { 'image-id': (i) => [i.id], name: (i) => [i.name], description: (i) => [i.description], state: () => ['available'], architecture: () => ['x86_64'], 'owner-id': (i) => [i.site || i.listens.length > 1 ? ACCOUNT : '137112412989'] })
      .filter((i) => {
        const ids = (input.ImageIds ?? []) as string[], owners = (input.Owners ?? []) as string[], mine = i.listens.length > 1
        return (!ids.length || ids.includes(i.id)) && (!owners.length || owners.some((o) => (mine ? ['self', ACCOUNT] : ['amazon', '137112412989']).includes(o)))
      })
      .map((i) => ({ Architecture: 'x86_64', CreationDate: '2026-12-01T10:12:44.000Z', ImageId: i.id, ImageType: 'machine', Public: i.listens.length === 1, OwnerId: i.listens.length > 1 ? ACCOUNT : '137112412989', State: 'available', Description: i.description, Name: i.name, RootDeviceType: 'ebs', VirtualizationType: 'hvm' })),
  }) },
  DescribeKeyPairs: { run: (_, input) => ({
    KeyPairs: KEYS.filter((k) => !(input.KeyNames as string[] | undefined)?.length || (input.KeyNames as string[]).includes(k)).map((k) => ({ KeyPairId: 'key-0d3f8a6b91c2e4750', KeyType: 'ed25519', Tags: [], CreateTime: '2026-12-01T09:00:00+00:00', KeyName: k, KeyFingerprint: 'S0x1mPl3Fingerpr1ntForPractice0nly000000000=' })),
  }) },

  RunInstances: { run: ({ cloud }, input) => {
    const image = IMAGES.find((i) => i.id === input.ImageId) ?? fail(input.ImageId ? 'InvalidAMIID.NotFound' : 'MissingParameter', input.ImageId ? `The image id '[${text(input.ImageId)}]' does not exist` : 'The request must contain the parameter ImageId')
    const card = (input.NetworkInterfaces as { SubnetId?: string; Groups?: string[]; AssociatePublicIpAddress?: boolean; PrivateIpAddress?: string }[] | undefined)?.[0]
    if (card && (input.SubnetId || input.SecurityGroupIds)) fail('InvalidParameterCombination', 'Network interfaces and an instance-level subnet ID or security groups may not be specified on the same request')
    const subnetId = card?.SubnetId ?? input.SubnetId
    if (!subnetId) fail('MissingInput', 'No subnets found for the default VPC \'null\'. Please specify a subnet.')
    const s = one(cloud.subnets, subnetId, 'subnet'), type = text(input.InstanceType || 'm1.small')
    if (!TYPES.includes(type)) {
      if (/^[a-z0-9-]+\.[a-z0-9-]+$/.test(type)) throw new NotSimulated(`The server size ${type}. These are here: ${TYPES.join(', ')}. AWS has it or answers InvalidParameterValue`)
      fail('InvalidParameterValue', `Invalid value '${type}' for InstanceType.`)
    }
    const groups = (card?.Groups ?? input.SecurityGroupIds ?? []) as string[]
    for (const id of groups) if (one(cloud.groups, id, 'sg').vpc !== s.vpc) fail('InvalidParameter', `Security group ${id} and subnet ${s.id} belong to different networks.`)
    if (input.KeyName !== undefined && !KEYS.includes(text(input.KeyName))) fail('InvalidKeyPair.NotFound', `The key pair '${text(input.KeyName)}' does not exist`)
    const profile = input.IamInstanceProfile ? profileFrom(cloud, input.IamInstanceProfile) : undefined
    const count = Number(input.MaxCount ?? 1), asked = text(card?.PrivateIpAddress ?? input.PrivateIpAddress)
    if (count < 1 || count > 5) fail('InvalidParameterValue', `Value (${count}) for parameter maxCount is invalid. The practice account starts up to five servers at a time.`)
    if (asked) {
      const net = network(s.cidr)!, at = number(asked)
      if (at === undefined || at < net.first || at > net.last) fail('InvalidParameterValue', `Address ${asked} does not fall within the subnet's address range`)
      if (at! < net.first + 4 || at === net.last) fail('InvalidParameterValue', `Address ${asked} is in subnet's reserved address range`)
      if (cloud.instances.some((i) => i.privateIp === asked && i.subnet === s.id && i.state !== 'terminated')) fail('InvalidIPAddress.InUse', `Address ${asked} is in use.`)
    }
    const kinds = (input.TagSpecifications ?? []) as { ResourceType?: string }[], tags = tagsFrom({ TagSpecifications: kinds.filter((k) => !['volume', 'network-interface'].includes(text(k.ResourceType))) }, 'instance')
    const made = Array.from({ length: count }, () => {
      const i: Instance = {
        id: newId(cloud, 'i'), image: image.id, type, subnet: s.id, privateIp: asked || (freeAddress(cloud, s) ?? fail('InsufficientFreeAddressesInSubnet', `Not enough free addresses in subnet ${s.id} to satisfy the requested number of instances.`)),
        groups: groups.length ? groups : [cloud.groups.find((g) => g.vpc === s.vpc && g.name === 'default')!.id], state: 'running', card: newId(cloud, 'eni'), launched: now(cloud),
        ...(input.KeyName ? { key: text(input.KeyName) } : {}), ...(profile ? { profile: { association: newId(cloud, 'iip-assoc'), name: profile } } : {}), tags: { ...tags },
      }
      if (card?.AssociatePublicIpAddress ?? s.mapPublic) i.publicIp = publicAddress(cloud)
      cloud.instances.push(i)
      return i
    })
    // The public address and the final state only show when the servers are asked for again.
    return { ReservationId: newId(cloud, 'r'), OwnerId: ACCOUNT, Groups: [], Instances: made.map((i) => ({ ...instanceView(cloud, { ...i, publicIp: undefined }, 'pending') })) }
  } },
  DescribeInstances: { run: ({ cloud }, input) => ({
    Reservations: pick(cloud.instances, { ids: input.InstanceIds, filters: input.Filters }, 'i', (i) => i.id, (i) => i.tags, {
      'instance-id': (i) => [i.id], 'instance-state-name': (i) => [i.state], 'vpc-id': (i) => [subnetOf(cloud, i).vpc], 'subnet-id': (i) => [i.subnet], 'image-id': (i) => [i.image], 'instance-type': (i) => [i.type], 'private-ip-address': (i) => [i.privateIp], 'ip-address': (i) => [i.publicIp], 'key-name': (i) => [i.key],
      'instance.group-id': (i) => i.groups, 'network-interface.group-id': (i) => i.groups, 'instance.group-name': (i) => i.groups.map((id) => cloud.groups.find((g) => g.id === id)?.name), 'availability-zone': (i) => [subnetOf(cloud, i).zone], 'iam-instance-profile.arn': (i) => [i.profile && profileArn(i.profile)],
    }).map((i) => ({ ReservationId: i.id.replace('i-', 'r-'), OwnerId: ACCOUNT, Groups: [], Instances: [instanceView(cloud, i)] })),
  }) },
  StartInstances: stateChange({ running: 'running', stopped: 'running' }, 'StartingInstances', 'pending', 'running', (cloud, i) => { if (!i.publicIp && subnetOf(cloud, i).mapPublic) i.publicIp = publicAddress(cloud) }),
  StopInstances: stateChange({ running: 'stopped', stopped: 'stopped' }, 'StoppingInstances', 'stopping', 'stopped', giveBack),
  TerminateInstances: stateChange({ running: 'terminated', stopped: 'terminated', terminated: 'terminated' }, 'TerminatingInstances', 'shutting-down', 'terminated', (cloud, i) => {
    for (const a of cloud.addresses) if (a.instance === i.id) { delete a.instance; delete a.association }
    delete i.publicIp
    delete i.profile
  }),
  RebootInstances: { run: ({ cloud }, input) => { for (const id of (input.InstanceIds ?? []) as string[]) server(cloud, id); return undefined } },
  ModifyInstanceAttribute: { run: ({ cloud }, input) => {
    const i = server(cloud, input.InstanceId), groups = input.Groups as string[] | undefined
    if (!groups?.length) return fail('InvalidParameterCombination', 'No attributes specified.')
    for (const id of groups) if (one(cloud.groups, id, 'sg').vpc !== subnetOf(cloud, i).vpc) fail('InvalidGroup.NotFound', `The security group '${id}' does not exist in VPC '${subnetOf(cloud, i).vpc}'`)
    i.groups = [...new Set(groups)]
    return undefined
  } },

  DescribeIamInstanceProfileAssociations: { run: ({ cloud }, input) => ({
    IamInstanceProfileAssociations: pick(cloud.instances.filter((i) => i.profile && i.state !== 'terminated'), { filters: input.Filters }, undefined, (i) => i.id, undefined, { 'instance-id': (i) => [i.id], state: () => ['associated'] })
      .filter((i) => !(input.AssociationIds as string[] | undefined)?.length || (input.AssociationIds as string[]).includes(i.profile!.association)).map((i) => profileView(cloud, i)),
  }) },
  AssociateIamInstanceProfile: { run: ({ cloud }, input) => {
    const i = server(cloud, input.InstanceId), name = profileFrom(cloud, input.IamInstanceProfile)
    if (i.profile) fail('IncorrectState', `There is an existing association for instance ${i.id}`)
    i.profile = { association: newId(cloud, 'iip-assoc'), name }
    return { IamInstanceProfileAssociation: profileView(cloud, i, 'associating') }
  } },
  DisassociateIamInstanceProfile: { run: ({ cloud }, input) => {
    const i = withProfile(cloud, input.AssociationId), was = profileView(cloud, i, 'disassociating')
    delete i.profile
    return { IamInstanceProfileAssociation: was }
  } },
  ReplaceIamInstanceProfileAssociation: { run: ({ cloud }, input) => {
    const i = withProfile(cloud, input.AssociationId)
    i.profile = { name: profileFrom(cloud, input.IamInstanceProfile), association: newId(cloud, 'iip-assoc') }
    return { IamInstanceProfileAssociation: profileView(cloud, i, 'associating') }
  } },

  CreateTags: { run: ({ cloud }, input) => {
    const things = ((input.Resources ?? []) as string[]).map((id) => thing(cloud, id))
    for (const t of things) for (const tag of (input.Tags ?? []) as Tag[]) t.tags[tag.Key ?? ''] = tag.Value ?? ''
    return undefined
  } },
  DeleteTags: { run: ({ cloud }, input) => {
    const things = ((input.Resources ?? []) as string[]).map((id) => thing(cloud, id)), tags = input.Tags as Tag[] | undefined
    for (const t of things) for (const key of tags ? tags.filter((x) => x.Value === undefined || x.Value === t.tags[x.Key ?? '']).map((x) => x.Key ?? '') : Object.keys(t.tags)) delete t.tags[key]
    return undefined
  } },
  DescribeTags: { run: ({ cloud }, input) => ({
    Tags: pick(tagged(cloud).flatMap((t) => Object.entries(t.tags).map(([key, value]) => ({ ...t, key, value }))), { filters: input.Filters }, undefined, (t) => t.id, undefined, { key: (t) => [t.key], value: (t) => [t.value], 'resource-id': (t) => [t.id], 'resource-type': (t) => [t.kind] })
      .map((t) => ({ Key: t.key, ResourceId: t.id, ResourceType: t.kind, Value: t.value })),
  }) },
}
