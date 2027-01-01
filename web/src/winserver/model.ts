/**
 * The practice Windows Server: a domain controller that also holds the files and runs DNS, DHCP and backup. It is plain
 * data, so it can be saved as it is, and a job is graded on the state it is left in. No password is kept in it, only
 * whether the one typed was strong.
 */
export const DOMAIN = 'corp.example'
/** The signed-in user's folder, $HOME. */
export const HOME = 'C:\\Users\\Administrator'
export const ROOT = 'DC=corp,DC=example'
export const USERS = `CN=Users,${ROOT}`

export type User = {
  id: string; sam: string; name: string; ou: string
  given?: string; surname?: string; upn?: string; department?: string; title?: string; description?: string
  enabled: boolean; password?: 'strong' | 'weak'; mustChange: boolean; locked: boolean
}
export type Scope = 'Global' | 'DomainLocal' | 'Universal'
export type Group = { name: string; ou: string; scope: Scope; members: string[] }
export type DnsRecord = { name: string; type: 'A' | 'CNAME' | 'PTR' | 'NS' | 'SOA'; data: string }
export type Reservation = { ip: string; clientId: string; name: string }
export type DhcpOptions = { router?: string; dns?: string[]; domain?: string }
export type DhcpScope = DhcpOptions & {
  id: string; name: string; start: string; end: string; mask: string; active: boolean
  exclusions: [string, string][]; reservations: Reservation[]
  leaseDays: number
}
export type Right = 'read' | 'change' | 'full'
export type Acl = Record<string, Right>
export type Share = { path: string; access: Acl; abe: boolean }
/**
 * `inherit` means the folder also takes its parent's entries. `acl` holds its own. An entry normally passes to files and
 * folders inside; `reach` holds the icacls flags of the ones given with other flags, and is empty for this folder only.
 */
export type Folder = { inherit: boolean; acl: Acl; reach?: Record<string, string> }
/** The icacls flags of an entry that passes to files (OI) and to folders (CI) inside. */
export const PASSED_ON = '(OI)(CI)'
export type GpoValue = { key: string; name: string; type: string; value: string }
/** `linked` numbers each link as it is made, by place: a place's links keep the order they were added in. */
export type Gpo = { comment?: string; links: string[]; linked?: Record<string, number>; values: GpoValue[] }
export type BackupPolicy = { systemState: boolean; bareMetal: boolean; files: string[]; target?: string; times: string[] }
export type Backup = { systemState: boolean; files: string[]; target: string }

export type FirewallRule = {
  name: string; display: string; set: string; enabled: boolean; profile: string
  direction: 'Inbound' | 'Outbound'; action: 'Allow' | 'Block'; protocol: string; port: string; remote: string
}

export type Server = {
  users: User[]
  deleted: { user: User; groups: string[] }[]
  groups: Group[]
  ous: string[]
  computers: { name: string; ou: string }[]
  lockout: { threshold: number; duration: number; window: number }
  minPasswordLength: number
  gpos: Record<string, Gpo>
  zones: Record<string, DnsRecord[]>
  forwarders: string[]
  scopes: DhcpScope[]
  /** DHCP options set for the whole server. A scope's own options win over them. */
  dhcpOptions?: DhcpOptions
  shares: Record<string, Share>
  folders: Record<string, Folder>
  features: string[]
  /** Services started or stopped since the server was made, and start types changed. */
  serviceStates?: Record<string, boolean>
  serviceStarts?: Record<string, 'Automatic' | 'Manual' | 'Disabled'>
  /** The answers the server has remembered as a DNS client. */
  dnsCache?: { name: string; type: 'A' | 'CNAME' | 'MX'; data: string; ttl: number }[]
  /** The firewall rules, once one has been added or switched. */
  rules?: FirewallRule[]
  /** Files deleted or moved away, and scheduled tasks switched or started. */
  removed?: string[]
  /** Set on the practice PC, which is in no domain. See pc.ts. */
  pc?: import('./pc').Pc
  taskStates?: Record<string, 'Ready' | 'Disabled' | 'Running'>
  policy?: BackupPolicy
  backups: Backup[]
  /** The next object number, so that a new object is never taken for one that was deleted. */
  next: number
}

export const ou = (...names: string[]) => [...names.map((n) => `OU=${n}`), ROOT].join(',')

