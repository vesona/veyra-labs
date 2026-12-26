/** The network desk's first shift: every fault shows as what people notice, and every reasonable repair clears it. */
import { expect, test } from '@playwright/test'
import { run as type, type Mode } from '../src/cases/warehouse/cli'
import { run as ps } from '../src/cases/powershell'
import { setServerAddress } from '../src/cases/clinicSite'
import { failing, CHECKS } from '../src/noc/checks'
import { company, siteIds, type Company, type SiteId } from '../src/noc/company'
import { LINES, OURS, faultById } from '../src/noc/faults'
import { grade, safety } from '../src/noc/grade'
import { change, pass, plan, report, start, tell, wait, affected, EARLIEST } from '../src/noc/shift'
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

const titles = (c: Company) => failing(c).map((check) => check.title)

test('a shift starts from a company where everything works and is safe', () => {
  expect(titles(company())).toEqual([])
  expect(safety(company())).toEqual([])
})

for (const fault of [...OURS.office, ...OURS.warehouse]) {
  test(`${fault.id}: it is noticed, and every reasonable repair clears all of it`, () => {
    const broken = fault.apply(company())
    expect(titles(broken).length).toBeGreaterThan(0)
    expect(FIXES[fault.id]?.length).toBeGreaterThan(0)
    for (const [i, fix] of FIXES[fault.id].entries()) {
      const fixed = { ...broken, sites: { ...broken.sites, [fault.site]: fix(broken.sites[fault.site]) } }
      expect(titles(fixed), `repair ${i + 1}`).toEqual([])
      expect(safety(fixed).filter((w) => !w.includes('restart')), `repair ${i + 1}`).toEqual([])
    }
  })
}

test('every pair of faults the desk can get is cleared by repairing each', () => {
  for (const a of OURS.office) for (const b of OURS.warehouse) {
    let c = b.apply(a.apply(company()))
    for (const f of [a, b]) c = { ...c, sites: { ...c.sites, [f.site]: FIXES[f.id][0](c.sites[f.site]) } }
    expect(titles(c), `${a.id} + ${b.id}`).toEqual([])
  }
})

test('a provider fault is noticed and nothing on our side mends it', () => {
  for (const line of LINES) expect(titles(line.apply(company())).length).toBeGreaterThan(0)
})

test('one fault can turn several checks red, and two different faults can look the same', () => {
  expect(titles(faultById('warehouse-service-KestrelStock').apply(company())).length).toBeGreaterThan(2)
  expect(titles(faultById('warehouse-uplink').apply(company()))).toEqual(titles(faultById('warehouse-line').apply(company())))
})

test('what the board says never names a part to fix', () => {
  for (const c of CHECKS) expect(`${c.title} ${c.down}`).not.toMatch(/port|switch|VLAN|lead|cable|service|firewall|router|server|provider|line\b|trunk/i)
})

test('shifts differ by seed, and the same seed gives the same shift', () => {
  const plans = Array.from({ length: 200 }, (_, seed) => plan(seed))
  expect(plan(7)).toEqual(plans[7])
  expect(new Set(plans.map((p) => p.map((f) => f.fault).sort().join())).size).toBeGreaterThan(80)
  expect(new Set(plans.flatMap((p) => p.map((f) => f.fault))).size).toBe(OURS.office.length + OURS.warehouse.length + LINES.length)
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
  while (shift.minute < EARLIEST || shift.coming.length) {
    for (const id of shift.happened.filter((f) => !done.has(f))) {
      const f = faultById(id)
      done.add(id)
      shift = f.owner === 'provider' ? report(shift, f.site).shift : change(shift, f.site, FIXES[id][0](shift.company.sites[f.site]))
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

test('ringing about a good line finds nothing, and about a bad one gets it mended', () => {
  const seed = 1, line = faultById(plan(seed).find((f) => faultById(f.fault).owner === 'provider')!.fault)
  const other: SiteId = siteIds.find((s) => s !== line.site)!
  let shift = pass(start(seed), 12)
  const clean = report(shift, other)
  expect(clean.said).toContain('clean')
  shift = report(clean.shift, line.site).shift
  expect(shift.company.lines[line.site]).toBe(false)
  expect(pass(shift, 10).company.lines[line.site]).toBe(true)
})

test('the server consoles answer on both sites', () => {
  const c = company()
  for (const id of siteIds) for (const line of ['ipconfig /all', 'Get-Service', 'Get-Process', 'net start', 'ping stock.kestrel.lan', 'nslookup files.kestrel.lan', 'Get-NetFirewallRule', 'Get-LocalUser', 'Get-SmbShare', 'Get-SmbShareAccess Projects', 'icacls C:\\Shares\\Projects', 'Get-Volume', 'Get-ScheduledTask', 'dir', 'Get-WinEvent -LogName System', 'Get-Disk', 'whoami']) {
    expect(() => ps(c.sites[id], line), `${id}: ${line}`).not.toThrow()
  }
  expect(ps(c.sites.office, 'ipconfig /all').out.join('\n')).toContain('192.168.50.1')
  expect(ps(setDevice(c.sites.office, 'server', {}), 'ping 192.168.50.1').out.join('\n')).toContain('Reply')
})
