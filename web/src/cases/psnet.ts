/** The server's network questions, asked the PowerShell way, and sc.exe. All read from the same site as ping and ipconfig. */
import { addressFault, addressOf, reaches, setService, type Service, type Site } from '../site/model'
import { passes, IN_USE } from '../site/hostFirewall'
import type { Args } from '../site/psline'
import { dnsOf, lookUp, routerOf, serviceNames } from './clinicSite'

type Result = { site: Site; out: string[] }

export const netParams: Record<string, [string[], string[]?]> = {
  'test-netconnection': [['computername', 'port']],
  'resolve-dnsname': [['name', 'server', 'type'], ['dnsonly']],
  'get-netipconfiguration': [[]],
  'get-netipaddress': [['interfacealias', 'addressfamily']],
  'get-netconnectionprofile': [[]],
  'clear-dnsclientcache': [[]],
}
export const netNames = ['Test-NetConnection', 'Resolve-DnsName', 'Get-NetIPConfiguration', 'Get-NetIPAddress', 'Get-NetConnectionProfile', 'Clear-DnsClientCache']

const listed = (rows: [string, string][]) => {
  const width = Math.max(...rows.map(([name]) => name.length))
  return ['', ...rows.map(([name, value]) => `${name.padEnd(width)} : ${value}`.trimEnd()), '']
}
const prefix = (mask: string) => mask.split('.').reduce((bits, n) => bits + Number(n).toString(2).replace(/0/g, '').length, 0)

/** Who answers on the other end of an address, and whether it can be reached from the server. */
function other(site: Site, address: string) {
  const own = address === addressOf(site, 'server') || address === '127.0.0.1'
  const id = own ? 'server' : Object.keys(site.devices).find((d) => addressOf(site, d) === address)
  const up = own || !addressFault(site, 'server') && (address === routerOf(site) || !!id && !addressFault(site, id) && reaches(site, 'server', id))
  return { own, id, up }
}

/** The TCP ports each kind of thing here listens on. */
function listens(site: Site, address: string, port: number) {
  const { own, id, up } = other(site, address)
  if (!up) return false
  if (own) return port === 445 ? site.devices.server.services?.LanmanServer.state === 'running' : port === 5985
  if (!passes(site.devices.server.hostFirewall, 'Outbound', 'TCP', port)) return false
  if (address === routerOf(site)) return port === 53
  return !!id && site.devices[id].kind === 'printer' && port === 9100
}

function testNetConnection(site: Site, { named, loose }: Args, fail: (...out: string[]) => Result): Result {
  const name = named.computername ?? loose[0]
  if (!name) return fail('Say which computer: Test-NetConnection <name> -Port <number>')
  const port = named.port === undefined ? undefined : Number(named.port)
  if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) return fail('-Port is a number from 1 to 65535.')
  const found = lookUp(site, name)
  if ('error' in found) return { site, out: [`WARNING: Name resolution of ${name} failed`, ...listed([['ComputerName', name], ['RemoteAddress', ''], ['InterfaceAlias', ''], ['SourceAddress', ''], ['PingSucceeded', 'False']])] }
  const { address } = found
  const { own, up } = other(site, address)
  const pinged = own || up && passes(site.devices.server.hostFirewall, 'Outbound', 'ICMPv4')
  const open = port !== undefined && listens(site, address, port)
  const rows: [string, string][] = [['ComputerName', name], ['RemoteAddress', address], ...(port === undefined ? [] : [['RemotePort', String(port)] as [string, string]]),
    ['InterfaceAlias', 'Ethernet'], ['SourceAddress', own ? address : addressOf(site, 'server')]]
  if (port === undefined) return { site, out: [...(pinged ? [] : [`WARNING: Ping to ${address} failed`]), ...listed([...rows, ['PingSucceeded', pinged ? 'True' : 'False'], ['PingReplyDetails (RTT)', '0 ms']])] }
  const warned = open ? [] : [`WARNING: TCP connect to (${address} : ${port}) failed`]
  return { site, out: [...warned, ...listed([...rows, ...(open ? [] : [['PingSucceeded', pinged ? 'True' : 'False'], ['PingReplyDetails (RTT)', '0 ms']] as [string, string][]), ['TcpTestSucceeded', open ? 'True' : 'False']])] }
}

function resolve(site: Site, { named, loose }: Args, fail: (...out: string[]) => Result): Result {
  const name = named.name ?? loose[0]
  if (!name) return fail('Say which name: Resolve-DnsName <name>')
  if (named.type && !/^a$/i.test(named.type)) return fail('This server simulates only A records.')
  const asked = named.server ? { ...site, devices: { ...site.devices, server: { ...site.devices.server, dns: named.server } } } : site
  const found = lookUp(asked, name)
  if ('error' in found) return fail(/no name/.test(found.error) ? `${name} : DNS name does not exist` : `${name} : This operation returned because the timeout period expired`)
  const row = (a: string, type: string, ttl: string, section: string, ip: string) => `${a.padEnd(Math.max(name.length, 4) + 2)}${type.padEnd(7)}${ttl.padEnd(6)}${section.padEnd(10)}${ip}`
  return { site, out: ['', row('Name', 'Type', 'TTL', 'Section', 'IPAddress'), row('----', '----', '---', '-------', '---------'), row(name, 'A', '3600', 'Answer', found.address), ''] }
}

