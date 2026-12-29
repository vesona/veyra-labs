/** The network desk's shifts: every fault shows as what people notice, and every reasonable repair clears it. */
import { expect, test } from '@playwright/test'
import { run as type, type Mode } from '../src/cases/warehouse/cli'
import { run as ps } from '../src/cases/powershell'
import { setServerAddress } from '../src/cases/clinicSite'
import { failing, state, CHECKS, TEAMS } from '../src/noc/checks'
import { company, siteIds, type Company, type SiteId } from '../src/noc/company'
import { LINES, OURS, SLOW, faultById, type Fault } from '../src/noc/faults'
import { counters } from '../src/noc/network'
import { askVisitors, newLead } from '../src/noc/onsite'
import { siteMap } from '../src/site/map'
import { grade, safety } from '../src/noc/grade'
import { change, pass, plan, report, start, switchLine, tell, wait, affected, EARLIEST } from '../src/noc/shift'
import { cable, setDevice, setHostFirewall, setService, type Site } from '../src/site/model'
import { standard } from '../src/site/hostFirewall'

type Fix = (site: Site) => Site

const cli = (...lines: string[]): Fix => (site) => ['conf t', ...lines, 'end', 'write memory'].reduce((now, line) => {
  const next = type(now.site, now.mode, line)
  return { site: next.site, mode: next.mode }
}, { site, mode: { at: 'exec' } as Mode }).site
const shell = (line: string): Fix => (site) => ps(site, line).site
const port = (n: number, ...lines: string[]) => cli(`int g0/${n}`, ...lines)
const unshut = (n: number) => port(n, 'no shutdown')
const vlan = (n: number, id: number) => port(n, `switchport access vlan ${id}`)
/** Somebody on site puts a lead back: into its own port, or into another set up for it. */
const replug = (device: string, at: number): Fix[] => [
  (s) => cable(s, device, at),
  (s) => cable(port(5, 'switchport access vlan 10', 'no shutdown')(s), device, 5),
]
const trunk = [port(11, 'switchport mode trunk')]
const starts = (name: string) => [shell(`Start-Service ${name}`), shell(`Restart-Service ${name}`), shell(`net start "${name === 'KestrelStock' ? 'Kestrel Stock' : 'Server'}"`), (s: Site) => setService(s, 'server', name, { state: 'running' })]
const rules = (s: Site) => s.devices.server.hostFirewall!.rules

const FIXES: Record<string, Fix[]> = {
  'warehouse-vlan-scanners': [vlan(3, 10), (s) => cable(port(5, 'switchport access vlan 10', 'no shutdown')(s), 'scanners', 5)],
  'warehouse-vlan-server': [vlan(1, 10), (s) => cable(port(5, 'switchport access vlan 10', 'no shutdown')(s), 'server', 5)],
  'warehouse-shut-printer': [unshut(4), ...replug('printer', 4).slice(1)],
  'warehouse-shut-office': [unshut(2), ...replug('office', 2).slice(1)],
  'warehouse-lead-scanners': replug('scanners', 3),
  'warehouse-lead-printer': replug('printer', 4),
  'warehouse-uplink': trunk,
  'warehouse-service-KestrelStock': starts('KestrelStock'),
  'warehouse-firewall': [
    shell('Remove-NetFirewallRule -DisplayName "Lockdown (HTTPS)"'), shell('Disable-NetFirewallRule -DisplayName "Lockdown (HTTPS)"'),
    (s) => setHostFirewall(s, 'server', standard.rules.length ? { off: [], rules: rules(s).filter((r) => r.action !== 'Block') } : standard),
  ],
  'warehouse-loop': [port(5, 'shutdown'), port(6, 'shutdown'), cli('spanning-tree vlan 1-4094'), (s) => ({ ...s, spare: [5] }), (s) => ({ ...s, spare: undefined }), vlan(6, 20)],
  'office-service-LanmanServer': starts('LanmanServer'),
  'office-shut-server': [unshut(1), (s) => cable(port(5, 'switchport access vlan 10', 'no shutdown')(s), 'server', 5)],
  'office-shut-printer': [unshut(4), ...replug('printer', 4).slice(1)],
  'office-vlan-printer': [vlan(4, 10)],
  'office-vlan-finance': [vlan(3, 10)],
  'office-lead-server': replug('server', 1),
  'office-lead-printer': replug('printer', 4),
  'office-uplink': trunk,
  'office-vlan-gone': [cli('vlan 10', 'name STAFF'), cli('vlan 10')],
  'office-isolated': [
    (s) => setServerAddress(s, { dhcp: true, reserve: 10 }), (s) => setServerAddress(s, { ip: '192.168.50.10', mask: '255.255.255.0', gateway: '192.168.50.1' }),
    shell('netsh interface ip set address "Ethernet" dhcp'), shell('netsh interface ip set address "Ethernet" static 192.168.50.10 255.255.255.0 192.168.50.1'),
  ],
}

