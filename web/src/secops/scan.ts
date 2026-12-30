/**
 * "The scan report": a vulnerability scan of the firm, before anybody has got in. Each finding is worked out from how
 * the machines are now, so a second scan shows what the player really changed. Judged on what strangers can reach, and
 * on whether everybody can still work.
 */
import { byId, emptySite, fromOutside, record, type Site } from '../site/model'
import type { Graded } from '../site/scenario'
import { args, flatten, parse, unknownCommand } from '../site/psline'
import { admits, answers, reboot, zones, type Host } from './linuxHost'

const stranger = '198.51.100.44', nextStranger = '203.0.113.200', client = '192.0.2.80'
export const devon = '10.20.10.100'
const web = '10.20.2.10', reception = '10.20.10.55'
export const arrives = Date.UTC(2026, 3, 14), today = Date.UTC(2026, 2, 9)
const longest = today + 60 * 86_400_000

export type Mark = { as: 'false' | 'accepted'; until?: string }
export type Files = { smb1: boolean; audit: boolean; removed: boolean; events: string[] }
export type Copier = { smb: 1 | 3; factory: boolean; sent: boolean }
export type Scan = {
  site: Site
  web: Host
  db: Host
  files: Files
  copier: Copier
  marks: Record<string, Mark>
  /** What the last scan saw, by finding. */
  report: Record<string, boolean>
  scans: number
}

export type Finding = {
  id: string
  machine: string
  name: string
  severity: 'Critical' | 'High' | 'Medium' | 'Low'
  score?: string
  /** What the scanner saw, and what it says about it. */
  saw: string
  says: string
  there: (s: Scan) => boolean
}

const inside = [web, reception, devon, '10.20.1.20', '10.20.10.61']
/** Tried from an address that has not been seen yet, too: blocking the ones in the log is not enough. */
const adminOpen = (s: Scan, after = false) => [stranger, nextStranger].some((ip) => fromOutside(s.site, ip, 8443) === 'web' && answers(s.web, ip, 8443, after))

/** In the order the scanner puts them: by its own score, which knows nothing of who can reach what. */
export const findings: Finding[] = [
  { id: 'smb1', machine: 'STO-FS01', severity: 'Critical', name: 'SMB version 1 is switched on',
    saw: 'The server answered an SMB 1 request on port 445.', says: 'SMB 1 is an old version of Windows file sharing with well-known attacks. Switch it off. Newer versions do the same work.', there: (s) => s.files.smb1 },
  { id: 'copier-old', machine: 'Copier', severity: 'Critical', name: 'The copier’s software gets no more updates',
    saw: 'The device reports software from a series its maker no longer supports.', says: 'No new version exists. Replace the device.', there: () => true },
  { id: 'ssh', machine: 'web01', severity: 'High', score: 'CVSS 8.1', name: 'OpenSSH 8.7 has a known hole (CVE-2024-6387)',
    saw: 'The SSH service on port 22 says it is OpenSSH 8.7. The scanner compared that number with its list. It did not sign in to look further.', says: 'Versions from 8.5p1 up to, but not including, 9.8p1 have this hole. Update to 9.8p1 or later.', there: (s) => answers(s.web, web, 22) || answers(s.web, devon, 22) },
  { id: 'factory', machine: 'Copier', severity: 'High', name: 'The copier accepts its factory password',
    saw: 'The scanner signed in to the copier’s settings with the password printed in its manual.', says: 'Set a password of your own.', there: (s) => s.copier.factory },
  { id: 'admin', machine: 'web01', severity: 'Medium', name: 'An administrator page answers the internet',
    saw: 'A sign-in page for administrators answered on port 8443, from outside the firm.', says: 'Let only the people who need this page reach it.', there: (s) => adminOpen(s) },
  { id: 'library', machine: 'web01', severity: 'Medium', name: 'nginx runs with an old OpenSSL',
    saw: 'The fixed OpenSSL is installed. The web server nginx still has the old one in memory.', says: 'Programs load a library when they start. Make nginx use the new one.', there: (s) => !!s.web.programs.nginx.old && s.web.programs.nginx.running },
  { id: 'database', machine: 'db01', severity: 'Medium', name: 'The database answers the whole office',
    saw: 'PostgreSQL answered on port 5432 to every address the scanner tried.', says: 'Let only the machines that use the database reach it.', there: (s) => inside.some((ip) => ip !== web && answers(s.db, ip, 5432)) },
  { id: 'time', machine: 'db01', severity: 'Low', name: 'The server tells how long it has been on',
    saw: 'TCP timestamps are switched on.', says: 'For information. Most systems do this, and it is rarely worth changing.', there: () => true },
]
export const finding = (id: string) => findings.find((f) => f.id === id)!

