/**
 * The practice AWS account, as plain data: one region, its networks, servers, access rights and storage. Everything else
 * is worked out from it: what can reach what (reach.ts), who may do what (access.ts). It is changed only through the AWS
 * operations (operations.ts), so that anything that speaks those, such as an infrastructure tool, can work on it too.
 *
 * Simplified on purpose: IPv4 only, one network card a server, no peering, endpoints, load balancers or organisations.
 */
import { address, network } from './addresses'
import type { Vault } from './vault'
import type { Watch } from './watch'

export const REGION = 'eu-west-2'
export const ZONES = ['eu-west-2a', 'eu-west-2b', 'eu-west-2c']
export const ACCOUNT = '111122223333'

export type Tags = Record<string, string>

export type Vpc = { id: string; cidr: string; dnsSupport: boolean; dnsHostnames: boolean; tags: Tags }
export type Subnet = { id: string; vpc: string; cidr: string; zone: string; mapPublic: boolean; tags: Tags }
export type InternetGateway = { id: string; vpc?: string; tags: Tags }
export type NatGateway = { id: string; subnet: string; public: boolean; allocation?: string; publicIp?: string; privateIp: string; tags: Tags }
/** An Elastic IP address: a public address that is yours until you give it back. */
export type Address = { allocation: string; ip: string; association?: string; instance?: string; nat?: string; tags: Tags }
/** `target` is the id of a gateway. The local route is not listed: every table has it and it cannot be taken away. */
export type Route = { to: string; target: string }
export type RouteTable = { id: string; vpc: string; routes: Route[]; associations: { id: string; subnet?: string; main: boolean }[]; tags: Tags }
/** Either a network or a security group, never both. Protocol -1 is all traffic. */
export type GroupRule = { id: string; egress: boolean; protocol: string; from: number; to: number; cidr?: string; group?: string; description?: string }
export type SecurityGroup = { id: string; vpc: string; name: string; description: string; rules: GroupRule[]; tags: Tags }
export type AclEntry = { number: number; egress: boolean; protocol: string; allow: boolean; cidr: string; from?: number; to?: number }
export type NetworkAcl = { id: string; vpc: string; isDefault: boolean; entries: AclEntry[]; associations: { id: string; subnet: string }[]; tags: Tags }
export type Instance = {
  id: string; image: string; type: string; subnet: string; privateIp: string; publicIp?: string; groups: string[]
  state: 'running' | 'stopped' | 'terminated'; card: string; key?: string; launched: string
  profile?: { association: string; name: string }; tags: Tags
}

/** A policy document is kept as the text it was given as. */
export type Role = { name: string; id: string; trust: string; description: string; inline: Record<string, string>; attached: string[]; created: string }
export type Policy = { arn: string; name: string; id: string; aws: boolean; description: string; versions: { id: string; document: string; created: string }[]; current: string; created: string }
export type Profile = { name: string; id: string; roles: string[]; created: string }

export type Stored = { size: number; type: string; body: string; changed: string }
export type PublicAccessBlock = { BlockPublicAcls: boolean; IgnorePublicAcls: boolean; BlockPublicPolicy: boolean; RestrictPublicBuckets: boolean }
export type Bucket = { name: string; created: string; objects: Record<string, Stored>; policy?: string; block?: PublicAccessBlock }
/** A CloudFront distribution with one S3 bucket behind it, reached through an origin access control. */
export type Distribution = { id: string; domain: string; alias: string; bucket: string; control: string; controlName: string; comment: string }

export type Cloud = {
  /** Counts what was made, so that ids and times are the same each time a job is replayed. */
  made: number
  vpcs: Vpc[]; subnets: Subnet[]; internetGateways: InternetGateway[]; natGateways: NatGateway[]; addresses: Address[]
  routeTables: RouteTable[]; groups: SecurityGroup[]; acls: NetworkAcl[]; instances: Instance[]
  roles: Role[]; policies: Policy[]; profiles: Profile[]
  buckets: Bucket[]; distributions: Distribution[]
  /** Users, the history of changes, trails and alerts (watch.ts). */
  watch?: Watch
  /** KMS keys, secrets and database passwords (vault.ts). */
  vault?: Vault
}

/** What a server started from an image runs, and what the programs on it need. */
export type Image = {
  id: string; name: string; description: string
  /** The ports something listens on. */
  listens: number[]
  /** The Name tag of the database its site reads, if it has a site. */
  site?: { title: string; database?: string; shows: string }
}

export const IMAGES: Image[] = [
  { id: 'ami-0c1f7a2be48d95013', name: 'al2023-ami-2023.9.20261201-x86_64', description: 'Amazon Linux 2023', listens: [22] },
  { id: 'ami-04be9d3a71c6f0e28', name: 'shop-web-2026.12', description: 'Fernside Cycles: the shop site on port 80', listens: [22, 80], site: { title: 'Fernside Cycles', database: 'shop-db', shows: '214 bikes in stock' } },
  { id: 'ami-0a92e5c7d1b83f64e', name: 'shop-db-2026.12', description: 'Fernside Cycles: PostgreSQL for the shop on port 5432', listens: [22, 5432] },
  { id: 'ami-0e37b1f8c2d4a6059', name: 'booking-web-2026.11', description: 'Tidemill Theatre: the booking site on port 80', listens: [22, 80], site: { title: 'Tidemill Theatre', database: 'booking-db', shows: '61 seats left tonight' } },
  { id: 'ami-07d6c4a9e15b2f830', name: 'booking-db-2026.11', description: 'Tidemill Theatre: PostgreSQL for bookings on port 5432', listens: [22, 5432] },
]
export const imageOf = (i: Instance) => IMAGES.find((image) => image.id === i.image)!