type Repair = (company: Company) => Company
const atSite = (site: SiteId, fix: Fix): Repair => (c) => ({ ...c, sites: { ...c.sites, [site]: fix(c.sites[site]) } })

/** Every reasonable way of putting one fault of ours right. */
function repairs(fault: Fault): Repair[] {
  const [site, kind, device] = [fault.site, ...fault.id.slice(fault.site.length + 1).split('-')]
  if (kind === 'copy') {
    return [shell('Stop-Service KestrelBackup'), shell('net stop "Kestrel Offsite Copy"'), shell('Stop-Process -Name KestrelBackup'),
      (s: Site) => setService(s, 'server', 'KestrelBackup', { state: 'stopped' }), port(1, 'shutdown')].slice(0, 4).map((fix) => atSite(site, fix))
  }
  if (kind === 'download') return [(c) => askVisitors(c, site).company, ...[port(7, 'shutdown'), (s: Site) => cable(s, 'guest', 0)].map((fix) => atSite(site, fix))]
  if (kind === 'worn') return [(c) => newLead(c, site, device).company]
  return (FIXES[fault.id] ?? []).map((fix) => atSite(site, fix))
}
const slowFaults = [...SLOW.office, ...SLOW.warehouse]
const ourFaults = [...OURS.office, ...OURS.warehouse, ...slowFaults]

const titles = (c: Company) => failing(c).map((check) => check.title)

test('a shift starts from a company where everything works and is safe', () => {
  expect(titles(company())).toEqual([])
  expect(safety(company())).toEqual([])
})

for (const fault of ourFaults) {
  test(`${fault.id}: it is noticed, and every reasonable repair clears all of it`, () => {
    const broken = fault.apply(company())
    expect(titles(broken).length).toBeGreaterThan(0)
    expect(repairs(fault).length).toBeGreaterThan(0)
    for (const [i, repair] of repairs(fault).entries()) {
      const fixed = repair(broken)
      expect(titles(fixed), `repair ${i + 1}`).toEqual([])
      expect(safety(fixed).filter((w) => !w.includes('restart')), `repair ${i + 1}`).toEqual([])
    }
  })
}

test('every pair of faults the desk can get is cleared by repairing each', () => {
  for (const a of [...OURS.office, ...SLOW.office]) for (const b of [...OURS.warehouse, ...SLOW.warehouse]) {
    let c = b.apply(a.apply(company()))
    for (const f of [a, b]) c = repairs(f)[0](c)
    expect(titles(c), `${a.id} + ${b.id}`).toEqual([])
  }
})

test('a slow fault leaves things working, only slowly', () => {
  for (const fault of slowFaults) {
    const hit = fault.apply(company())
    for (const check of failing(hit)) expect(state(check, hit), `${fault.id}: ${check.id}`).toBe('slow')
  }
})

test('a provider fault is noticed, the backup line carries the site, and nothing else on our side mends it', () => {
  for (const line of LINES) {
    const hit = line.apply(company())
    expect(titles(hit).length).toBeGreaterThan(0)
    expect(titles({ ...hit, wan: { ...hit.wan, [line.site]: { ...hit.wan[line.site], use: 'backup' } } })).toEqual([])
  }
})

test('the backup line is smaller: what fills the main one fills it too', () => {
  for (const id of siteIds) {
    const hit = faultById(`${id}-download`).apply(faultById(`${id}-line`).apply(company()))
    const moved = { ...hit, wan: { ...hit.wan, [id]: { ...hit.wan[id], use: 'backup' as const } } }
    expect(failing(moved).length).toBeGreaterThan(0)
    expect(failing(moved).map((c) => state(c, moved))).not.toContain('down')
  }
})

test('the switch counts what fills a line and what a damaged lead loses, and the map shows neither', () => {
  const server = (c: Company) => counters(c, 'warehouse').find((p) => p.port === 1)!
  expect(server(company()).mbit).toBeLessThan(10)
  expect(server(faultById('warehouse-copy').apply(company())).mbit).toBeGreaterThan(100)
  expect(server(faultById('warehouse-worn-server').apply(company())).errors).toBeGreaterThan(0)
  for (const fault of [...slowFaults, faultById('warehouse-vlan-server'), faultById('office-isolated'), faultById('office-service-LanmanServer')]) {
    expect(siteMap(fault.apply(company()).sites[fault.site]), fault.id).toEqual(siteMap(company().sites[fault.site]))
  }
})

test('one fault can turn several checks red, and two different faults can look the same', () => {
  expect(titles(faultById('warehouse-service-KestrelStock').apply(company())).length).toBeGreaterThan(2)
  expect(titles(faultById('warehouse-uplink').apply(company()))).toEqual(titles(faultById('warehouse-line').apply(company())))
})

test('what the board says never names a part to fix', () => {
  for (const c of CHECKS) expect(`${c.title} ${c.down} ${c.slow}`).not.toMatch(/port|switch|VLAN|lead|cable|service|firewall|router|server|provider|line\b|trunk/i)
})