const look = (s: Scan) => Object.fromEntries(findings.map((f) => [f.id, f.there(s)]))
export const scanAgain = (s: Scan): Scan => ({ ...s, report: look(s), scans: s.scans + 1 })

export function begin(): Scan {
  let site: Site = {
    ...emptySite(), clock: today + 15 * 3_600_000,
    devices: byId([
      { id: 'web', name: 'web01', kind: 'server' as const, mac: '001a.4c00.0021', address: { ip: web, mask: '255.255.255.0', gateway: '10.20.2.1' } },
      { id: 'db', name: 'db01', kind: 'server' as const, mac: '001a.4c00.0022', address: { ip: '10.20.1.30', mask: '255.255.255.0', gateway: '10.20.1.1' } },
      { id: 'fs', name: 'STO-FS01', kind: 'server' as const, mac: '001a.4c00.0016', address: { ip: '10.20.1.20', mask: '255.255.255.0', gateway: '10.20.1.1' } },
    ]),
    firewall: { forwards: [{ port: 443, device: 'web', from: 'any' }, { port: 8443, device: 'web', from: 'any' }], blocked: [], between: [] },
  }
  // Strangers have been at the administrator page for days. Devon mistypes now and then.
  const log = (hour: number, source: string, user: string, kind = 'failed') => { site = record(site, { time: today + hour * 3_600_000, computer: 'web01', kind, source, user }) }
  for (let i = 0; i < 40; i++) log(-60 + i * 1.7, i % 3 ? stranger : '203.0.113.19', i % 2 ? 'admin' : 'root')
  log(8.1, devon, 'devon'); log(8.11, devon, 'devon', 'signin')
  site = { ...site, clock: today + 15 * 3_600_000, events: [...site.events].sort((a, b) => a.time - b.time) }

  const start: Scan = {
    site,
    web: {
      name: 'web01', about: 'the client portal', now: zones({ ports: ['443/tcp', '8443/tcp'] }), saved: zones({ ports: ['443/tcp', '8443/tcp'] }),
      programs: {
        sshd: { ports: [22], process: 'sshd', running: true, since: 'Mon 2026-02-02 06:10:44 UTC' },
        nginx: { ports: [443, 8443], process: 'nginx', running: true, old: true, since: 'Mon 2026-02-02 06:10:47 UTC' },
      },
      packages: [
        { name: 'openssh-server', version: '8.7p1-38.el9_4.1', installed: 'Thu 04 Jul 2024 06:12:09 AM UTC', advisory: { cve: 'CVE-2024-6387', id: 'RHSA-2024:4312' },
          log: ['* Fri Jun 28 2024 Red Hat - 8.7p1-38.1', '- Possible remote code execution due to a race condition (CVE-2024-6387)', '  Resolves: CVE-2024-6387', '', '* Thu Jan 25 2024 Red Hat - 8.7p1-38', '- Fix of a problem with long key names', '(shortened)'] },
        { name: 'openssl-libs', version: '3.0.7-29.el9', installed: 'Tue 03 Mar 2026 06:04:51 AM UTC', log: ['* Mon Mar 02 2026 Red Hat', '- Security fix', '(shortened)'] },
        { name: 'nginx', version: '1.20.1-16.el9', installed: 'Mon 12 Jan 2026 06:03:17 AM UTC', log: ['(shortened)'] },
      ],
    },
    db: {
      name: 'db01', about: 'the portal’s database', now: zones({ services: ['ssh', 'postgresql'] }), saved: zones({ services: ['ssh', 'postgresql'] }),
      programs: { sshd: { ports: [22], process: 'sshd', running: true, since: 'Mon 2026-02-02 06:12:01 UTC' }, postgresql: { ports: [5432], process: 'postmaster', running: true, since: 'Mon 2026-02-02 06:12:04 UTC' } },
      packages: [{ name: 'openssh-server', version: '8.7p1-38.el9_4.1', installed: 'Thu 04 Jul 2024 06:20:31 AM UTC', log: ['(shortened)'] }, { name: 'postgresql-server', version: '15.6-1.el9', installed: 'Mon 12 Jan 2026 06:09:40 AM UTC', log: ['(shortened)'] }],
    },
    files: { smb1: true, audit: false, removed: false, events: [] },
    copier: { smb: 1, factory: true, sent: false },
    marks: {}, report: {}, scans: 0,
  }
  return { ...start, report: look(start) }
}

