/**
 * Finding out why a computer cannot connect, and Windows Firewall: ipconfig, ping, nslookup, Test-NetConnection and the
 * NetSecurity cmdlets. Every address and rule here is this practice server's own.
 */
import { wildcard } from '../site/psline'
import { DOMAIN, isIp, type FirewallRule, type Server } from './model'
import { resolve } from './network'
import { many, text, type Call, type Cmdlet, type Obj, type Value } from './shell'

export const ADDRESS = '192.168.10.10'
const GATEWAY = '192.168.10.1'

/** What listens on TCP here, by port, and the process that does. */
export const listening: [port: number, process: number][] = [[53, 2840], [88, 712], [135, 936], [389, 712], [445, 4], [3389, 408], [5985, 4]]

/** The other machines that answer, with the TCP ports open on each. Any other address stays silent. */
const others: Record<string, number[]> = {
  [GATEWAY]: [53], '192.168.10.20': [445, 3389, 5985],
  '1.1.1.1': [53, 443], '8.8.8.8': [53, 443], '203.0.113.80': [80, 443],
}
const itself = (ip: string) => ip === ADDRESS || ip === '127.0.0.1' || ip === '::1'

/** The address a name or an address stands for, or nothing when the name is not known. */
function addressOf(server: Server, host: string): string | undefined {
  const name = host.toLowerCase().replace(/\.$/, '')
  if (name === 'localhost') return '::1'
  if (isIp(name) || name === '::1') return name
  return resolve(server, name).filter((r) => r.type === 'A').at(-1)?.data
}
/** How long an answer takes. The server answers itself in less than a millisecond. */
const millis = (ip: string) => (itself(ip) ? 0 : ip.startsWith('192.168.') ? 1 : 14)
const answers = (ip: string) => itself(ip) || ip in others
const opens = (ip: string, port: number) => (itself(ip) ? listening.map(([p]) => p) : others[ip] ?? []).includes(port)

const words = (call: Call) => call.loose.flatMap(many).map(text)

function ipconfig(call: Call) {
  const [asked = ''] = words(call).map((w) => w.toLowerCase())
  const { print, server } = call
  if (asked === '/flushdns') { server.dnsCache = []; return print('', 'Windows IP Configuration', '', 'Successfully flushed the DNS Resolver Cache.') }
  if (asked === '/renew') return print('', 'Windows IP Configuration', '', 'The operation failed as no adapter is in the state permissible for', 'this operation.')
  if (asked && asked !== '/all') return call.fail('Only ipconfig, ipconfig /all, /flushdns and /renew are simulated here.')
  const all = asked === '/all'
  // A label is filled out with dots that stand under one another.
  const line = (label: string, value: string) => `   ${label}${Array.from({ length: 34 - label.length }, (_, i) => ((label.length + i) % 2 ? ' ' : '.')).join('')}: ${value}`.trimEnd()
  print('', 'Windows IP Configuration', '',
    ...(all ? [line('Host Name', 'DC01'), line('Primary Dns Suffix', DOMAIN), line('Node Type', 'Hybrid'), line('IP Routing Enabled', 'No'), line('WINS Proxy Enabled', 'No'), line('DNS Suffix Search List', DOMAIN)] : []),
    '', 'Ethernet adapter Ethernet:', '',
    line('Connection-specific DNS Suffix', ''),
    ...(all ? [line('Description', 'Microsoft Hyper-V Network Adapter'), line('Physical Address', '00-15-5D-0A-0B-0C'), line('DHCP Enabled', 'No'), line('Autoconfiguration Enabled', 'Yes')] : []),
    line('Link-local IPv6 Address', `fe80::215:5dff:fe0a:b0c%4${all ? '(Preferred)' : ''}`),
    line('IPv4 Address', `${ADDRESS}${all ? '(Preferred)' : ''}`),
    line('Subnet Mask', '255.255.255.0'),
    line('Default Gateway', GATEWAY),
    ...(all ? [line('DHCPv6 IAID', '100668765'), line('DHCPv6 Client DUID', '00-01-00-01-2F-0A-1B-2C-00-15-5D-0A-0B-0C'), line('DNS Servers', ADDRESS), line('NetBIOS over Tcpip', 'Enabled')] : []))
}

