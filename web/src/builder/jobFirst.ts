/** The first office: a switch, then a router that gives out addresses, then the way to the internet. */
import { add, addNetwork, addressOf, connect, gatewayOf, LAN, linkAt, reach, WAN, wired, type Kind, type Wired } from '../site/wired'
import { computers, hosts, newBox, thing, type Flow, type Job, type Move, type Step } from './job'

const placed = (w: Wired, kind: Kind) => w.nodes.some((n) => n.kind === kind)
const bare = (w: Wired) => hosts(w).find((h) => !linkAt(w, h.id, 1))

const LAYOUTS = [
  [thing('pc1', 'pc', 'Rosa’s computer', 190, 90), thing('pc2', 'pc', 'Ben’s computer', 420, 90), thing('printer', 'printer', 'Printer', 800, 90), thing('socket', 'socket', 'Provider socket', 110, 440)],
  [thing('printer', 'printer', 'Printer', 150, 90), thing('pc1', 'pc', 'Rosa’s computer', 420, 90), thing('pc2', 'pc', 'Ben’s computer', 640, 90), thing('pc3', 'pc', 'Ali’s computer', 880, 90), thing('socket', 'socket', 'Provider socket', 560, 440)],
  [thing('pc1', 'pc', 'Rosa’s computer', 150, 90), thing('printer', 'printer', 'Printer', 520, 90), thing('pc2', 'pc', 'Ben’s computer', 890, 90), thing('socket', 'socket', 'Provider socket', 930, 440)],
]

const flows = (to: string) => (w: Wired): Flow[] => computers(w).map((c) => ({ from: c.id, to, path: reach(w, c.id, to) }))

const joined: Step = {
  title: 'Everyone can print',
  mark: 'Cannot print',
  next: (w) => {
    if (computers(w).every((c) => reach(w, c.id, 'printer'))) return
    if (!placed(w, 'switch')) return 'Drag the switch from the tray into the cupboard.'
    const loose = bare(w)
    return loose ? `Cable ${loose.name} to any free port on the switch.` : 'Follow each cable. The computers and the printer should all end at the switch.'
  },
  idea: 'A switch joins the things in one office: computers and the printer plug into its sockets, called ports. A router, which comes next, is the door out: its LAN side (the local network, meaning this office) goes to the switch and its internet side to the provider.',
  begun: (w) => placed(w, 'switch'),
  first: 'Drag the switch from the tray into the cupboard.',
  kit: ['switch'],
  hints: [
    'Look at the small squares on the computers and the printer. Each is a port, which takes one cable.',
    'The computers and the printer each need their own cable to the switch.',
    'Put the switch in the cupboard. Drag from the square under each computer to a free square on the switch, then do the same from the printer.',
  ],
  flows: flows('printer'),
  fault: (w) => {
    if (computers(w).every((c) => reach(w, c.id, 'printer'))) return
    if (!placed(w, 'switch')) return { node: 'printer', says: 'Nothing joins the computers to the printer. Look in the tray.' }
    const loose = bare(w)
    if (loose) return { node: loose.id, says: `${loose.name} has no cable.` }
    const cut = computers(w).find((c) => !reach(w, c.id, 'printer'))!
    return { node: cut.id, says: `${cut.name} cannot find the printer. Follow the cable from each of them: where does it end?` }
  },
}

const addressed: Step = {
  title: 'Everyone gets an address',
  begun: (w) => placed(w, 'router'),
  mark: 'No address',
  next: (w) => {
    if (hosts(w).every((h) => addressOf(w, h.id)?.net)) return
    if (!placed(w, 'router')) return 'Drag the router from the tray into the cupboard.'
    const lan = linkAt(w, 'router', LAN)
    if (!lan) return 'Cable the router’s LAN port to a free port on the switch.'
    if (!w.nets.length) return 'Press Set up on the router and give it a network, so it has addresses to hand out.'
    return addressed.fault(w)?.says
  },
  idea: 'Each device needs an address, a number others use to find it. A router can hand them out. That is called DHCP.',
  first: 'Drag the router from the tray into the cupboard.',
  kit: ['switch', 'router'],
  hints: [
    'Look at the number under each computer. One starting 169.254 was made up by the computer, because nothing gave it one.',
    'The router hands out addresses. It has to be joined to the switch, and told which addresses to use.',
    'Put the router in the cupboard and cable its LAN port to a free switch port. Press Set up on the router, type a name such as Office and the address 192.168.1.1, leave DHCP ticked and press Add network.',
  ],
  flows: (w) => hosts(w).map((h) => ({ from: h.id, to: 'router', path: addressOf(w, h.id)?.net ? gatewayOf(w, h.id)?.path : undefined })),
  fault: (w) => {
    const without = hosts(w).find((h) => !addressOf(w, h.id)?.net)
    if (!without) return
    if (!placed(w, 'router')) return { node: without.id, says: `Nothing hands out addresses, so ${without.name} made one up.` }
    if (!linkAt(w, 'router', LAN)) return { node: 'router', says: 'Addresses come out of the router’s LAN port, the one for the office. Nothing is cabled to it.' }
    if (!gatewayOf(w, without.id)) return { node: without.id, says: `${without.name} has no address from the router. Follow the cables from it to the router’s LAN port.` }
    if (!w.nets.length) return { node: 'router', says: 'The router is not set up yet, so it has no addresses to hand out.' }
    if (w.nets.every((n) => !n.dhcp)) return { node: 'router', says: 'The router has a network but is not handing out addresses. Set it up again and look for DHCP.' }
    return { node: without.id, says: `${without.name} has no address. Addresses come from the router: check its network and the way to it.` }
  },
}

