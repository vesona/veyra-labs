/**
 * Services, as Get-Service, Win32_Service and sc.exe show them. A domain controller has many more than these: these are
 * the ones the lessons ask about and a handful around them. Their states and start types are this practice server's.
 */
import { wildcard } from '../site/psline'
import { many, text, type Call, type Cmdlet, type Obj } from './shell'

type StartType = 'Automatic' | 'Manual' | 'Disabled'
export type Service = {
  name: string; display: string; running: boolean; start: StartType
  /** The account it runs as, as Win32_Service writes it. A driver has none here. */
  account: string
  needs?: string[]
}
const SYSTEM = 'LocalSystem', NETWORK = 'NT AUTHORITY\\NetworkService', LOCAL = 'NT AUTHORITY\\LocalService'
const service = (name: string, display: string, account = SYSTEM, start: StartType = 'Automatic', running = true, needs?: string[]): Service => ({ name, display, account, start, running, needs })

/** In the order Get-Service lists them: by name, whatever its case. */
export const services: Service[] = [
  service('CryptSvc', 'Cryptographic Services', NETWORK),
  service('DHCPServer', 'DHCP Server', NETWORK),
  service('DNS', 'DNS Server'),
  service('Dnscache', 'DNS Client', NETWORK),
  service('EventLog', 'Windows Event Log', LOCAL),
  service('HTTP', 'HTTP Service', '', 'Manual'),
  service('Kdc', 'Kerberos Key Distribution Center'),
  service('LanmanServer', 'Server', SYSTEM, 'Automatic', true, ['SamSS', 'Srv2']),
  service('LanmanWorkstation', 'Workstation', NETWORK),
  service('Netlogon', 'Netlogon', SYSTEM, 'Automatic', true, ['LanmanServer', 'LanmanWorkstation']),
  service('NTDS', 'Active Directory Domain Services'),
  service('RpcSs', 'Remote Procedure Call (RPC)', NETWORK),
  service('SamSs', 'Security Accounts Manager'),
  service('Spooler', 'Print Spooler', SYSTEM, 'Automatic', true, ['RPCSS', 'http']),
  service('sppsvc', 'Software Protection', NETWORK, 'Automatic', false),
  service('Srv2', 'Server SMB 2.xxx Driver', '', 'Manual'),
  service('TermService', 'Remote Desktop Services', NETWORK, 'Manual'),
  service('W32Time', 'Windows Time', LOCAL),
  service('Wecsvc', 'Windows Event Collector', NETWORK, 'Manual', false, ['EventLog']),
  service('WinRM', 'Windows Remote Management (WS-Management)', NETWORK),
  service('wuauserv', 'Windows Update', SYSTEM, 'Manual', false),
]

const find = (name: string) => services.find((s) => s.name.toLowerCase() === name.toLowerCase())
const noService = (call: Call, name: string) => call.fail(`Cannot find any service with service name '${name}'.`)
const one = (call: Call): Service => {
  const name = text(call.named.name ?? call.loose[0] ?? call.input?.[0])
  return find(name) ?? noService(call, name)
}

const isRunning = (call: Call, s: Service) => call.server.serviceStates?.[s.name] ?? s.running
const startOf = (call: Call, s: Service) => call.server.serviceStarts?.[s.name] ?? s.start
const set = (call: Call, s: Service, running: boolean) => { call.server.serviceStates = { ...call.server.serviceStates, [s.name]: running } }
const called = (s: Service) => `${s.display} (${s.name})`

/** Starts a service, and before it the ones it needs. */
function startService(call: Call, s: Service) {
  if (isRunning(call, s)) return
  if (startOf(call, s) === 'Disabled') call.fail(`Service '${called(s)}' cannot be started due to the following error: Cannot start service ${s.name} on computer '.'.`)
  for (const needed of s.needs ?? []) startService(call, find(needed)!)
  set(call, s, true)
}
/** Stops a service. With others running on it, Windows asks for -Force, which stops those first. */
function stop(call: Call, s: Service) {
  if (!isRunning(call, s)) return
  const leaning = services.filter((other) => other.needs?.some((n) => find(n) === s) && isRunning(call, other))
  if (leaning.length && !('force' in call.named)) {
    call.fail(`Cannot stop service '${called(s)}' because it has dependent services. It can only be stopped if the Force flag is set.`)
  }
  for (const other of leaning) stop(call, other)
  set(call, s, false)
}

/** The services only a domain controller has. The practice PC lists the others. */
const onlyServer = ['DHCPServer', 'DNS', 'Kdc', 'NTDS']
const serviceObj = (call: Call) => (s: Service): Obj => {
  return { kind: 'Service', ref: s.name, view: ['Status', 'Name', 'DisplayName'], widths: [8, 18, 38], cut: { Name: 18, DisplayName: 38 }, props: { Status: isRunning(call, s) ? 'Running' : 'Stopped', Name: s.name, DisplayName: s.display, StartType: startOf(call, s) } }
}