export function person(sam: string, name: string, where: string, more: Partial<User> = {}): User {
  const [given, ...rest] = name.split(' ')
  return { id: `u-${sam}`, sam, name, given, surname: rest.join(' '), upn: `${sam}@${DOMAIN}`, ou: where, enabled: true, password: 'strong', mustChange: false, locked: false, ...more }
}

export const group = (name: string, scope: Scope, members: string[] = [], where = ou('Groups')): Group => ({ name, scope, members, ou: where })

/** The company in working order. A job changes what it needs to. */
export function company(): Server {
  const staff = (dept: string) => ou(dept, 'Staff')
  return {
    users: [
      person('administrator', 'Administrator', USERS, { surname: undefined }),
      person('nina.cole', 'Nina Cole', staff('Accounts'), { department: 'Accounts' }),
      person('omar.haddad', 'Omar Haddad', staff('Warehouse'), { department: 'Warehouse' }),
      person('lucy.evans', 'Lucy Evans', staff('HR'), { department: 'HR' }),
      person('marek.nowak', 'Marek Nowak', staff('HR'), { department: 'HR' }),
    ],
    deleted: [],
    groups: [
      group('Domain Admins', 'Global', ['administrator'], USERS),
      group('Domain Users', 'Global', ['administrator', 'nina.cole', 'omar.haddad', 'lucy.evans', 'marek.nowak'], USERS),
      group('GG-Accounts', 'Global', ['nina.cole']),
      group('GG-Warehouse', 'Global', ['omar.haddad']),
      group('GG-HR', 'Global', ['lucy.evans', 'marek.nowak']),
    ],
    ous: [ou('Staff'), staff('Accounts'), staff('Warehouse'), staff('HR'), ou('Groups'), ou('Servers'), ou('Workstations'), ou('Leavers'), ou('Domain Controllers')],
    computers: [{ name: 'DC01', ou: ou('Domain Controllers') }, { name: 'APP01', ou: ou('Servers') }, { name: 'PC-ACC-01', ou: ou('Workstations') }],
    lockout: { threshold: 0, duration: 30, window: 30 },
    minPasswordLength: 7,
    gpos: { 'Default Domain Policy': { links: [ROOT], values: [] } },
    zones: {
      [DOMAIN]: [
        { name: '@', type: 'NS', data: `dc01.${DOMAIN}.` }, { name: 'dc01', type: 'A', data: '192.168.10.10' },
        { name: 'app01', type: 'A', data: '192.168.10.20' },
      ],
      '10.168.192.in-addr.arpa': [{ name: '10', type: 'PTR', data: `dc01.${DOMAIN}.` }],
    },
    forwarders: ['192.168.10.1'],
    scopes: [{ id: '192.168.10.0', name: 'Office', start: '192.168.10.100', end: '192.168.10.199', mask: '255.255.255.0', active: true, exclusions: [], reservations: [], router: '192.168.10.1', dns: ['192.168.10.10'], domain: DOMAIN, leaseDays: 8 }],
    shares: {},
    folders: {
      'C:\\': { inherit: false, acl: { SYSTEM: 'full', Administrators: 'full', Users: 'read' } },
      'D:\\': { inherit: false, acl: { SYSTEM: 'full', Administrators: 'full', Users: 'read' } },
      'D:\\Shares': { inherit: true, acl: {} },
    },
    features: ['AD-Domain-Services', 'DNS', 'DHCP', 'FS-FileServer'],
    backups: [],
    next: 1,
  }
}

export const findUser = (s: Server, name: string) => {
  const n = name.toLowerCase().replace(/^corp\\/, '')
  return s.users.find((u) => u.sam.toLowerCase() === n || u.name.toLowerCase() === n || dnOf(u).toLowerCase() === n || u.id === n || u.upn?.toLowerCase() === n)
}
export const findGroup = (s: Server, name: string) => {
  const n = name.toLowerCase().replace(/^corp\\/, '')
  return s.groups.find((g) => g.name.toLowerCase() === n || dnOf(g).toLowerCase() === n)
}
export const dnOf = (o: { name: string; ou: string }) => `CN=${o.name},${o.ou}`

/** Whether a user is in a group, directly or through groups inside it. */
export function memberOf(s: Server, sam: string, name: string, seen = new Set<string>()): boolean {
  const g = findGroup(s, name)
  if (!g || seen.has(g.name)) return false
  seen.add(g.name)
  return g.members.some((m) => m.toLowerCase() === sam.toLowerCase() || memberOf(s, sam, m, seen))
}