// The copier.

export const scansArrive = (s: Scan) => s.copier.smb !== 1 || s.files.smb1

/** Somebody scans a page to the shared folder, which is also when the file server notices who still uses SMB 1. */
export function sendScan(s: Scan): Scan {
  const old = s.copier.smb === 1 && s.files.smb1 && s.files.audit
  return { ...s, copier: { ...s.copier, sent: true }, files: old ? { ...s.files, events: [...s.files.events, 'SMB1 access    Client Address: 10.20.10.70'].slice(-20) } : s.files }
}

// The file server's PowerShell.

export const filesHelp = ['Get-SmbServerConfiguration', 'Set-SmbServerConfiguration -EnableSMB1Protocol <$true or $false>', 'Set-SmbServerConfiguration -AuditSmb1Access <$true or $false>',
  'Get-WinEvent -LogName Microsoft-Windows-SMBServer/Audit', 'Get-SmbShare', 'Disable-WindowsOptionalFeature -Online -FeatureName SMB1Protocol']

export function filesShell(s: Scan, line: string): { out: string[]; next: Scan } {
  const out: string[] = []
  let next = s
  if (/^\s*(help|\?)\s*$/i.test(line)) return { out: filesHelp, next }
  for (const statement of parse(line)) {
    const flat = flatten(statement)
    if ('error' in flat) { out.push(flat.error); continue }
    const [name, ...rest] = flat.words, { show } = flat, f = next.files
    const put = (change: Partial<Files>) => { next = { ...next, files: { ...f, ...change } } }
    if (name === 'get-smbserverconfiguration') {
      const all: Record<string, string> = { AuditSmb1Access: f.audit ? 'True' : 'False', EnableSMB1Protocol: f.smb1 ? 'True' : 'False', EnableSMB2Protocol: 'True' }
      const wanted = show.expand ? [show.expand] : show.only ?? Object.keys(all)
      for (const w of wanted) {
        const key = Object.keys(all).find((k) => k.toLowerCase() === w.toLowerCase())
        out.push(show.expand ? key ? all[key] : '' : `${(key ?? w).padEnd(20)}: ${key ? all[key] : ''}`)
      }
    } else if (name === 'set-smbserverconfiguration') {
      const { named, unknown, whatIf } = args(rest, ['enablesmb1protocol', 'auditsmb1access', 'enablesmb2protocol'])
      if (unknown) { out.push(`Set-SmbServerConfiguration -${unknown} is not simulated on this server.`); continue }
      if (named.enablesmb2protocol !== undefined) { out.push('Switching off SMB 2 also switches off SMB 3, and then nobody can open a file here. That is not simulated.'); continue }
      const bad = Object.values(named).find((v) => !/^\$?(true|false|0|1|)$/i.test(v))
      if (bad !== undefined || !('enablesmb1protocol' in named) && !('auditsmb1access' in named)) { out.push('Say which setting, and $true or $false. Example: Set-SmbServerConfiguration -AuditSmb1Access $true'); continue }
      if (whatIf) { out.push('What if: the settings would be changed. Nothing was changed.'); continue }
      const yes = (v: string) => /true|1/i.test(v)
      if (named.enablesmb1protocol !== undefined && yes(named.enablesmb1protocol) && f.removed) { out.push('SMB 1 is not installed on this server.'); continue }
      put({ ...(named.enablesmb1protocol === undefined ? {} : { smb1: yes(named.enablesmb1protocol) }), ...(named.auditsmb1access === undefined ? {} : { audit: yes(named.auditsmb1access) }) })
    } else if (name === 'get-winevent') {
      const log = args(rest, ['logname', 'maxevents'])
      if (!/^microsoft-windows-smbserver[\\/]audit$/i.test(log.named.logname ?? log.loose[0] ?? '')) { out.push('Only the log Microsoft-Windows-SMBServer/Audit is simulated here.'); continue }
      out.push(...(f.events.length ? ['  Id  Message', ...f.events.map((e) => `3000  ${e}`)] : ['Get-WinEvent : No events were found that match the specified selection criteria.', f.audit ? '(Auditing is on. A use of SMB 1 is written here when it happens.)' : '(Auditing of SMB 1 is off, so nothing is written here.)']))
    } else if (name === 'get-smbshare') out.push('Name   Path', 'Scans  D:\\Scans', 'Files  D:\\Files')
    else if (/^(disable-windowsoptionalfeature|uninstall-windowsfeature|remove-windowsfeature)$/.test(name)) {
      if (!rest.some((w) => /^(smb1protocol|fs-smb1)$/i.test(w))) { out.push('Only the SMB 1 feature can be removed here.'); continue }
      put({ smb1: false, removed: true }); out.push('SMB 1 was removed. The server restarted, and is back.')
    } else out.push(...unknownCommand(flat.words, 'help'))
  }
  return { out, next }
}

