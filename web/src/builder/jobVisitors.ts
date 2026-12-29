/** A practice with visitors: one switch, two networks on it, and a router that serves both. */
import { run, type Mode } from '../cases/warehouse/cli'
import { addNetwork, configureSwitch, connect, gatewayOf, LAN, linkAt, node, reach, siteOf, WAN, wired, type Kind, type Wired } from '../site/wired'
import { newBox, thing, type Fault, type Job, type Move, type Step } from './job'

const GUEST = 'guest'
const sw = (w: Wired) => node(w, 'switch').sw!
const staff = (w: Wired) => w.nodes.filter((n) => (n.kind === 'pc' && n.id !== GUEST) || n.kind === 'printer')
const desks = (w: Wired) => staff(w).filter((n) => n.kind === 'pc')

// Each rule is asked of the switch as it runs now, and of what it would come back with after a power cut.

/** Staff print, and the visitor is connected but reaches none of them. */
export function apart(w: Wired, saved = false): Fault | undefined {
  if (!linkAt(w, GUEST, 1)) return { node: GUEST, says: 'The visitor’s laptop has no cable. Visitors are to be kept apart, not cut off.' }
  const cut = desks(w).find((d) => !reach(w, d.id, 'printer', saved))
  if (cut) return { node: cut.id, says: `${cut.name} cannot print. The staff computers and the printer need to stay together.` }
  const seen = staff(w).find((s) => reach(w, GUEST, s.id, saved))
  if (seen) return { node: GUEST, says: `The visitor’s laptop can still reach ${seen.name}. Which VLAN is each of their ports in?` }
}

/** The visitor and the staff all get out to the internet. */
export function online(w: Wired, saved = false): Fault | undefined {
  const cut = desks(w).find((d) => !reach(w, d.id, 'internet', saved))
  if (cut) return { node: cut.id, says: `${cut.name} has lost the internet. Follow the way from that computer to the router.` }
  if (reach(w, GUEST, 'internet', saved)) return
  const way = gatewayOf(w, GUEST, saved)
  if (!way) return { node: 'router', says: 'What the visitor sends never gets to the router. Look at the switch port the router is on: which VLANs does it carry?' }
  if (!way.net) return { node: 'router', says: 'The visitors get as far as the router, but it has no network for their VLAN number.' }
  if (!way.net.dhcp) return { node: 'router', says: 'The visitors’ network is not handing out addresses.' }
  return { node: GUEST, says: 'The visitor’s laptop cannot get out. Check its address and what the router does with it.' }
}

/** Both of the above, and the same again with only what has been saved. */
const lasting = (w: Wired): Fault | undefined => (apart(w, true) || online(w, true)
  ? { node: 'switch', says: 'After a power cut the switch would come back without some of this. What is running is not all saved.' }
  : undefined)

const keptApart: Step = {
  title: 'Visitors cannot see the office',
  mark: 'Sees the office',
  begun: (w) => Object.keys(sw(w).running.vlans).length > 1,
  next: (w) => apart(w) && (Object.keys(sw(w).running.vlans).length > 1
    ? 'Put the switch port of the visitor’s laptop in the new VLAN.'
    : 'Press Set up on the switch and make a VLAN for visitors.'),
  idea: 'One switch can hold several separate networks, called VLANs. Each port belongs to one, and devices in different VLANs cannot reach each other through the switch.',
  first: 'Press Set up on the switch.',
  kit: [],
  hints: [
    'On the switch, type show vlan brief. Every port is in the same VLAN, the visitor’s too.',
    'Make a second VLAN for visitors, and put the port of the visitor’s laptop in it.',
    'Type configure terminal, then vlan 20, then name VISITORS. Then interface gi0/ and the laptop’s port number, switchport access vlan 20, and end.',
  ],
  flows: (w) => desks(w).map((d) => ({ from: d.id, to: 'printer', path: reach(w, d.id, 'printer') })),
  fault: (w) => apart(w),
}

const guestsOnline: Step = {
  title: 'Visitors have the internet',
  mark: 'No internet',
  begun: (w) => sw(w).running.ports.some((p) => p.mode === 'trunk'),
  next: (w) => {
    const wrong = online(w)
    if (!wrong) return
    if (!sw(w).running.ports.some((p) => p.mode === 'trunk')) return 'On the switch, make the port that goes to the router a trunk.'
    return gatewayOf(w, GUEST)?.net ? wrong.says : 'Press Set up on the router and add a network with the visitors’ VLAN number.'
  },
  idea: 'The cable to the router now has to carry both VLANs. A port that does this is a trunk: it marks each frame with its VLAN number. The router needs a network on that number too.',
  first: 'Press Set up on the switch and find the port that goes to the router.',
  kit: [],
  hints: [
    'Look at the address of the visitor’s laptop. One starting 169.254 means nothing answered on its VLAN.',
    'Make the switch port of the router a trunk, and give the router a second network with the visitors’ VLAN number.',
    'On the switch: configure terminal, interface gi0/ and the router’s port number, switchport mode trunk, end. On the router: Add network, name Visitors, VLAN 20, address 192.168.20.1, DHCP ticked.',
  ],
  flows: (w) => w.nodes.filter((n) => n.kind === 'pc').map((c) => ({ from: c.id, to: 'internet', path: reach(w, c.id, 'internet') })),
  fault: (w) => online(w),
}

