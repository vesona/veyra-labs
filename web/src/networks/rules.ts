/** Four changes to access lists that a working site depends on. This file holds the solution. */
import { catalog } from './catalog'
import { addresses, box, configured, lets, on, pc, sight, task, wire, works, type Job, type Talk } from './job'
import { restarted, type World } from './model'
import { numberOf } from './ip'
import { PING, reaches, signsInFrom, tcp, udp } from './packets'

/** What changes from round to round. `gone` is the first of four addresses of the supplier that left. */
const rounds = [{ label: 40, gone: 24, admin: 16, stays: 18, back: 29 }, { label: 52, gone: 20, admin: 32, stays: 17, back: 26 }, { label: 58, gone: 28, admin: 48, stays: 25, back: 19 }]
const of = (w: { round: number }) => rounds[w.round % rounds.length]

function start(round: number): World {
  const v = of({ round }), admin = `10.20.10.${v.admin + 2}`
  const w: World = {
    round, names: {},
    nodes: {
      core: box('CORE', ['0/0', '0/1', '0/2', '0/3'], { x: 390, y: 225 }),
      isp: box('Provider', ['0/0', '0/1'], { x: 390, y: 65 }, { theirs: true }),
      admin: pc('Admin PC', 'Your own computer', `${admin}/24`, '10.20.10.1', { x: 90, y: 180 }),
      desk: pc('Desk PC', 'The front office', '10.20.10.120/24', '10.20.10.1', { x: 90, y: 270 }),
      orders: pc('Orders', 'Server', '192.0.2.70/27', '192.0.2.65', { x: 690, y: 155 }, [on(22, ''), on(8443, 'Orders: 14 open')]),
      web: pc('Web', 'Server', '192.0.2.71/27', '192.0.2.65', { x: 690, y: 225 }, [on(22, ''), on(443, 'Calder Print')]),
      time: pc('Clock', 'Time server', '192.0.2.72/27', '192.0.2.65', { x: 690, y: 295 }, [on(22, ''), on(123, 'time', 'udp')]),
      press: pc('Press', 'Machine', '10.20.30.11/24', '10.20.30.1', { x: 230, y: 395 }, [on(502, 'ready')]),
      camera: pc('Camera', 'Machine hall', '10.20.30.44/24', '10.20.30.1', { x: 390, y: 395 }, [on(554, 'picture')]),
      labels: pc('Labels', 'The new label printer', `10.20.30.${v.label}/24`, '10.20.30.1', { x: 550, y: 395 }, [on(9100, 'ready')]),
      hale: pc('Hale Paper', 'Supplier', `198.51.100.${v.stays}/24`, '198.51.100.1', { x: 170, y: 40 }),
      norden: pc('Norden', 'Supplier until Friday', `198.51.100.${v.gone + 1}/24`, '198.51.100.1', { x: 610, y: 30 }),
      visitor: pc('Customer', 'Somebody at home', '198.51.100.200/24', '198.51.100.1', { x: 700, y: 88 }),
    },
    wires: [wire('office', 'Office', 'core/0/0 admin desk'), wire('servers', 'Servers', 'core/0/1 orders web time'), wire('hall', 'Machine hall', 'core/0/2 press camera labels'),
      wire('uplink', 'Internet line', 'core/0/3 isp/0/0'), wire('out', 'Internet', 'isp/0/1 hale norden visitor')],
  }
  const isp = configured(w, 'isp', `interface g0/0\nip address 203.0.113.1 255.255.255.252\nno shutdown\ninterface g0/1\nip address 198.51.100.1 255.255.255.0\nno shutdown
    ip route 192.0.2.64 255.255.255.224 203.0.113.2`)
  return configured(isp, 'core', `
    ip access-list extended OFFICE-IN
    remark Web shop and orders
    permit tcp 10.20.10.0 0.0.0.255 host 192.0.2.71 eq 443
    permit tcp 10.20.10.0 0.0.0.255 host 192.0.2.70 eq 8443
    permit udp 10.20.10.0 0.0.0.255 host 192.0.2.72 eq ntp
    remark Servers over SSH
    permit tcp 10.20.10.0 0.0.0.255 192.0.2.64 0.0.0.31 eq 22
    remark This router
    permit tcp 10.20.10.0 0.0.0.255 host 10.20.10.1 eq 22
    remark Cameras, for the admins
    permit tcp 10.20.10.${v.admin} 0.0.0.7 10.20.30.32 0.0.0.31 eq 554
    permit icmp 10.20.10.0 0.0.0.255 any
    ip access-list extended SERVERS-IN
    permit tcp 192.0.2.64 0.0.0.31 any established
    permit udp host 192.0.2.72 eq ntp 10.20.10.0 0.0.0.255
    permit udp host 192.0.2.72 eq ntp 10.20.30.0 0.0.0.31
    permit tcp host 192.0.2.70 10.20.30.0 0.0.0.31 eq 502
    permit icmp 192.0.2.64 0.0.0.31 any echo-reply
    ip access-list extended HALL-IN
    remark Presses are .1 to .31, cameras and all else above
    permit tcp 10.20.30.0 0.0.0.31 host 192.0.2.70 eq 8443
    permit tcp 10.20.30.0 0.0.0.31 eq 502 host 192.0.2.70 established
    permit udp 10.20.30.0 0.0.0.31 host 192.0.2.72 eq ntp
    permit icmp 10.20.30.0 0.0.0.255 10.20.10.0 0.0.0.255 echo-reply
    deny ip 10.20.30.32 0.0.0.31 192.0.2.64 0.0.0.31
    permit tcp 10.20.30.32 0.0.0.31 eq 554 10.20.10.${v.admin} 0.0.0.7 established
    ip access-list extended INTERNET-IN
    permit tcp any host 192.0.2.71 eq 443
    remark Suppliers send files to Orders
    permit tcp 198.51.100.16 0.0.0.15 host 192.0.2.70 eq 22
    permit tcp 198.51.100.16 0.0.0.15 host 192.0.2.70 eq 8443
    remark Suppliers look after the router
    permit tcp 198.51.100.16 0.0.0.15 host 203.0.113.2 eq 22
    permit icmp any 192.0.2.64 0.0.0.31 echo
    interface g0/0\ndescription Office\nip address 10.20.10.1 255.255.255.0\nip access-group OFFICE-IN in\nno shutdown
    interface g0/1\ndescription Servers\nip address 192.0.2.65 255.255.255.224\nip access-group SERVERS-IN in\nno shutdown
    interface g0/2\ndescription Machine hall\nip address 10.20.30.1 255.255.255.0\nip access-group HALL-IN in\nno shutdown
    interface g0/3\ndescription Internet line\nip address 203.0.113.2 255.255.255.252\nip access-group INTERNET-IN in\nno shutdown
    ip route 0.0.0.0 0.0.0.0 203.0.113.1`)
}

