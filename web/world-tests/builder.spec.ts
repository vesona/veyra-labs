/** The network builder: what reaches what across switches and a router, and that the first job can be done. */
import { expect, test } from '@playwright/test'
import { run, type Mode } from '../src/cases/warehouse/cli'
import { newBox, nextMove, unmet } from '../src/builder/job'
import { firstOffice as job } from '../src/builder/jobFirst'
import { cableEffect } from '../src/builder/ports'
import { add, addNetwork, addressOf, configureSwitch, connect, newSwitch, node, reach, siteOf, unplug, wired, type Network, type Node, type Wired } from '../src/site/wired'

const shown = (layout: number) => job.demo(layout).flatMap((part) => part.moves).reduce((w, m) => m.change(w), job.start(layout))

/** Commands typed into one switch's console. */
const cli = (w: Wired, id: string, ...lines: string[]) => {
  let site = siteOf(w, id), mode: Mode = { at: 'exec' }
  for (const line of lines) ({ site, mode } = run(site, mode, line))
  return configureSwitch(w, id, site.switch!)
}
const sw = (id: string): Node => ({ id, kind: 'switch', name: id, x: 0, y: 0, sw: newSwitch(id) })
const pc = (id: string): Node => ({ id, kind: 'pc', name: id, x: 0, y: 0 })

test('"Show me how" ends with every step met, in every arrangement', () => {
  for (let layout = 0; layout < job.layouts; layout++) expect(unmet(job, shown(layout), 2)).toEqual([])
})

test('each part of the demonstration meets its own step', () => {
  let w = job.start(0)
  for (const part of job.demo(0)) {
    expect(unmet(job, w, part.step).map((f) => f.step)).toContain(part.step)
    w = part.moves.reduce((now, m) => m.change(now), w)
    expect(unmet(job, w, part.step)).toEqual([])
  }
})

test('a fresh office says where to look, and nothing has an address', () => {
  const w = job.start(0)
  expect(unmet(job, w, 0)[0].says).toContain('tray')
  expect(addressOf(w, 'pc1')).toBeUndefined()
})

test('without a router computers make up addresses and can still print', () => {
  let w = add(job.start(0), newBox('switch', 0, 0))
  for (const [i, id] of ['pc1', 'pc2', 'printer'].entries()) w = connect(w, { node: id, port: 1 }, { node: 'switch', port: i + 1 })
  expect(unmet(job, w, 0)).toEqual([])
  expect(addressOf(w, 'pc1')!.ip).toMatch(/^169\.254\./)
  expect(unmet(job, w, 1)[0].says).toContain('made one up')
})

test('another working build passes too: other ports, other names, other addresses', () => {
  let w = add(add(job.start(0), newBox('switch', 0, 0)), newBox('router', 0, 0))
  for (const [port, id] of [[9, 'pc1'], [4, 'pc2'], [11, 'printer']] as const) w = connect(w, { node: id, port: 1 }, { node: 'switch', port })
  w = connect(connect(w, { node: 'switch', port: 2 }, { node: 'router', port: 1 }), { node: 'socket', port: 1 }, { node: 'router', port: 2 })
  w = addNetwork(w, { name: 'Desks', vlan: 1, ip: '10.4.0.1', dhcp: true })
  expect(unmet(job, w, 2)).toEqual([])
})

test('the provider cable in the wrong router port, or a shut switch port, is not the internet', () => {
  const good = shown(0)
  const out = good.links.find((l) => l.b.node === 'socket')!
  expect(unmet(job, unplug(good, out.id), 2)[0].says).toContain('internet port')
  const shut = cli(good, 'switch', 'conf t', 'int g0/1', 'shutdown')
  expect(reach(shut, 'pc1', 'printer')).toBeUndefined()
})

test('two switches carry a VLAN over a trunk, and keep other VLANs apart', () => {
  let w = wired([sw('a'), sw('b'), pc('one'), pc('two'), pc('other')])
  w = connect(connect(w, { node: 'one', port: 1 }, { node: 'a', port: 1 }), { node: 'two', port: 1 }, { node: 'b', port: 1 })
  w = connect(connect(w, { node: 'other', port: 1 }, { node: 'b', port: 2 }), { node: 'a', port: 12 }, { node: 'b', port: 12 })
  expect(reach(w, 'one', 'two')).toHaveLength(3)
  w = cli(w, 'a', 'conf t', 'int g0/1', 'switchport access vlan 10', 'int g0/12', 'switchport mode trunk')
  w = cli(w, 'b', 'conf t', 'int g0/1', 'switchport access vlan 10', 'int g0/12', 'switchport mode trunk')
  expect(reach(w, 'one', 'two')).toBeTruthy()
  expect(reach(w, 'one', 'other')).toBeUndefined()
  // Nothing was saved, so a power cut puts both switches back to one network.
  expect(reach(w, 'one', 'other', true)).toBeTruthy()
})

test('a router joins two networks only where a rule allows it', () => {
  const office: Network = { name: 'Office', vlan: 1, ip: '192.168.1.1', dhcp: true }
  let w = wired([sw('a'), { id: 'router', kind: 'router', name: 'Router', x: 0, y: 0 }, pc('one'), pc('guest')])
  w = connect(connect(connect(w, { node: 'one', port: 1 }, { node: 'a', port: 1 }), { node: 'guest', port: 1 }, { node: 'a', port: 2 }), { node: 'router', port: 1 }, { node: 'a', port: 12 })
  w = cli(w, 'a', 'conf t', 'int g0/2', 'switchport access vlan 20', 'int g0/12', 'switchport mode trunk')
  w = addNetwork(addNetwork(w, office), { name: 'Guests', vlan: 20, ip: '192.168.20.1', dhcp: true })
  expect(addressOf(w, 'guest')!.ip).toMatch(/^192\.168\.20\./)
  expect(reach(w, 'guest', 'one')).toBeUndefined()
  w = { ...w, rules: [...w.rules, { from: 'Guests', to: 'Office', action: 'Allow' }] }
  expect(reach(w, 'guest', 'one')).toBeTruthy()
  expect(node(w, 'one').name).toBe('one')
})

test('the router cabled on both sides and nothing else: the plan says what comes next', () => {
  let w = add(add(job.start(0), newBox('switch', 0, 0)), newBox('router', 0, 0))
  w = connect(connect(w, { node: 'socket', port: 1 }, { node: 'router', port: 2 }), { node: 'router', port: 1 }, { node: 'switch', port: 1 })
  expect(nextMove(job, w, 1)).toBe('Cable Rosa’s computer to any free port on the switch.')
  for (const [i, id] of ['pc1', 'pc2', 'printer'].entries()) w = connect(w, { node: id, port: 1 }, { node: 'switch', port: i + 2 })
  expect(nextMove(job, w, 1)).toContain('give it a network')
  w = addNetwork(w, { name: 'Office', vlan: 1, ip: '192.168.1.1', dhcp: true })
  expect(nextMove(job, w, 2)).toBe('Press Test the network.')
})

test('a cable says what it did, right or wrong', () => {
  const w = add(add(job.start(0), newBox('switch', 0, 0)), newBox('router', 0, 0))
  expect(cableEffect(w, { node: 'router', port: 1 }, { node: 'switch', port: 1 })).toBe('The router is joined to the office.')
  expect(cableEffect(w, { node: 'switch', port: 1 }, { node: 'router', port: 2 })).toContain('faces outwards')
  expect(cableEffect(w, { node: 'router', port: 1 }, { node: 'socket', port: 1 })).toContain('faces the office')
})