/** Win32_Service, as Get-CimInstance gives it. -Filter takes one test of the form Property='value'. */
export function win32Services(call: Call): Obj[] {
  let found = services.filter((s) => s.account)
  const filter = text(call.named.filter)
  if (filter) {
    const test = /^\s*(name|startname|state|displayname)\s*=\s*'(.*)'\s*$/i.exec(filter)
    if (!test) call.fail("Only a -Filter such as Name='Spooler' or StartName='LocalSystem' is simulated here.")
    const [, property, value] = test!
    // A filter writes a backslash twice.
    const wanted = value.replace(/\\\\/g, '\\').toLowerCase()
    const of: Record<string, (s: Service) => string> = { name: (s) => s.name, startname: (s) => s.account, state: (s) => (isRunning(call, s) ? 'Running' : 'Stopped'), displayname: (s) => s.display }
    found = found.filter((s) => of[property.toLowerCase()](s).toLowerCase() === wanted)
  }
  return found.map((s): Obj => ({
    kind: 'Win32Service', ref: s.name, view: ['ProcessId', 'Name', 'StartMode', 'State', 'Status', 'ExitCode'],
    props: {
      ProcessId: isRunning(call, s) ? 600 + services.indexOf(s) * 148 : 0, Name: s.name, StartMode: startOf(call, s) === 'Automatic' ? 'Auto' : startOf(call, s),
      State: isRunning(call, s) ? 'Running' : 'Stopped', Status: 'OK', ExitCode: 0, StartName: s.account, DisplayName: s.display,
    },
  }))
}

/** What Windows does when a service fails, as sc.exe reports it: the restarts, and how long until the count starts again. */
const recovery: Record<string, { reset: number; delays: number[] }> = {
  spooler: { reset: 3600, delays: [5000, 5000] },
  w32time: { reset: 86400, delays: [60000, 120000] },
}

export const serviceCmdlets: Cmdlet[] = [
  {
    name: 'Get-Service', params: ['name', 'displayname'], switches: ['dependentservices', 'requiredservices'], use: 'Get-Service <name>',
    does: 'Lists services. -DisplayName finds one by the name people see; -RequiredServices and -DependentServices show what it leans on and what leans on it.',
    run(call): Obj[] {
      // A driver is a service to Windows too, but it is not in the list: only its name or what needs it leads there.
      const listed = services.filter((s) => s.account && !(call.server.pc && onlyServer.includes(s.name)))
      let found = listed
      if ('displayname' in call.named) {
        const pattern = text(call.named.displayname), fits = wildcard(pattern)
        found = listed.filter((s) => fits.test(s.display))
        if (!found.length && !pattern.includes('*')) call.fail(`Cannot find any service with display name '${pattern}'.`)
      } else {
        const names = many(call.named.name ?? call.loose[0]).map(text)
        if (names.length) found = names.flatMap((name) => (name.includes('*') ? listed.filter((s) => wildcard(name).test(s.name)) : [find(name) ?? noService(call, name)]))
      }
      const leansOn = (other: Service, s: Service) => other.needs?.some((n) => find(n) === s)
      if ('dependentservices' in call.named) return found.flatMap((s) => services.filter((other) => leansOn(other, s))).map(serviceObj(call))
      if (!('requiredservices' in call.named)) return found.map(serviceObj(call))
      // Windows names a required service as the one needing it wrote it down, capitals and all.
      return found.flatMap((s) => (s.needs ?? []).map((written) => { const o = serviceObj(call)(find(written)!); return { ...o, props: { ...o.props, Name: written } } }))
    },
  },
  {
    name: 'Set-Service', params: ['name', 'startuptype', 'status'], use: 'Set-Service <name> -StartupType Disabled', does: 'Changes how a service starts.',
    run(call) {
      const s = one(call)
      const start = (['Automatic', 'Manual', 'Disabled'] as const).find((t) => t.toLowerCase() === text(call.named.startuptype).toLowerCase())
      const status = text(call.named.status).toLowerCase()
      if (status && status !== 'running' && status !== 'stopped') call.fail('Give -Status Running or Stopped.')
      // Either may be given alone.
      if (!start && (!status || 'startuptype' in call.named)) call.fail('Give -StartupType Automatic, Manual or Disabled.')
      call.target = `${s.display} (${s.name})`
      if (start) call.server.serviceStarts = { ...call.server.serviceStarts, [s.name]: start }
      if (status === 'running') startService(call, s)
      if (status === 'stopped') stop(call, s)
    },
  },
  ...(['Start', 'Stop', 'Restart'] as const).map((verb): Cmdlet => ({
    name: `${verb}-Service`, params: ['name'], switches: verb === 'Start' ? [] : ['force'], use: `${verb}-Service <name>`,
    does: verb === 'Start' ? 'Starts a service.' : verb === 'Stop' ? 'Stops a service. -Force also stops the ones that need it.' : 'Stops a service and starts it again.',
    run(call) {
      const s = one(call)
      call.target = called(s)
      // -WhatIf works on a copy of the server, so the same steps say what would fail and change nothing.
      if (verb !== 'Start') stop(call, s)
      if (verb !== 'Stop') startService(call, s)
    },
  })),
  {
    name: 'sc.exe', params: [], use: 'sc.exe qfailure <name>', does: 'Shows what Windows does when a service fails.',
    run({ loose, print }) {
      const [verb, name = ''] = loose.flatMap(many).map(text)
      if (verb?.toLowerCase() !== 'qfailure') return print('Only sc.exe qfailure <name> is simulated here.')
      const s = find(name)
      if (!s) return print('[SC] OpenService FAILED 1060:', '', 'The specified service does not exist as an installed service.')
      const set = recovery[s.name.toLowerCase()]
      print('[SC] QueryServiceConfig2 SUCCESS', '', `SERVICE_NAME: ${name}`,
        `        RESET_PERIOD (in seconds)    : ${set?.reset ?? 0}`, '        REBOOT_MESSAGE               :', '        COMMAND_LINE                 :',
        ...(set?.delays ?? []).map((ms, i) => `${i ? ' '.repeat(39) : '        FAILURE_ACTIONS              : '}RESTART -- Delay = ${ms} milliseconds.`))
    },
  },
]
