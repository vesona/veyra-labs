/**
 * The jobs in the practice AWS account. Each is graded on what the account does when it is done: who reaches what, and
 * who may do what. Any way of getting there passes. A `safety` check is one that a shortcut fails.
 *
 * This file holds the answers.
 */
import { blockAll, decide } from './access'
import { network } from './addresses'
import { catalog, type Listed } from './catalog'
import { ACCOUNT, IMAGES, distributionArn, empty, named, roleOf, running, subnetOf, type Cloud, type Instance } from './model'
import { call, type Input } from './operations'
import { findKey, keyAllows, secretArn, vaultOf } from './vault'
import { mayDeliver, record, watchOf, type Who } from './watch'
import { TEAM_MAIL, fetched, visit } from './programs'
import { aclAllows, reach, visitor } from './reach'
import { OFFICE, execute, newSession, type Desk } from './shell'

export type Task = { name: string; ok: (d: Desk) => boolean; why: string; safety?: boolean }
/** One line of what the outside world sees: an address, and what it gives. */
export type Sight = { from: string; address: string; shows: string }
export type Job = Listed & {
  /** The request, as it reached you. Each line is a paragraph. */
  ticket: string[]
  hints: string[]
  /** A lesson that teaches what the job needs. */
  lesson: string
  /** `round` counts how often it was started. */
  start: (round: number) => Desk
  sights: (d: Desk) => Sight[]
  tasks: Task[]
}

const task = (name: string, ok: Task['ok'], why: string, safety?: boolean): Task => ({ name, ok, why, safety })
const listed = (id: string) => catalog.find((c) => c.id === id)!
const desk = (cloud: Cloud, files: Record<string, string> = {}, disks: Desk['disks'] = {}): Desk => ({ cloud, files, disks })
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`

/** Sets an account up through the same operations the learner has. The path picks one value from the answer. */
const setter = (cloud: Cloud) => (service: string, name: string, input: Input, path = '') =>
  path.split('.').reduce<unknown>((at, key) => (key ? (at as Record<string, unknown>)?.[key] : at), call(cloud, { kind: 'admin' }, service, name, input)) as string
const nameTag = (kind: string, name: string) => ({ TagSpecifications: [{ ResourceType: kind, Tags: [{ Key: 'Name', Value: name }] }] })
const image = (start: string) => IMAGES.find((i) => i.name.startsWith(start))!.id

/** People on the internet: one far away, one in the network beside the office, and one more. */
const STRANGERS = ['192.0.2.55', '203.0.113.41', '20.0.0.9']
const ELSEWHERE = '192.0.2.10'
const getsOut = (d: Desk, i?: Instance) => !!i && reach(d.cloud, i, ELSEWHERE, 443).open

/** Every port at which some rule begins or ends, and the usual ones: enough to find any port that is open. */
function ports(cloud: Cloud) {
  const edges = cloud.groups.flatMap((g) => g.rules.flatMap((r) => [r.from, r.to])).filter((p) => p > 0)
  return [...new Set([22, 80, 443, 3306, 3389, 5432, 8080, ...edges])]
}
/** The ports of a server that answer or could answer somebody at this address. */
const openTo = (cloud: Cloud, from: string | Instance, ip: string | undefined) =>
  (ip ? [...ports(cloud).filter((p) => reach(cloud, from, ip, p).open).map(String), ...ports(cloud).filter((p) => reach(cloud, from, ip, p, 'udp').open).map((p) => `udp ${p}`)] : [])
/** Whether nobody but the web server reaches the database server, even from inside the network. */
function onlyFrom(cloud: Cloud, web: Instance | undefined, db: Instance | undefined) {
  if (!web || !db) return false
  const vpc = subnetOf(cloud, db).vpc
  return cloud.subnets.filter((s) => s.vpc === vpc).every((s) => {
    const first = network(s.cidr)!.first, taken = cloud.instances.map((i) => i.privateIp)
    const ip = [200, 201, 202, 10, 11].map((n) => first + n).map((n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')).find((a) => !taken.includes(a))!
    return !openTo(cloud, visitor(cloud, s.id, ip), db.privateIp).length
  })
}
const officeSignsIn = (cloud: Cloud, web?: Instance, db?: Instance) =>
  !!web?.publicIp && !!db && web.key === 'office' && db.key === 'office' && reach(cloud, OFFICE, web.publicIp, 22).answers && reach(cloud, web, db.privateIp, 22).answers
const shut = (cloud: Cloud, db?: Instance) => !!db && !db.publicIp && [...STRANGERS, OFFICE].every((ip) => !openTo(cloud, ip, db.publicIp).length)

const shows = (found: ReturnType<typeof visit>) =>
  found === undefined ? 'There is no such server.' : found === 'late' ? 'No answer. The browser gives up after a while.' : found === 'refused' ? 'The connection is refused.' : /<p>(.*)<\/p>/.exec(found.body)?.[1] ?? found.body
const works = (d: Desk, name: string) => STRANGERS.every((ip) => { const found = visit(d, name, ip); return typeof found === 'object' && found.status === 200 })
const siteSight = (d: Desk, name: string): Sight => ({ from: 'A customer', address: `http://${named(d.cloud, name)?.publicIp ?? '…'}/`, shows: shows(visit(d, name, STRANGERS[0])) })

/* A network for the new shop. */

const build: Job = {
  ...listed('network'),
  lesson: 'cloud-networks',
  ticket: [
    'Fernside Cycles moves its web shop to AWS. The account is empty. The images shop-web and shop-db are ready in it, and so is the key pair office, whose key is on your laptop.',
    'Build a network of 10.20.0.0/16 and start one server from each image. Give them the Name tags shop-web and shop-db.',
    'Anyone on the internet can open the shop on port 80, and it shows how many bikes are in stock. The numbers come from shop-db, on port 5432.',
    'We sign in with SSH from the office only (203.0.113.40), and to shop-db by way of shop-web.',
    'Nothing else gets in. shop-db cannot be reached from the internet, and no other server we may add to the network later can reach it. It must still be able to fetch its updates.',
  ],
  hints: [
    'aws ec2 describe-images --owners self lists the two images. aws ec2 help lists every command that is simulated.',
    'A subnet is public or private because of its route table, not because of its name. Draw which servers need to be reached, and which only need to reach out.',
    'A server without a public address still gets out through a NAT gateway. The gateway itself needs a way out.',
    'A security group rule can name another group instead of addresses. Then it counts for the servers in that group, whatever their address.',
    'Test from every side: curl from the laptop, then sign in and use nc and sudo dnf check-update on the servers.',
  ],
  start: () => desk(empty()),
  sights: (d) => [siteSight(d, 'shop-web')],
  tasks: [
    task('Both servers run in a network of 10.20.0.0/16', (d) => ['shop-web', 'shop-db'].every((n) => { const i = running(d.cloud, n); return !!i && d.cloud.vpcs.find((v) => v.id === subnetOf(d.cloud, i).vpc)?.cidr === '10.20.0.0/16' }), 'A running server with the Name tag shop-web and one with shop-db must both be in that network.'),
    task('Anyone can open the shop, and it shows its stock', (d) => works(d, 'shop-web'), 'From the internet, port 80 does not give the page with the number of bikes.'),
    task('The office can sign in to both servers', (d) => officeSignsIn(d.cloud, running(d.cloud, 'shop-web'), running(d.cloud, 'shop-db')), 'SSH from 203.0.113.40 to shop-web, and from there to shop-db, has to work with the office key.'),
    task('shop-db can fetch its updates', (d) => getsOut(d, running(d.cloud, 'shop-db')), 'shop-db cannot open a connection to the internet.'),
    task('Strangers reach the shop on port 80 and nothing else', (d) => { const web = running(d.cloud, 'shop-web'); return !!web && STRANGERS.every((ip) => openTo(d.cloud, ip, web.publicIp).every((p) => p === '80')) }, 'shop-web can be reached from the internet on more than port 80. Try it with addresses other than the office’s.', true),
    task('shop-db cannot be reached from the internet', (d) => shut(d.cloud, running(d.cloud, 'shop-db')), 'shop-db has a public address, so one open rule is all that keeps the internet out.', true),
    task('Only shop-web can reach shop-db', (d) => onlyFrom(d.cloud, running(d.cloud, 'shop-web'), running(d.cloud, 'shop-db')), 'Another server started in the network would get through to shop-db.', true),
  ],
}