export function netCommand(site: Site, name: string, given: Args, fail: (...out: string[]) => Result): Result {
  if (name === 'test-netconnection') return testNetConnection(site, given, fail)
  if (name === 'resolve-dnsname') return resolve(site, given, fail)
  if (name === 'clear-dnsclientcache') return { site, out: [] }
  const address = site.devices.server.address, ip = addressOf(site, 'server')
  if (name === 'get-netconnectionprofile') return { site, out: listed([['Name', 'Network'], ['InterfaceAlias', 'Ethernet'], ['NetworkCategory', IN_USE]]) }
  if (name === 'get-netipconfiguration') {
    return { site, out: listed([['InterfaceAlias', 'Ethernet'], ['IPv4Address', ip], ['IPv4DefaultGateway', 'dhcp' in address ? routerOf(site) : address.gateway], ['DNSServer', dnsOf(site)]]) }
  }
  return { site, out: listed([['IPAddress', ip], ['InterfaceAlias', 'Ethernet'], ['AddressFamily', 'IPv4'], ['PrefixLength', String('dhcp' in address ? 24 : prefix(address.mask))], ['PrefixOrigin', 'dhcp' in address ? 'Dhcp' : 'Manual']]) }
}

const startCodes: Record<Service['start'], string> = { auto: '2   AUTO_START', manual: '3   DEMAND_START', disabled: '4   DISABLED' }
const startWords: Record<string, Service['start']> = { auto: 'auto', demand: 'manual', disabled: 'disabled' }
const scHelp = 'This server simulates sc.exe query, qc, start, stop and config <name> start= <auto|demand|disabled>.'

/** sc.exe, the older service tool. Microsoft writes `start= auto` with a space; current Windows also takes `start=auto`. */
export function sc(site: Site, words: string[]): Result {
  const [verb = '', asked = '', ...rest] = words
  const say = (...out: string[]): Result => ({ site, out })
  const all = site.devices.server.services ?? {}
  const action = verb.toLowerCase()
  if (!['query', 'qc', 'start', 'stop', 'config'].includes(action) || !asked) return say(scHelp)
  const key = Object.keys(all).find((k) => k.toLowerCase() === asked.toLowerCase())
  const failed = (what: string, code: number, text: string) => say(`[SC] ${what} FAILED ${code}:`, '', text, '')
  const opening = action === 'query' ? 'EnumQueryServicesStatus:OpenService' : action === 'start' ? 'StartService: OpenService' : 'OpenService'
  if (!key) return failed(opening, 1060, 'The specified service does not exist as an installed service.')
  const service = all[key]
  const state = (s: Service['state']) => (s === 'running' ? '4  RUNNING' : '1  STOPPED')
  const status = (s: Service['state']) => ['', `SERVICE_NAME: ${key}`, '        TYPE               : 10  WIN32_OWN_PROCESS', `        STATE              : ${state(s)}`,
    ...(s === 'running' ? ['                                (STOPPABLE, NOT_PAUSABLE, IGNORES_SHUTDOWN)'] : []),
    '        WIN32_EXIT_CODE    : 0  (0x0)', '        SERVICE_EXIT_CODE  : 0  (0x0)', '        CHECKPOINT         : 0x0', '        WAIT_HINT          : 0x0', '']
  if (action === 'query') return say(...status(service.state))
  if (action === 'qc') return say('[SC] QueryServiceConfig SUCCESS', '', `SERVICE_NAME: ${key}`, `        START_TYPE         : ${startCodes[service.start]}`, `        DISPLAY_NAME       : ${serviceNames[key]}`, '')
  if (action === 'config') {
    const [option = '', value = ''] = rest
    // start=auto and start= auto are both taken. `start auto` and `start =auto` are not.
    const joined = /^start=(.+)$/i.exec(option)?.[1]
    const given = joined ?? (option.toLowerCase() === 'start=' ? value : '')
    if (!given || rest.length !== (joined ? 1 : 2)) return say(scHelp)
    const start = startWords[given.toLowerCase()]
    if (!start) return say('', 'ERROR: Invalid start= field', '')
    return { site: setService(site, 'server', key, { start }), out: ['[SC] ChangeServiceConfig SUCCESS'] }
  }
  const stop = action === 'stop'
  const what = stop ? 'ControlService' : 'StartService'
  if (stop && service.state === 'stopped') return failed(what, 1062, 'The service has not been started.')
  if (!stop && service.state === 'running') return failed(what, 1056, 'An instance of the service is already running.')
  if (!stop && service.start === 'disabled') return failed(what, 1058, 'The service cannot be started, either because it is disabled or because it has no enabled devices associated with it.')
  return { site: setService(site, 'server', key, { state: stop ? 'stopped' : 'running' }), out: status(stop ? 'stopped' : 'running') }
}