const order: Right[] = ['read', 'change', 'full']
const best = (rights: (Right | undefined)[]) => rights.reduce<Right | undefined>((found, r) => (r && (!found || order.indexOf(r) > order.indexOf(found)) ? r : found), undefined)

/** Whether an entry in a permission list takes this user in. Everyone here has signed in to the domain. */
const applies = (s: Server, sam: string, who: string) =>
  ['everyone', 'authenticated users', 'users'].includes(who.toLowerCase()) || who.toLowerCase() === sam.toLowerCase() ||
  memberOf(s, sam, who === 'Administrators' ? 'Domain Admins' : who)

export const parentOf = (path: string) => {
  const cut = path.replace(/\\[^\\]+$/, '')
  return cut.length < 3 ? `${path.slice(0, 2)}\\` : cut
}

/** The icacls flags of one of a folder's entries. */
export const reachOf = (folder: Folder, who: string) => folder.reach?.[who] ?? PASSED_ON

/** A folder's entries, with those it takes from above. */
export function folderAcl(s: Server, path: string): Acl {
  const folder = s.folders[path]
  if (!folder) return {}
  if (!folder.inherit || parentOf(path) === path) return folder.acl
  const parent = s.folders[parentOf(path)]
  const above = Object.fromEntries(Object.entries(folderAcl(s, parentOf(path))).filter(([who]) => !parent?.acl[who] || reachOf(parent, who).includes('(CI)')))
  return Object.fromEntries([...new Set([...Object.keys(above), ...Object.keys(folder.acl)])].map((who) => [who, best([above[who], folder.acl[who]])!]))
}

const through = (s: Server, sam: string, acl: Acl) => best(Object.entries(acl).filter(([who]) => applies(s, sam, who)).map(([, r]) => r))

/** What a user can do to a shared folder over the network: the stricter of the share's list and the folder's. */
export function access(s: Server, sam: string, share: Share): Right | undefined {
  const a = through(s, sam, share.access), b = through(s, sam, folderAcl(s, share.path))
  return a && b ? order[Math.min(order.indexOf(a), order.indexOf(b))] : undefined
}

/** A dotted address as one number, to compare and count addresses. */
export const num = (ip: string) => ip.split('.').reduce((n, part) => n * 256 + Number(part), 0)
export const isIp = (ip = '') => /^\d{1,3}(\.\d{1,3}){3}$/.test(ip) && ip.split('.').every((p) => Number(p) < 256)

/** What a client in this scope is told along with its address: the scope's options, and the server's where it has none. */
export const optionsOf = (s: Server, scope: DhcpScope): DhcpOptions =>
  ({ router: scope.router ?? s.dhcpOptions?.router, dns: scope.dns ?? s.dhcpOptions?.dns, domain: scope.domain ?? s.dhcpOptions?.domain })

/** Whether the DHCP server could lease this address to any computer that asks. */
export const leasable = (scope: DhcpScope, ip: string) =>
  num(ip) >= num(scope.start) && num(ip) <= num(scope.end) && !scope.exclusions.some(([a, b]) => num(ip) >= num(a) && num(ip) <= num(b)) && !scope.reservations.some((r) => r.ip === ip)

/** The GPOs linked to one place, in link order: the first is link order 1. A new link goes last. */
export const linkedTo = (s: Server, at: string): string[] =>
  Object.keys(s.gpos).filter((n) => s.gpos[n].links.includes(at)).sort((a, b) => (s.gpos[a].linked?.[at] ?? 0) - (s.gpos[b].linked?.[at] ?? 0))

/** A unit, the units around it and the domain, the closest first. */
export function chainOf(unit: string): string[] {
  const chain: string[] = []
  for (let at = unit; at; at = at === ROOT ? '' : at.slice(at.indexOf(',') + 1)) chain.push(at)
  return chain
}

/** The settings a computer in this unit gets from policies linked there or above it. The closest place wins, and in one place link order 1. */
export function policyFor(s: Server, unit: string): GpoValue[] {
  const found = new Map<string, GpoValue>()
  // Applied from the weakest to the strongest, so that each overwrites what came before.
  const weakestFirst = chainOf(unit).flatMap((at) => linkedTo(s, at)).reverse()
  for (const name of weakestFirst) for (const v of s.gpos[name].values) found.set(`${v.key}|${v.name}`.toLowerCase(), v)
  return [...found.values()]
}
