/** Accounts moves in: a VLAN of its own across two switches, routed by one router. This file holds the solution. */
import { catalog } from './catalog'
import { box, configured, configuredSwitch, on, pc, sight, sw, task, wire, works, type Job, type Talk } from './job'
import { restarted, switchAt, type World } from './model'
import { PING, tcp } from './packets'
import { flood, modeOf } from './vlans'

/** What changes from round to round: the VLAN numbers, the addresses, and what somebody got wrong before. */
const rounds = [
  { studio: 10, accounts: 20, servers: 30, block: '10.44' },
  { studio: 110, accounts: 120, servers: 130, block: '172.20' },
  { studio: 15, accounts: 25, servers: 99, block: '192.168' },
]
const of = (w: { round: number }) => rounds[w.round % rounds.length]
const net = (v: (typeof rounds)[number], vlan: number) => `${v.block}.${vlan}`

function start(round: number): World {
  const v = of({ round }), turn = round % rounds.length, ip = (vlan: number, last: number) => `${net(v, vlan)}.${last}`
  const desk = (name: string, vlan: number, last: number, x: number) => pc(name, vlan === v.studio ? 'Studio' : 'Accounts', `${ip(vlan, last)}/24`, ip(vlan, 1), { x, y: 355 })
  const w: World = {
    round, names: {},
    nodes: {
      r1: box('R1', ['0/0', '0/1'], { x: 410, y: 55 }),
      sw1: sw('SW1', ['0/1', '0/2', '0/3', '0/4', '0/5', '0/6'], { x: 225, y: 190 }),
      sw2: sw('SW2', ['0/1', '0/2', '0/3', '0/4'], { x: 600, y: 190 }),
      studio1: desk('Studio 1', v.studio, 21, 60),
      accounts1: desk('Accounts 1', v.accounts, 31, 210),
      files: pc('Files', 'The file server', `${ip(v.servers, 10)}/24`, ip(v.servers, 1), { x: 360, y: 355 }, [on(445, '')]),
      studio2: desk('Studio 2', v.studio, 22, 530),
      accounts2: desk('Accounts 2', v.accounts, 32, 700),
    },
    wires: [
      wire('router', '', 'r1/0/0 sw1/0/1'), wire('floors', '', 'sw1/0/2 sw2/0/1'),
      wire('s1', '', 'sw1/0/3 studio1'), wire('a1', '', 'sw1/0/4 accounts1'), wire('f', '', 'sw1/0/5 files'),
      wire('s2', '', 'sw2/0/3 studio2'), wire('a2', '', 'sw2/0/4 accounts2'),
    ],
  }
  const access = (port: string, vlan: number, about: string) => `interface ${port}\ndescription ${about}\nswitchport mode access\nswitchport access vlan ${vlan}`
  const trunk = (port: string, vlans: string, about: string) => `interface ${port}\ndescription ${about}\nswitchport mode trunk\nswitchport trunk allowed vlan ${vlans}`
  const vlan = (id: number, name: string) => `vlan ${id}\nname ${name}`
  let world = configured(w, 'r1', `interface g0/0
description To SW1
no shutdown
interface g0/0.${v.studio}
encapsulation dot1q ${turn === 2 ? v.studio + 1 : v.studio}
ip address ${ip(v.studio, 1)} 255.255.255.0
interface g0/0.${v.servers}
encapsulation dot1q ${v.servers}
ip address ${ip(v.servers, 1)} 255.255.255.0`)
  world = configuredSwitch(world, 'sw1', [vlan(v.studio, 'STUDIO'), vlan(v.servers, 'SERVERS'),
    trunk('g0/1', `${v.studio},${v.servers}`, 'To R1'), trunk('g0/2', turn === 1 ? `${v.servers}` : `${v.studio}`, 'To SW2 upstairs'),
    access('g0/3', v.studio, 'Studio 1'), 'interface g0/4\ndescription Accounts 1', access('g0/5', v.servers, 'Files')].join('\n'))
  return configuredSwitch(world, 'sw2', [vlan(v.studio, 'STUDIO'),
    trunk('g0/1', `${v.studio}`, 'To SW1 downstairs'), turn === 0 ? 'interface g0/3\ndescription Studio 2\nswitchport mode access' : access('g0/3', v.studio, 'Studio 2'), 'interface g0/4\ndescription Accounts 2'].join('\n'))
}

