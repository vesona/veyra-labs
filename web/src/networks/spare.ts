/** The second cable: a bundle, a root in the right place, a spare path, and desk ports that take one computer. This file holds the solution. */
import { catalog } from './catalog'
import { configuredSwitch, on, pc, sight, sw, task, wire, works, type Job, type Talk } from './job'
import { bundles, runsTree, tree } from './layer2'
import { cut, mend, restarted, switchAt, type World } from './model'
import { PING, tcp } from './packets'
import { settle } from './security'
import { flood } from './vlans'

/** What changes from round to round: the VLAN number, the addresses, and what somebody got wrong before. */
const rounds = [{ vlan: 10, net: '10.61.10' }, { vlan: 140, net: '172.22.140' }, { vlan: 35, net: '192.168.35' }]
const of = (w: { round: number }) => rounds[w.round % rounds.length]
const DESKS = [['desk1', 'swa', '0/4', 'Desk 1', 21, 100], ['desk2', 'swa', '0/5', 'Desk 2', 22, 270], ['desk3', 'swb', '0/3', 'Desk 3', 23, 550], ['desk4', 'swb', '0/4', 'Desk 4', 24, 720]] as const
const CABLES = ['c1', 'c2', 'c3', 'c4']

function start(round: number): World {
  const v = of({ round }), turn = round % rounds.length, ip = (last: number) => `${v.net}.${last}`
  const line = (n: number, ends: string) => wire(`c${n}`, `Cable ${n}`, ends, { line: true })
  const w: World = {
    round, names: {},
    // SW-A comes first, so it has the lowest hardware address and is the root until somebody chooses.
    nodes: {
      swa: sw('SW-A', ['0/1', '0/2', '0/3', '0/4', '0/5'], { x: 180, y: 220 }),
      core: sw('CORE', ['0/1', '0/2', '0/3', '0/4'], { x: 410, y: 60 }),
      swb: sw('SW-B', ['0/1', '0/2', '0/3', '0/4'], { x: 640, y: 220 }),
      files: pc('Files', 'The file server', `${ip(10)}/24`, ip(1), { x: 680, y: 55 }, [on(445, '')]),
      ...Object.fromEntries(DESKS.map(([id, at, , name, last, x]) => [id, pc(name, at === 'swa' ? 'Floor 1' : 'Floor 2', `${ip(last)}/24`, ip(1), { x, y: 370 })])),
    },
    wires: [
      line(1, 'core/0/1 swa/0/1'), line(2, 'core/0/2 swa/0/2'), line(3, 'core/0/3 swb/0/1'), line(4, 'swa/0/3 swb/0/2'),
      wire('files', '', 'core/0/4 files'), ...DESKS.map(([id, at, port]) => wire(id, '', `${at}/${port} ${id}`)),
    ],
  }
  const trunk = (port: string, about: string) => `interface ${port}\ndescription ${about}\nswitchport mode trunk`
  const access = (port: string, about: string) => `interface ${port}\ndescription ${about}\nswitchport mode access\nswitchport access vlan ${v.vlan}`
  const half = turn === 1 ? '\nchannel-group 1 mode passive' : ''
  const desk2 = turn === 0 ? '\nswitchport port-security mac-address sticky\nswitchport port-security mac-address sticky 0200.4c00.00a7\nswitchport port-security' : ''
  const vlan = `vlan ${v.vlan}\nname OFFICE`
  let world = configuredSwitch(w, 'swa', [vlan, trunk('g0/1', 'To CORE, cable 1') + half, trunk('g0/2', 'To CORE, cable 2') + half, trunk('g0/3', 'To SW-B'),
    access('g0/4', 'Desk 1'), access('g0/5', 'Desk 2') + desk2].join('\n'))
  world = configuredSwitch(world, 'core', [vlan, trunk('g0/1', 'To SW-A, cable 1') + half, trunk('g0/2', 'To SW-A, cable 2') + half, trunk('g0/3', 'To SW-B'), access('g0/4', 'Files')].join('\n'))
  return configuredSwitch(world, 'swb', [vlan, ...(turn === 2 ? [`spanning-tree vlan 1,${v.vlan} priority 4096`] : []), trunk('g0/1', 'To CORE'), trunk('g0/2', 'To SW-A'),
    access('g0/3', 'Desk 3'), access('g0/4', 'Desk 4')].join('\n'))
}

const FILES: Talk[] = DESKS.flatMap(([id]): Talk[] => [[id, 'files', tcp(445)], ['files', id, PING]])
const TOGETHER: Talk[] = [['desk1', 'desk2', PING], ['desk1', 'desk3', PING], ['desk4', 'desk2', PING]]
const served = (w: World) => works(w, [...FILES, ...TOGETHER])
const first = (w: World) => { const [from, to] = [...FILES, ...TOGETHER].find((t) => !works(w, [t]))!; return `${w.nodes[from].name} cannot reach ${w.nodes[to].name}.` }
const whole = (w: World) => CABLES.reduce(mend, w)

