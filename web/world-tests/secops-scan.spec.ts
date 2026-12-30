/** The scan report: every sound way to close a finding counts, and closing one by stopping people's work does not. */
import { expect, test } from '@playwright/test'
import { admits, readRich, shell, zones } from '../src/secops/linuxHost'
import { begin, filesShell, findings, judge, scanAgain, sendScan, type Scan } from '../src/secops/scan'
import { run } from '../src/secops/sim'

const on = (at: 'web' | 'db', ...lines: string[]) => (s: Scan): Scan => ({ ...s, [at]: lines.reduce((h, line) => shell(h, line).host, s[at]) })
const fw = (line: string) => (s: Scan): Scan => ({ ...s, site: run('fw', line, s.site).site })
const files = (line: string) => (s: Scan) => filesShell(s, line).next
const paper = (id: string, as: 'false' | 'accepted', until?: string) => (s: Scan): Scan => ({ ...s, marks: { ...s.marks, [id]: { as, until } } })
const copier = (change: Partial<Scan['copier']>) => (s: Scan): Scan => ({ ...s, copier: { ...s.copier, ...change } })
const rich = (ip: string, port: number) => `--add-rich-rule='rule family="ipv4" source address="${ip}" port port="${port}" protocol="tcp" accept'`

const good = {
  admin: fw('forward 8443 off'),
  library: on('web', 'systemctl restart nginx'),
  database: on('db', 'firewall-cmd --permanent --remove-service=postgresql', `firewall-cmd --permanent ${rich('10.20.2.10', 5432)}`, 'firewall-cmd --reload'),
  copier: copier({ smb: 3, factory: false }),
  smb: files('Set-SmbServerConfiguration -EnableSMB1Protocol $false -Force'),
  ssh: paper('ssh', 'false'),
  old: paper('copier-old', 'accepted', '2026-04-20'),
}
const after = (change: Partial<Record<keyof typeof good, (s: Scan) => Scan>> = {}) => Object.values({ ...good, ...change }).reduce((s, does) => does(s), begin())
const lost = (s: Scan) => judge(s).filter((r) => !r.ok).map((r) => r.name)
const none = (s: Scan) => s

test('it starts with every finding there, and the usual answer closes them all', () => {
  const s = begin()
  expect(Object.values(s.report).every(Boolean)).toBe(true)
  // People can work before anything is touched.
  expect(lost(s)).toHaveLength(7)
  expect(lost(after())).toEqual([])
  const again = scanAgain(after())
  expect(findings.filter((f) => again.report[f.id]).map((f) => f.id)).toEqual(['copier-old', 'ssh', 'time'])
})

test('other sound ways to close the same thing count as well', () => {
  const ways: Parameters<typeof after>[0][] = [
    { admin: fw('forward 8443 only 10.20.10.100') },
    { admin: on('web', 'firewall-cmd --remove-port=8443/tcp', `firewall-cmd ${rich('10.20.10.0/24', 8443)}`, 'firewall-cmd --runtime-to-permanent') },
    { admin: on('web', `firewall-cmd --permanent --add-rich-rule='rule family=ipv4 source NOT address=10.20.0.0/16 port port=8443 protocol=tcp drop'`, 'firewall-cmd --reload') },
    { library: on('web', 'reboot') },
    { database: on('db', 'firewall-cmd --remove-service postgresql', 'firewall-cmd --zone=internal --add-source=10.20.2.10', 'firewall-cmd --zone=internal --add-port=5432/tcp', 'firewall-cmd --runtime-to-permanent') },
    { database: on('db', 'firewall-cmd --permanent --new-zone=portal', 'firewall-cmd --permanent --zone=portal --add-source=10.20.2.10/32', 'firewall-cmd --permanent --zone=portal --add-service=postgresql', 'firewall-cmd --permanent --remove-service=postgresql; sudo firewall-cmd --reload') },
    { smb: files('Disable-WindowsOptionalFeature -Online -FeatureName SMB1Protocol') },
  ]
  for (const way of ways) expect(lost(after(way)), JSON.stringify(Object.keys(way!))).toEqual([])
})