const LABEL_NEEDS: Talk[] = [['labels', 'orders', tcp(8443)], ['labels', 'time', udp(123)]]
/** What worked before and has to go on. */
const KEPT: Talk[] = [
  ['desk', 'web', tcp(443)], ['desk', 'orders', tcp(8443)], ['desk', 'time', udp(123)], ['desk', 'web', PING], ['admin', 'web', tcp(443)], ['admin', 'orders', tcp(8443)],
  ['admin', 'camera', tcp(554)], ['press', 'orders', tcp(8443)], ['press', 'time', udp(123)], ['orders', 'press', tcp(502)],
  ['visitor', 'web', tcp(443)], ['visitor', 'web', PING], ['hale', 'web', tcp(443)], ['hale', 'orders', tcp(22)], ['hale', 'orders', tcp(8443)], ['norden', 'web', tcp(443)], ['desk', 'press', PING],
]
const SERVERS = ['orders', 'web', 'time']
const hall = (n: number) => `10.20.30.${n}`, supplier = (n: number) => `198.51.100.${n}`
/** One address of the router for each side, tried from a computer there. */
const toRouter = (w: World, from: string) => addresses(w, 'core').some((ip) => reaches(w, from, ip, tcp(22)))

/** What must stay shut, or be shut now. Neighbouring addresses are tried too, because a line can be too wide. */
const labelNarrow = (w: World) => {
  const { label } = of(w)
  return [33, label - 1, label + 1, label ^ 2, 62].every((n) => !lets(w, 'camera', hall(n), 'orders', tcp(8443)) && !lets(w, 'camera', hall(n), 'time', udp(123)))
    && [22, 80, 443].every((port) => SERVERS.every((s) => !lets(w, 'labels', hall(label), s, tcp(port)))) && !lets(w, 'labels', hall(label), 'desk', tcp(445)) && !lets(w, 'labels', hall(label), 'orders', PING)
}
const nothingWider = (w: World) => !lets(w, 'desk', '10.20.10.120', 'camera', tcp(554)) && !lets(w, 'desk', '10.20.10.120', 'press', tcp(502)) && !lets(w, 'visitor', supplier(200), 'orders', tcp(8443)) && !lets(w, 'visitor', supplier(200), 'orders', tcp(22))
  && !lets(w, 'visitor', supplier(200), 'web', tcp(22)) && !lets(w, 'visitor', supplier(200), 'time', udp(123)) && !lets(w, 'press', hall(11), 'web', tcp(443)) && !lets(w, 'press', hall(11), 'orders', tcp(22))
  && !lets(w, 'orders', '192.0.2.70', 'desk', tcp(445)) && !lets(w, 'orders', '192.0.2.70', 'press', tcp(80)) && !lets(w, 'web', '192.0.2.71', 'camera', tcp(554)) && !lets(w, 'time', '192.0.2.72', 'camera', udp(5000, 123)) && !lets(w, 'hale', supplier(of(w).stays), 'web', tcp(22))
