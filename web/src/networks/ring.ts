/** Three sites in a ring with OSPF: repair what is there, add the third, and make every line replaceable. This file holds the solution. */
import { catalog } from './catalog'
import { box, configured, on, pc, sight, task, wire, works, type Job, type Talk } from './job'
import { numberOf } from './ip'
import { cut, emptyConfig, host, restarted, router, type World } from './model'
import { areaOf, dead, hello, neighboursOf } from './ospf'
import { attempt, PING, tcp, udp } from './packets'
import { view } from './routes'

/** What the predecessor left behind on HQ and NORTH, added to a configuration that would work. */
const rounds = [
  { hq: { ospf: 'no default-information originate', more: '' }, north: { ospf: 'no network 10.0.12.0 0.0.0.3 area 0\nnetwork 10.0.12.0 0.0.0.3 area 1', more: '' } },
  { hq: { ospf: 'no passive-interface g0/0', more: '' }, north: { ospf: 'passive-interface g0/2', more: 'interface g0/1\nip ospf hello-interval 5' } },
  { hq: { ospf: 'no network 10.0.13.0 0.0.0.3 area 0', more: '' }, north: { ospf: 'router-id 10.0.0.1', more: 'interface g0/1\nip mtu 1400' } },
]
const DNS = '198.51.100.53', LAN = '255.255.255.0', LINE = '255.255.255.252'

function start(round: number): World {
  const v = rounds[round % rounds.length], dns = { dns: numberOf(DNS) }
  const w: World = {
    round, names: { 'news.example': '198.51.100.80' },
    nodes: {
      hq: box('HQ', ['0/0', '0/1', '0/2', '0/3'], { x: 390, y: 130 }), north: box('NORTH', ['0/0', '0/1', '0/2'], { x: 200, y: 290 }), south: box('SOUTH', ['0/0', '0/1', '0/2'], { x: 580, y: 290 }),
      isp: box('Internet', ['0/0', '0/1'], { x: 590, y: 45 }, { theirs: true }),
      records: pc('Records', 'Server at HQ', '10.1.10.10/24', '10.1.10.1', { x: 150, y: 130 }, [on(443, 'Patient records'), on(22, '')], dns),
      ward: pc('Ward PC', 'North clinic', '10.2.10.20/24', '10.2.10.1', { x: 90, y: 380 }, [on(445, 'files')], dns),
      scans: pc('Scans', 'Server at the south clinic', '10.3.10.30/24', '10.3.10.1', { x: 690, y: 380 }, [on(443, 'Scans'), on(445, 'files')], dns),
      names: pc('Name server', 'On the internet', `${DNS}/24`, '198.51.100.1', { x: 730, y: 30 }, [on(53, 'dns', 'udp')], { theirs: true }),
      news: pc('News', 'A website', '198.51.100.80/24', '198.51.100.1', { x: 730, y: 110 }, [on(443, 'News of the day')], { theirs: true }),
    },
    wires: [wire('hqlan', 'HQ clinic', 'hq/0/0 records'), wire('northlan', '', 'north/0/0 ward'), wire('southlan', '', 'south/0/0 scans'),
      wire('fibre1', 'Fibre 1', 'hq/0/1 north/0/1', { line: true }), wire('fibre2', 'Fibre 2', 'hq/0/2 south/0/2', { line: true }), wire('radio', 'Radio link', 'north/0/2 south/0/1', { line: true }),
      wire('uplink', 'Internet line', 'hq/0/3 isp/0/0'), wire('out', 'Internet', 'isp/0/1 names news')],
  }
  const isp = configured(w, 'isp', `interface g0/0\nip address 203.0.113.1 ${LINE}\nno shutdown\ninterface g0/1\nip address 198.51.100.1 ${LAN}\nno shutdown`)
  const hq = configured(isp, 'hq', `
    interface Loopback0\nip address 10.0.0.1 255.255.255.255
    interface g0/0\ndescription HQ\nip address 10.1.10.1 ${LAN}\nip nat inside\nno shutdown\ninterface g0/1\ndescription Fibre 1 to NORTH\nip address 10.0.12.1 ${LINE}\nip nat inside\nno shutdown
    interface g0/2\ndescription Fibre 2 to SOUTH\nip address 10.0.13.1 ${LINE}\nip nat inside\nno shutdown\ninterface g0/3\ndescription Internet line\nip address 203.0.113.2 ${LINE}\nip nat outside\nno shutdown
    ip route 0.0.0.0 0.0.0.0 203.0.113.1\naccess-list 1 permit 10.0.0.0 0.255.255.255\nip nat inside source list 1 interface g0/3 overload
    router ospf 1\npassive-interface g0/0\nnetwork 10.0.0.1 0.0.0.0 area 0\nnetwork 10.1.10.0 0.0.0.255 area 0\nnetwork 10.0.12.0 0.0.0.3 area 0\nnetwork 10.0.13.0 0.0.0.3 area 0\ndefault-information originate\n${v.hq.ospf}\n${v.hq.more}`)
  const north = configured(hq, 'north', `
    interface Loopback0\nip address 10.0.0.2 255.255.255.255
    interface g0/0\ndescription North clinic\nip address 10.2.10.1 ${LAN}\nno shutdown\ninterface g0/1\ndescription Fibre 1 to HQ\nip address 10.0.12.2 ${LINE}\nno shutdown\ninterface g0/2\ndescription Radio link to SOUTH\nip address 10.0.23.1 ${LINE}\nno shutdown
    router ospf 1\npassive-interface g0/0\nnetwork 10.0.0.2 0.0.0.0 area 0\nnetwork 10.2.10.0 0.0.0.255 area 0\nnetwork 10.0.12.0 0.0.0.3 area 0\nnetwork 10.0.23.0 0.0.0.3 area 0\n${v.north.ospf}\n${v.north.more}`)
  // The routers have run for a while, with the ids their configuration gives them.
  return configured(restarted(north), 'south', 'interface g0/0\ndescription South clinic\ninterface g0/1\ndescription Radio link to NORTH\ninterface g0/2\ndescription Fibre 2 to HQ')
}

