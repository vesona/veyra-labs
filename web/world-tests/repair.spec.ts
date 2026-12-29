/** SPOILERS: the tests below hold solutions to "Monday's fault calls". */
import { expect, test } from '@playwright/test'
import { run, type Mode } from '../src/cases/warehouse/cli'
import { unmet } from '../src/builder/job'
import { repair as job } from '../src/builder/jobRepair'
import { books, known } from '../src/screens/manuals'
import { addressOf, configureSwitch, connect, LAN, linkAt, reach, siteOf, unplug, WAN, type Wired } from '../src/site/wired'

const cli = (w: Wired, ...lines: string[]) => {
  let site = siteOf(w, 'switch'), mode: Mode = { at: 'exec' }
  for (const line of lines) ({ site, mode } = run(site, mode, line))
  return configureSwitch(w, 'switch', site.switch!)
}
const cable = (w: Wired, id: string, port: number, to: { node: string; port: number }) => {
  const old = linkAt(w, id, port)
  return connect(old ? unplug(w, old.id) : w, { node: id, port }, to)
}
const last = job.steps.length - 1
const port = (w: Wired, n: number, ...lines: string[]) => cli(w, 'conf t', `int g0/${n}`, ...lines, 'end', 'write memory')

/** The plain fix for each arrangement. */
const FIXES: ((w: Wired) => Wired)[] = [
  (w) => port(port(w, 2, 'no shutdown'), 12, 'switchport mode trunk'),
  (w) => cable(port(w, 5, 'switchport access vlan 1'), 'router', WAN, { node: 'socket', port: 1 }),
  (w) => port(port(port(w, 8, 'switchport access vlan 1'), 6, 'no shutdown'), 11, 'switchport mode trunk'),
]
/** A different sound fix: move the cable to another port instead of repairing the one it is in, where that works. */
const OTHERWISE: ((w: Wired) => Wired)[] = [
  (w) => port(cable(w, 'pc2', 1, { node: 'switch', port: 7 }), 12, 'switchport mode trunk'),
  (w) => cable(cable(port(w, 5, 'shutdown'), 'pc1', 1, { node: 'switch', port: 8 }), 'router', WAN, { node: 'socket', port: 1 }),
  (w) => port(cable(cable(cable(w, 'router', LAN, { node: 'switch', port: 1 }), 'printer', 1, { node: 'switch', port: 9 }), 'pc3', 1, { node: 'switch', port: 10 }), 1, 'no shutdown'),
]

test('every arrangement starts broken, and "Show me how" mends it', () => {
  for (let layout = 0; layout < job.layouts; layout++) {
    expect(unmet(job, job.start(layout), last).length).toBeGreaterThan(1)
    const shown = job.demo(layout).flatMap((part) => part.moves).reduce((w, m) => m.change(w), job.start(layout))
    expect(unmet(job, shown, last)).toEqual([])
  }
})

test('the plain fix passes', () => {
  FIXES.forEach((fix, layout) => expect(unmet(job, fix(job.start(layout)), last)).toEqual([]))
})

test('a different fix passes too', () => {
  for (const layout of [0, 1]) expect(unmet(job, OTHERWISE[layout](job.start(layout)), last)).toEqual([])
  // The router's cable goes back to its first port, which is still a trunk.
  expect(unmet(job, OTHERWISE[2](job.start(2)), last)).toEqual([])
})

test('one network for everybody is not a fix', () => {
  let w = job.start(2)
  w = port(port(port(w, 8, 'switchport access vlan 1'), 6, 'no shutdown'), 7, 'switchport access vlan 1')
  expect(reach(w, 'guest', 'internet')).toBeTruthy()
  expect(unmet(job, w, last).map((f) => f.step)).toContain(2)
})

test('a fix that is not saved does not survive', () => {
  const w = cli(job.start(0), 'conf t', 'int g0/2', 'no shutdown', 'int g0/12', 'switchport mode trunk', 'end')
  expect(unmet(job, w, last).map((f) => f.step)).toEqual([last])
})

test('nothing on the way says what was changed', () => {
  for (let layout = 0; layout < job.layouts; layout++) {
    for (const fault of unmet(job, job.start(layout), last)) expect(fault.says).not.toMatch(/trunk|VLAN|shutdown|port \d/i)
  }
})

test('a computer on a port that is off has no link, so no address at all', () => {
  const w = job.start(0)
  expect(addressOf(w, 'pc2')).toBeUndefined()
  expect(reach(w, 'pc2', 'printer')).toBeUndefined()
  expect(reach(w, 'printer', 'pc2')).toBeUndefined()
  expect(addressOf(port(w, 2, 'no shutdown'), 'pc2')!.ip).toMatch(/^192\.168\.1\./)
})

test('the switch knows both ways to save, and names no makers this office has none of', () => {
  expect(known(books.switch, 'copy running-config startup-config', true)).toBe(true)
  expect(known(books.switch, 'copy run start', true)).toBe(true)
  const { out } = run(siteOf(job.start(0), 'switch'), { at: 'exec' }, 'show mac address-table')
  expect(out.join('\n')).not.toContain('Makers')
})