function ping(call: Call) {
  const [host = '', ...rest] = words(call)
  if (!host || rest.length) return call.fail('Only ping <name or address> is simulated here.')
  const ip = addressOf(call.server, host)
  if (!ip) return call.print(`Ping request could not find host ${host}. Please check the name and try again.`)
  const back = answers(ip), time = millis(ip)
  const reply = !back ? 'Request timed out.' : ip === '::1' ? 'Reply from ::1: time<1ms' : `Reply from ${ip}: bytes=32 time${time ? '=' : '<'}${time || 1}ms TTL=${time > 1 ? 117 : 128}`
  const asked = isIp(host) ? host : `${resolve(call.server, host).filter((r) => r.type === 'A').at(-1)?.name ?? host} [${ip}]`
  call.print('', `Pinging ${asked} with 32 bytes of data:`, reply, reply, reply, reply, '', `Ping statistics for ${ip}:`,
    `    Packets: Sent = 4, Received = ${back ? 4 : 0}, Lost = ${back ? 0 : 4} (${back ? 0 : 100}% loss),`,
    ...(back ? ['Approximate round trip times in milli-seconds:', `    Minimum = ${time}ms, Maximum = ${time}ms, Average = ${time}ms`] : []))
}

function nslookup(call: Call) {
  const [host = '', asked] = words(call)
  if (!host) return call.fail('Only nslookup <name> [server] is simulated here.')
  const server = asked?.toLowerCase() ?? ADDRESS
  const outside = ['1.1.1.1', '8.8.8.8'].includes(server)
  if (!outside && ![ADDRESS, '127.0.0.1', 'dc01', `dc01.${DOMAIN}`].includes(server)) return call.print('DNS request timed out.', '    timeout was 2 seconds.')
  const named = outside ? (server === '1.1.1.1' ? 'one.one.one.one' : 'dns.google') : `dc01.${DOMAIN}`
  const head = [`Server:  ${named}`, `Address:  ${outside ? server : ADDRESS}`, '']
  const inside = Object.keys(call.server.zones).some((z) => host.toLowerCase().endsWith(z)) || !host.includes('.')
  const found = outside && inside ? [] : resolve(call.server, host)
  const ip = found.filter((r) => r.type !== 'CNAME').at(-1)
  if (!ip) return call.print(...head, `*** ${named} can't find ${host}: Non-existent domain`)
  const aliases = found.filter((r) => r.type === 'CNAME').map((r) => r.name)
  call.print(...head, ...(inside ? [] : ['Non-authoritative answer:']),
    ...(ip.type === 'PTR' ? [`Name:    ${ip.data.replace(/\.$/, '')}`, `Address:  ${host}`]
      : [`Name:    ${found.at(-1)!.name}`, `Address:  ${ip.data}`, ...aliases.map((name, i) => `${i ? '\t  ' : 'Aliases:  '}${name}`)]))
}

function testConnection(call: Call): Obj[] {
  const host = text(call.named.computername ?? call.loose[0] ?? 'internetbeacon.msedge.net')
  const port = 'port' in call.named ? Number(text(call.named.port)) : undefined
  if (port !== undefined && !(Number.isInteger(port) && port > 0 && port < 65536)) call.fail('-Port takes a number from 1 to 65535.')
  const ip = addressOf(call.server, host)
  if (!ip) {
    call.print(`WARNING: Name resolution of ${host} failed`)
    return [reached({ ComputerName: host, RemoteAddress: '', InterfaceAlias: '', SourceAddress: '', PingSucceeded: false })]
  }
  const loop = itself(ip) && ip !== ADDRESS
  const from = { InterfaceAlias: loop ? 'Loopback Pseudo-Interface 1' : 'Ethernet', SourceAddress: loop ? ip : ADDRESS }
  const pinged = answers(ip), open = port !== undefined && opens(ip, port)
  // Windows pings as well when the port does not answer, and says so when that gets nothing either.
  if (port !== undefined && !open) call.print(`WARNING: TCP connect to (${ip} : ${port}) failed`)
  if (!open && !pinged) call.print(`WARNING: Ping to ${ip} failed with status: TimedOut`)
  const time = millis(ip)
  return [reached(port !== undefined
    ? { ComputerName: host, RemoteAddress: ip, RemotePort: port, ...from, ...(open ? {} : { PingSucceeded: pinged, 'PingReplyDetails (RTT)': `${pinged ? time : 0} ms` }), TcpTestSucceeded: open }
    : { ComputerName: host, RemoteAddress: ip, ...from, PingSucceeded: pinged, 'PingReplyDetails (RTT)': `${pinged ? time : 0} ms` })]
}
const reached = (props: Obj['props']): Obj => ({ kind: 'TestNet', ref: String(props.ComputerName), props })