/* The box office is closed. */

/** Tidemill's network in working order: two subnets with their own network ACLs, and two servers. */
function theatre() {
  const cloud = empty(), set = setter(cloud)
  const vpc = set('ec2', 'CreateVpc', { CidrBlock: '10.40.0.0/16', ...nameTag('vpc', 'tidemill') }, 'Vpc.VpcId')
  const subnet = (cidr: string, name: string) => set('ec2', 'CreateSubnet', { VpcId: vpc, CidrBlock: cidr, AvailabilityZone: 'eu-west-2a', ...nameTag('subnet', name) }, 'Subnet.SubnetId')
  const front = subnet('10.40.1.0/24', 'front'), back = subnet('10.40.2.0/24', 'back')
  const internet = set('ec2', 'CreateInternetGateway', nameTag('internet-gateway', 'tidemill'), 'InternetGateway.InternetGatewayId')
  set('ec2', 'AttachInternetGateway', { InternetGatewayId: internet, VpcId: vpc })
  const address = set('ec2', 'AllocateAddress', { Domain: 'vpc' }, 'AllocationId')
  const nat = set('ec2', 'CreateNatGateway', { SubnetId: front, AllocationId: address, ...nameTag('natgateway', 'tidemill') }, 'NatGateway.NatGatewayId')
  const table = (name: string, subnetId: string, target: Input) => {
    const id = set('ec2', 'CreateRouteTable', { VpcId: vpc, ...nameTag('route-table', name) }, 'RouteTable.RouteTableId')
    set('ec2', 'CreateRoute', { RouteTableId: id, DestinationCidrBlock: '0.0.0.0/0', ...target })
    return { id, association: set('ec2', 'AssociateRouteTable', { RouteTableId: id, SubnetId: subnetId }, 'AssociationId') }
  }
  const frontTable = table('front', front, { GatewayId: internet }), backTable = table('back', back, { NatGatewayId: nat })
  const group = (name: string, description: string) => set('ec2', 'CreateSecurityGroup', { GroupName: name, Description: description, VpcId: vpc }, 'GroupId')
  const allow = (id: string, port: number, source: Input) => set('ec2', 'AuthorizeSecurityGroupIngress', { GroupId: id, IpPermissions: [{ IpProtocol: 'tcp', FromPort: port, ToPort: port, ...source }] })
  const web = group('booking-web', 'The booking site'), db = group('booking-db', 'The booking database')
  allow(web, 80, { IpRanges: [{ CidrIp: '0.0.0.0/0' }] })
  allow(web, 22, { IpRanges: [{ CidrIp: `${OFFICE}/32`, Description: 'Office' }] })
  for (const port of [5432, 22]) allow(db, port, { UserIdGroupPairs: [{ GroupId: web }] })
  const acl = (name: string, subnetId: string, entries: [number, boolean, number, number, string][]) => {
    const id = set('ec2', 'CreateNetworkAcl', { VpcId: vpc, ...nameTag('network-acl', name) }, 'NetworkAcl.NetworkAclId')
    for (const [RuleNumber, Egress, From, To, CidrBlock] of entries) set('ec2', 'CreateNetworkAclEntry', { NetworkAclId: id, RuleNumber, Egress, Protocol: '6', RuleAction: 'allow', CidrBlock, PortRange: { From, To } })
    const old = cloud.acls.flatMap((a) => a.associations).find((a) => a.subnet === subnetId)!.id
    set('ec2', 'ReplaceNetworkAclAssociation', { AssociationId: old, NetworkAclId: id })
    return id
  }
  const frontAcl = acl('front', front, [[100, false, 80, 80, '0.0.0.0/0'], [110, false, 22, 22, `${OFFICE}/32`], [120, false, 443, 443, '10.40.2.0/24'], [130, false, 1024, 65535, '0.0.0.0/0'], [100, true, 443, 443, '0.0.0.0/0'], [110, true, 1024, 65535, '0.0.0.0/0'], [120, true, 22, 22, '10.40.2.0/24']])
  const backAcl = acl('back', back, [[100, false, 5432, 5432, '10.40.1.0/24'], [110, false, 22, 22, '10.40.1.0/24'], [120, false, 1024, 65535, '0.0.0.0/0'], [100, true, 443, 443, '0.0.0.0/0'], [110, true, 1024, 65535, '10.40.1.0/24']])
  const start = (name: string, subnetId: string, groupId: string, open: boolean) =>
    set('ec2', 'RunInstances', { ImageId: image(name), InstanceType: 't3.small', KeyName: 'office', MinCount: 1, MaxCount: 1, NetworkInterfaces: [{ DeviceIndex: 0, SubnetId: subnetId, Groups: [groupId], AssociatePublicIpAddress: open }], ...nameTag('instance', name) })
  start('booking-web', front, web, true)
  start('booking-db', back, db, false)
  return { cloud, set, front, back, web, db, vpc, nat, address, frontTable, backTable, frontAcl, backAcl, group, allow }
}
type Theatre = ReturnType<typeof theatre>

