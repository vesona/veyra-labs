/** The DnsServer and DhcpServer cmdlets the jobs need, and Resolve-DnsName to try a name. */
import { clientCache } from './computer'
import { DOMAIN, isIp, num, type DhcpOptions, type DhcpScope, type DnsRecord, type Server } from './model'
import { many, text, type Call, type Cmdlet, type Obj, type Value } from './shell'

const zone = (call: Call, value: Value): string => {
  const name = text(value).toLowerCase().replace(/\.$/, '')
  return Object.keys(call.server.zones).find((z) => z === name) ?? call.fail(`The zone ${text(value) || '(none given)'} was not found on server DC01. Give it with -ZoneName.`)
}
const recordObj = (r: DnsRecord): Obj => ({ kind: 'DnsRecord', ref: r.name, props: { HostName: r.name, RecordType: r.type, RecordData: r.data } })
const dotted = (host: string) => `${host.toLowerCase().replace(/\.$/, '')}.`
const hostName = (value: Value, z: string) => {
  const name = text(value).toLowerCase().replace(/\.$/, '')
  return name === z ? '@' : name.endsWith(`.${z}`) ? name.slice(0, -z.length - 1) : name
}
const reverseOf = (ip: string) => ({ zone: `${ip.split('.').slice(0, 3).reverse().join('.')}.in-addr.arpa`, name: ip.split('.')[3] })

function add(call: Call, z: string, record: DnsRecord) {
  const records = call.server.zones[z]
  if (!record.name) call.fail('Give the name with -Name.')
  const same = records.filter((r) => r.name.toLowerCase() === record.name.toLowerCase())
  if (same.some((r) => r.type === record.type && r.data === record.data) || (record.type === 'CNAME' ? same.length : same.some((r) => r.type === 'CNAME'))) {
    call.fail(`Failed to create resource record ${record.name} in zone ${z}: a record with that name already exists.`)
  }
  records.push(record)
}

function addA(call: Call, z: string, name: Value, address: Value, ptr: boolean) {
  const ip = text(address)
  if (!isIp(ip)) call.fail('Give the address with -IPv4Address.')
  add(call, z, { name: hostName(name, z), type: 'A', data: ip })
  if (!ptr) return
  const back = reverseOf(ip)
  if (!call.server.zones[back.zone]) call.print(`WARNING: No reverse lookup zone ${back.zone} on this server, so no PTR record was made.`)
  else add(call, back.zone, { name: back.name, type: 'PTR', data: dotted(`${hostName(name, z)}.${z}`) })
}

/** The answer to a name, as this server would give it. */
export function resolve(server: Server, asked: string, seen = 0): DnsRecord[] {
  const name = asked.toLowerCase().replace(/\.$/, '')
  if (isIp(name)) {
    const back = reverseOf(name)
    return (server.zones[back.zone] ?? []).filter((r) => r.name === back.name && r.type === 'PTR').map((r) => ({ ...r, name: `${back.name}.${back.zone}` }))
  }
  const full = name.includes('.') ? name : `${name}.${DOMAIN}`
  const z = Object.keys(server.zones).find((each) => full === each || full.endsWith(`.${each}`))
  // A name outside the company is asked of the forwarder. Only the router answers on this network.
  if (!z) return server.forwarders.includes('192.168.10.1') && full.includes('.') ? [{ name: full, type: 'A', data: '203.0.113.80' }] : []
  const found = server.zones[z].filter((r) => r.name === hostName(full, z) && (r.type === 'A' || r.type === 'CNAME'))
  return found.flatMap((r) => [{ ...r, name: full }, ...(r.type === 'CNAME' && seen < 5 ? resolve(server, r.data, seen + 1) : [])])
}