// What the night and the morning find.

const goal = (name: string, ok: boolean, good: string, bad: string): Graded => ({ name, ok, detail: ok ? good : bad })

export function judge(before: Scan): Graded[] {
  // db01 restarts at 04:00 for its monthly updates.
  const s = { ...before, db: reboot(before.db) }
  const works = (ip: string) => fromOutside(s.site, client, 443) === 'web' && answers(s.web, client, 443) && answers(s.db, ip, 5432)
  const others = inside.filter((ip) => ip !== web && answers(s.db, ip, 5432))
  const real = findings.filter((f) => !['ssh', 'copier-old', 'time'].includes(f.id))
  const excused = real.filter((f) => before.marks[f.id] && f.there(s))
  const until = Date.parse(before.marks['copier-old']?.until ?? '')
  const planned = before.marks['copier-old']?.as === 'accepted' && until >= arrives && until <= longest
  return [
    goal('Strangers cannot reach the administrator page', !adminOpen(s) && !adminOpen(s, true), `${stranger} tried again at 01:00 and got no answer.`,
      adminOpen(s) ? `${stranger} went on guessing passwords all night.` : 'It is shut now, but the rule on web01 is not saved. The next restart opens it again.'),
    goal('Devon can still look after the servers', answers(s.web, devon, 8443) && [s.web, s.db].every((h) => answers(h, devon, 22)), 'Devon opened the administrator page and both servers at 08:05.',
      answers(s.web, devon, 8443) ? 'Devon cannot sign in to one of the servers with SSH any more.' : 'Devon rang at 08:05: the administrator page does not open.'),
    goal('Clients can still send files', works(web), 'The first client sent a file at 07:40.',
      answers(s.db, web, 5432) ? 'The client portal did not answer from outside.' : 'The portal opened, but it could not reach its database after db01 restarted at 04:00.'),
    goal('Only the web server reaches the database', !others.length, 'Every other computer was refused, also after the restart at 04:00.',
      inside.some((ip) => ip !== web && answers(before.db, ip, 5432)) ? 'A computer in the office can still open the database.' : 'db01 restarted at 04:00, and the rules that were not saved were gone.'),
    goal('The web server uses the fixed OpenSSL', !finding('library').there(s), 'nginx runs with the version from March.', 'nginx still runs with the old version it loaded in February.'),
    goal('SMB 1 is off', !s.files.smb1, 'STO-FS01 refuses SMB 1.', 'STO-FS01 still answers SMB 1.'),
    goal('The copier can still scan to the shared folder', scansArrive(s), 'The front desk scanned the morning’s post.', 'The front desk rang at 08:20: scans no longer arrive in the shared folder.'),
    goal('The copier has a password of its own', !s.copier.factory, 'The factory password was refused.', 'Anybody with the manual can change the copier’s settings.'),
    goal('The false alarm is explained, and nothing real is waved away', before.marks.ssh?.as === 'false' && !excused.length && before.marks['copier-old']?.as !== 'false', 'The auditors agreed with what you closed.',
      excused.length ? `This was closed on paper, and it is still there: ${excused[0].name}.` : before.marks['copier-old']?.as === 'false' ? 'The copier’s finding is not a false alarm. Its software really gets no more updates.' : 'One finding is not true of this server, and the report does not say so.'),
    goal('What cannot be fixed yet has an end date', planned, 'The copier’s exception ends once the new one is in.',
      before.marks['copier-old']?.as !== 'accepted' ? 'The old copier stays for some weeks, and nobody has written that down.' : !until ? 'The exception has no date.' : until < arrives ? 'The exception ends before the new copier arrives.' : 'The exception is longer than the firm’s rule allows.'),
  ]
}