const goneShut = (w: World) => { const { gone } = of(w); return [0, 1, 2, 3].every((n) => !lets(w, 'norden', supplier(gone + n), 'orders', tcp(22)) && !lets(w, 'norden', supplier(gone + n), 'orders', tcp(8443))) }
const othersStay = (w: World) => { const { gone } = of(w); return Array.from({ length: 16 }, (_, i) => i + 16).filter((n) => n < gone || n > gone + 3).every((n) => lets(w, 'hale', supplier(n), 'orders', tcp(22)) && lets(w, 'hale', supplier(n), 'orders', tcp(8443))) }
const adminsOnly = (w: World) => {
  const { admin } = of(w), inside = Array.from({ length: 8 }, (_, i) => admin + i), outside = [admin - 1, admin + 8, 120, 250]
  return inside.every((n) => SERVERS.every((s) => lets(w, 'admin', `10.20.10.${n}`, s, tcp(22)))) && outside.every((n) => SERVERS.every((s) => !lets(w, 'desk', `10.20.10.${n}`, s, tcp(22))))
}
const routerShut = (w: World) => ['desk', 'press', 'camera', 'labels', 'orders', 'web', 'hale', 'norden', 'visitor'].every((from) => !toRouter(w, from))
/** Tried on every address of the router, with the first to the last admin address and the ones around them, as for the servers. */
const adminsAtRouter = (w: World) => {
  const { admin } = of(w), inside = Array.from({ length: 8 }, (_, i) => admin + i), outside = [admin - 1, admin + 8, 120, 250]
  return inside.every((n) => signsInFrom(w, 'admin', numberOf(`10.20.10.${n}`)!, numberOf('10.20.10.1')!))
    && outside.every((n) => addresses(w, 'core').every((ip) => !signsInFrom(w, 'desk', numberOf(`10.20.10.${n}`)!, numberOf(ip)!)))
}
const adminSigns = (w: World) => reaches(w, 'admin', '10.20.10.1', tcp(22))
const all = (w: World) => adminSigns(w) && works(w, LABEL_NEEDS) && labelNarrow(w) && goneShut(w) && othersStay(w) && adminsOnly(w) && routerShut(w) && adminsAtRouter(w) && works(w, KEPT) && nothingWider(w)