const online: Step = {
  title: 'Everyone has the internet',
  begun: (w) => !!linkAt(w, 'router', WAN),
  mark: 'No internet',
  next: (w) => {
    if (computers(w).every((c) => reach(w, c.id, 'internet'))) return
    return linkAt(w, 'router', WAN) ? online.fault(w)?.says : 'Cable the router’s internet port to the provider’s socket.'
  },
  idea: 'The router is also the way out. Its second port goes to the provider’s socket.',
  first: 'Find the provider’s socket on the plan.',
  kit: ['switch', 'router'],
  hints: [
    'Look at the line under the router’s name. It says whether its internet cable is in.',
    'The provider’s socket has to be cabled to the router, to the port meant for the internet.',
    'Drag from the router’s port marked internet to the square on the provider socket.',
  ],
  flows: flows('internet'),
  fault: (w) => {
    const cut = computers(w).find((c) => !reach(w, c.id, 'internet'))
    if (!cut) return
    if (!placed(w, 'router') || !addressOf(w, cut.id)?.net) return { node: cut.id, says: `${cut.name} needs an address from the router before anything else.` }
    const out = linkAt(w, 'router', WAN)
    if (!out) return { node: 'router', says: 'The router has no way out. Its internet port is empty.' }
    if (!linkAt(w, 'socket', 1)) return { node: 'socket', says: 'Nothing is cabled to the provider’s socket.' }
    return { node: cut.id, says: `${cut.name} cannot get out. Follow the cable from the router’s internet port: it should end at the provider.` }
  },
}

/** One way of doing the first office, a move at a time. */
function firstDemo(layout: number) {
  const made = LAYOUTS[layout]
  const sw = { x: 560, y: 270 }, rt = { x: 340, y: 415 }
  const lead = (id: string, port: number, says: string): Move => ({ says, change: (w) => connect(w, { node: id, port: 1 }, { node: 'switch', port }) })
  const plugged = made.filter((n) => n.kind !== 'socket')
  return [
    { step: 0, moves: [
      { says: 'First the switch. It goes in the cupboard, and everything will be cabled to it.', change: (w: Wired) => add(w, newBox('switch', sw.x, sw.y)) },
      ...plugged.map((n, i) => lead(n.id, i + 1, `A cable from ${n.name} to port ${i + 1} of the switch. Any free port would do.`)),
    ] },
    { step: 1, moves: [
      { says: 'Now the router, which will hand out addresses.', change: (w: Wired) => add(w, newBox('router', rt.x, rt.y)) },
      { says: 'Its LAN port, the side that faces the office, is cabled to a free switch port.', change: (w: Wired) => connect(w, { node: 'router', port: LAN }, { node: 'switch', port: 12 }) },
      { says: 'On the router’s page: a network called Office, the router’s own address 192.168.1.1, and DHCP on. The computers now get addresses that start 192.168.1.', change: (w: Wired) => addNetwork(w, { name: 'Office', vlan: 1, ip: '192.168.1.1', dhcp: true }) },
    ] },
    { step: 2, moves: [
      { says: 'Last, the router’s internet port is cabled to the provider’s socket.', change: (w: Wired) => connect(w, { node: 'router', port: WAN }, { node: 'socket', port: 1 }) },
    ] },
  ]
}

export const firstOffice: Job = {
  id: 'network-first',
  title: 'A new small office',
  brief: '“We open on Monday. We all need to print and get on the internet. The provider left a socket in the cupboard, and nothing is plugged in yet.”',
  rooms: [{ name: 'OFFICE', x: 0, y: 0, w: 1040, h: 180 }, { name: 'CUPBOARD', x: 0, y: 180, w: 1040, h: 320 }],
  done: 'Everything works. The office is ready to open.',
  console: 'A switch works as it comes, so there is nothing to set up in this job. This is its console, for later.',
  layouts: LAYOUTS.length,
  start: (layout) => wired(LAYOUTS[layout]),
  steps: [joined, addressed, online],
  demo: firstDemo,
}