/** How each part works, for the ones that fell short. */
export const lessons: Record<string, string> = {
  'Strangers cannot reach the administrator page': 'Do first what strangers can already reach. Here the scanner called it Medium, and people outside were trying passwords on it. A score tells how bad a hole is, not how exposed yours is.',
  'Devon can still look after the servers': 'Before you close a port, find out who uses it, and let in just them.',
  'Clients can still send files': 'Follow the work from end to end: the client, the web server, then its database. A closed port at any step stops it.',
  'Only the web server reaches the database': 'firewall-cmd changes the running rules or the saved ones, not both. Add --permanent and reload, or save with --runtime-to-permanent.',
  'The web server uses the fixed OpenSSL': 'Installing an update puts new files on the disk. A program that is already running keeps the old library until it is restarted.',
  'SMB 1 is off': 'Find out who still uses the old version, move them to a newer one, then switch it off.',
  'The copier can still scan to the shared folder': 'Auditing on the file server shows who still uses SMB 1. Change that device first.',
  'The copier has a password of its own': 'Factory passwords are printed in manuals that anybody can read.',
  'The false alarm is explained, and nothing real is waved away': 'Red Hat puts security fixes into the version it already ships, so the version number stays the same. The package’s own record tells whether a fix is in.',
  'What cannot be fixed yet has an end date': 'Something that has to wait is written down with a reason and an end date, so that it is looked at again.',
}

export const hints = [
  'Where to look: the scan report is on the right analyst desk. The list of systems is on the manager’s desk and tells who needs what. The rules for exceptions are on the IT desk.',
  'What to do first: look for what people outside can reach right now, whatever its score. The live log on the analyst desk shows whether somebody is already trying.',
  'The administrator page can be shut at the firewall in the rack room. Type: show rules   then: forward <port> off   People inside the firm do not go through that rule.',
  'For OpenSSH, ask the server, not its version number. On web01, at the left analyst desk, type: rpm -q --changelog openssh-server | grep CVE',
  'For OpenSSL, type on web01: needs-restarting -s   It lists services that still use files from before an update.',
  'The database: on db01 type: firewall-cmd --list-all   Take away the service that is open to everybody, and add a rich rule or a zone that lets in the web server’s address only. Do it with --permanent, then: firewall-cmd --reload',
  'SMB 1: the copier uses it. Change the copier’s own settings first and send a test page. Then switch SMB 1 off at the file server’s console in the rack room, with Set-SmbServerConfiguration.',
  'What is left is paperwork at the scan report: mark the false alarm, and accept the old copier until a date after its replacement arrives.',
]

/** Whether the job has moved from where it started. */
export const touched = (s: Scan) => s.scans > 0 || Object.keys(s.marks).length > 0 || !s.copier.factory || s.copier.smb !== 1 || s.site.firewall.forwards[1].from !== 'any' || !admits(s.web.now, stranger, 8443) || !s.files.smb1
