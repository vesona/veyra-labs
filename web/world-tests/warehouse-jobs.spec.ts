/** The warehouse jobs that are built at a console: every job starts failing, several right answers pass, near misses do not. */
import { expect, test } from '@playwright/test'
import { run, type Mode } from '../src/cases/warehouse/cli'
import { runRouter, type RouterMode } from '../src/cases/warehouse/routerCli'
import { cable, type Site } from '../src/site/model'
import { grade } from '../src/site/scenario'
import { rulesBack } from '../src/site/scenarios/warehouse-router'
import { newSwitch } from '../src/site/scenarios/warehouse-switch'

const onSwitch = (site: Site, ...lines: string[]) => lines.reduce<{ site: Site; mode: Mode }>((now, line) => run(now.site, now.mode, line), { site, mode: { at: 'exec' } }).site
const onRouter = (site: Site, ...lines: string[]) => lines.reduce<{ site: Site; mode: RouterMode }>((now, line) => {
  const next = runRouter(now.site, now.mode, line)
  expect(next.out.filter((l) => l.startsWith('%')), line).toEqual([])
  return next
}, { site, mode: { at: 'exec' } }).site
const failing = (job: typeof newSwitch, site: Site) => grade(job, site).filter((r) => !r.ok).map((r) => r.name)

const SWITCH = ['conf t', 'hostname sw-bay', 'vlan 10', 'name STOCK', 'vlan 20', 'name GUEST', 'vlan 30', 'name CAMERAS',
  'int range g0/1-4', 'sw mode access', 'sw access vlan 10', 'sw port-security', 'int g0/7', 'sw access vlan 20', 'sw port-security', 'int g0/9', 'sw access vlan 30', 'sw port-security',
  'int g0/11', 'sw mode trunk', 'int range g0/5-6,g0/8,g0/10,g0/12', 'shutdown', 'end']
const plug = (site: Site, ports: Record<string, number>) => Object.entries(ports).reduce((s, [id, n]) => cable(s, id, n), site)
const PLAN = { server: 1, office: 2, scanners: 3, printer: 4, guest: 7, camera: 9, router: 11 }

test('a new switch can be set up before or after the leads go in, and must be saved', () => {
  expect(failing(newSwitch, newSwitch.site())).toHaveLength(9)
  expect(failing(newSwitch, onSwitch(plug(newSwitch.site(), PLAN), ...SWITCH, 'wr'))).toEqual([])
  const after = plug(onSwitch(newSwitch.site(), ...SWITCH), PLAN)
  expect(failing(newSwitch, after)).toEqual(['Configuration is saved'])
  expect(failing(newSwitch, onSwitch(after, 'reload'))).toContain('Internet link')
})

test('two leads swapped on the new switch are found, and any port of the right network will do', () => {
  const site = onSwitch(newSwitch.site(), ...SWITCH, 'wr')
  expect(failing(newSwitch, plug(site, { ...PLAN, guest: 4, printer: 7 }))).toEqual(expect.arrayContaining(['Label printer reaches the stock server', 'Visitors are kept apart']))
  expect(failing(newSwitch, plug(site, { ...PLAN, server: 4, printer: 1 }))).toEqual([])
})

const VISITORS = ['conf t', 'ip access-list ext VISITORS', 'no 10', '30 deny ip any 192.168.30.0 0.0.0.255', '40 permit ip any any']
const CAMERAS = ['ip access-list ext CAMERAS', 'permit udp any eq bootpc any eq bootps', 'permit tcp host 192.168.30.61 eq 554 host 192.168.10.21 established', 'int g0/0.30', 'ip access-group CAMERAS in']
const STOCK = ['ip access-list ext STOCK', 'permit tcp host 192.168.10.21 host 192.168.30.61 eq 554', 'deny ip 192.168.10.0 0.0.0.255 192.168.30.0 0.0.0.255', 'permit ip any any', 'int g0/0.10', 'ip access-group STOCK in']

test('the router lets visitors in at first, and the usual lists put it right', () => {
  expect(failing(rulesBack, rulesBack.site())).toEqual(['Visitors reach none of the company’s devices', 'No other stock device reaches the camera', 'The camera starts no connection of its own'])
  expect(failing(rulesBack, onRouter(rulesBack.site(), ...VISITORS, ...CAMERAS, ...STOCK, 'end'))).toEqual(['The router’s configuration is saved'])
  expect(failing(rulesBack, onRouter(rulesBack.site(), ...VISITORS, ...CAMERAS, ...STOCK, 'end', 'wr'))).toEqual([])
})

test('other right answers pass: numbered lists, and a list on the way out to the cameras', () => {
  expect(failing(rulesBack, onRouter(rulesBack.site(), 'conf t', 'access-list 120 deny ip any 192.168.0.0 0.0.31.255', 'access-list 120 permit udp any any eq 53', 'access-list 120 permit tcp any any range 80 443',
    'access-list 120 permit udp any eq 68 host 255.255.255.255 eq 67', 'int g0/0.20', 'ip access-group 120 in',
    ...CAMERAS, 'ip access-list ext TO-CAMERAS', 'permit tcp host 192.168.10.21 host 192.168.30.61 eq 554', 'int g0/0.30', 'ip access-group TO-CAMERAS out', 'do wr'))).toEqual([])
})

test('the usual slips are caught, each by its own check', () => {
  const fixed = (...lines: string[]) => failing(rulesBack, onRouter(rulesBack.site(), ...lines, 'do wr'))
  // Nothing after the denies: the unwritten one stops the internet and the requests for an address.
  expect(fixed('conf t', 'ip access-list ext VISITORS', 'no 10', 'deny ip any 192.168.30.0 0.0.0.255', ...CAMERAS, ...STOCK)).toEqual(['Visitors still have the internet', 'Every network can still get addresses'])
  // The camera's answer is forgotten.
  expect(fixed(...VISITORS, ...CAMERAS.filter((l) => !l.includes('established')), ...STOCK)).toEqual(['The office PC sees the bay camera'])
  expect(fixed(...VISITORS, ...CAMERAS.filter((l) => !l.includes('bootpc')), ...STOCK)).toEqual(['Every network can still get addresses'])
  // A subnet mask where the wildcard mask belongs.
  expect(fixed('conf t', 'ip access-list ext VISITORS', 'no 10', 'no 20', 'deny ip any 192.168.10.0 255.255.255.0', 'permit ip any any', ...CAMERAS, ...STOCK)).toContain('Visitors reach none of the company’s devices')
  // The list for the cameras exists and is on no interface.
  expect(fixed(...VISITORS, ...CAMERAS.slice(0, 3), ...STOCK)).toEqual(['The camera starts no connection of its own'])
})

test('the console reads back what was typed and refuses what a router would', () => {
  const site = onRouter(rulesBack.site(), ...VISITORS, 'end')
  expect(runRouter(site, { at: 'exec' }, 'sh access-lists').out).toEqual(['Extended IP access list VISITORS', '    20 deny ip any 192.168.10.0 0.0.0.255', '    30 deny ip any 192.168.30.0 0.0.0.255', '    40 permit ip any any'])
  const list: RouterMode = { at: 'list', list: 'VISITORS' }
  for (const line of ['permit ip any any eq 80', '20 permit ip any host 10.0.0.1', 'permit any any', 'permit icmp any any established', 'permit tcp any 300.1.1.1 0.0.0.0', 'allow ip any any']) {
    const out = runRouter(site, list, line)
    expect(out.site, line).toBe(site)
    expect(out.out[0], line).toMatch(/^%/)
  }
})