const answerView = ['Name', 'Type', 'TTL', 'Section']
const answer = (r: DnsRecord): Obj => {
  const held = r.type === 'A' ? 'IPAddress' : 'NameHost'
  return { kind: 'DnsAnswer', ref: r.name, view: [...answerView, held], ...(held === 'NameHost' ? { widths: [30, 6, 5, 10] } : {}), props: { Name: r.name, Type: r.type, TTL: '3600', Section: 'Answer', [held]: r.data.replace(/\.$/, '') } }
}
/** The mail servers of the outside names a lesson asks about, as these domains publish them. */
const mail: Record<string, [server: string, preference: number][]> = {
  'gmail.com': [['gmail-smtp-in.l.google.com', 5], ...[1, 2, 3, 4].map((n): [string, number] => [`alt${n}.gmail-smtp-in.l.google.com`, (n + 1) * 10 - 10])],
  'microsoft.com': [['microsoft-com.mail.protection.outlook.com', 10]],
}
const mailOf = (call: Call, name: string): Obj[] => (mail[name] ?? call.fail(`${name} : The mail records of this name are not simulated here. Those of gmail.com and microsoft.com are.`))
  .map(([server, preference]) => ({ kind: 'DnsAnswer', ref: name, view: [...answerView, 'NameExchange', 'Preference'], widths: [40, 6, 5, 10, 41, 12], left: ['Preference'], props: { Name: name, Type: 'MX', TTL: '3600', Section: 'Answer', NameExchange: server, Preference: preference } }))

const scopeObj = (s: DhcpScope): Obj => ({ kind: 'DhcpScope', ref: s.id, props: { ScopeId: s.id, SubnetMask: s.mask, Name: s.name, State: s.active ? 'Active' : 'Inactive', StartRange: s.start, EndRange: s.end, LeaseDuration: `${s.leaseDays}.00:00:00` } })
const scope = (call: Call): DhcpScope => {
  const id = text(call.named.scopeid ?? call.loose[0] ?? call.input?.[0])
  return call.server.scopes.find((s) => s.id === id) ?? call.fail(`Failed to get scope ${id || '(none given)'} on DHCP server DC01. A scope is named by its network address, for example 192.168.10.0.`)
}
const network = (ip: string, mask: string) => ip.split('.').map((part, i) => Number(part) & Number(mask.split('.')[i])).join('.')
const inScope = (call: Call, s: DhcpScope, ip: string, what: string) => {
  if (!isIp(ip) || network(ip, s.mask) !== s.id) call.fail(`${what} ${ip || '(none given)'} is not in the subnet of scope ${s.id}.`)
  return ip
}
const state = (call: Call, value: Value) => (/^active$/i.test(text(value)) ? true : /^inactive$/i.test(text(value)) ? false : call.fail('-State is Active or InActive.'))
const days = (call: Call, value: Value) => {
  const found = /^(\d+)\.\d{1,2}:\d{2}(:\d{2})?$/.exec(text(value))
  return found ? Number(found[1]) : call.fail('Give the lease time as days.hours:minutes, for example 8.00:00:00.')
}

