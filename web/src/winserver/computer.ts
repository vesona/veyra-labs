/**
 * Commands that look at the computer itself: its services, connections, name settings, tickets and the few files and
 * folders Windows makes. Output follows Windows Server 2025. The values are this practice server's.
 */
import { DOMAIN, type Server } from './model'
import { many, text, type Call, type Cmdlet, type Obj } from './shell'

export const HOME = 'C:\\Users\\Administrator'
const ADDRESS = '192.168.10.10'

/** The hosts file as Windows installs it: comments only. */
const HOSTS = `# Copyright (c) 1993-2009 Microsoft Corp.
#
# This is a sample HOSTS file used by Microsoft TCP/IP for Windows.
#
# This file contains the mappings of IP addresses to host names. Each
# entry should be kept on an individual line. The IP address should
# be placed in the first column followed by the corresponding host name.
# The IP address and the host name should be separated by at least one
# space.
#
# Additionally, comments (such as these) may be inserted on individual
# lines or following the machine name denoted by a '#' symbol.
#
# For example:
#
#      102.54.94.97     rhino.acme.com          # source server
#       38.25.63.10     x.acme.com              # x client host

# localhost name resolution is handled within DNS itself.
#	127.0.0.1       localhost
#	::1             localhost`

/** What a domain controller has already looked up when a lesson starts. */
export const clientCache = (): NonNullable<Server['dnsCache']> => ['dc01', 'app01'].map((host, i) => ({ name: `${host}.${DOMAIN}`, type: 'A', data: `192.168.10.${(i + 1) * 10}`, ttl: 1200 }))

/** The services a lesson can ask about. A domain controller has many more. */
const services: [name: string, display: string][] = [
  ['DHCPServer', 'DHCP Server'], ['DNS', 'DNS Server'], ['Kdc', 'Kerberos Key Distribution Center'], ['LanmanServer', 'Server'],
  ['LanmanWorkstation', 'Workstation'], ['Netlogon', 'Netlogon'], ['NTDS', 'Active Directory Domain Services'], ['W32Time', 'Windows Time'],
]
const serviceObj = ([name, display]: [string, string]): Obj => ({ kind: 'Service', ref: name, view: ['Status', 'Name', 'DisplayName'], widths: [8, 18], props: { Status: 'Running', Name: name, DisplayName: display } })

/** What listens on TCP, by port, and the process that does. */
const listening: [port: number, process: number][] = [[53, 2840], [88, 712], [135, 936], [389, 712], [445, 4], [3389, 408]]

const tickets = (server: string, flags: string, n: number) => [
  `#${n}>     Client: Administrator @ ${DOMAIN.toUpperCase()}`,
  `        Server: ${server} @ ${DOMAIN.toUpperCase()}`,
  '        KerbTicket Encryption Type: AES-256-CTS-HMAC-SHA1-96',
  `        Ticket Flags ${flags}`,
  '        Start Time: 12/29/2026 9:00:00 (local)',
  '        End Time:   12/29/2026 19:00:00 (local)',
  '        Renew Time: 1/5/2027 9:00:00 (local)',
  '        Session Key Type: AES-256-CTS-HMAC-SHA1-96',
  `        Cache Flags: ${n ? '0' : '0x1 -> PRIMARY'}`,
  `        Kdc Called: DC01.${DOMAIN}`,
  '',
]

const only = (call: Call, value: string, wanted: string, what: string) => { if (value.toLowerCase() !== wanted.toLowerCase()) call.fail(what) }