/** What went wrong, two things at a time. Start again gives the next pair. */
const faults: ((t: Theatre) => void)[] = [
  // The way back to customers is closed in the ACL, which remembers nothing. And the database lets in a group nobody is in.
  ({ set, frontAcl, web, db, group }) => {
    set('ec2', 'DeleteNetworkAclEntry', { NetworkAclId: frontAcl, RuleNumber: 110, Egress: true })
    set('ec2', 'CreateNetworkAclEntry', { NetworkAclId: frontAcl, RuleNumber: 110, Egress: true, Protocol: '6', RuleAction: 'allow', CidrBlock: '10.40.0.0/16', PortRange: { From: 1024, To: 65535 } })
    const old = group('booking-web-old', 'The booking site before the move')
    const swap = (operation: string, source: string) => set('ec2', operation, { GroupId: db, IpPermissions: [{ IpProtocol: 'tcp', FromPort: 5432, ToPort: 5432, UserIdGroupPairs: [{ GroupId: source }] }] })
    swap('RevokeSecurityGroupIngress', web)
    swap('AuthorizeSecurityGroupIngress', old)
  },
  // The front subnet fell back to the main route table, which leads nowhere. And the database's port is another program's.
  ({ set, frontTable, db, web }) => {
    set('ec2', 'DisassociateRouteTable', { AssociationId: frontTable.association })
    const rule = (port: number) => ({ GroupId: db, IpPermissions: [{ IpProtocol: 'tcp', FromPort: port, ToPort: port, UserIdGroupPairs: [{ GroupId: web }] }] })
    set('ec2', 'RevokeSecurityGroupIngress', rule(5432))
    set('ec2', 'AuthorizeSecurityGroupIngress', rule(3306))
  },
  // The back subnet's route leads to a NAT gateway that is gone. And a refusal with a lower number comes before the permission.
  ({ set, nat, address, backAcl }) => {
    set('ec2', 'DeleteNatGateway', { NatGatewayId: nat })
    set('ec2', 'ReleaseAddress', { AllocationId: address })
    set('ec2', 'CreateNetworkAclEntry', { NetworkAclId: backAcl, RuleNumber: 90, Egress: false, Protocol: '6', RuleAction: 'deny', CidrBlock: '10.40.0.0/16', PortRange: { From: 1024, To: 65535 } })
  },
]
const original = (d: Desk, name: string, first: Cloud) => running(d.cloud, name)?.id === named(first, name)!.id
/** A subnet's ACL still turns away what nobody asked for: SSH and web traffic from strangers. */
const aclStands = (cloud: Cloud, i?: Instance, web = false) => !!i && STRANGERS.every((ip) => [22, 443, ...(web ? [] : [80])].every((p) => !aclAllows(cloud, subnetOf(cloud, i), false, 'tcp', ip, p)))
const theatreAsBuilt = theatre().cloud

const repair: Job = {
  ...listed('repair'),
  lesson: 'cloud-networks',
  ticket: [
    'Tidemill Theatre sells its tickets on a site in AWS. booking-web shows how many seats are left. It asks booking-db, on port 5432.',
    'Last night a colleague tidied up the network. Since then customers cannot buy anything. The servers themselves were not touched. Get the site selling again, and make sure both servers can still fetch their updates.',
    'Keep the two servers: the bookings are on them.',
    'Keep the house rules too. The internet gets port 80 of booking-web and nothing else. SSH is for the office (203.0.113.40), and goes to booking-db by way of booking-web. Only booking-web reaches booking-db.',
    'Each subnet has its own network ACL as a second barrier. It must go on refusing what the site does not need, even if a security group is opened by mistake.',
  ],
  hints: [
    'Follow one connection step by step: the address, the route table of the subnet, the network ACL, the security group. Then follow the answer on its way back.',
    'A timeout and a refusal say different things. So does a page that says the database does not answer.',
    'Sign in to booking-web and test from there, as the site itself would: nc -zv, with the private address of booking-db.',
    'A subnet that is listed in no route table uses the main one of its network. A route can also point at something that no longer exists.',
    'A network ACL reads its rules from the lowest number up and stops at the first that fits. It does not remember connections, so an answer needs a rule of its own.',
  ],
  start: (round) => { const t = theatre(); faults[round % faults.length](t); return desk(t.cloud) },
  sights: (d) => [siteSight(d, 'booking-web')],
  tasks: [
    task('Customers see how many seats are left', (d) => works(d, 'booking-web'), 'From the internet, the site does not give its page with the number of seats.'),
    task('Both servers can fetch their updates', (d) => getsOut(d, running(d.cloud, 'booking-web')) && getsOut(d, running(d.cloud, 'booking-db')), 'At least one of the servers cannot open a connection to the internet.'),
    task('The office can sign in to both servers', (d) => officeSignsIn(d.cloud, running(d.cloud, 'booking-web'), running(d.cloud, 'booking-db')), 'SSH from 203.0.113.40 to booking-web, and from there to booking-db, does not work.'),
    task('They are the same two servers', (d) => ['booking-web', 'booking-db'].every((n) => original(d, n, theatreAsBuilt)), 'One of the servers was replaced or is not running. The bookings were on it.', true),
    task('Strangers reach port 80 of booking-web and nothing else', (d) => { const web = running(d.cloud, 'booking-web'); return !!web && shut(d.cloud, running(d.cloud, 'booking-db')) && STRANGERS.every((ip) => openTo(d.cloud, ip, web.publicIp).every((p) => p === '80')) }, 'The internet gets further than the house rules allow.', true),
    task('Only booking-web can reach booking-db', (d) => onlyFrom(d.cloud, running(d.cloud, 'booking-web'), running(d.cloud, 'booking-db')), 'Another server started in the network would get through to booking-db.', true),
    task('The network ACLs still refuse what is not needed', (d) => aclStands(d.cloud, running(d.cloud, 'booking-web'), true) && aclStands(d.cloud, running(d.cloud, 'booking-db')), 'A subnet’s network ACL lets strangers in on ports the site does not use, such as SSH. The security groups are now the only barrier.', true),
  ],
}

/* A report with the keys to everything. */

const REPORT = `#!/bin/bash
# Counts yesterday's orders and files the result. Runs every night at 02:00.
set -e
day=2026-12-29
aws s3 ls s3://fernside-orders/daily/
aws s3 cp s3://fernside-orders/daily/$day.csv orders.csv
echo "Orders on $day: $(grep -c paid orders.csv) paid, $(grep -c refund orders.csv) refunded" > report.txt
aws s3 cp report.txt s3://fernside-reports/nightly/$day.txt
aws s3 ls s3://fernside-reports/nightly/
echo "Report filed."
`
const trustServers = json({ Version: '2012-10-17', Statement: [{ Effect: 'Allow', Principal: { Service: 'ec2.amazonaws.com' }, Action: 'sts:AssumeRole' }] })
const ADMIN = 'arn:aws:iam::aws:policy/AdministratorAccess'

/** A small network with one server that has a role. */
function serverWithRole(cloud: Cloud, server: string, role: string) {
  const set = setter(cloud)
  const vpc = set('ec2', 'CreateVpc', { CidrBlock: '10.30.0.0/16', ...nameTag('vpc', 'main') }, 'Vpc.VpcId')
  const subnet = set('ec2', 'CreateSubnet', { VpcId: vpc, CidrBlock: '10.30.1.0/24', AvailabilityZone: 'eu-west-2a', ...nameTag('subnet', 'main') }, 'Subnet.SubnetId')
  const internet = set('ec2', 'CreateInternetGateway', {}, 'InternetGateway.InternetGatewayId')
  set('ec2', 'AttachInternetGateway', { InternetGatewayId: internet, VpcId: vpc })
  set('ec2', 'CreateRoute', { RouteTableId: cloud.routeTables[0].id, DestinationCidrBlock: '0.0.0.0/0', GatewayId: internet })
  const group = set('ec2', 'CreateSecurityGroup', { GroupName: server, Description: 'SSH from the office', VpcId: vpc }, 'GroupId')
  set('ec2', 'AuthorizeSecurityGroupIngress', { GroupId: group, IpPermissions: [{ IpProtocol: 'tcp', FromPort: 22, ToPort: 22, IpRanges: [{ CidrIp: `${OFFICE}/32` }] }] })
  set('iam', 'CreateRole', { RoleName: role, AssumeRolePolicyDocument: trustServers })
  set('iam', 'CreateInstanceProfile', { InstanceProfileName: role })
  set('iam', 'AddRoleToInstanceProfile', { InstanceProfileName: role, RoleName: role })
  set('ec2', 'RunInstances', { ImageId: image('al2023'), InstanceType: 't3.micro', KeyName: 'office', MinCount: 1, MaxCount: 1, IamInstanceProfile: { Name: role }, NetworkInterfaces: [{ DeviceIndex: 0, SubnetId: subnet, Groups: [group], AssociatePublicIpAddress: true }], ...nameTag('instance', server) })
  return set
}
const fill = (set: ReturnType<typeof setter>, bucket: string, files: Record<string, string>) => {
  set('s3', 'CreateBucket', { Bucket: bucket, CreateBucketConfiguration: { LocationConstraint: 'eu-west-2' } })
  for (const [Key, Body] of Object.entries(files)) set('s3', 'PutObject', { Bucket: bucket, Key, Body, ContentType: Key.endsWith('.csv') ? 'text/csv' : Key.endsWith('.pdf') ? 'application/pdf' : 'text/plain' })
}

