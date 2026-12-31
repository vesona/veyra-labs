// What the builder's jobs accept, asked of the model itself: other ways of doing a job count, and half a job does not.
import { expect, test } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { run, type Mode } from '../src/cases/warehouse/cli'
import { unmet, type Job } from '../src/builder/job'
import { JOBS } from '../src/builder/jobs'
import { addNetwork, addressOf, addRoute, configureSwitch, connect, LAN, LINE, networkFault, newSwitch, reach, routeFault, setLine, siteOf, unplug, wired, type Kind, type Network, type Rule, type Wired } from '../src/site/wired'

const all = (job: Job, w: Wired) => unmet(job, w, job.steps.length - 1).map((f) => f.step)
const typed = (w: Wired, lines: string[]) => {
  let site = siteOf(w, 'switch'), mode: Mode = { at: 'exec' }
  for (const line of lines) ({ site, mode } = run(site, mode, line))
  return configureSwitch(w, 'switch', site.switch!)
}
const [, visitors, offices] = JOBS

test('every job starts unfinished and its walk-through finishes every layout', () => {
  for (const job of JOBS) for (let layout = 0; layout < job.layouts; layout++) {
    expect(all(job, job.start(layout)), `${job.id} ${layout} at the start`).not.toEqual([])
    const w = job.demo(layout).flatMap((part) => part.moves).reduce((net, move) => move.change(net), job.start(layout))
    expect(all(job, w), `${job.id} ${layout} after the walk-through`).toEqual([])
  }
})

test('visitors: moving the staff to the new VLAN is as good, and unplugging the visitor is not', () => {
  const start = visitors.start(0)
  let w = typed(start, ['conf t', 'vlan 30', 'int range gi0/1-3', 'sw acc vlan 30', 'int gi0/12', 'sw mode trunk', 'end', 'wr'])
  // The Office network now belongs to the visitors' side, so the staff need one of their own on the new number.
  w = addNetwork(w, { name: 'Staff', vlan: 30, ip: '192.168.30.1', dhcp: true })
  expect(all(visitors, w)).toEqual([])
  expect(all(visitors, unplug(start, start.links.find((l) => l.a.node === 'guest')!.id))).toContain(0)
})

test('visitors: settings that were not saved do not survive a power cut', () => {
  const w = visitors.demo(0).filter((p) => p.step < 2).flatMap((p) => p.moves).reduce((net, move) => move.change(net), visitors.start(0))
  expect(all(visitors, w)).toEqual([2])
})

test('offices: a route is needed each way, and other numbers and a wider route are accepted', () => {
  let w = addNetwork(offices.start(0), { name: 'Shop', vlan: 1, ip: '172.16.5.1', dhcp: true, router: 'router2' })
  w = connect(w, { node: 'router', port: LINE }, { node: 'router2', port: LINE })
  w = setLine(setLine(w, 'router', '10.9.9.1'), 'router2', '10.9.9.2')
  w = addRoute(w, 'router2', { to: 'default', via: '10.9.9.1' })
  expect(reach(w, 'pc2', 'pc1')).toBeUndefined()
  expect(all(offices, w)).toContain(1)
  expect(all(offices, addRoute(w, 'router', { to: '172.16.0.0/16', via: '10.9.9.2' }))).toEqual([])
  expect(all(offices, addRoute(w, 'router', { to: '172.16.6.0/24', via: '10.9.9.2' }))).toContain(1)
})

test('offices: what cannot be right is refused with a reason', () => {
  const start = offices.start(0)
  expect(networkFault(start, { name: 'Branch', vlan: 1, ip: '192.168.1.1', dhcp: true, router: 'router2' })).toContain('its own')
  expect(routeFault(start, 'router', { to: '192.168.2.0/24', via: '10.0.0.2' })).toContain('office link')
  const w = setLine(start, 'router', '10.0.0.1')
  expect(routeFault(w, 'router', { to: '192.168.2.5/24', via: '10.0.0.2' })).toContain('whole network')
  expect(routeFault(w, 'router', { to: '192.168.2.0/24', via: '192.168.1.9' })).toContain('on the link')
})

test('the office link does not join two networks by itself', () => {
  const w = connect(offices.start(0), { node: 'router', port: LINE }, { node: 'router2', port: LINE })
  expect(reach(w, 'pc1', 'pc2')).toBeUndefined()
  expect(w.links.some((l) => l.a.port === LAN)).toBe(true)
})

// The bench in the engine keeps the same switch and router rules as site/wired.ts, in another language. Both answer
// these cases (there: SimBenchBuilderTests), so that one cannot change without the other.
type Case = {
  name: string; vlans?: number[]; ports?: Record<string, { vlan?: number; mode?: 'access' | 'trunk'; up?: boolean }>; nets?: Network[]; rules?: Rule[]
  router?: number; computers: Record<string, number>; addresses: Record<string, string>; reaches?: [string, string][]; blocked?: [string, string][]
}
const engine = [process.env.VeyraRoot, '../../veyra', '../../Veyra'].find((at) => at && existsSync(resolve(at, 'tests')))
const cases: Case[] = JSON.parse(readFileSync(resolve(engine ?? '../../Veyra', 'tests/Veyra.Tests/Veyra.Labs/wired-cases.json'), 'utf8'))

function built(c: Case): Wired {
  const thing = (id: string, kind: Kind) => ({ id, kind, name: id, x: 0, y: 0 })
  const sw = newSwitch('switch')
  for (const vlan of c.vlans ?? []) sw.running.vlans[vlan] = `vlan${vlan}`
  for (const [port, change] of Object.entries(c.ports ?? {})) Object.assign(sw.running.ports[Number(port) - 1], change)
  let w = wired([{ ...thing('switch', 'switch'), sw }, ...Object.keys(c.computers).map((id) => thing(id, 'pc'))])
  for (const [id, port] of Object.entries(c.computers)) w = connect(w, { node: id, port: 1 }, { node: 'switch', port })
  if (c.router === undefined) return w
  // The bench's router has the internet behind it. Here that is a cable to the socket in the wall.
  w = { ...w, nodes: [...w.nodes, thing('router', 'router'), thing('socket', 'socket')], nets: c.nets ?? [], rules: c.rules ?? [] }
  return connect(connect(w, { node: 'router', port: LAN }, { node: 'switch', port: c.router }), { node: 'router', port: 2 }, { node: 'socket', port: 1 })
}

test('the builder agrees with the bench about what reaches what', () => {
  for (const c of cases) {
    const w = built(c)
    for (const [id, starts] of Object.entries(c.addresses)) expect(addressOf(w, id)?.ip.startsWith(starts), `${c.name}: ${id} has ${addressOf(w, id)?.ip}`).toBe(true)
    for (const [from, to] of c.reaches ?? []) expect(reach(w, from, to), `${c.name}: ${from} reaches ${to}`).toBeDefined()
    for (const [from, to] of c.blocked ?? []) expect(reach(w, from, to), `${c.name}: ${from} does not reach ${to}`).toBeUndefined()
  }
})