/** The nth id of a kind: a prefix and seventeen hexadecimal characters that look like AWS's. */
export function newId(cloud: Cloud, prefix: string) {
  let a = (++cloud.made * 0x9e3779b1) >>> 0, text = '0'
  while (text.length < 17) {
    a = Math.imul(a ^ (a >>> 15), 0x85ebca6b) >>> 0
    a = (a ^ (a >>> 13)) >>> 0
    text += a.toString(16).padStart(8, '0')
  }
  return `${prefix}-${text.slice(0, 17)}`
}
/** IAM's ids are capital letters and digits. */
export const newKeyId = (cloud: Cloud, prefix: string) => prefix + newId(cloud, 'x').slice(2).toUpperCase()

/** The time in the account. It moves on a little with everything that is made. */
export const now = (cloud: Cloud) => new Date(Date.UTC(2026, 11, 30, 9, 0, 0) + cloud.made * 7000).toISOString().replace('.000Z', '+00:00')

/** The next free private address of a subnet. AWS keeps the first four and the last for itself. */
export function freeAddress(cloud: Cloud, subnet: Subnet): string | undefined {
  const net = network(subnet.cidr)!
  const taken = new Set([...cloud.instances.filter((i) => i.state !== 'terminated').map((i) => i.privateIp), ...cloud.natGateways.map((n) => n.privateIp)])
  const room = net.last - net.first - 4
  for (let i = 0; i < room; i++) {
    const at = address(net.first + 4 + ((cloud.made * 37 + i) % room))
    if (!taken.has(at)) return at
  }
}
/** A public address nobody has. The range is one kept for examples. */
export const publicAddress = (cloud: Cloud) => {
  const taken = new Set([...cloud.addresses.map((a) => a.ip), ...cloud.instances.map((i) => i.publicIp), ...cloud.natGateways.map((n) => n.publicIp)])
  for (let i = 0; ; i++) {
    const at = `198.51.100.${20 + ((cloud.made * 13 + i) % 200)}`
    if (!taken.has(at)) return at
  }
}

/** A few of the policies that AWS itself keeps in every account. */
const fromAws = (name: string, id: string, description: string, ...actions: string[]): Policy => {
  const created = '2015-02-06T18:39:46+00:00', document = JSON.stringify({ Version: '2012-10-17', Statement: [{ Effect: 'Allow', Action: actions.length > 1 ? actions : actions[0], Resource: '*' }] })
  return { arn: `arn:aws:iam::aws:policy/${name}`, name, id, aws: true, description, versions: [{ id: 'v1', document, created }], current: 'v1', created }
}
const awsPolicies = () => [
  fromAws('AdministratorAccess', 'ANPAIWMBCKSKIEE64ZLYK', 'Provides full access to AWS services and resources.', '*'),
  fromAws('AmazonS3FullAccess', 'ANPAIFIR6V6BVTRAHWINE', 'Provides full access to all buckets via the AWS Management Console.', 's3:*', 's3-object-lambda:*'),
  fromAws('AmazonS3ReadOnlyAccess', 'ANPAIZTJ4DXE7G6AGAE6M', 'Provides read only access to all buckets via the AWS Management Console.', 's3:Get*', 's3:List*', 's3:Describe*', 's3-object-lambda:Get*', 's3-object-lambda:List*'),
]

export const empty = (): Cloud => ({
  made: 0, vpcs: [], subnets: [], internetGateways: [], natGateways: [], addresses: [], routeTables: [], groups: [], acls: [], instances: [],
  roles: [], policies: awsPolicies(), profiles: [], buckets: [], distributions: [],
})

export const subnetOf = (cloud: Cloud, i: { subnet: string }) => cloud.subnets.find((s) => s.id === i.subnet)!
/** The table a subnet uses: its own, or the main one of its network when it has none. */
export const tableOf = (cloud: Cloud, subnet: Subnet) =>
  cloud.routeTables.find((t) => t.associations.some((a) => a.subnet === subnet.id)) ??
  cloud.routeTables.find((t) => t.vpc === subnet.vpc && t.associations.some((a) => a.main))!
export const aclOf = (cloud: Cloud, subnet: Subnet) => cloud.acls.find((a) => a.associations.some((x) => x.subnet === subnet.id))!
/** The server with this Name tag. One that was terminated does not count. */
export const named = (cloud: Cloud, name: string) => cloud.instances.find((i) => i.state !== 'terminated' && i.tags.Name === name)
export const running = (cloud: Cloud, name: string) => cloud.instances.find((i) => i.state === 'running' && i.tags.Name === name)
/** The role a server's programs act as. */
export const roleOf = (cloud: Cloud, i: Instance) => {
  const profile = cloud.profiles.find((p) => p.name === i.profile?.name)
  return cloud.roles.find((r) => r.name === profile?.roles[0])
}
export const roleArn = (r: { name: string }) => `arn:aws:iam::${ACCOUNT}:role/${r.name}`
export const profileArn = (p: { name: string }) => `arn:aws:iam::${ACCOUNT}:instance-profile/${p.name}`
export const distributionArn = (id: string) => `arn:aws:cloudfront::${ACCOUNT}:distribution/${id}`
