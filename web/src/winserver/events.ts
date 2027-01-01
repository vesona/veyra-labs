/**
 * The System, Application and Security event logs, as Get-WinEvent reads them. The events are this practice server's own, written
 * with the numbers, sources and wording Windows uses. The clock stands at 12/29/2026 10:00.
 */
import { text, type Call, type Cmdlet, type Obj, type Value } from './shell'

const NOW = Date.UTC(2026, 11, 29, 10, 0, 0)
/** 12/29/2026 9:00:00 AM */
const clock = (at: number) => {
  const d = new Date(at), two = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()} ${d.getUTCHours() % 12 || 12}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())} ${d.getUTCHours() < 12 ? 'AM' : 'PM'}`
}

type Log = 'System' | 'Application' | 'Security'
type Event = { log: Log; ago: number; id: number; level: 2 | 3 | 4; source: string; message: string }
const event = (log: Log, ago: number, id: number, level: Event['level'], source: string, message: string): Event => ({ log, ago, id, level, source, message })
const manager = 'Service Control Manager'
const auditor = 'Microsoft-Windows-Security-Auditing'

/** A sign-in event, with the labels Microsoft documents for 4624 and 4625. `from` is the computer and address it came from. */
function signIn(ago: number, who: string, type: number, from: [name: string, address: string], failed?: [status: string, sub: string, reason: string]): Event {
  const lines = (title: string, fields: [string, string | number][]) => [title, ...fields.map(([label, value]) => `    ${`${label}:`.padEnd(28)}${value}`), '']
  const account: [string, string][] = [['Security ID', failed ? 'S-1-0-0' : `CORP\\${who}`], ['Account Name', who], ['Account Domain', 'CORP']]
  const message = [
    failed ? 'An account failed to log on.' : 'An account was successfully logged on.', '',
    ...lines('Subject:', [['Security ID', 'NT AUTHORITY\\SYSTEM'], ['Account Name', 'DC01$'], ['Account Domain', 'CORP'], ['Logon ID', '0x3E7']]),
    ...(failed
      ? [`Logon Type: ${type}`, '', ...lines('Account For Which Logon Failed:', account), ...lines('Failure Information:', [['Failure Reason', failed[2]], ['Status', failed[0]], ['Sub Status', failed[1]]])]
      : [...lines('Logon Information:', [['Logon Type', type], ['Elevated Token', who === 'Administrator' ? 'Yes' : 'No']]), ...lines('New Logon:', [...account, ['Logon ID', `0x${(0x4A1C0 + ago * 7).toString(16).toUpperCase()}`]])]),
    ...lines('Network Information:', [['Workstation Name', from[0]], ['Source Network Address', from[1]]]),
  ].join('\n').trimEnd()
  return event('Security', ago, failed ? 4625 : 4624, 4, auditor, message)
}

/** Newest first, as the logs are read. `ago` counts minutes back from now. */
const events: Event[] = [
  event('System', 8, 1014, 3, 'Microsoft-Windows-DNS-Client', 'Name resolution for the name wpad.corp.example timed out after none of the configured DNS servers responded.'),
  event('System', 25, 7036, 4, manager, 'The Software Protection service entered the stopped state.'),
  event('System', 26, 7036, 4, manager, 'The Software Protection service entered the running state.'),
  event('System', 140, 7040, 4, manager, 'The start type of the Background Intelligent Transfer Service service was changed from demand start to auto start.'),
  event('System', 300, 7000, 2, manager, 'The Backup Agent service failed to start due to the following error: \nThe service did not respond to the start or control request in a timely fashion.'),
  event('System', 301, 7009, 2, manager, 'A timeout was reached (30000 milliseconds) while waiting for the Backup Agent service to connect.'),
  event('System', 1500, 7045, 4, manager, 'A service was installed in the system.\n\nService Name:  Backup Agent\nService File Name:  "C:\\Program Files\\Backup\\agent.exe"\nService Type:  user mode service\nService Start Type:  auto start\nService Account:  LocalSystem'),
  event('System', 2880, 6013, 4, 'EventLog', 'The system uptime is 86400 seconds.'),
  event('System', 4320, 6005, 4, 'EventLog', 'The Event log service was started.'),
  event('System', 4320, 6009, 4, 'EventLog', 'Microsoft (R) Windows (R) 10.00. 26100  Multiprocessor Free.'),
  signIn(4, 'dana', 3, ['PC-ACC-01', '192.168.10.31']),
  signIn(12, 'Administrator', 2, ['DC01', '127.0.0.1']),
  signIn(47, 'dana', 3, ['PC-ACC-01', '192.168.10.31'], ['0xC000006D', '0xC000006A', 'Unknown user name or bad password.']),
  signIn(75, 'Administrator', 10, ['PC-ACC-01', '192.168.10.31']),
  signIn(118, 'omar', 3, ['APP01', '192.168.10.20']),
  signIn(610, 'dana', 7, ['PC-ACC-01', '192.168.10.31']),
  signIn(1441, 'Administrator', 5, ['DC01', '-']),
  event('Application', 25, 16384, 4, 'Microsoft-Windows-Security-SPP', 'Successfully scheduled Software Protection service for re-start at 2027-01-05T09:35:00Z. Reason: RulesEngine.'),
  event('Application', 95, 8224, 4, 'VSS', 'The VSS service is shutting down due to idle timeout.'),
  event('Application', 600, 1530, 3, 'Microsoft-Windows-User Profiles Service', 'Windows detected your registry file is still in use by other applications or services. The file will be unloaded now.'),
  event('Application', 1600, 1001, 4, 'Windows Error Reporting', 'Fault bucket , type 0\nEvent Name: ServiceHang\nResponse: Not available'),
  event('Application', 4320, 326, 4, 'ESENT', 'svchost (1288,D,50) SRUJet: The database engine attached a database (1, C:\\Windows\\system32\\SRU\\SRUDB.dat).'),
]

const levels = { 2: 'Error', 3: 'Warning', 4: 'Information' }
const eventObj = (e: Event): Obj => ({
  kind: 'Event', ref: String(e.id), view: ['TimeCreated', 'Id', 'LevelDisplayName', 'Message'], heading: `   ProviderName: ${e.source}`, listed: ['TimeCreated', 'ProviderName', 'Id', 'Message'].map((p) => [p, p]), widths: [26, 8, 16], cut: { Message: 67 },
  props: { TimeCreated: clock(NOW - e.ago * 60000), ProviderName: e.source, Id: e.id, LevelDisplayName: levels[e.level], Message: e.message },
})

const logNamed = (call: Call, name: string): Log =>
  (['System', 'Application', 'Security'] as const).find((l) => l.toLowerCase() === name.toLowerCase())
  ?? call.fail(`Only the System, Application and Security logs are simulated here, not '${name}'.`)

/** @{LogName='System'; Level=2}, with the keys a lesson uses. */
function wanted(call: Call, raw: string): (e: Event) => boolean {
  const table = /^@\{(.*)\}$/s.exec(raw.trim())?.[1] ?? call.fail("Give -FilterHashtable as @{LogName='System'; Id=7045}.")
  const tests = table.split(';').map((p) => p.trim()).filter(Boolean).map((pair): ((e: Event) => boolean) => {
    const [, key = '', value = ''] = /^(\w+)\s*=\s*(.+)$/s.exec(pair) ?? []
    const bare = value.replace(/^(["'])(.*)\1$/s, '$2')
    const numbers = () => value.split(',').map((n) => (/^\s*\d+\s*$/.test(n) ? Number(n) : call.fail(`${key} takes numbers, not '${value}'.`)))
    switch (key.toLowerCase()) {
      case 'logname': { const log = logNamed(call, bare); return (e) => e.log === log }
      case 'id': { const ids = numbers(); return (e) => ids.includes(e.id) }
      case 'level': { const found = numbers(); return (e) => found.includes(e.level) }
      case 'starttime': {
        const back = /^\(Get-Date\)\.Add(Days|Hours|Minutes)\(-(\d+)\)$/i.exec(value.trim())
        if (!back) call.fail('StartTime takes (Get-Date).AddDays(-1), .AddHours or .AddMinutes here.')
        const minutes = Number(back![2]) * ({ days: 1440, hours: 60, minutes: 1 } as Record<string, number>)[back![1].toLowerCase()]
        return (e) => e.ago <= minutes
      }
      default: return call.fail(`The key '${key}' is not simulated here. LogName, Id, Level and StartTime are.`)
    }
  })
  if (!/logname/i.test(table)) call.fail("Say which log, for example LogName='System'.")
  return (e) => tests.every((t) => t(e))
}

export const eventCmdlets: Cmdlet[] = [
  {
    name: 'Get-WinEvent', params: ['logname', 'listlog', 'maxevents', 'filterhashtable'], switches: ['oldest'], use: 'Get-WinEvent -LogName System -MaxEvents 5',
    does: 'Reads the System, Application and Security logs, newest first. -FilterHashtable asks for a level, number or time; -ListLog describes a log.',
    run(call): Obj[] {
      const { named } = call
      if ('listlog' in named) {
        const log = logNamed(call, text(named.listlog))
        const count = events.filter((e) => e.log === log).length
        return [{ kind: 'EventLogInfo', ref: log, view: ['LogMode', 'MaximumSizeInBytes', 'RecordCount', 'LogName'], props: { LogName: log, MaximumSizeInBytes: 20971520, LogMode: 'Circular', RecordCount: count } }]
      }
      const raw: Value = named.filterhashtable
      let test: (e: Event) => boolean
      if (raw !== undefined) test = wanted(call, text(raw))
      else {
        const log = logNamed(call, text(named.logname ?? call.loose[0]))
        test = (e) => e.log === log
      }
      let found = events.filter(test)
      if ('oldest' in named) found = [...found].reverse()
      if ('maxevents' in named) found = found.slice(0, Number(text(named.maxevents)))
      if (!found.length) call.fail('No events were found that match the specified selection criteria.')
      return found.map(eventObj)
    },
  },
]
