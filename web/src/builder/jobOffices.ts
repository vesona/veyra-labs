/** Two offices with a private line between them: a network for each, then routes, so that each can find the other. */
import { addNetwork, addressOf, addRoute, connect, LAN, LINE, linkAt, node, reach, sameNetwork, setLine, travel, WAN, wired, type Wired } from '../site/wired'
import { newBox, thing, type Job, type Move, type Step } from './job'

const HEAD = 'router', BRANCH = 'router2'

const officeOf = (w: Wired, router: string) => w.nets.find((n) => (n.router ?? HEAD) === router)
const rightSide = (at: { x: number }) => at.x > 520
const branchDesks = (w: Wired) => w.nodes.filter((n) => n.kind === 'pc' && rightSide(n) === rightSide(node(w, BRANCH)))
const headHosts = (w: Wired) => w.nodes.filter((n) => (n.kind === 'pc' || n.kind === 'printer') && !branchDesks(w).includes(n))
const addressed = (w: Wired) => branchDesks(w).find((d) => !addressOf(w, d.id)?.net)

/** The first pair of computers in different offices that cannot reach each other. */
const cutOff = (w: Wired) => branchDesks(w).flatMap((b) => headHosts(w).map((h) => [b, h] as const)).find(([b, h]) => !reach(w, b.id, h.id))

const ownNetwork: Step = {
  title: 'The branch has its own network',
  mark: 'No address',
  begun: (w) => !!officeOf(w, BRANCH),
  next: (w) => addressed(w) && 'Press Set up on the branch router and give it a network of its own.',
  idea: 'Each office is a network of its own, with its own numbers. If both started the same way, nothing could tell them apart.',
  first: 'Press Set up on the branch router.',
  kit: [],
  hints: [
    'Look at the address of the branch computer. One starting 169.254 means nothing there hands out addresses.',
    'Give the branch router a network, with numbers that head office does not use.',
    'Press Set up on the branch router. Add network: name Branch, address 192.168.2.1, DHCP ticked.',
  ],
  flows: (w) => branchDesks(w).map((d) => ({ from: d.id, to: BRANCH, path: addressOf(w, d.id)?.net ? linkAt(w, d.id, 1) && [linkAt(w, d.id, 1)!.id] : undefined })),
  fault: (w) => {
    const without = addressed(w)
    if (without) return { node: without.id, says: `${without.name} has no address from a router yet.` }
  },
}

/** Where to look, for the first thing that keeps the two offices apart. */
function between(w: Wired) {
  const pair = cutOff(w)
  if (!pair) return
  const [there, here] = pair
  const link = linkAt(w, HEAD, LINE)
  if (!link || ![link.a.node, link.b.node].includes(BRANCH)) return { node: BRANCH, says: 'Nothing joins the two offices. Each router has a port for the link.' }
  const bare = [HEAD, BRANCH].find((r) => !node(w, r).line)
  if (bare) return { node: bare, says: `${node(w, bare).name} has no address on the link yet.` }
  if (!sameNetwork(node(w, HEAD).line!, node(w, BRANCH).line!)) return { node: HEAD, says: 'The two ends of the link are not in one network.' }
  const out = addressOf(w, there.id)?.net, home = addressOf(w, here.id)?.net
  if (out && home && travel(w, HEAD, out.ip)?.net !== out) return { node: HEAD, says: 'The head router does not know how to reach the branch network.' }
  if (out && home && travel(w, BRANCH, home.ip)?.net !== home) return { node: BRANCH, says: 'The branch router does not know how to reach the head office network.' }
  return { node: there.id, says: `${there.name} cannot reach ${here.name}. Check the address of each and the cables to their routers.` }
}

const joined: Step = {
  title: 'The offices reach each other',
  mark: 'Cut off',
  begun: (w) => !!linkAt(w, HEAD, LINE),
  next: (w) => {
    const wrong = between(w)
    if (!wrong) return
    if (!linkAt(w, HEAD, LINE)) return 'Cable the office link port of one router to the other.'
    if (!node(w, HEAD).line || !node(w, BRANCH).line) return 'Give each router an address on the link: two addresses in one new network.'
    return node(w, HEAD).routes?.length && node(w, BRANCH).routes?.length ? wrong.says : 'Add a route on each router, to the network in the other office.'
  },
  idea: 'A router knows only the networks plugged into it. For anything further away it needs a route: for these addresses, hand it to that router. Both sides need one, so that the answer can come back.',
  first: 'Find the office link port on each router.',
  kit: [],
  hints: [
    'Ping from one office to the other. Then open each router and see which networks it knows.',
    'Join the two office link ports, give the ends addresses in one new network, and add a route on each router.',
    'Use 10.0.0.1 on the head router’s link and 10.0.0.2 on the branch’s. On each router add a route to the other office’s network, such as 192.168.2.0/24, by way of the other router’s link address.',
  ],
  flows: (w) => branchDesks(w).map((d) => ({ from: d.id, to: headHosts(w)[0].id, path: reach(w, d.id, headHosts(w)[0].id) })),
  fault: between,
}

const offline = (w: Wired) => branchDesks(w).find((d) => !reach(w, d.id, 'internet'))