const SITES: Talk[] = [['ward', 'records', tcp(443)], ['ward', 'scans', tcp(443)], ['scans', 'records', tcp(443)], ['scans', 'ward', tcp(445)], ['records', 'ward', tcp(445)], ['records', 'scans', PING]]
const ONLINE: Talk[] = ['ward', 'scans', 'records'].flatMap((from): Talk[] => [[from, DNS, udp(53)], [from, 'news', tcp(443)]])
const LINES = [['fibre1', 'Fibre 1'], ['fibre2', 'Fibre 2'], ['radio', 'The radio link']] as const
/** A line can go dark, or fail somewhere in the middle while both ends still show it as up. */
const stands = (w: World, line: string) => [false, true].every((silent) => works(cut(w, line, silent), [...SITES, ...ONLINE]))
const crosses = (w: World, line: string) => [...SITES, ...ONLINE].some(([from, to, flow]) => { const a = attempt(w, from, numberOf(to) ?? host(w, to).ip, flow); return a.there.wires.includes(line) || a.back?.wires.includes(line) })
const whole = (w: World): World => ({ ...w, wires: w.wires.map((l) => ({ ...l, cut: false })) })

/** Plugs a router of somebody else’s into a desk network and sees whether it is taken in. */
function taken(w: World, node: string, iface: string) {
  const area = areaOf(w, node, iface), i = router(w, node).running.ifaces[iface]
  if (area === undefined || i.ip === undefined) return false
  const c = emptyConfig('STRANGER'), port = 'GigabitEthernet0/0'
  c.ifaces[port] = { ip: (i.ip & ~255 | 250) >>> 0, length: i.length, up: true, hello: hello(i), dead: dead(i), mtu: i.mtu, point: i.point, ospf: { process: 1, area } }
  c.ospf = { process: 1, networks: [], quiet: false, passive: [], reference: 100, redistribute: [] }
  const next: World = { ...w, nodes: { ...w.nodes, stranger: { ...box('STRANGER', [], { x: 0, y: 0 }), running: c, ospfId: numberOf('10.99.99.99') } }, wires: w.wires.map((l) => (l.ends.some((e) => e.node === node && e.iface === iface) ? { ...l, ends: [...l.ends, { node: 'stranger', iface: port }] } : l)) }
  return neighboursOf(next, view(next).tunnels, 'stranger').some((n) => n.full)
}
const closed = (w: World) => ['hq', 'north', 'south'].every((id) => !taken(w, id, 'GigabitEthernet0/0'))
const spare = (w: World) => works(w, [...SITES, ...ONLINE]) && !crosses(w, 'radio')
const all = (w: World) => works(w, [...SITES, ...ONLINE]) && LINES.every(([id]) => stands(w, id)) && spare(w) && closed(w)
/** The lines as they are now do not matter: the check mends them all and then cuts one at a time. */
const mended = (ok: (w: World) => boolean) => (w: World) => ok(whole(w))