export const networkCmdlets: Cmdlet[] = [
  {
    name: 'Get-DnsServerZone', params: ['name'], use: 'Get-DnsServerZone', does: 'Lists the DNS zones this server holds.',
    run: ({ server }) => Object.keys(server.zones).map((z): Obj => ({ kind: 'DnsZone', ref: z, props: { ZoneName: z, ZoneType: 'Primary', IsDsIntegrated: true, IsReverseLookupZone: z.endsWith('.arpa') } })),
  },
  {
    name: 'Get-DnsServerResourceRecord', params: ['zonename', 'name', 'rrtype'], use: 'Get-DnsServerResourceRecord -ZoneName corp.example', does: 'Lists the records in a zone. -Name and -RRType narrow it.',
    run(call) {
      const z = zone(call, call.named.zonename ?? call.loose[0])
      const name = 'name' in call.named ? hostName(call.named.name, z) : undefined
      const type = text(call.named.rrtype).toUpperCase()
      const found = call.server.zones[z].filter((r) => (name === undefined || r.name === name) && (!type || r.type === type))
      if (!found.length && name !== undefined) call.fail(`Failed to get ${name} record in ${z} zone on DC01 server.`)
      return found.map(recordObj)
    },
  },
  {
    name: 'Add-DnsServerResourceRecordA', params: ['zonename', 'name', 'ipv4address'], switches: ['createptr'], use: 'Add-DnsServerResourceRecordA -ZoneName <zone> -Name <host> -IPv4Address <ip>', does: 'Adds an address record. -CreatePtr adds the reverse record too.',
    run: (call) => addA(call, zone(call, call.named.zonename), call.named.name, call.named.ipv4address, 'createptr' in call.named),
  },
  {
    name: 'Add-DnsServerResourceRecordCName', params: ['zonename', 'name', 'hostnamealias'], use: 'Add-DnsServerResourceRecordCName -ZoneName <zone> -Name <alias> -HostNameAlias <full name>', does: 'Adds an alias: one name that points at another.',
    run(call) {
      const z = zone(call, call.named.zonename)
      const target = text(call.named.hostnamealias)
      if (!target.includes('.')) call.fail('-HostNameAlias takes the full name, for example app01.corp.example.')
      add(call, z, { name: hostName(call.named.name, z), type: 'CNAME', data: dotted(target) })
    },
  },
  {
    name: 'Add-DnsServerResourceRecordPtr', params: ['zonename', 'name', 'ptrdomainname'], use: 'Add-DnsServerResourceRecordPtr -ZoneName <reverse zone> -Name <last number> -PtrDomainName <full name>', does: 'Adds a reverse record: from an address back to a name.',
    run(call) {
      const z = zone(call, call.named.zonename)
      const target = text(call.named.ptrdomainname)
      if (!target.includes('.')) call.fail('-PtrDomainName takes the full name.')
      add(call, z, { name: text(call.named.name), type: 'PTR', data: dotted(target) })
    },
  },
  {
    name: 'Add-DnsServerResourceRecord', params: ['zonename', 'name', 'ipv4address', 'hostnamealias', 'ptrdomainname'], switches: ['a', 'cname', 'ptr', 'createptr'], use: 'Add-DnsServerResourceRecord -ZoneName <zone> -A -Name <host> -IPv4Address <ip>', does: 'Adds a record of the kind named by -A, -CName or -Ptr.',
    run(call) {
      const z = zone(call, call.named.zonename), n = call.named
      if ('a' in n) addA(call, z, n.name, n.ipv4address, 'createptr' in n)
      else if ('cname' in n) add(call, z, { name: hostName(n.name, z), type: 'CNAME', data: dotted(text(n.hostnamealias)) })
      else if ('ptr' in n) add(call, z, { name: text(n.name), type: 'PTR', data: dotted(text(n.ptrdomainname)) })
      else call.fail('Say the kind of record with -A, -CName or -Ptr.')
    },
  },
  {
    name: 'Remove-DnsServerResourceRecord', params: ['zonename', 'name', 'rrtype', 'recorddata'], use: 'Remove-DnsServerResourceRecord -ZoneName <zone> -Name <name> -RRType A', does: 'Removes a record. -RecordData picks one of several.',
    run(call) {
      const z = zone(call, call.named.zonename ?? call.loose[0])
      const piped = call.input?.map((o) => ({ name: o.ref, type: text(o.props.RecordType as Value), data: text(o.props.RecordData as Value) }))
      const name = piped ? undefined : hostName(call.named.name, z), type = text(call.named.rrtype).toUpperCase(), data = text(call.named.recorddata).toLowerCase()
      const gone = call.server.zones[z].filter((r) => piped ? piped.some((p) => p.name === r.name && p.type === r.type && p.data === r.data) : r.name === name && r.type === type && (!data || r.data.toLowerCase().replace(/\.$/, '') === data.replace(/\.$/, '')))
      if (!gone.length) call.fail(`Failed to remove the record: none matches in zone ${z}. -Name and -RRType say which.`)
      call.server.zones[z] = call.server.zones[z].filter((r) => !gone.includes(r))
    },
  },
  {
    name: 'Add-DnsServerPrimaryZone', params: ['networkid', 'name', 'replicationscope', 'zonefile', 'dynamicupdate'], use: 'Add-DnsServerPrimaryZone -NetworkID 192.168.10.0/24 -ReplicationScope Domain', does: 'Creates a zone. -NetworkID makes a reverse lookup zone.',
    run(call) {
      const net = text(call.named.networkid)
      const name = net ? `${net.split('/')[0].split('.').slice(0, 3).reverse().join('.')}.in-addr.arpa` : text(call.named.name).toLowerCase()
      if (!name) call.fail('Give -Name or -NetworkID.')
      if (!('replicationscope' in call.named) && !('zonefile' in call.named)) call.fail('Give -ReplicationScope Domain, or -ZoneFile.')
      if (call.server.zones[name]) call.fail(`Failed to create zone ${name}: it already exists.`)
      call.server.zones[name] = []
    },
  },
  {
    name: 'Get-DnsServerForwarder', params: [], use: 'Get-DnsServerForwarder', does: 'Shows where the server sends names it does not hold itself.',
    run: ({ server }) => [{ kind: 'Forwarder', ref: 'forwarder', props: { UseRootHint: true, Timeout: 3, IPAddress: server.forwarders } }],
  },
  ...(['Set', 'Add', 'Remove'] as const).map((verb): Cmdlet => ({
    name: `${verb}-DnsServerForwarder`, params: ['ipaddress'], use: `${verb}-DnsServerForwarder -IPAddress <ip>`, does: verb === 'Set' ? 'Replaces the whole list of forwarders.' : `${verb}s a forwarder.`,
    run(call) {
      const given = many(call.named.ipaddress ?? call.loose[0]).map(text)
      if (!given.length || !given.every(isIp)) call.fail('Give the address with -IPAddress.')
      const had = call.server.forwarders.filter((f) => !given.includes(f))
      call.server.forwarders = verb === 'Set' ? given : verb === 'Add' ? [...had, ...given] : had
    },
  })),
  {
    name: 'Resolve-DnsName', params: ['name', 'type', 'server'], use: 'Resolve-DnsName <name>', does: 'Asks a DNS server for a name, or for the name behind an address. -Type MX asks where mail goes; -Server picks whom to ask.',
    run(call) {
      const name = text(call.named.name ?? call.loose[0]).toLowerCase().replace(/\.$/, '')
      if (!name) call.fail('Give the name.')
      const type = text(call.named.type).toUpperCase()
      if (type && type !== 'A' && type !== 'MX') call.fail(`Asking for ${type} records is not simulated here. -Type A and -Type MX are.`)
      const server = text(call.named.server).toLowerCase().replace(/\.$/, '')
      const open = ['1.1.1.1', '8.8.8.8'].includes(server)
      if (server && !open && !['192.168.10.10', '127.0.0.1', 'dc01', `dc01.${DOMAIN}`].includes(server)) {
        call.fail(`${name} : This operation returned because the timeout period expired`)
      }
      const inside = Object.keys(call.server.zones).some((z) => name === z || name.endsWith(`.${z}`)) || !name.includes('.')
      // A public server knows nothing of the company's own names.
      const found = open && inside ? [] : type === 'MX' ? mailOf(call, name) : resolve(call.server, name).map(answer)
      if (!found.length) call.fail(`${name} : DNS name does not exist`)
      // Only what this computer asked its own server is remembered.
      if (!server) {
        const had = (call.server.dnsCache ?? clientCache()).filter((c) => !found.some((o) => c.name === o.ref && c.type === o.props.Type))
        call.server.dnsCache = [...had, ...found.map((o) => ({ name: o.ref, type: o.props.Type as 'A', data: String(o.props.IPAddress ?? o.props.NameHost ?? o.props.NameExchange), ttl: 3600 }))]
      }
      if (found[0].props.Type !== 'CNAME') return found
      return found.map((o): Obj => (o.props.Type !== 'A' ? o : { ...o, listed: [['Name', 'Name'], ['QueryType', 'Type'], ['TTL', 'TTL'], ['Section', 'Section'], ['IP4Address', 'IPAddress']] }))
    },
  },
  { name: 'Clear-DnsServerCache', params: [], use: 'Clear-DnsServerCache', does: 'Empties the answers the DNS server has remembered.', run: () => {} },

  {
    name: 'Get-DhcpServerv4Scope', params: ['scopeid'], use: 'Get-DhcpServerv4Scope', does: 'Lists the DHCP scopes (the address ranges this server hands out).',
    run: (call) => ('scopeid' in call.named || call.loose.length ? [scopeObj(scope(call))] : call.server.scopes.map(scopeObj)),
  },
  {
    name: 'Add-DhcpServerv4Scope', params: ['name', 'startrange', 'endrange', 'subnetmask', 'state', 'leaseduration', 'description'], use: 'Add-DhcpServerv4Scope -Name <name> -StartRange <ip> -EndRange <ip> -SubnetMask <mask>', does: 'Creates a scope. It is active unless -State InActive.',
    run(call) {
      const { named } = call
      const start = text(named.startrange), end = text(named.endrange), mask = text(named.subnetmask), name = text(named.name)
      if (!name || !isIp(start) || !isIp(end) || !isIp(mask) || num(start) > num(end) || network(start, mask) !== network(end, mask)) call.fail('Give -Name, -StartRange, -EndRange and -SubnetMask, with the range inside one subnet.')
      const id = network(start, mask)
      if (call.server.scopes.some((s) => s.id === id)) call.fail(`Failed to add scope ${id} on DHCP server DC01: it already exists.`)
      call.server.scopes.push({ id, name, start, end, mask, active: 'state' in named ? state(call, named.state) : true, exclusions: [], reservations: [], leaseDays: 'leaseduration' in named ? days(call, named.leaseduration) : 8 })
    },
  },
  {
    name: 'Set-DhcpServerv4Scope', params: ['scopeid', 'name', 'startrange', 'endrange', 'state', 'leaseduration'], use: 'Set-DhcpServerv4Scope -ScopeId <network>', does: 'Changes a scope: -State, -StartRange with -EndRange, -LeaseDuration.',
    run(call) {
      const s = scope(call), { named } = call
      if (('startrange' in named) !== ('endrange' in named)) call.fail('Give -StartRange and -EndRange together.')
      if ('startrange' in named) {
        const start = inScope(call, s, text(named.startrange), 'StartRange'), end = inScope(call, s, text(named.endrange), 'EndRange')
        if (num(start) > num(end)) call.fail('StartRange is above EndRange.')
        s.start = start; s.end = end
      }
      if ('name' in named) s.name = text(named.name)
      if ('state' in named) s.active = state(call, named.state)
      if ('leaseduration' in named) s.leaseDays = days(call, named.leaseduration)
    },
  },
  {
    name: 'Remove-DhcpServerv4Scope', params: ['scopeid'], use: 'Remove-DhcpServerv4Scope -ScopeId <network>', does: 'Deletes a scope and all its settings.',
    run(call) {
      const s = scope(call)
      call.server.scopes = call.server.scopes.filter((x) => x !== s)
    },
  },
  {
    name: 'Add-DhcpServerv4ExclusionRange', params: ['scopeid', 'startrange', 'endrange'], use: 'Add-DhcpServerv4ExclusionRange -ScopeId <network> -StartRange <ip> -EndRange <ip>', does: 'Keeps a run of addresses in a scope from being handed out.',
    run(call) {
      const s = scope(call)
      const start = inScope(call, s, text(call.named.startrange), 'StartRange'), end = inScope(call, s, text(call.named.endrange), 'EndRange')
      if (num(start) > num(end)) call.fail('StartRange is above EndRange.')
      s.exclusions.push([start, end])
    },
  },
  {
    name: 'Get-DhcpServerv4ExclusionRange', params: ['scopeid'], use: 'Get-DhcpServerv4ExclusionRange -ScopeId <network>', does: 'Lists the excluded runs, of every scope when none is named.',
    run: (call) => (call.input ? call.server.scopes.filter((s) => call.input!.some((o) => o.ref === s.id)) : 'scopeid' in call.named ? [scope(call)] : call.server.scopes)
      .flatMap((s) => s.exclusions.map(([a, b]): Obj => ({ kind: 'DhcpExclusion', ref: a, props: { ScopeId: s.id, StartRange: a, EndRange: b } }))),
  },
  {
    name: 'Set-DhcpServerv4OptionValue', params: ['scopeid', 'router', 'dnsserver', 'dnsdomain', 'optionid', 'value'], use: 'Set-DhcpServerv4OptionValue -ScopeId <network> -Router <ip> -DnsServer <ip> -DnsDomain <name>', does: 'Sets what clients are told along with their address. Without -ScopeId it is for every scope that has no value of its own.',
    run(call) {
      const { named } = call
      const s = 'scopeid' in named || call.input ? scope(call) : undefined
      const options: DhcpOptions = s ?? (call.server.dhcpOptions ??= {})
      const option = Number(text(named.optionid)), value = many(named.value).map(text)
      const router = text(named.router ?? (option === 3 ? value : undefined))
      const dns = many(named.dnsserver ?? (option === 6 ? value : undefined)).map(text)
      const domain = text(named.dnsdomain ?? (option === 15 ? value : undefined))
      if (!router && !dns.length && !domain) call.fail('Give -Router, -DnsServer or -DnsDomain.')
      if (router && !isIp(router)) call.fail(`Router ${router} is not an IPv4 address.`)
      if (router) options.router = s ? inScope(call, s, router, 'Router') : router
      if (dns.length) {
        // Windows checks that each address answers as a DNS server, unless -Force is given.
        if (!dns.every(isIp) || (!('force' in named) && dns.some((d) => d !== '192.168.10.10'))) call.fail(`${dns.join(', ')} is not a valid DNS server.`)
        options.dns = dns
      }
      if (domain) options.domain = domain
    },
  },
  {
    name: 'Get-DhcpServerv4OptionValue', params: ['scopeid'], use: 'Get-DhcpServerv4OptionValue -ScopeId <network>', does: 'Shows the options of a scope. Without -ScopeId it shows those of the whole server.',
    run(call) {
      const s: DhcpOptions = 'scopeid' in call.named || call.input ? scope(call) : call.server.dhcpOptions ?? {}
      return ([[3, 'Router', s.router], [6, 'DNS Servers', s.dns], [15, 'DNS Domain Name', s.domain]] as const).filter(([, , v]) => v).map(([id, name, v]): Obj => ({ kind: 'DhcpOption', ref: name, props: { OptionId: id, Name: name, Value: v } }))
    },
  },
  {
    name: 'Add-DhcpServerv4Reservation', params: ['scopeid', 'ipaddress', 'clientid', 'name', 'description'], use: 'Add-DhcpServerv4Reservation -ScopeId <network> -IPAddress <ip> -ClientId <mac>', does: 'Gives one device, named by its hardware address, the same address every time.',
    run(call) {
      const s = scope(call)
      const ip = inScope(call, s, text(call.named.ipaddress), 'IPAddress')
      // Windows Server 2008 R2 on refuses this, also for an address the subnet holds: https://learn.microsoft.com/troubleshoot/windows-server/networking/cant-add-dhcp-reservation
      if (num(ip) < num(s.start) || num(ip) > num(s.end)) call.fail(`Failed to add reservation ${ip}: it is outside the range of scope ${s.id}, ${s.start} to ${s.end}.`)
      const clientId = text(call.named.clientid).toLowerCase().replace(/[:.]/g, '-')
      if (!/^([0-9a-f]{2}-){5}[0-9a-f]{2}$/.test(clientId)) call.fail('-ClientId is the hardware address, for example 00-1A-4B-00-00-50.')
      if (s.reservations.some((r) => r.ip === ip || r.clientId === clientId)) call.fail('The address or the client already has a reservation.')
      s.reservations.push({ ip, clientId, name: text(call.named.name) })
    },
  },
  {
    name: 'Get-DhcpServerv4Reservation', params: ['scopeid'], use: 'Get-DhcpServerv4Reservation -ScopeId <network>', does: 'Lists reservations.',
    run: (call) => scope(call).reservations.map((r): Obj => ({ kind: 'DhcpReservation', ref: r.ip, props: { IPAddress: r.ip, ClientId: r.clientId, Name: r.name } })),
  },
]