/** The rules a lesson looks at. Windows makes many more. */
export function firewallRules(): FirewallRule[] {
  const rule = (name: string, display: string, set: string, protocol: string, port: string, enabled = true, profile = 'Any'): FirewallRule =>
    ({ name, display, set, protocol, port, enabled, profile, direction: 'Inbound', action: 'Allow', remote: 'Any' })
  const sharing = 'File and Printer Sharing', desktop = 'Remote Desktop'
  return [
    rule('ADDS-LDAP-TCP-In', 'Active Directory Domain Controller - LDAP (TCP-In)', 'Active Directory Domain Services', 'TCP', '389'),
    rule('DNSSrv-TCP-In', 'DNS (TCP, Incoming)', 'DNS Service', 'TCP', '53'),
    rule('FPS-SMB-In-TCP', 'File and Printer Sharing (SMB-In)', sharing, 'TCP', '445'),
    rule('FPS-NB_Session-In-TCP', 'File and Printer Sharing (NB-Session-In)', sharing, 'TCP', '139'),
    rule('FPS-ICMP4-ERQ-In', 'File and Printer Sharing (Echo Request - ICMPv4-In)', sharing, 'ICMPv4', 'RPC'),
    rule('RemoteDesktop-UserMode-In-TCP', 'Remote Desktop - User Mode (TCP-In)', desktop, 'TCP', '3389'),
    rule('RemoteDesktop-UserMode-In-UDP', 'Remote Desktop - User Mode (UDP-In)', desktop, 'UDP', '3389'),
    rule('RemoteDesktop-Shadow-In-TCP', 'Remote Desktop - Shadow (TCP-In)', desktop, 'TCP', 'Any'),
    rule('WINRM-HTTP-In-TCP', 'Windows Remote Management (HTTP-In)', 'Windows Remote Management', 'TCP', '5985', true, 'Domain, Private'),
  ]
}
const rules = (server: Server) => server.rules ?? firewallRules()

const ruleObj = (r: FirewallRule): Obj => ({
  kind: 'FirewallRule', ref: r.name, right: ['Enabled', 'Profile', 'Direction', 'Action'],
  props: {
    Name: r.name, DisplayName: r.display, Description: '', DisplayGroup: r.set, Group: r.set, Enabled: r.enabled ? 'True' : 'False', Profile: r.profile, Platform: '{}',
    Direction: r.direction, Action: r.action, EdgeTraversalPolicy: 'Block', LooseSourceMapping: false, LocalOnlyMapping: false, Owner: '', PrimaryStatus: 'OK',
    Status: 'The rule was parsed successfully from the store. (65536)', EnforcementStatus: 'NotApplicable', PolicyStoreSource: 'PersistentStore', PolicyStoreSourceType: 'Local',
    RemoteDynamicKeywordAddresses: '{}', PolicyAppId: '', PackageFamilyName: '',
  },
})
const oneOf = <T extends string>(call: Call, name: string, allowed: readonly T[]): T | undefined => {
  const given = text(call.named[name]).replace(/^\$/, '').toLowerCase()
  if (!given) return undefined
  return allowed.find((a) => a.toLowerCase() === given) ?? call.fail(`-${name} takes ${allowed.join(' or ')} here.`)
}
const noRule = (call: Call, property: string, value: string) => call.fail(`No MSFT_NetFirewallRule objects found with property '${property}' equal to '${value}'.  Verify the value of the property and retry.`)