test('shifts differ by seed, and the same seed gives the same shift', () => {
  const plans = Array.from({ length: 200 }, (_, seed) => plan(seed))
  expect(plan(7)).toEqual(plans[7])
  expect(new Set(plans.map((p) => p.map((f) => f.fault).sort().join())).size).toBeGreaterThan(80)
  expect(new Set(plans.flatMap((p) => p.map((f) => f.fault))).size).toBe(ourFaults.length + LINES.length)
  for (const p of plans) {
    expect(p.filter((f) => faultById(f.fault).owner === 'provider')).toHaveLength(1)
    expect(p[0].at).toBe(0)
    expect(Math.max(...p.map((f) => f.at))).toBeLessThan(EARLIEST)
  }
})

/** Plays a shift well: repairs each fault as it arrives, rings the provider and keeps people told. */
function play(seed: number) {
  let shift = start(seed)
  const done = new Set<string>()
  while (shift.minute < EARLIEST || shift.coming.length || Object.keys(shift.provider).length || shift.happened.some((f) => !done.has(f))) {
    for (const id of shift.happened.filter((f) => !done.has(f))) {
      const f = faultById(id)
      done.add(id)
      if (f.owner === 'provider') shift = switchLine(report(shift, f.site).shift, f.site, 'backup')
      else {
        const fixed = repairs(f)[0](shift.company)
        shift = change({ ...shift, company: fixed }, f.site, fixed.sites[f.site])
      }
    }
    for (const id of siteIds) {
      const { use, main } = shift.company.wan[id]
      if (use === 'backup' && main.up && !main.loss) shift = switchLine(shift, id, 'main')
    }
    if (affected(shift).length) shift = tell(shift, affected(shift), 'looking', '')
    shift = wait(shift)
  }
  return shift
}

test('a shift played well scores high on every seed', () => {
  for (let seed = 0; seed < 100; seed++) {
    const { score, results } = grade(play(seed))
    expect(score, `seed ${seed}: ${results.filter((r) => !r.ok).map((r) => r.detail).join(' ')}`).toBeGreaterThanOrEqual(90)
  }
})

test('an empty desk scores low, and calling something fixed while it is down is noted', () => {
  const idle = pass(start(3), 20)
  expect(grade(idle).score).toBeLessThan(25)
  const false_ = tell(idle, affected(idle), 'fixed', '')
  expect(false_.updates[0].wrong.length).toBeGreaterThan(0)
})

test('word sent before a team has noticed anything tells them nothing', () => {
  const early = tell(start(3), [...TEAMS], 'looking', '')
  const later = pass(early, 20)
  expect(grade(later).results.find((r) => r.name === 'People told')!.points).toBeLessThan(20)
  expect(grade(tell(later, affected(later), 'looking', '')).results.find((r) => r.name === 'People told')!.points).toBe(20)
})

test('every fault says where it could have been seen', () => {
  for (const f of [...ourFaults, ...LINES]) expect(f.shows.length, f.id).toBeGreaterThan(20)
})

test('ringing about a good line finds nothing, and about a bad one gets it mended', () => {
  const seed = 1, line = faultById(plan(seed).find((f) => faultById(f.fault).owner === 'provider')!.fault)
  const other: SiteId = siteIds.find((s) => s !== line.site)!
  let shift = pass(start(seed), 12)
  const clean = report(shift, other)
  expect(clean.said).toContain('clean')
  shift = report(clean.shift, line.site).shift
  expect(shift.company.wan[line.site].main).not.toEqual({ up: true, loss: 0 })
  expect(pass(shift, 10).company.wan[line.site].main).toEqual({ up: true, loss: 0 })
})

test('a shift where nothing was felt costs no marks for telling', () => {
  const quiet = grade({ ...start(1), happened: [], since: {}, how: {}, lost: {}, company: company(), coming: [] })
  expect(quiet.results.find((r) => r.name === 'People told')!.points).toBe(20)
})

test('the server consoles answer on both sites', () => {
  const c = company()
  for (const id of siteIds) for (const line of ['ipconfig /all', 'Get-Service', 'Get-Process', 'net start', 'ping stock.kestrel.lan', 'nslookup files.kestrel.lan', 'Get-NetFirewallRule', 'Get-LocalUser', 'Get-SmbShare', 'Get-SmbShareAccess Projects', 'icacls C:\\Shares\\Projects', 'Get-Volume', 'Get-ScheduledTask', 'dir', 'Get-WinEvent -LogName System', 'Get-Disk', 'whoami']) {
    expect(() => ps(c.sites[id], line), `${id}: ${line}`).not.toThrow()
  }
  expect(ps(c.sites.office, 'ipconfig /all').out.join('\n')).toContain('192.168.50.1')
  expect(ps(setDevice(c.sites.office, 'server', {}), 'ping 192.168.50.1').out.join('\n')).toContain('Reply')
})