export const rules: Job = {
  ...catalog.find((c) => c.id === 'rules')!, lesson: 'router-rules', at: 'core', start,
  ticket: (w) => {
    const { label, gone, admin } = of(w)
    return ['Calder Print runs day and night, and everything it does crosses the router CORE. Four things have to change before Monday, while the presses keep running.',
      `One. The new label printer at 10.20.30.${label} fetches its work from Orders on port 8443 and its time from Clock over NTP. It may do nothing else.`,
      `Two. We no longer work with Norden. Its addresses are ${supplier(gone)} to ${supplier(gone + 3)}. It may still see our website, like anybody. Hale Paper and our other suppliers share the rest of 198.51.100.16 to .31, and go on sending their files to Orders as now.`,
      `Three. Inside the company, SSH to the servers is only for the admin computers, 10.20.10.${admin} to .${admin + 7}.`,
      'Four. SSH to CORE itself is only for those same computers, on any of its addresses. Suppliers no longer look after the router.',
      'Save it. We test the power on Sunday, and CORE will restart.']
  },
  sheet: (w) => [['Orders', '192.0.2.70, ports 8443 and 22'], ['Web', '192.0.2.71, port 443'], ['Clock', '192.0.2.72, NTP (UDP 123)'], ['Label printer', hall(of(w).label)], ['Admin computers', `10.20.10.${of(w).admin} to .${of(w).admin + 7}`]],
  hints: [
    'Begin with `show access-lists` and `show ip interface`. Each list belongs to one interface and one direction. Say for every line what it lets through before you change one.',
    'The first line that fits decides, so where a new line goes matters as much as what it says. A number in front of a line puts it in its place.',
    'An access list remembers nothing. An answer is a new packet, and it meets the list on the interface where it comes in.',
    'Clicking a computer on the map opens its window. `nc -zv` tries a TCP port, `nc -zvu` a UDP port, and the counters in `show access-lists` say which line a packet met.',
    'A wildcard mask covers a block that starts at a multiple of its size. A block of four ends in 0.0.0.3 and one of eight in 0.0.0.7.',
    'The lines for signing in to the router have a filter of their own: `line vty 0 4` and `access-class`. It works for every address of the router at once.',
  ],
  sights: (w) => [
    sight(w, 'Label printer fetches its work', ['labels', 'orders', tcp(8443)]), sight(w, 'Label printer asks for the time', ['labels', 'time', udp(123)]),
    sight(w, 'Press reports to Orders', ['press', 'orders', tcp(8443)]), sight(w, 'Customer opens the website', ['visitor', 'web', tcp(443)]),
    sight(w, 'Hale Paper sends a file', ['hale', 'orders', tcp(22)]), sight(w, 'Norden sends a file', ['norden', 'orders', tcp(22)], false),
    sight(w, 'Desk PC signs in to Web', ['desk', 'web', tcp(22)], false), sight(w, 'Desk PC signs in to CORE', ['desk', '10.20.10.1', tcp(22)], false),
  ],
  tasks: [
    task('The label printer does its work', (w) => works(w, LABEL_NEEDS), (w) => (reaches(w, 'labels', 'orders', tcp(8443)) ? 'It reaches Orders, but gets no time.' : 'It cannot fetch its work from Orders yet.')),
    task('It can do nothing else', labelNarrow, 'The label printer, or another device in the hall, can now do more than was asked.', true),
    task('Norden is out', goneShut, 'At least one of Norden’s four addresses still reaches Orders.', true),
    task('The other suppliers keep their access', othersStay, 'At least one address of the other suppliers cannot reach Orders any more.'),
    task('Only the admins reach the servers over SSH', adminsOnly, 'Try SSH from the first and the last admin address, and from the ones just outside.', true),
    task('Only the admins reach CORE over SSH', (w) => adminSigns(w) && routerShut(w) && adminsAtRouter(w), (w) => (adminSigns(w) ? 'Try SSH from the first and the last admin address, and from the ones just outside, on each of CORE’s addresses.' : 'The admin computer cannot sign in any more.'), true),
    task('Everything else works as before', (w) => works(w, KEPT), (w) => { const [from, to, flow] = KEPT.find((t) => !works(w, [t]))!; return `${w.nodes[from].name} cannot reach ${w.nodes[to].name} any more (${flow.proto}${flow.port ? ` ${flow.port}` : ''}).` }),
    task('Nothing else was opened', nothingWider, 'Something that was shut before is open now. A line is wider than it has to be.', true),
    task('It is saved', (w) => all(restarted(w)), 'After a restart, not all of this is true. Finish the rest first, then save.'),
  ],
  after: ['Two ways are common for one supplier in a shared block: a deny line for the four addresses above the permit, or permits for the smaller blocks that are left. The first is shorter. The second still holds when somebody adds a line above it.',
    'access-class guards every address of the router at once. A line on each interface does the same, but the next interface somebody adds would be open.'],
}