function reports(): Desk {
  const cloud = empty(), set = serverWithRole(cloud, 'report', 'nightly-report')
  fill(set, 'fernside-orders', {
    'daily/2026-12-28.csv': 'order,state,total\n7101,paid,412.00\n7102,paid,89.50\n', 'daily/2026-12-29.csv': 'order,state,total\n7103,paid,1250.00\n7104,refund,-89.50\n7105,paid,64.95\n7106,paid,18.00\n',
    'daily-cards/2026-12-29.csv': 'order,card\n7103,ends 1881\n', 'cards/2026-12.csv': 'order,card,name\n7103,ends 1881,R. Example\n',
  })
  fill(set, 'fernside-reports', { 'nightly/2026-12-28.txt': 'Orders on 2026-12-28: 2 paid, 0 refunded\n', 'board/budget-2027.txt': 'Draft budget. For the board only.\n' })
  fill(set, 'fernside-payroll', { '2026-12.csv': 'name,amount\nR. Example,2310.00\n' })
  set('iam', 'AttachRolePolicy', { RoleName: 'nightly-report', PolicyArn: ADMIN })
  set('iam', 'PutRolePolicy', { RoleName: 'nightly-report', PolicyName: 'first-test', PolicyDocument: json({ Version: '2012-10-17', Statement: [{ Effect: 'Allow', Action: 's3:*', Resource: '*' }] }) })
  return desk(cloud, {}, { [named(cloud, 'report')!.id]: { 'nightly-report.sh': REPORT } })
}
/** Runs the report on a copy of the account, with the script as it came. */
function reportRuns(d: Desk) {
  const copy = structuredClone(d), server = running(copy.cloud, 'report')
  if (!server) return false
  copy.disks[server.id] = { 'nightly-report.sh': REPORT }
  const done = execute({ ...newSession(copy), at: [{ id: server.id, agent: false }] }, './nightly-report.sh')
  return !done.failed && !!copy.cloud.buckets.find((b) => b.name === 'fernside-reports')?.objects['nightly/2026-12-29.txt']?.body.includes('3 paid, 1 refunded')
}
const s3 = (path: string) => `arn:aws:s3:::${path}`
/** Whether the role that the server has now may do this. */
function roleMay(d: Desk, action: string, resource: string, prefix?: string) {
  const server = running(d.cloud, 'report'), role = server && roleOf(d.cloud, server)
  if (!role) return false
  const bucket = d.cloud.buckets.find((b) => resource.startsWith(s3(b.name)) && (resource.length === s3(b.name).length || resource[s3(b.name).length] === '/'))
  return decide(d.cloud, { caller: { kind: 'role', role, session: server.id }, action, resource, ...(prefix === undefined ? {} : { facts: { 's3:prefix': prefix } }) }, bucket) === 'allowed'
}
const none = (d: Desk, asks: [string, string, string?][]) => !!running(d.cloud, 'report') && asks.every(([action, resource, prefix]) => !roleMay(d, action, resource, prefix))
/** The old, wide role must not lie ready for somebody else to use. */
const noWideRoles = (d: Desk) => d.cloud.roles.every((role) => decide(d.cloud, { caller: { kind: 'role', role, session: 'check' }, action: 'iam:CreateUser', resource: '*' }) !== 'allowed')

const role: Job = {
  ...listed('role'),
  lesson: 'cloud-access',
  ticket: [
    'An audit at Fernside Cycles found that the server report may do anything in the whole account. All it does is run nightly-report.sh once a night, as ec2-user. The script is on it, so read it first.',
    'Give the server only what the script needs. From fernside-orders it lists and reads what is under daily/. To fernside-reports it writes under nightly/, and it lists what is there.',
    'It must not be able to do anything else: not open the card or payroll files, not see the names of other files in those buckets, not delete anything, not touch servers or accounts.',
    'The report must still run tonight, with the script unchanged. Nobody else gets more access than they have now.',
  ],
  hints: [
    'Start with what the role has now. A role can have policies attached to it and policies written into it, and they add up.',
    'Listing a bucket is a permission on the bucket itself. Reading and writing files are permissions on the files in it. Their ARNs differ.',
    'The names that can be listed are limited with a condition on s3:prefix. Reading is limited in the Resource.',
    'Keep the policy in a file on your laptop (nano opens an editor) and give it to the command with file://.',
    'Test it where it counts: sign in to report and run the script. Then try there what should be refused.',
  ],
  start: reports,
  sights: (d) => {
    const found = Object.entries(d.cloud.buckets.find((b) => b.name === 'fernside-reports')?.objects ?? {}).filter(([key]) => key.startsWith('nightly/')).at(-1)
    return [{ from: 'The shop’s owner', address: found ? `s3://fernside-reports/${found[0]}` : 's3://fernside-reports/nightly/', shows: found?.[1].body.trim() ?? 'There is no report.' }]
  },
  tasks: [
    task('The report runs with the server’s own rights', reportRuns, 'nightly-report.sh does not get to its end on the server report. Run it there: the first refusal says which permission is missing.'),
    task('It cannot read other files', (d) => none(d, [['s3:GetObject', s3('fernside-orders/cards/2026-12.csv')], ['s3:GetObject', s3('fernside-orders/daily-cards/2026-12-29.csv')], ['s3:GetObject', s3('fernside-payroll/2026-12.csv')], ['s3:GetObject', s3('fernside-reports/board/budget-2027.txt')]]), 'Files outside daily/ can still be opened from the server.', true),
    task('It cannot see the names of other files', (d) => none(d, [['s3:ListBucket', s3('fernside-orders'), ''], ['s3:ListBucket', s3('fernside-orders'), 'cards/'], ['s3:ListBucket', s3('fernside-orders'), 'daily-cards/'], ['s3:ListBucket', s3('fernside-reports'), ''], ['s3:ListBucket', s3('fernside-reports'), 'board/'], ['s3:ListBucket', s3('fernside-payroll'), '']]), 'The server can list more than the two folders it works with.', true),
    task('It cannot change or delete anything but its reports', (d) => none(d, [['s3:PutObject', s3('fernside-orders/daily/2026-12-29.csv')], ['s3:PutObject', s3('fernside-reports/board/budget-2027.txt')], ['s3:PutObject', s3('fernside-payroll/2026-12.csv')], ['s3:DeleteObject', s3('fernside-orders/daily/2026-12-29.csv')], ['s3:DeleteObject', s3('fernside-reports/nightly/2026-12-28.txt')], ['s3:DeleteBucket', s3('fernside-reports')], ['s3:PutBucketPolicy', s3('fernside-orders')]]), 'The server can still write where it should not, or delete files.', true),
    task('It has no rights over servers, accounts or roles', (d) => none(d, [['iam:CreateUser', '*'], ['iam:PutRolePolicy', `arn:aws:iam::${ACCOUNT}:role/nightly-report`], ['iam:PassRole', `arn:aws:iam::${ACCOUNT}:role/nightly-report`], ['ec2:TerminateInstances', '*'], ['ec2:RunInstances', '*'], ['sts:AssumeRole', '*'], ['s3:ListAllMyBuckets', '*']]) && noWideRoles(d), 'The server’s role, or another one in the account, still allows much more than the report needs.', true),
    task('Nobody else got more access', (d) => d.cloud.buckets.every((b) => blockAll(b.block)) && ['fernside-orders/cards/2026-12.csv', 'fernside-orders/daily/2026-12-29.csv', 'fernside-reports/nightly/2026-12-28.txt', 'fernside-payroll/2026-12.csv'].every((path) => { const bucket = d.cloud.buckets.find((b) => b.name === path.split('/')[0]); return !!bucket && decide(d.cloud, { caller: { kind: 'nobody', ip: STRANGERS[0] }, action: 's3:GetObject', resource: s3(path) }, bucket) !== 'allowed' }), 'A bucket was opened up, or removed, on the way.', true),
  ],
}