/** Both cables of a floor are forwarding as parts of one bundle, at both ends. */
function together(w: World) {
  const groups = bundles(whole(w)), spanning = tree(whole(w), of(w).vlan, groups)
  return ['swa', 'core'].every((id) => {
    const [a, b] = ['0/1', '0/2'].map((p) => `${id}/GigabitEthernet${p}`), one = groups.get(a), two = groups.get(b)
    return !!one && !!two && one.n === two.n && !one.suspended && !two.suspended && !spanning.blocked.has(a) && !spanning.blocked.has(b)
      && [a, b].every((at) => switchAt(w, id).running.ports[at.slice(id.length + 1)].up)
  })
}
/** Whether every desk reaches the server without its frames crossing the cable between the floors. */
const direct = (w: World) => DESKS.every(([id]) => flood(whole(w), { node: id }).reached.some((r) => r.node === 'files' && !r.wires.includes('c4')))
const survives = (w: World) => CABLES.every((c) => served(cut(whole(w), c)))
const guarded = (w: World) => ['swa', 'core', 'swb'].every((id) => [1, of(w).vlan].every((v) => runsTree(switchAt(w, id), v))) && !tree(whole(w), of(w).vlan).storm

/** Whether another computer, plugged in at a desk after a restart, gets nowhere. */
function refused(w: World, desk: string) {
  const again = restarted(w)
  const other: World = { ...again, nodes: { ...again.nodes, stranger: { ...again.nodes[desk], name: 'Stranger' } }, wires: again.wires.map((l) => (l.id === desk ? { ...l, ends: l.ends.map((e) => (e.node === desk ? { node: 'stranger' } : e)) } : l)) }
  return !flood(other, { node: 'stranger' }).reached.length
}
const locked = (w: World) => DESKS.every(([id]) => refused(w, id))
/** As after a power cut: what was saved, and then every computer says something. */
const rebooted = (w: World) => { const again = restarted(w); settle(again); return again }
const all = (w: World) => served(w) && together(w) && direct(w) && survives(w) && guarded(w) && locked(w)

const SYMPTOM = ['Also, Desk 2 has reached nothing since its computer was replaced.', 'Also, somebody began work on the cables to floor 1 last week and did not finish.', 'Also, floor 1 has been slow since somebody changed settings on the switches.']

export const spare: Job = {
  ...catalog.find((c) => c.id === 'spare')!, lesson: 'switching', at: 'swa', start,
  ticket: (w) => [
    'An office has two floors, each with its own switch, and a core switch in the server room with the file server. Floor 1 has two cables to the core, floor 2 has one, and one more joins the floors.',
    'Both cables between floor 1 and the core carry traffic, as one link. Each floor’s traffic to the file server goes straight to the server room, not through the other floor.',
    'If any one cable between switches fails, everyone still reaches the file server. The switches’ protection against loops stays on.',
    'Each desk socket takes only the computer that is on it now, also after a power cut.',
    SYMPTOM[w.round % rounds.length],
    'Save all three switches.'],
  sheet: (w) => {
    const v = of(w)
    return [['Office', `VLAN ${v.vlan}, ${v.net}.0/24`], ['Files', `${v.net}.10, port 445`], ['CORE', 'Gi0/1 and Gi0/2 SW-A, Gi0/3 SW-B, Gi0/4 Files'],
      ['SW-A, floor 1', 'Gi0/1 and Gi0/2 CORE, Gi0/3 SW-B, Gi0/4 Desk 1, Gi0/5 Desk 2'], ['SW-B, floor 2', 'Gi0/1 CORE, Gi0/2 SW-A, Gi0/3 Desk 3, Gi0/4 Desk 4']]
  },
  hints: [
    'Look before changing anything. On each switch, `show interfaces status`, `show spanning-tree` and `show etherchannel summary`.',
    'Take the requirements one at a time, and for each ask which switch decides it.',
    'Spanning tree output names the root and, for each port, whether it forwards. Follow the way from a desk to the server port by port.',
    'A bundle is made on both switches, and both ends have to agree on how they make it.',
    '`show port-security interface` followed by a port says what that port knows and what it did.',
    'Cut a cable on the map to see what is left, then put it back.',
  ],
  sights: (w) => [
    sight(w, 'Desk 1 opens the file server', ['desk1', 'files', tcp(445)]), sight(w, 'Desk 2 opens the file server', ['desk2', 'files', tcp(445)]),
    sight(w, 'Desk 3 opens the file server', ['desk3', 'files', tcp(445)]), sight(w, 'Desk 4 opens the file server', ['desk4', 'files', tcp(445)]),
  ],
  tasks: [
    task('Every desk reaches the file server', served, first),
    task('Both cables of floor 1 work as one', together, 'The two cables between SW-A and CORE are not both carrying traffic as one link.'),
    task('Each floor goes straight to the server room', direct, 'Traffic from some desk reaches the server only by way of the other floor, or not at all.'),
    task('Any one cable can fail', survives, 'With one of the cables between switches cut, somebody loses the file server.'),
    task('Loop protection stays on', guarded, 'Somewhere, a switch would no longer stop a loop.', true),
    task('A desk socket takes only its computer', locked, 'After a power cut, another computer plugged in at some desk would get through.', true),
    task('It is saved', (w) => all(rebooted(w)), 'After a restart, not all of this is true. Finish the rest first, then save on all three.'),
  ],
  after: ['LACP (active or passive) checks that both ends agree before it bundles. The mode on skips that check, so a cabling mistake can make a loop.',
    'Choosing the root by hand, and a second choice after it, keeps the paths predictable when a new switch is plugged in.',
    'Port security counts addresses on one port. Larger sites check who is connecting with 802.1X, where the device or person signs in before the port opens.'],
}