const STUDIO = ['studio1', 'studio2'], ACCOUNTS = ['accounts1', 'accounts2'], PCS = [...STUDIO, ...ACCOUNTS, 'files']
const both = (from: string, to: string): Talk[] => [[from, to, PING], [to, from, PING]]
const filesFor = (all: string[]): Talk[] => all.map((who) => [who, 'files', tcp(445)])
const STUDIO_WORKS: Talk[] = [...filesFor(STUDIO), ...both('studio1', 'studio2')]
const ACCOUNTS_WORKS: Talk[] = [...filesFor(ACCOUNTS), ...both('accounts1', 'accounts2')]
const ACROSS: Talk[] = [...both('studio1', 'accounts1'), ...both('studio2', 'accounts2'), ...both('studio1', 'accounts2')]

/** Who a broadcast from a computer reaches, also when it names a VLAN itself. */
const hears = (w: World, from: string, forced?: number) => flood(w, { node: from }, forced).reached.map((r) => r.node)
const group = (id: string) => (STUDIO.includes(id) ? 'studio' : ACCOUNTS.includes(id) ? 'accounts' : 'servers')
const apart = (w: World) => PCS.every((from) => hears(w, from).every((to) => !PCS.includes(to) || group(to) === group(from)))
/** The VLANs that exist anywhere, and the ones a computer is in. */
const numbers = (w: World) => [...new Set(['sw1', 'sw2'].flatMap((s) => Object.keys(switchAt(w, s).running.vlans).map(Number)))]
/** The ports with a computer on them. Each has to be set to access: left alone, it would join a trunk if the other end asked. */
const DESK_PORTS = ['sw1/GigabitEthernet0/3', 'sw1/GigabitEthernet0/4', 'sw1/GigabitEthernet0/5', 'sw2/GigabitEthernet0/3', 'sw2/GigabitEthernet0/4']
const fixed = (w: World) => DESK_PORTS.every((at) => { const [id, ...name] = at.split('/'); return switchAt(w, id).running.ports[name.join('/')].mode === 'access' })
const closed = (w: World) => fixed(w) && PCS.every((from) => numbers(w).every((v) => hears(w, from, v).every((to) => group(to) === group(from) && to !== 'r1')))
/** The links that carry more than one VLAN, each with whether the server's network has to cross it: Studio and Accounts have
 * computers on both floors, and the only server is downstairs. */
const LINKS: [string, boolean][] = [['sw1/GigabitEthernet0/1', true], ['sw1/GigabitEthernet0/2', false], ['sw2/GigabitEthernet0/1', false]]
const narrow = (w: World) => LINKS.every(([at, servers]) => {
  const cut = at.indexOf('/'), id = at.slice(0, cut), name = at.slice(cut + 1), port = switchAt(w, id).running.ports[name], v = of(w)
  if (modeOf(w, id, name) !== 'trunk') return true
  const needed = [v.studio, v.accounts, ...(servers ? [v.servers] : [])]
  return !!port.allowed && port.allowed.every((vlan) => needed.includes(vlan))
})
/** The request gives the new VLAN a name, and each switch keeps its own. */
const named = (w: World) => {
  const names = ['sw1', 'sw2'].map((s) => switchAt(w, s).running.vlans[of(w).accounts]?.toUpperCase() ?? '')
  // One switch may keep the number it was given as its name, but neither may call it something else.
  return names.includes('ACCOUNTS') && names.every((n) => n === 'ACCOUNTS' || n.startsWith('VLAN0'))
}
const all = (w: World) => named(w) && works(w, [...STUDIO_WORKS, ...ACCOUNTS_WORKS, ...ACROSS]) && apart(w) && closed(w) && narrow(w)
const first = (w: World, talks: Talk[]) => { const [from, to, flow] = talks.find((t) => !works(w, [t]))!; return `${w.nodes[from].name} cannot reach ${w.nodes[to].name}${flow.port ? ` on port ${flow.port}` : ''}.` }

const SYMPTOM = ['Also, Studio 2 upstairs has reached nothing since the desks were moved.', 'Also, Studio 2 upstairs has reached nothing since somebody tidied the switches last week.', 'Also, since yesterday nobody in Studio can open the file server.']