/* Drafts on a public address. */

const SHOP = 'larkfield-brochures', SITE = 'brochures.larkfield.example'
const PUBLISHED = 'published/spring-2027.pdf', DRAFT = 'drafts/summer-2027.pdf'
function brochures(): Desk {
  const cloud = empty(), set = serverWithRole(cloud, 'design', 'brochure-upload')
  fill(set, SHOP, { [PUBLISHED]: 'Larkfield Garden Centre: spring 2027', 'published/roses.pdf': 'Larkfield Garden Centre: roses', [DRAFT]: 'DRAFT, not for customers: summer 2027 prices', 'drafts/notes.txt': 'Ask the supplier about discounts before we print.\n' })
  fill(set, 'larkfield-shop-pictures', { 'spade.jpg': '(a picture of a spade)' })
  set('s3', 'PutPublicAccessBlock', { Bucket: SHOP, PublicAccessBlockConfiguration: { BlockPublicAcls: true, IgnorePublicAcls: true, BlockPublicPolicy: false, RestrictPublicBuckets: false } })
  set('s3', 'PutBucketPolicy', { Bucket: SHOP, Policy: json({ Version: '2012-10-17', Statement: [{ Sid: 'TheWebsite', Effect: 'Allow', Principal: '*', Action: ['s3:GetObject', 's3:ListBucket'], Resource: [s3(SHOP), s3(`${SHOP}/*`)] }] }) })
  set('iam', 'PutRolePolicy', { RoleName: 'brochure-upload', PolicyName: 'upload', PolicyDocument: json({ Version: '2012-10-17', Statement: [{ Effect: 'Allow', Action: ['s3:PutObject', 's3:GetObject'], Resource: s3(`${SHOP}/*`) }, { Effect: 'Allow', Action: 's3:ListBucket', Resource: s3(SHOP) }] }) })
  cloud.distributions.push(
    { id: 'E1SHOP7PICTURES', domain: 'd2n4shopexample.cloudfront.net', alias: 'pictures.larkfield.example', bucket: 'larkfield-shop-pictures', control: 'E2SHOPCONTROL01', controlName: 'shop-pictures', comment: 'Pictures in the web shop' },
    { id: 'E3BROCHURES2027', domain: 'd1b7brochures.cloudfront.net', alias: SITE, bucket: SHOP, control: 'E4BROCHCONTROL1', controlName: 'brochures', comment: 'Brochures for customers' },
  )
  set('s3', 'PutBucketPolicy', { Bucket: 'larkfield-shop-pictures', Policy: json({ Version: '2012-10-17', Statement: [{ Effect: 'Allow', Principal: { Service: 'cloudfront.amazonaws.com' }, Action: 's3:GetObject', Resource: s3('larkfield-shop-pictures/*'), Condition: { StringEquals: { 'AWS:SourceArn': distributionArn('E1SHOP7PICTURES') } } }] }) })
  return desk(cloud)
}
const page = (d: Desk, address: string) => fetched(d, new URL(address), STRANGERS[0])
const straight = (key: string) => `https://${SHOP}.s3.eu-west-2.amazonaws.com/${key}`
const opens = (d: Desk, address: string) => page(d, address)?.status === 200
const brochureBucket = (d: Desk) => d.cloud.buckets.find((b) => b.name === SHOP)
/** Whether another distribution, perhaps in somebody else's account, gets the files. */
const otherSite = (d: Desk) => ['arn:aws:cloudfront::444455556666:distribution/E9SOMEBODYELSE', distributionArn('E1SHOP7PICTURES')].some((source) => decide(d.cloud, { caller: { kind: 'service', service: 'cloudfront.amazonaws.com', source }, action: 's3:GetObject', resource: s3(`${SHOP}/${PUBLISHED}`) }, brochureBucket(d)) === 'allowed')
const uploads = (d: Desk) => {
  const server = running(d.cloud, 'design'), by = server && roleOf(d.cloud, server)
  return !!by && ['s3:PutObject', 's3:GetObject'].every((action) => decide(d.cloud, { caller: { kind: 'role', role: by, session: server.id }, action, resource: s3(`${SHOP}/${DRAFT}`) }, brochureBucket(d)) === 'allowed')
}
const brochureSight = (d: Desk, address: string): Sight => { const found = page(d, address); return { from: 'Anyone', address, shows: found?.status === 200 ? found.body : `${found?.status ?? 404}: ${/<Message>(.*)<\/Message>/.exec(found?.body ?? '')?.[1] ?? 'Not found'}` } }

