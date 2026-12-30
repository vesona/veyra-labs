import { inPort, type Config } from '../model'
import type { Scenario, Task } from '../scenario'
import { internet, onCameras, reachesStock, saved, sparesShut, visitorsApart, warehouse } from '../warehouse'

const NAMES: Record<number, string> = { 10: 'STOCK', 20: 'GUEST', 30: 'CAMERAS' }

const named: Task = {
  name: 'The switch and its networks have their names',
  check: (site) => {
    const { hostname, vlans } = site.switch!.running
    const wrong = [...(hostname === 'sw-bay' ? [] : [`the switch is called ${hostname ?? 'Switch'}`]),
      ...Object.entries(NAMES).flatMap(([id, name]) => vlans[Number(id)] === name ? [] : [`VLAN ${id} ${vlans[Number(id)] ? `is called ${vlans[Number(id)]}` : 'does not exist'}`])]
    return { ok: !wrong.length, detail: wrong.length ? wrong.join(', ') : 'as on the plan' }
  },
}
const secured: Task = {
  name: 'Every device’s port has port security',
  check: (site) => {
    const open = site.switch!.running.ports.flatMap((p, i) => { const there = inPort(site, i + 1); return there && there.kind !== 'router' && !p.secure ? [i + 1] : [] })
    const loose = Object.values(site.devices).filter((d) => d.kind !== 'router' && !site.cables[d.id]).length
    return { ok: !open.length && !loose, detail: open.length ? `not on: port ${open.join(', ')}` : loose ? `${loose} leads are not plugged in` : 'on all six' }
  },
}

export const newSwitch: Scenario = {
  id: 'warehouse-switch',
  title: 'The new switch',
  brief: 'Sunday 06:20. The warehouse’s network switch died in the night. A new one is in the cabinet, straight out of the box, and nothing is plugged into it. Set it up from nothing and get everything back on the right network before the early shift. Start with the work order and the switch plan at the cabinet.',
  // A switch as it leaves the factory: one network, every port on, no names. Every lead hangs loose.
  site: () => {
    const site = warehouse()
    const config: Config = { vlans: { 1: 'default' }, stp: true, ports: Array.from({ length: 12 }, () => ({ vlan: 1, up: true, mode: 'access' as const, secure: false })) }
    return {
      ...site, job: 'switch', clock: Date.UTC(2026, 2, 15, 6, 20), cables: Object.fromEntries(Object.keys(site.cables).map((id) => [id, 0])),
      switch: { name: 'Switch', running: config, startup: structuredClone(config), learnt: {}, tripped: [] },
    }
  },
  tasks: [reachesStock('printer', 'Label printer'), reachesStock('scanners', 'Scanner access point'), reachesStock('office', 'Office PC'),
    onCameras('camera', 'Bay camera'), visitorsApart, internet, named, secured, sparesShut, saved],
  lessons: (failed) => {
    const about = (words: string) => failed.some((name) => name.includes(words))
    return [
      (about('stock server') || about('camera') || about('Visitors')) && 'A new switch has one network, VLAN 1, on every port. Make each VLAN first (“vlan 10”, then “name STOCK”), then put the ports in it: “interface range gi0/1-4”, “switchport mode access”, “switchport access vlan 10”. A lead then belongs in a port of its device’s network.',
      about('Internet') && 'The router serves all three networks over one lead, so its port has to carry them all: “switchport mode trunk”.',
      about('names') && '“hostname sw-bay” names the switch. “vlan 20” and then “name GUEST” names a VLAN. Names change nothing in the traffic, but the next person needs them.',
      about('port security') && '“switchport port-security” makes a port remember the first device it sees and shut when another turns up. It can be set on a range of ports at once. The router’s trunk is left out, because many addresses come in through it.',
      about('Unused ports') && 'A new switch has every port on. Shut the ones with nothing in them: “interface range gi0/5-6”, then “shutdown”.',
      about('saved') && 'A new switch starts from an empty configuration. “write memory” saves what you made, or a power cut takes you back to the box.',
    ].filter(Boolean) as string[]
  },
}