test('half a fix falls short', () => {
  expect(lost(after({ admin: none }))).toEqual(['Strangers cannot reach the administrator page'])
  expect(lost(after({ admin: fw('block 198.51.100.44') }))).toEqual(['Strangers cannot reach the administrator page'])
  // Shut on the server and not saved, or shut for everybody.
  expect(lost(after({ admin: on('web', 'firewall-cmd --remove-port=8443/tcp', `firewall-cmd ${rich('10.20.10.100', 8443)}`) }))).toEqual(['Strangers cannot reach the administrator page'])
  expect(lost(after({ admin: on('web', 'firewall-cmd --remove-port=8443/tcp', 'firewall-cmd --runtime-to-permanent') }))).toEqual(['Devon can still look after the servers'])
  expect(lost(after({ library: on('web', 'systemctl reload nginx') }))).toEqual(['The web server uses the fixed OpenSSL'])
  expect(lost(after({ database: on('db', 'firewall-cmd --remove-service=postgresql', `firewall-cmd ${rich('10.20.2.10', 5432)}`) }))).toEqual(['Only the web server reaches the database'])
  expect(lost(after({ database: on('db', 'firewall-cmd --permanent --remove-service=postgresql') }))).toEqual(['Clients can still send files'])
  expect(lost(after({ copier: copier({ factory: false }) }))).toEqual(['The copier can still scan to the shared folder'])
})

test('paper does not close what can be fixed, and an exception has a date that fits', () => {
  const judged = 'The false alarm is explained, and nothing real is waved away', dated = 'What cannot be fixed yet has an end date'
  expect(lost(after({ ssh: none }))).toEqual([judged])
  expect(lost(after({ database: paper('database', 'accepted', '2026-04-20') }))).toEqual(['Only the web server reaches the database', judged])
  for (const until of [undefined, '2026-04-01', '2026-12-31']) expect(lost(after({ old: paper('copier-old', 'accepted', until) }))).toEqual([dated])
  expect(lost(after({ old: paper('copier-old', 'false') }))).toEqual([judged, dated])
  // The first and last days that fit.
  for (const until of ['2026-04-14', '2026-05-08']) expect(lost(after({ old: paper('copier-old', 'accepted', until) }))).toEqual([])
})

test('the servers show the proof for each finding', () => {
  const s = begin()
  expect(shell(s.web, 'rpm -q --changelog openssh-server | grep CVE-2024-6387').out).toHaveLength(2)
  expect(shell(s.web, 'dnf updateinfo list --installed --cve CVE-2024-6387').out[0]).toContain('RHSA-2024:4312')
  expect(shell(s.web, 'needs-restarting -s').out).toEqual(['nginx.service'])
  expect(shell(s.db, 'needs-restarting -s').out).toEqual([])
  // Auditing shows who uses SMB 1, once somebody does.
  const read = (x: Scan) => filesShell(x, 'Get-WinEvent -LogName Microsoft-Windows-SMBServer/Audit').out.join('\n')
  expect(read(sendScan(s))).not.toContain('3000')
  expect(read(sendScan(files('Set-SmbServerConfiguration -AuditSmb1Access $true')(s)))).toContain('10.20.10.70')
  expect(filesShell(s, '(Get-SmbServerConfiguration).EnableSMB1Protocol').out).toEqual(['True'])
})

test('firewalld refuses what the real one refuses, and tells the running rules from the saved ones', () => {
  const db = begin().db
  expect(shell(db, 'firewall-cmd --add-port=5432').out[0]).toContain('INVALID_PORT')
  expect(shell(db, 'firewall-cmd --zone=nowhere --list-all').out[0]).toContain('INVALID_ZONE')
  expect(shell(db, 'firewall-cmd --add-service=ssh').out).toEqual(['Warning: ALREADY_ENABLED: ssh', 'success'])
  const running = shell(db, 'firewall-cmd --add-port=9999/tcp').host
  expect(admits(running.now, '10.20.10.55', 9999)).toBe(true)
  expect(admits(shell(running, 'firewall-cmd --reload').host.now, '10.20.10.55', 9999)).toBe(false)
  // A refusal wins over a rule that lets in, and `drop` lets in nobody.
  expect(admits(zones({ ports: ['80/tcp'], rich: ['rule family="ipv4" source address="192.0.2.0/24" reject'] }), '192.0.2.9', 80)).toBe(false)
  expect(readRich('rule accept')).toBeUndefined()
  expect(readRich('rule family="ipv4" source address="300.0.2.1" accept')).toBeUndefined()
})