const bucket: Job = {
  ...listed('brochures'),
  lesson: 'cloud-access',
  ticket: [
    `Larkfield Garden Centre keeps its brochures in the bucket ${SHOP}. Customers open them at https://${SITE}, which is a CloudFront distribution in front of the bucket. It signs its requests with an origin access control, so that part is ready.`,
    'A customer found next summer’s prices with a search engine. Those are in drafts/, at the bucket’s own address.',
    'From now on customers open what is under published/, and only through the site. Nothing opens at the bucket’s own address. The drafts open nowhere.',
    'No other CloudFront distribution may read the brochures either. Switch on all of Block Public Access for this bucket, so that nobody can open it by mistake again.',
    'The site must stay up. The design team’s server, design, puts files in both folders and must go on doing that.',
  ],
  hints: [
    'Look at three things first: the bucket’s policy, its public access block, and the list of distributions.',
    'CloudFront asks the bucket as a service, cloudfront.amazonaws.com. A bucket policy can name a service as its Principal.',
    'Every distribution in the world asks as that same service. A condition on AWS:SourceArn says which one is meant.',
    'The order matters if the site is to stay up: first the new policy, then the block.',
    'Test with curl from the laptop: a published brochure and a draft, each through the site and at the bucket’s own address.',
  ],
  start: brochures,
  sights: (d) => [brochureSight(d, `https://${SITE}/${PUBLISHED}`), brochureSight(d, `https://${SITE}/${DRAFT}`), brochureSight(d, straight(DRAFT))],
  tasks: [
    task('Customers can open the published brochures on the site', (d) => [PUBLISHED, 'published/roses.pdf'].every((key) => opens(d, `https://${SITE}/${key}`)), `https://${SITE}/${PUBLISHED} does not open.`),
    task('Nothing opens at the bucket’s own address', (d) => !!brochureBucket(d) && [PUBLISHED, DRAFT, 'drafts/notes.txt'].every((key) => !opens(d, straight(key))), 'A file can still be opened straight from the bucket, without the site.', true),
    task('The drafts do not open on the site either', (d) => !!brochureBucket(d)?.objects[DRAFT] && [DRAFT, 'drafts/notes.txt'].every((key) => !opens(d, `https://${SITE}/${key}`)), 'The site gives a draft to anyone who knows or guesses its name.', true),
    task('Only this distribution can read them', (d) => !otherSite(d), 'Another distribution, even one in somebody else’s account, could show these files.', true),
    task('All of Block Public Access is on', (d) => blockAll(brochureBucket(d)?.block), 'At least one of the four settings is off, so the next mistake can open the bucket again.', true),
    task('The design team can still add files', uploads, 'The server design can no longer put files in the bucket.'),
  ],
}

/* Nobody can say who did it. */

/** The keys of the practice account. The one the intruder took, and the one they made with it, are the ones to shut. */
const KEYS = { you: 'AKIAY34FZKBOKMUTVV7A', maria: 'AKIA5XQ2LNW8RBDTK3MC', sam: 'AKIAJ7FHC2P9VQZ4EN6D', deploy: 'AKIAT8KD3MWQ6LHB2RVE', made: 'AKIAQ4ZP7HNC5XBD9SWF' }
const DASHBOARD = 8443

/** The account with four users, a server, and a few days of history. One key of it is in the wrong hands. */
function fernside(): Desk {
  const cloud = empty(), set = serverWithRole(cloud, 'stock', 'stock-report')
  fill(set, 'fernside-orders', { 'daily/2026-12-29.csv': 'order,state,total\n7103,paid,1250.00\n' })
  const group = cloud.groups.find((g) => g.name === 'stock')!, server = named(cloud, 'stock')!
  const rule = (port: number, cidr: string) => ({ GroupId: group.id, IpPermissions: [{ IpProtocol: 'tcp', FromPort: port, ToPort: port, IpRanges: [{ CidrIp: cidr }] }] })
  set('ec2', 'AuthorizeSecurityGroupIngress', rule(DASHBOARD, `${OFFICE}/32`))
  set('ec2', 'AuthorizeSecurityGroupIngress', rule(22, '0.0.0.0/0'))

  // Only now is anything recorded: what was set up above is older than the history.
  const watch = watchOf(cloud)
  const user = (name: string, id: string, ...keys: [string, string][]) => watch.users.push({ name, id, created: '2026-03-02T10:00:00+00:00', keys: keys.map(([key, created]) => ({ id: key, status: 'Active', created })) })
  user('you', 'AIDAEXAMPLEYOU000000', [KEYS.you, '2026-03-02T10:05:00+00:00'])
  user('maria', 'AIDAQ7M2RXEXAMPLE0001', [KEYS.maria, '2026-04-11T09:12:00+00:00'])
  user('sam', 'AIDAK4T9WBEXAMPLE0002', [KEYS.sam, '2026-05-06T14:40:00+00:00'], [KEYS.made, '2026-12-29T23:41:18+00:00'])
  user('deploy-bot', 'AIDAH8D3PCEXAMPLE0003', [KEYS.deploy, '2026-03-02T10:20:00+00:00'])

  const who = (name: string, keyId: string, ip: string, agent = 'aws-cli/2.33.0'): Who => ({ type: 'IAMUser', name, arn: `arn:aws:iam::${ACCOUNT}:user/${name}`, id: watch.users.find((u) => u.name === name)!.id, keyId, ip, agent })
  const maria = who('maria', KEYS.maria, OFFICE), sam = who('sam', KEYS.sam, OFFICE), build = who('deploy-bot', KEYS.deploy, '203.0.113.80'), intruder = who('deploy-bot', KEYS.deploy, '192.0.2.66', 'aws-cli/2.33.0 Linux')
  const did = (actor: Who, time: string, service: string, name: string, input: Input) => record(cloud, actor, service, name, input, time)
  const tag = (value: string) => ({ Resources: [server.id], Tags: [{ Key: 'release', Value: value }], InstanceId: server.id })
  did(build, '2026-12-28T06:00:12+00:00', 'ec2', 'CreateTags', tag('2026.12.28'))
  did(maria, '2026-12-28T11:24:03+00:00', 'ec2', 'AuthorizeSecurityGroupIngress', rule(DASHBOARD, `${OFFICE}/32`))
  did(sam, '2026-12-28T15:02:47+00:00', 'ec2', 'RebootInstances', { InstanceIds: [server.id], InstanceId: server.id })
  did(build, '2026-12-29T06:00:09+00:00', 'ec2', 'CreateTags', tag('2026.12.29'))
  did(intruder, '2026-12-29T23:41:18+00:00', 'iam', 'CreateAccessKey', { UserName: 'sam' })
  did(intruder, '2026-12-29T23:43:02+00:00', 'ec2', 'AuthorizeSecurityGroupIngress', rule(22, '0.0.0.0/0'))
  did(sam, '2026-12-30T08:15:31+00:00', 'ec2', 'CreateTags', { Resources: [server.id], Tags: [{ Key: 'owner', Value: 'sam' }], InstanceId: server.id })
  for (const u of watch.users) for (const k of u.keys) {
    const last = watch.events.findLast((e) => e.who.keyId === k.id)
    if (last) k.lastUsed = { date: last.time.replace('Z', '+00:00'), service: last.source.split('.')[0], region: last.region }
  }
  return desk(cloud)
}

/** The trails that keep the record that was asked for: every region, running, and with files that arrive. */
const fullTrails = (cloud: Cloud) => (cloud.watch?.trails ?? []).filter((t) => t.logging && t.multiRegion && t.global && mayDeliver(cloud, t))
const readByStrangers = (cloud: Cloud, name: string) => {
  const bucket = cloud.buckets.find((b) => b.name === name)!
  return STRANGERS.some((ip) => ([['s3:GetObject', s3(`${name}/AWSLogs/${ACCOUNT}/file`)], ['s3:ListBucket', s3(name)]] as const).some(([action, resource]) => decide(cloud, { caller: { kind: 'nobody', ip }, action, resource }, bucket) === 'allowed'))
}