const branchOnline: Step = {
  title: 'The branch has the internet',
  mark: 'No internet',
  begun: () => false,
  next: (w) => offline(w) && 'Tell the branch router where to send everything it has no other route for.',
  idea: 'Only head office has the provider’s line. The default route says where to send everything no other route covers.',
  first: 'Press Set up on the branch router.',
  kit: [],
  hints: [
    'Ping the internet from each office. Only one of them has the provider’s line.',
    'The branch router needs a default route towards head office.',
    'On the branch router add a route: destination default, by way of the head router’s link address.',
  ],
  flows: (w) => branchDesks(w).map((d) => ({ from: d.id, to: 'internet', path: reach(w, d.id, 'internet') })),
  fault: (w) => {
    const cut = offline(w)
    if (cut) return { node: BRANCH, says: travel(w, BRANCH, 'internet') ? `${cut.name} cannot get out. Follow the way there and the way back.` : 'The branch router does not know where to send what is meant for the internet.' }
  },
}

/** `flip` puts head office on the right. Positions are written for head office on the left. */
const LAYOUTS = [
  { flip: false, head: '192.168.1.1', branch: ['Ali’s computer'] },
  { flip: true, head: '192.168.10.1', branch: ['Mina’s computer', 'Theo’s computer'] },
  { flip: false, head: '10.1.0.1', branch: ['Sam’s computer', 'Noor’s computer'] },
]

/** Both offices cabled inside. Head office is set up and online; the branch has nothing but its cables. */
function start(layout: number): Wired {
  const { flip, head, branch } = LAYOUTS[layout]
  const x = (at: number) => flip ? 1040 - at : at
  const router = (id: string, name: string, at: number) => ({ ...newBox('router', x(at), 380), id, name, fixed: true, line: '' })
  const swit = (id: string, name: string, at: number) => ({ ...newBox('switch', x(at), 215), id, name, fixed: true })
  const desks = branch.map((name, i) => thing(`pc${i + 2}`, 'pc', name, x(branch.length === 1 ? 780 : 640 + i * 230), 70))
  let w = wired([
    thing('pc1', 'pc', 'Rosa’s computer', x(120), 70), thing('printer', 'printer', 'Printer', x(360), 70), ...desks,
    swit('switch', 'Head switch', 260), swit('switch2', 'Branch switch', 780),
    router(HEAD, 'Head router', 300), router(BRANCH, 'Branch router', 740),
    thing('socket', 'socket', 'Provider socket', x(92), 440),
  ])
  w = connect(w, { node: 'pc1', port: 1 }, { node: 'switch', port: 1 })
  w = connect(w, { node: 'printer', port: 1 }, { node: 'switch', port: 2 })
  desks.forEach((d, i) => { w = connect(w, { node: d.id, port: 1 }, { node: 'switch2', port: i + 1 }) })
  w = connect(w, { node: HEAD, port: LAN }, { node: 'switch', port: 12 })
  w = connect(w, { node: BRANCH, port: LAN }, { node: 'switch2', port: 12 })
  w = connect(w, { node: HEAD, port: WAN }, { node: 'socket', port: 1 })
  return addNetwork(w, { name: 'Office', vlan: 1, ip: head, dhcp: true, router: HEAD })
}

function demo(layout: number) {
  const headNet = LAYOUTS[layout].head.replace(/\d+$/, '0/24')
  const move = (says: string, change: Move['change']): Move => ({ says, change })
  return [
    { step: 0, moves: [move('On the branch router’s page: a network called Branch, address 192.168.2.1, handing out addresses.', (w) => addNetwork(w, { name: 'Branch', vlan: 1, ip: '192.168.2.1', dhcp: true, router: BRANCH }))] },
    { step: 1, moves: [
      move('A cable joins the two office link ports.', (w) => connect(w, { node: HEAD, port: LINE }, { node: BRANCH, port: LINE })),
      move('The link is a small network of its own. The head router gets 10.0.0.1 on it.', (w) => setLine(w, HEAD, '10.0.0.1')),
      move('The branch router gets 10.0.0.2.', (w) => setLine(w, BRANCH, '10.0.0.2')),
      move('A route on the head router: 192.168.2.0/24 by way of 10.0.0.2.', (w) => addRoute(w, HEAD, { to: '192.168.2.0/24', via: '10.0.0.2' })),
      move(`And one on the branch router: ${headNet} by way of 10.0.0.1.`, (w) => addRoute(w, BRANCH, { to: headNet, via: '10.0.0.1' })),
    ] },
    { step: 2, moves: [move('Last, a default route on the branch router, by way of 10.0.0.1, for everything else.', (w) => addRoute(w, BRANCH, { to: 'default', via: '10.0.0.1' }))] },
  ]
}

export const twoOffices: Job = {
  id: 'network-offices',
  title: 'A second office',
  brief: '“The new branch is wired, and there is a private line from there to head office. They need our printer, we need their computers, and they need the internet.”',
  rooms: [{ name: 'LEFT BUILDING', x: 0, y: 0, w: 520, h: 500 }, { name: 'RIGHT BUILDING', x: 520, y: 0, w: 520, h: 500 }],
  done: 'Everything works. The two offices are one company again.',
  console: 'This switch works as it is. There is nothing to set up on it in this job.',
  layouts: LAYOUTS.length,
  start,
  steps: [ownNetwork, joined, branchOnline],
  demo,
}