const saved: Step = {
  title: 'It survives a power cut',
  mark: 'Not saved',
  begun: (w) => !lasting(w),
  next: (w) => lasting(w) && 'Save the switch’s settings.',
  idea: 'What you type on a switch takes effect at once, but it is only kept if you save it. After a power cut the switch loads what was saved.',
  first: 'Press Set up on the switch.',
  kit: [],
  hints: [
    'On the switch, compare show running-config with show startup-config.',
    'Save the running settings, so the switch starts with them next time.',
    'Type end to leave configuration, then write memory.',
  ],
  flows: (w) => w.nodes.filter((n) => n.kind === 'pc').map((c) => ({ from: c.id, to: 'internet', path: reach(w, c.id, 'internet', true) })),
  fault: lasting,
}

/** Who is where, and which switch port each is on. The router's is last. */
const LAYOUTS = [
  { people: [['pc1', 'Rosa’s computer', 110, 1], ['pc2', 'Ben’s computer', 320, 2], ['printer', 'Printer', 640, 3], [GUEST, 'Visitor’s laptop', 920, 4]], router: 12 },
  { people: [['printer', 'Printer', 110, 1], ['pc1', 'Rosa’s computer', 360, 5], ['pc2', 'Ben’s computer', 640, 6], [GUEST, 'Visitor’s laptop', 920, 3]], router: 9 },
  { people: [['pc1', 'Rosa’s computer', 100, 2], ['pc2', 'Ben’s computer', 290, 4], ['pc3', 'Ali’s computer', 480, 6], ['printer', 'Printer', 670, 8], [GUEST, 'Visitor’s laptop', 920, 7]], router: 1 },
] as const

/** The office as the first job leaves it, with the visitor's laptop plugged in beside everyone else. */
function start(layout: number): Wired {
  const { people, router } = LAYOUTS[layout]
  let w = wired([
    ...people.map(([id, name, x]) => thing(id, id === 'printer' ? 'printer' as Kind : 'pc', name, x, 90)),
    { ...newBox('switch', 560, 270), fixed: true },
    { ...newBox('router', 340, 415), fixed: true },
    thing('socket', 'socket', 'Provider socket', 110, 440),
  ])
  for (const [id, , , port] of people) w = connect(w, { node: id, port: 1 }, { node: 'switch', port })
  w = connect(w, { node: 'router', port: LAN }, { node: 'switch', port: router })
  w = connect(w, { node: 'router', port: WAN }, { node: 'socket', port: 1 })
  return addNetwork(w, { name: 'Office', vlan: 1, ip: '192.168.1.1', dhcp: true })
}

/** The switch after somebody has typed these lines. */
function typed(w: Wired, lines: string[]): Wired {
  let site = siteOf(w, 'switch'), mode: Mode = { at: 'exec' }
  for (const line of lines) ({ site, mode } = run(site, mode, line))
  return configureSwitch(w, 'switch', site.switch!)
}

function demo(layout: number) {
  const { people, router } = LAYOUTS[layout]
  const guest = people.find((p) => p[0] === GUEST)![3]
  const move = (lines: string[], says: string): Move => ({ says: `${says} Typed on the switch: ${lines.join(', ')}.`, change: (w) => typed(w, lines) })
  return [
    { step: 0, moves: [
      move(['configure terminal', 'vlan 20', 'name VISITORS', `interface gi0/${guest}`, 'switchport access vlan 20', 'end'], `A VLAN for visitors, and the laptop’s port, ${guest}, moved into it.`),
    ] },
    { step: 1, moves: [
      move(['configure terminal', `interface gi0/${router}`, 'switchport mode trunk', 'end'], `Port ${router} goes to the router, so it becomes a trunk and carries both VLANs.`),
      { says: 'On the router’s page: a network called Visitors on VLAN 20, address 192.168.20.1, handing out addresses.', change: (w: Wired) => addNetwork(w, { name: 'Visitors', vlan: 20, ip: '192.168.20.1', dhcp: true }) },
    ] },
    { step: 2, moves: [move(['write memory'], 'Saved, so a power cut does not undo it.')] },
  ]
}

export const visitors: Job = {
  id: 'network-visitors',
  title: 'A practice with visitors',
  brief: '“Patients keep asking for internet, so there is a laptop for them in the waiting room. It must not get anywhere near our computers or the printer.”',
  rooms: [{ name: 'OFFICE', x: 0, y: 0, w: 800, h: 180 }, { name: 'WAITING ROOM', x: 800, y: 0, w: 240, h: 180 }, { name: 'CUPBOARD', x: 0, y: 180, w: 1040, h: 320 }],
  done: 'Everything works. Visitors are online, and the office is out of their reach.',
  console: 'Type the commands here. A question mark lists them.',
  vlans: true,
  layouts: LAYOUTS.length,
  start,
  steps: [keptApart, guestsOnline, saved],
  demo,
}