export const ring: Job = {
  ...catalog.find((c) => c.id === 'ring')!, lesson: 'routes-that-heal', at: 'hq', start,
  ticket: () => ['Three clinics share patient records and scans. HQ and NORTH were joined first, by somebody who has left. SOUTH opens on Monday, and its router has no settings yet.',
    'All three should reach each other and the internet, which comes in at HQ. Every router should learn its routes over OSPF, all in area 0.',
    'Two fibres lead to HQ. A radio link joins NORTH and SOUTH. It is slow and drops packets in the rain, so nothing should use it while both fibres work.',
    'If any one of the three lines fails, everybody goes on working, without a call to you. A line can also fail in the middle, where neither end sees it go dark.',
    'In the waiting rooms, anybody can plug something in. A router there must not be taken in by ours.', 'What HQ and NORTH have may hold mistakes. Save all three.'],
  sheet: () => [['HQ', 'Loopback 10.0.0.1, clinic 10.1.10.0/24 on Gi0/0'], ['NORTH', 'Loopback 10.0.0.2, clinic 10.2.10.0/24 on Gi0/0'], ['SOUTH', 'Loopback 10.0.0.3, clinic 10.3.10.0/24 on Gi0/0'], ['Fibre 1', '10.0.12.0/30: HQ .1 on Gi0/1, NORTH .2 on Gi0/1'], ['Fibre 2', '10.0.13.0/30: HQ .1 on Gi0/2, SOUTH .2 on Gi0/2'], ['Radio link', '10.0.23.0/30: NORTH .1 on Gi0/2, SOUTH .2 on Gi0/1'], ['Each router', 'Has .1 in its own clinic']],
  hints: [
    '`show ip ospf neighbor` is the first thing to look at, on both ends of a line. Two routers that share a line and do not list each other disagree about something.',
    'Neighbours have to agree on the network and mask of the line, the area and both timers, and each needs an id of its own. `show ip ospf interface` shows all of it. If they get stuck at EXSTART, compare the MTU.',
    'A default route is not passed on by itself. The router that has one must be told to announce it.',
    'OSPF adds up the cost of every interface a packet leaves through, and takes the lowest sum. Compare the way over the radio with the way around it, seen from both sides.',
    'A passive interface is still announced, but nobody is greeted there.',
    'Cut a line on the map and try again, then put it back and cut the next. A ring hides a fault until the day the other way is gone.',
  ],
  sights: (w) => [sight(w, 'Ward PC opens the records', ['ward', 'records', tcp(443)]), sight(w, 'Ward PC opens a scan', ['ward', 'scans', tcp(443)]), sight(w, 'Scans saves to the records', ['scans', 'records', tcp(443)]), sight(w, 'Ward PC opens a website', ['ward', 'news', tcp(443)]), sight(w, 'Scans gets its updates', ['scans', 'news', tcp(443)])],
  tasks: [
    task('The three clinics reach each other', mended((w) => works(w, SITES)), (w) => { const [from, to] = SITES.find((t) => !works(whole(w), [t]))!; return `${w.nodes[from].name} and ${w.nodes[to].name} do not reach each other, with every line in place.` }),
    task('Everybody is online', mended((w) => works(w, ONLINE)), (w) => `${w.nodes[ONLINE.find((t) => !works(whole(w), [t]))![0]].name} does not reach the internet.`),
    task('Any one line can fail', mended((w) => LINES.every(([id]) => stands(w, id))), (w) => `${LINES.find(([id]) => !stands(whole(w), id))![1]} fails, and somebody is cut off.`),
    task('The radio is only the spare', mended(spare), (w) => (works(whole(w), [...SITES, ...ONLINE]) ? 'Something crosses the radio link although both fibres work. Look at the answers too.' : 'Not everybody is connected yet, so this cannot be judged.')),
    task('No strange router is taken in', mended((w) => works(w, SITES) && closed(w)), (w) => (closed(whole(w)) ? 'Not everybody is connected yet, so this cannot be judged.' : 'A router plugged into a clinic’s network becomes a neighbour of ours.'), true),
    task('It is saved', mended((w) => all(restarted(w))), 'After all three restart, not all of this is true. Finish the rest first, then save on each.'),
  ],
  after: ['The cost has to be higher on both ends of the radio, or the answers still take it. Making the fibres cheaper is no way out, because a gigabit line already costs 1.',
    '`passive-interface default` with exceptions is the safer habit: the next interface somebody adds is closed until it is opened.',
    'A line that fails in the middle is noticed only when hellos stop, after 40 seconds with the usual timers. Shorter timers or BFD find it sooner.'],
}