export const computerCmdlets: Cmdlet[] = [
  {
    name: 'Get-CimInstance', params: ['classname'], use: 'Get-CimInstance Win32_ComputerSystem', does: 'Shows facts about the computer, such as whether it is in a domain.',
    run(call): Obj[] {
      only(call, text(call.named.classname ?? call.loose[0]), 'Win32_ComputerSystem', 'Only the class Win32_ComputerSystem is simulated on this server.')
      return [{
        kind: 'Computer', ref: 'DC01', view: ['Name', 'PrimaryOwnerName', 'Domain', 'TotalPhysicalMemory', 'Model', 'Manufacturer'],
        props: { Name: 'DC01', PrimaryOwnerName: 'Windows User', Domain: DOMAIN, TotalPhysicalMemory: 4294496256, Model: 'Virtual Machine', Manufacturer: 'Microsoft Corporation', PartOfDomain: true },
      }]
    },
  },
  {
    name: 'Get-Service', params: ['name'], use: 'Get-Service <name>', does: `Shows a service. Simulated: ${services.map(([n]) => n).join(', ')}.`,
    run(call): Obj[] {
      const names = many(call.named.name ?? call.loose[0]).map(text)
      if (!names.length) call.fail(`Name the service. This server simulates: ${services.map(([n]) => n).join(', ')}.`)
      return names.map((name) => serviceObj(services.find(([n]) => n.toLowerCase() === name.toLowerCase())
        ?? call.fail(`Cannot find any service with service name '${name}'.\nThis server simulates only: ${services.map(([n]) => n).join(', ')}.`)))
    },
  },
  {
    name: 'Get-NetTCPConnection', params: ['state', 'localport'], use: 'Get-NetTCPConnection -State Listen', does: 'Lists the TCP ports the server listens on. -LocalPort picks one.',
    run(call): Obj[] {
      if ('state' in call.named) only(call, text(call.named.state), 'Listen', 'Only listening connections are simulated: -State Listen.')
      const port = 'localport' in call.named ? Number(text(call.named.localport)) : undefined
      const found = listening.filter(([p]) => port === undefined || p === port)
      if (!found.length) call.fail(`No MSFT_NetTCPConnection objects found with property 'LocalPort' equal to '${port}'.  Verify the value of the property and retry.`)
      return found.map(([p, process]): Obj => ({
        kind: 'Tcp', ref: String(p), view: ['LocalAddress', 'LocalPort', 'RemoteAddress', 'RemotePort', 'State', 'AppliedSetting', 'OwningProcess'],
        props: { LocalAddress: '::', LocalPort: p, RemoteAddress: '::', RemotePort: 0, State: 'Listen', AppliedSetting: '', OwningProcess: process },
      }))
    },
  },
  {
    name: 'Get-DnsClientServerAddress', params: ['interfacealias', 'addressfamily'], use: 'Get-DnsClientServerAddress -AddressFamily IPv4', does: 'Shows which DNS servers this computer asks.',
    run(call): Obj[] {
      only(call, text(call.named.addressfamily), 'IPv4', 'Only IPv4 is simulated here: add -AddressFamily IPv4.')
      return ([['Ethernet', 4, `{${ADDRESS}}`], ['Loopback Pseudo-Interface 1', 1, '{}']] as const).map(([alias, index, servers]): Obj => ({
        kind: 'DnsClient', ref: alias, titles: { InterfaceIndex: 'Interface\nIndex', AddressFamily: 'Address\nFamily' }, view: ['InterfaceAlias', 'InterfaceIndex', 'AddressFamily', 'ServerAddresses'],
        props: { InterfaceAlias: alias, InterfaceIndex: index, AddressFamily: 'IPv4', ServerAddresses: servers },
      }))
    },
  },
  {
    name: 'Get-DnsClientCache', params: ['entry'], use: 'Get-DnsClientCache', does: 'Shows the answers this computer remembers.',
    run(call): Obj[] {
      const wanted = text(call.named.entry ?? call.loose[0]).toLowerCase()
      const found = (call.server.dnsCache ?? clientCache()).filter((r) => !wanted || r.name.toLowerCase() === wanted)
      if (wanted && !found.length) call.fail(`No MSFT_DNSClientCache objects found with property 'Entry' equal to '${wanted}'.  Verify the value of the property and retry.`)
      return found.map((r): Obj => ({
        kind: 'DnsCache', ref: r.name, titles: { RecordType: 'Record\nType', TimeToLive: 'TimeTo\nLive', DataLength: 'Data\nLength' }, view: ['Entry', 'RecordName', 'RecordType', 'Status', 'Section', 'TimeToLive', 'DataLength', 'Data'],
        props: { Entry: r.name, RecordName: r.name, RecordType: r.type, Status: 'Success', Section: 'Answer', TimeToLive: r.ttl, DataLength: r.type === 'A' ? 4 : 8, Data: r.data },
      }))
    },
  },
  { name: 'Clear-DnsClientCache', params: [], use: 'Clear-DnsClientCache', does: 'Empties the answers this computer remembers.', run: ({ server }) => { server.dnsCache = [] } },
  {
    name: 'Get-Content', params: ['path'], use: 'Get-Content C:\\Windows\\System32\\drivers\\etc\\hosts', does: 'Reads a file. Only the hosts file is simulated.',
    run(call): Obj[] {
      const path = text(call.named.path ?? call.loose[0]).replace(/\//g, '\\')
      only(call, path, 'C:\\Windows\\System32\\drivers\\etc\\hosts', 'Only the hosts file, C:\\Windows\\System32\\drivers\\etc\\hosts, is simulated on this server.')
      return HOSTS.split('\n').map((line): Obj => ({ kind: 'Text', ref: line, props: { Length: line.length } }))
    },
  },
  {
    name: 'klist', params: [], use: 'klist', does: 'Lists your Kerberos tickets.',
    run({ loose, print, fail }) {
      if (loose.length) fail('Only plain klist is simulated, which lists the tickets.')
      print('', 'Current LogonId is 0:0x5f2e1', '', 'Cached Tickets: (2)', '',
        ...tickets(`krbtgt/${DOMAIN.toUpperCase()}`, '0x40e10000 -> forwardable renewable initial pre_authent name_canonicalize', 0),
        ...tickets(`ldap/DC01.${DOMAIN}`, '0x40a50000 -> forwardable renewable pre_authent ok_as_delegate name_canonicalize', 1))
    },
  },
]

/** What whoami /groups shows for the domain's Administrator, signed in with an elevated window. */
export function groupTable(): string[] {
  const sid = (rid: number) => `S-1-5-21-1004336348-1177238915-682003330-${rid}`
  const on = 'Mandatory group, Enabled by default, Enabled group'
  const rows = [
    ['Everyone', 'Well-known group', 'S-1-1-0', on],
    ['BUILTIN\\Administrators', 'Alias', 'S-1-5-32-544', `${on}, Group owner`],
    ['BUILTIN\\Users', 'Alias', 'S-1-5-32-545', on],
    ['NT AUTHORITY\\INTERACTIVE', 'Well-known group', 'S-1-5-4', on],
    ['NT AUTHORITY\\Authenticated Users', 'Well-known group', 'S-1-5-11', on],
    ['CORP\\Domain Admins', 'Group', sid(512), on],
    ['CORP\\Domain Users', 'Group', sid(513), on],
    ['Mandatory Label\\High Mandatory Level', 'Label', 'S-1-16-12288', ''],
  ]
  const titles = ['Group Name', 'Type', 'SID', 'Attributes']
  const widths = titles.map((t, i) => Math.max(t.length, ...rows.map((r) => r[i].length)))
  const line = (cells: string[]) => cells.map((c, i) => c.padEnd(widths[i])).join(' ').trimEnd()
  return ['', 'GROUP INFORMATION', '-----------------', '', line(titles), line(widths.map((w) => '='.repeat(w))), ...rows.map(line)]
}