type Trial = (cloud: Cloud, ask: (service: string, name: string, input: Input) => void) => void
/** Does something on a copy of the account and says whether the security team was mailed for it. `first` is not counted. */
function heard(d: Desk, what: [string, string, Input], first?: Trial) {
  const cloud = structuredClone(d.cloud)
  const ask = (service: string, name: string, input: Input) => { call(cloud, { kind: 'admin' }, service, name, input) }
  const mails = () => (cloud.watch?.mail ?? []).filter((m) => m.to === TEAM_MAIL).length
  try {
    first?.(cloud, ask)
    const before = mails()
    ask(...what)
    return mails() > before
  } catch { return false /* What cannot be done here cannot be mailed either. */ }
}
const stockGroup = (cloud: Cloud) => named(cloud, 'stock')?.groups[0]
/** Somebody switches the record off, removes it or narrows it. */
const tampering = (d: Desk) => {
  const recording = (d.cloud.watch?.trails ?? []).filter((t) => t.logging)
  return recording.length > 0 && recording.every((t) => heard(d, ['cloudtrail', 'StopLogging', { Name: t.name }]) && heard(d, ['cloudtrail', 'DeleteTrail', { Name: t.name }]) && heard(d, ['cloudtrail', 'UpdateTrail', { Name: t.name, IsMultiRegionTrail: false }]))
}
const opening = (d: Desk) => ([[3306, '0.0.0.0/0'], [8080, '10.0.0.0/8']] as const).every(([port, cidr]) =>
  heard(d, ['ec2', 'AuthorizeSecurityGroupIngress', { GroupId: stockGroup(d.cloud), IpPermissions: [{ IpProtocol: 'tcp', FromPort: port, ToPort: port, IpRanges: [{ CidrIp: cidr }] }] }]))
/** A day's ordinary changes. None of them is what the team asked to hear of. */
const quiet = (d: Desk) => {
  const server = named(d.cloud, 'stock'), vpc = server && subnetOf(d.cloud, server).vpc
  const ordinary: [string, string, Input][] = [['ec2', 'CreateTags', { Resources: [server?.id], Tags: [{ Key: 'release', Value: 'next' }] }], ['ec2', 'RebootInstances', { InstanceIds: [server?.id] }], ['ec2', 'CreateSubnet', { VpcId: vpc, CidrBlock: '10.30.200.0/24' }]]
  return ordinary.every((what) => !heard(d, what))
}

const working = (d: Desk, ...keys: string[]) => keys.every((id) => d.cloud.watch?.users.some((u) => u.keys.some((k) => k.id === id && k.status === 'Active')))

/** The release robot signs in with a key too: once the stolen one is off, it needs another. */
const robotWorks = (d: Desk) => !!d.cloud.watch?.users.find((u) => u.name === 'deploy-bot')?.keys.some((key) => key.status === 'Active')

const audit: Job = {
  ...listed('audit'),
  lesson: 'cloud-records',
  ticket: [
    'SSH on the Fernside Cycles server stock is open to the whole internet. Nobody in the team says they opened it.',
    'Use the account’s own record to find out who did. Close what they opened and everything else they left behind. The team, and the robot that releases its work, must be able to carry on.',
    'Then keep a lasting record of every change in every region. Only your account may read it, and an altered log file must show.',
    `Mail ${TEAM_MAIL} when a security group lets in more traffic, and when the record is stopped, deleted or changed. Send nothing for ordinary work.`,
  ],
  hints: [
    'The event history of CloudTrail is there without any setup. aws cloudtrail help lists the commands.',
    'IAM belongs to no region. Its events are in the history of us-east-1: add --region us-east-1.',
    'One event leads to the next. When you know which key did something, ask what else that key did.',
    'Made from the command line, a trail records one region and does not start by itself. Its bucket needs a policy that lets CloudTrail write before the trail can be made.',
    'A topic needs a subscriber who has confirmed, and it must allow the service that publishes to it. Make a harmless change of the kind you watch for, then read mail.',
  ],
  start: fernside,
  sights: (d) => {
    const server = named(d.cloud, 'stock'), latest = (d.cloud.watch?.mail ?? []).filter((m) => m.to === TEAM_MAIL).at(-1)
    return [
      { from: 'A stranger', address: `ssh://${server?.publicIp ?? '…'}`, shows: server?.publicIp && reach(d.cloud, STRANGERS[0], server.publicIp, 22).answers ? 'The server answers.' : 'No answer.' },
      { from: 'The security team', address: TEAM_MAIL, shows: latest ? latest.subject : 'No mail.' },
    ]
  },
  tasks: [
    task('SSH is for the office only again', (d) => { const server = running(d.cloud, 'stock'); return !!server?.publicIp && STRANGERS.every((ip) => !reach(d.cloud, ip, server.publicIp!, 22).open) && reach(d.cloud, OFFICE, server.publicIp, 22).answers }, 'A stranger can still reach SSH on stock, or the office no longer can.'),
    task('Whoever got in cannot sign in any more', (d) => !working(d, KEYS.deploy) && !working(d, KEYS.made), 'There is still a key that the intruder holds and that works. Check everything that was done with the key they used.'),
    task('The team can carry on working', (d) => { const server = running(d.cloud, 'stock'); return working(d, KEYS.maria, KEYS.sam) && robotWorks(d) && !!server?.publicIp && d.cloud.groups.some((g) => server.groups.includes(g.id) && g.rules.some((r) => !r.egress && r.from <= DASHBOARD && r.to >= DASHBOARD)) }, 'Somebody, or something, that has work to do here can no longer do it.', true),
    task('Every change in every region is recorded', (d) => fullTrails(d.cloud).length > 0, 'No trail that covers all regions is running and able to deliver to its bucket.'),
    task('An altered log file would show', (d) => fullTrails(d.cloud).some((t) => t.validation), 'The trail that covers all regions makes nothing that a log file could later be checked against.'),
    task('Only your account can read the record', (d) => (d.cloud.watch?.trails ?? []).every((t) => !d.cloud.buckets.some((b) => b.name === t.bucket) || !readByStrangers(d.cloud, t.bucket)), 'Somebody on the internet can read the bucket with the log files.', true),
    task('The team hears when a security group is opened', opening, `No mail reaches ${TEAM_MAIL} for some rules that let traffic in. Try one of your own and read mail.`),
    task('The team hears when the record is stopped, deleted or changed', tampering, `Stopping, deleting or changing the trail does not in every case send a mail to ${TEAM_MAIL}.`),
    task('Ordinary work sends no mail', quiet, 'Everyday changes, such as a tag or a restart, mail the team too. A mailbox that is always full is not read.', true),
  ],
}

/* The password in the script. */

const OLD_PASSWORD = 'Tandem-2021-fx'
const waitingScript = (database: string) => `#!/bin/bash
# Says how many orders wait to be packed. Runs every few minutes.
set -e
export PGPASSWORD='${OLD_PASSWORD}'
psql -h ${database} -U orders -d shop -c "SELECT count(*) FROM orders WHERE state = 'waiting';"
`