export const floors: Job = {
  ...catalog.find((c) => c.id === 'floors')!, lesson: 'switching', at: 'sw1', start,
  ticket: (w) => {
    const v = of(w)
    return [`An architecture studio has two floors, one switch on each, and one router. Accounts moves in on Monday, with a PC on each floor. They get VLAN ${v.accounts}, named ACCOUNTS. Their PCs already have their addresses.`,
      'Accounts must reach each other, the file server and the Studio. Studio and Accounts stay separate networks: a broadcast from one is never heard by the other.',
      'A link between switches, or to the router, carries only the VLANs that have to cross it: a department with no computer upstairs does not go upstairs. A computer’s own port gives it its department’s network and no other.',
      SYMPTOM[w.round % rounds.length],
      'Save all three devices. The building has a power cut planned.']
  },
  sheet: (w) => {
    const v = of(w)
    return [['Studio', `VLAN ${v.studio}, ${net(v, v.studio)}.0/24, gateway .1`], ['Accounts', `VLAN ${v.accounts}, ${net(v, v.accounts)}.0/24, gateway .1`], ['Servers', `VLAN ${v.servers}, ${net(v, v.servers)}.0/24, gateway .1`],
      ['Files', `${net(v, v.servers)}.10, port 445`], ['SW1, downstairs', 'Gi0/1 R1, Gi0/2 SW2, Gi0/3 Studio 1, Gi0/4 Accounts 1, Gi0/5 Files'], ['SW2, upstairs', 'Gi0/1 SW1, Gi0/3 Studio 2, Gi0/4 Accounts 2']]
  },
  hints: [
    'Look before changing anything. On each switch, `show vlan brief` and `show interfaces trunk`. On R1, `show ip interface brief` and `show running-config`.',
    'Follow one VLAN along its whole way: the PC’s port, every trunk it crosses, and the router’s subinterface. It has to be right at each step, at both ends of a link.',
    'For the broken thing, compare it with one of the same kind that works, line by line.',
    'Accounts needs the same things Studio already has. List what Studio has on each of the three devices.',
    '`switchport trunk allowed vlan 40` replaces the whole list with 40. `switchport trunk allowed vlan add 40` keeps what is there.',
    'A VLAN has to exist on every switch it crosses, not only where its computers are.',
  ],
  sights: (w) => [
    sight(w, 'Studio 1 opens the file server', ['studio1', 'files', tcp(445)]), sight(w, 'Studio 2 opens the file server', ['studio2', 'files', tcp(445)]),
    sight(w, 'Accounts 1 opens the file server', ['accounts1', 'files', tcp(445)]), sight(w, 'Accounts 2 reaches Accounts 1', ['accounts2', 'accounts1', PING]),
    sight(w, 'Accounts 2 reaches Studio 1', ['accounts2', 'studio1', PING]),
  ],
  tasks: [
    task('Studio works on both floors', (w) => works(w, STUDIO_WORKS), (w) => first(w, STUDIO_WORKS)),
    task('Accounts works on both floors', (w) => works(w, ACCOUNTS_WORKS) && named(w), (w) => (works(w, ACCOUNTS_WORKS) ? `VLAN ${of(w).accounts} is not named ACCOUNTS.` : first(w, ACCOUNTS_WORKS))),
    task('Studio and Accounts reach each other', (w) => works(w, ACROSS), (w) => first(w, ACROSS)),
    task('Each department is a network of its own', apart, 'A broadcast from one department, or the file server’s network, is heard by another.', true),
    task('A computer’s port gives no other network', closed, 'A computer could get into a VLAN that is not its own: by tagging its frames, or by asking its port to become a trunk.', true),
    task('The links carry only what is used', narrow, 'A link between devices would also carry a VLAN that has no business on it.', true),
    task('It is saved', (w) => all(restarted(w)), 'After a restart, not all of this is true. Finish the rest first, then save on all three.'),
  ],
  after: ['Two ways route between VLANs: a router with one subinterface for each, as here, or a switch that can route, with one virtual interface for each. Larger sites mostly use the second, because traffic between VLANs does not have to go out to a router and back.',
    'One VLAN of a trunk can be the native one, which crosses without a tag. Both ends must agree on it. Many sites set it to a VLAN with nothing in it, so that no untagged frame goes anywhere.'],
}