/** The rules a command names: by -DisplayName or -Name, or handed over by a pipe. */
function named(call: Call): FirewallRule[] {
  let found = rules(call.server)
  if (call.input) found = found.filter((r) => call.input!.some((o) => o.ref === r.name))
  for (const [param, property, of] of [['displayname', 'DisplayName', (r: FirewallRule) => r.display], ['name', 'InstanceID', (r: FirewallRule) => r.name]] as const) {
    const value: Value = call.named[param] ?? (param === 'name' ? call.loose[0] : undefined)
    if (value === undefined) continue
    const fits = wildcard(text(value))
    found = found.filter((r) => fits.test(of(r)))
    if (!found.length && !text(value).includes('*')) noRule(call, property, text(value))
  }
  return found
}
const change = (call: Call, which: FirewallRule[], enabled: boolean) => {
  if (!call.named.displayname && !call.named.name && !call.loose.length && !call.input) call.fail('Name the rule with -DisplayName.')
  call.target = which.map((r) => r.display).join(', ')
  call.server.rules = rules(call.server).map((r) => (which.some((w) => w.name === r.name) ? { ...r, enabled } : r))
}

const profiles = ['Domain', 'Private', 'Public']

export const reachCmdlets: Cmdlet[] = [
  { name: 'ipconfig', params: [], use: 'ipconfig /all', does: 'Shows each network adapter’s address, gateway and DNS server. /flushdns forgets remembered answers.', run: ipconfig },
  { name: 'ping', params: [], use: 'ping <name or address>', does: 'Asks another machine to answer.', run: ping },
  { name: 'nslookup', params: [], use: 'nslookup <name>', does: 'Asks a DNS server for an address.', run: nslookup },
  {
    name: 'Test-NetConnection', params: ['computername', 'port'], use: 'Test-NetConnection <computer> -Port <number>',
    does: 'Tries a machine: a ping, or with -Port a TCP connection.', run: testConnection,
  },
  {
    name: 'Get-NetFirewallProfile', params: ['name'], use: 'Get-NetFirewallProfile', does: 'Shows whether the firewall is on in each profile, and its defaults.',
    run: () => profiles.map((Name): Obj => ({ kind: 'FirewallProfile', ref: Name, right: ['Enabled', 'DefaultInboundAction', 'DefaultOutboundAction'], props: { Name, Enabled: 'True', DefaultInboundAction: 'NotConfigured', DefaultOutboundAction: 'NotConfigured' } })),
  },
  {
    name: 'Get-NetConnectionProfile', params: [], use: 'Get-NetConnectionProfile', does: 'Shows which profile each network is in.',
    run: () => [{ kind: 'ConnectionProfile', ref: 'Ethernet', props: { Name: DOMAIN, InterfaceAlias: 'Ethernet', InterfaceIndex: 4, NetworkCategory: 'DomainAuthenticated', IPv4Connectivity: 'Internet', IPv6Connectivity: 'NoTraffic' } }],
  },
  {
    name: 'Get-NetFirewallRule', params: ['name', 'displayname', 'direction', 'action', 'enabled', 'policystore'], use: 'Get-NetFirewallRule -DisplayName <name>',
    does: 'Lists firewall rules. -Direction, -Action and -Enabled narrow the list.',
    run(call): Obj[] {
      const direction = oneOf(call, 'direction', ['Inbound', 'Outbound']), action = oneOf(call, 'action', ['Allow', 'Block']), enabled = oneOf(call, 'enabled', ['True', 'False'])
      return named(call).filter((r) => (!direction || r.direction === direction) && (!action || r.action === action) && (!enabled || String(r.enabled) === enabled.toLowerCase())).map(ruleObj)
    },
  },
  {
    name: 'Get-NetFirewallPortFilter', params: [], use: 'Get-NetFirewallRule … | Get-NetFirewallPortFilter', does: 'Shows the protocol and ports of the rules piped to it.',
    run(call): Obj[] {
      if (!call.input) call.fail('Pipe the rules into it: Get-NetFirewallRule -DisplayName <name> | Get-NetFirewallPortFilter.')
      return named(call).map((r): Obj => ({ kind: 'PortFilter', ref: r.name, props: { Protocol: r.protocol, LocalPort: r.port, RemotePort: 'Any', IcmpType: r.protocol === 'ICMPv4' ? '8' : 'Any', DynamicTarget: 'Any' } }))
    },
  },
  {
    name: 'New-NetFirewallRule', params: ['displayname', 'direction', 'protocol', 'localport', 'remoteaddress', 'action', 'profile', 'enabled'],
    use: 'New-NetFirewallRule -DisplayName <name> -Direction Inbound -Protocol TCP -LocalPort <port> -Action Allow', does: 'Adds a firewall rule.',
    // As Windows words it: the name it prints after the colon is empty.
    whatIf: () => 'What if: New-NetFirewallRule DisplayName:',
    run(call): Obj[] {
      const display = text(call.named.displayname)
      if (!display) call.fail('Give the rule a name with -DisplayName.')
      const protocol = oneOf(call, 'protocol', ['TCP', 'UDP']), port = text(call.named.localport)
      if (port && !protocol) call.fail('Say which protocol the port belongs to with -Protocol TCP or UDP.')
      const rule: FirewallRule = {
        name: `{practice-${rules(call.server).length + 1}}`, display, set: '', protocol: protocol ?? 'Any', port: port || 'Any',
        enabled: oneOf(call, 'enabled', ['True', 'False']) !== 'False', profile: text(call.named.profile) || 'Any',
        direction: oneOf(call, 'direction', ['Inbound', 'Outbound']) ?? 'Inbound', action: oneOf(call, 'action', ['Allow', 'Block']) ?? 'Allow',
        remote: many(call.named.remoteaddress).map(text).join(', ') || 'Any',
      }
      call.server.rules = [...rules(call.server), rule]
      call.target = display
      return [ruleObj(rule)]
    },
  },
  {
    name: 'Get-NetFirewallAddressFilter', params: [], use: 'Get-NetFirewallRule … | Get-NetFirewallAddressFilter', does: 'Shows which addresses the rules piped to it are for.',
    run(call): Obj[] {
      if (!call.input) call.fail('Pipe the rules into it: Get-NetFirewallRule -DisplayName <name> | Get-NetFirewallAddressFilter.')
      return named(call).map((r): Obj => ({ kind: 'AddressFilter', ref: r.name, props: { LocalAddress: 'Any', RemoteAddress: r.remote } }))
    },
  },
  {
    name: 'Set-NetFirewallRule', params: ['name', 'displayname', 'remoteaddress', 'enabled'], use: 'Set-NetFirewallRule -DisplayName <name> -RemoteAddress <address>',
    does: 'Changes which addresses a rule is for, or switches it with -Enabled True or False.',
    run(call) {
      const enabled = oneOf(call, 'enabled', ['True', 'False']), remote = many(call.named.remoteaddress).map(text).join(', ')
      if (!enabled && !remote) call.fail('Only -RemoteAddress and -Enabled can be changed here.')
      if (!call.named.displayname && !call.named.name && !call.loose.length && !call.input) call.fail('Name the rule with -DisplayName.')
      const which = named(call)
      call.target = which.map((r) => r.display).join(', ')
      call.server.rules = rules(call.server).map((r) => (which.some((w) => w.name === r.name) ? { ...r, ...(remote && { remote }), ...(enabled && { enabled: enabled === 'True' }) } : r))
    },
  },
  ...(['Enable', 'Disable'] as const).map((verb): Cmdlet => ({
    name: `${verb}-NetFirewallRule`, params: ['name', 'displayname'], use: `${verb}-NetFirewallRule -DisplayName <name>`, does: `${verb === 'Enable' ? 'Switches' : 'Turns off'} a firewall rule${verb === 'Enable' ? ' on' : ''}.`,
    run: (call) => change(call, named(call), verb === 'Enable'),
  })),
]