/** The orders server and its database, one password in too many places, and a second role that is given too much. */
function packing(): Desk {
  const cloud = empty(), set = serverWithRole(cloud, 'orders', 'orders-app')
  const server = named(cloud, 'orders')!, group = cloud.groups.find((g) => g.name === 'orders')!
  const database = set('ec2', 'CreateSecurityGroup', { GroupName: 'orders-db', Description: 'The database', VpcId: group.vpc }, 'GroupId')
  set('ec2', 'AuthorizeSecurityGroupIngress', { GroupId: database, IpPermissions: [{ IpProtocol: 'tcp', FromPort: 5432, ToPort: 5432, UserIdGroupPairs: [{ GroupId: group.id }] }] })
  set('ec2', 'RunInstances', { ImageId: image('shop-db'), InstanceType: 't3.small', KeyName: 'office', MinCount: 1, MaxCount: 1, NetworkInterfaces: [{ DeviceIndex: 0, SubnetId: server.subnet, Groups: [database], AssociatePublicIpAddress: false }], ...nameTag('instance', 'orders-db') })
  const db = named(cloud, 'orders-db')!
  fill(set, 'fernside-releases', { 'orders/settings.txt': `DB_HOST=${db.privateIp}\nDB_USER=orders\nDB_PASSWORD=${OLD_PASSWORD}\n`, 'orders/notes.txt': 'Release 14: faster packing list.\n' })
  set('iam', 'CreateRole', { RoleName: 'marketing-site', AssumeRolePolicyDocument: trustServers })
  set('iam', 'PutRolePolicy', { RoleName: 'marketing-site', PolicyName: 'newsletter', PolicyDocument: json({ Version: '2012-10-17', Statement: [{ Effect: 'Allow', Action: ['secretsmanager:GetSecretValue', 'kms:Decrypt'], Resource: '*' }] }) })
  set('secretsmanager', 'CreateSecret', { Name: 'payroll-bank-token', SecretString: 'not-for-this-server' })
  vaultOf(cloud).databases[db.id] = { orders: OLD_PASSWORD }
  const script = waitingScript(db.privateIp)
  return desk(cloud, {}, { [server.id]: { 'waiting-orders.sh': script, 'waiting-orders.sh.old': script } })
}

const passwordOf = (d: Desk) => { const db = named(d.cloud, 'orders-db'); return db && d.cloud.vault?.databases[db.id]?.orders }
/** Runs the script on a copy of the account, as the learner left it. */
function counts(d: Desk) {
  const copy = structuredClone(d), server = running(copy.cloud, 'orders')
  if (!server || !copy.disks[server.id]?.['waiting-orders.sh']) return false
  try {
    const done = execute({ ...newSession(copy), at: [{ id: server.id, agent: false }] }, './waiting-orders.sh')
    return !done.failed && done.out.some((l) => l.trim() === '7')
  } catch { return false /* A script that cannot be read does not run. */ }
}
/** The secrets that hold the password the database takes now. */
const holding = (d: Desk) => (d.cloud.vault?.secrets ?? []).filter((s) => { const now = passwordOf(d); return !!now && s.value === now })
const ownKey = (d: Desk) => holding(d).flatMap((s) => (s.key ? findKey(d.cloud, s.key) ?? [] : []))
const inFiles = (d: Desk) => {
  const wanted = [OLD_PASSWORD, passwordOf(d) ?? OLD_PASSWORD]
  const all = [...Object.values(d.files), ...Object.values(d.disks).flatMap((disk) => Object.values(disk)), ...d.cloud.buckets.flatMap((b) => Object.values(b.objects).map((o) => o.body))]
  return all.some((body) => wanted.some((w) => body.includes(w)))
}
const orderRole = (d: Desk) => { const server = running(d.cloud, 'orders'); return server && roleOf(d.cloud, server) }
/** Whether a role gets a secret's value: it may ask for the secret, and may use its key. */
function reads(d: Desk, name: string, secret: NonNullable<Cloud['vault']>['secrets'][number]) {
  const role = d.cloud.roles.find((r) => r.name === name)
  if (!role) return false
  const caller = { kind: 'role' as const, role, session: 'check' }, key = secret.key ? findKey(d.cloud, secret.key) : undefined
  return decide(d.cloud, { caller, action: 'secretsmanager:GetSecretValue', resource: secretArn(secret) }) === 'allowed' && (!key || keyAllows(d.cloud, caller, 'kms:Decrypt', key))
}

const secrets: Job = {
  ...listed('secrets'),
  lesson: 'cloud-secrets',
  ticket: [
    'An audit at Fernside Cycles found the password of the orders database written in waiting-orders.sh, on the server orders. It has not been changed since 2021, and nobody knows who has copies.',
    'Keep it in Secrets Manager instead, encrypted with a key of your own that renews itself. Make the password new, at least 20 characters, and leave no copy of either one in a file or a bucket.',
    'The script must still run on the server and print the count. Only that server and administrators can read the password, and the server gets no other secret.',
  ],
  hints: [
    'Read the script first. Then look for other copies: on the server, and in what the account stores.',
    'A script can ask for the password each time it runs: $( ) puts what a command prints in its place.',
    'A key of your own has a policy, and the role that reads the secret needs to use the key too. A secret’s ARN ends in six characters that AWS adds.',
    'The database has to learn the new password as well as the secret. Think about the order, so that you are never left with neither.',
    'Ask who else can read it. Look at every role in the account, not only the one you changed.',
  ],
  start: packing,
  sights: (d) => [{ from: 'The packing team', address: 'the orders screen', shows: counts(d) ? '7 orders wait.' : 'No number: the script fails.' }],
  tasks: [
    task('The script on orders still prints the count', counts, 'waiting-orders.sh does not get to its answer on the server. Run it there and read the first error.'),
    task('The database has a new, long password', (d) => { const now = passwordOf(d); return !!now && now !== OLD_PASSWORD && now.length >= 20 }, 'The database still takes the old password, or the new one is shorter than 20 characters.'),
    task('No password lies in a file or a bucket', (d) => !inFiles(d), 'A file on the laptop or on a server, or one in a bucket, still has one of the passwords in it.'),
    task('The password is kept in Secrets Manager, under your own key', (d) => ownKey(d).length > 0, 'No secret holds the password that the database takes now, encrypted with a key that you made.'),
    task('The key renews itself', (d) => ownKey(d).length > 0 && ownKey(d).every((k) => k.rotation), 'The key that protects the password keeps the same key material for good.'),
    task('No other role can read the password', (d) => holding(d).length > 0 && holding(d).every((s) => d.cloud.roles.every((r) => r.name === orderRole(d)?.name || !reads(d, r.name, s))), 'A role other than the server’s can still get the password.', true),
    task('The server gets no more than it needs', (d) => {
      const role = orderRole(d), other = d.cloud.vault?.secrets.find((s) => s.name === 'payroll-bank-token')
      if (!role) return false
      const may = (action: string, resource: string) => decide(d.cloud, { caller: { kind: 'role', role, session: 'check' }, action, resource }) === 'allowed'
      return (!other || !reads(d, role.name, other)) && holding(d).every((s) => !may('secretsmanager:DeleteSecret', secretArn(s))) && !may('iam:CreateUser', '*')
    }, 'The server’s role allows more than reading its own password.', true),
  ],
}

export const jobs: Job[] = [role, bucket, build, repair, audit, secrets]

/** Fixed when everything holds, unsafe when only the safety checks fail, and otherwise broken. */
export function verdict(job: Job, d: Desk): 'fixed' | 'unsafe' | 'broken' {
  const failed = job.tasks.filter((t) => !t.ok(d))
  return !failed.length ? 'fixed' : failed.every((t) => t.safety) ? 'unsafe' : 'broken'
}
