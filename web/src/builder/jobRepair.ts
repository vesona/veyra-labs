/**
 * SPOILERS: this file holds what is wrong in each arrangement. Do not read it if you mean to play the job.
 *
 * A network that worked on Friday and does not today. It is the visitors' office as that job leaves it, with a few
 * things changed. Nothing here asks what was changed: a step is judged only by what can reach what.
 */
import { connect, LAN, linkAt, node, reach, unplug, WAN, type Wired } from '../site/wired'
import type { Fault, Job, Step } from './job'
import { apart, online, visitors } from './jobVisitors'

const GUEST = 'guest'
const desks = (w: Wired) => w.nodes.filter((n) => n.kind === 'pc' && n.id !== GUEST)

/** The office when it worked, saved. */
const good = (layout: number) => visitors.demo(layout).flatMap((part) => part.moves).reduce((w, m) => m.change(w), visitors.start(layout))

type Break = (w: Wired) => Wired

/** Changes one port, in what runs and in what is saved alike. */
const port = (n: number, change: object): Break => (w) => ({
  ...w,
  nodes: w.nodes.map((node) => {
    if (!node.sw) return node
    const set = (c: typeof node.sw.running) => ({ ...c, ports: c.ports.map((p, i) => i + 1 === n ? { ...p, ...change } : p) })
    return { ...node, sw: { ...node.sw, running: set(node.sw.running), startup: set(node.sw.startup) } }
  }),
})
const pull = (id: string, at: number): Break => (w) => unplug(w, linkAt(w, id, at)!.id)

const BREAKS: Break[][] = [
  [port(2, { up: false }), port(12, { mode: 'access' })],
  [port(5, { vlan: 20 }), pull('router', WAN)],
  [port(8, { vlan: 20 }), port(6, { up: false }), (w) => connect(pull('router', LAN)(w), { node: 'router', port: LAN }, { node: 'switch', port: 11 })],
]

const printing = (w: Wired, saved = false): Fault | undefined => {
  const cut = desks(w).find((d) => !reach(w, d.id, 'printer', saved))
  if (cut) return { node: cut.id, says: `${cut.name} cannot print.` }
}
const offline = (w: Wired): Fault | undefined => {
  const wrong = online(w)
  if (!wrong) return
  const cut = [...desks(w), node(w, GUEST)].find((d) => !reach(w, d.id, 'internet'))!
  return { node: cut.id, says: `${cut.name} has no internet.` }
}
const mixed = (w: Wired): Fault | undefined => {
  const wrong = apart(w)
  if (!wrong) return
  const seen = w.nodes.find((n) => (n.kind === 'printer' || (n.kind === 'pc' && n.id !== GUEST)) && reach(w, GUEST, n.id))
  if (seen) return { node: GUEST, says: `The visitor’s laptop can reach ${seen.name}.` }
  return printing(w) ?? { node: GUEST, says: wrong.says }
}
const lost = (w: Wired): Fault | undefined => (apart(w, true) || online(w, true)
  ? { node: 'switch', says: 'After a power cut some of this would be lost again.' }
  : undefined)

const step = (title: string, mark: string, fault: (w: Wired) => Fault | undefined, to: string, idea: string, first: string, hints: Step['hints']): Step => ({
  title, mark, idea, first, hints, fault,
  begun: (w) => !fault(w),
  next: (w) => fault(w) && hints[1],
  kit: [],
  flows: (w) => desks(w).map((d) => ({ from: d.id, to, path: reach(w, d.id, to) })),
})

const METHOD = 'Ping from the computer that has the problem, and from one that does not. Then compare what differs on the way.'

export const repair: Job = {
  id: 'network-repair',
  title: 'Monday’s fault calls',
  brief: '“It all worked on Friday. Somebody tidied the cupboard at the weekend, and this morning the phone has not stopped.” The visitor’s laptop should have the internet and nothing else.',
  rooms: visitors.rooms,
  done: 'Everything works again, and it will stay that way.',
  console: 'Type the commands here. A question mark lists them. Look before you change anything.',
  vlans: true,
  layouts: BREAKS.length,
  start: (layout) => BREAKS[layout].reduce((w, change) => change(w), good(layout)),
  steps: [
    step('The staff can print', 'Cannot print', (w) => printing(w), 'printer',
      'Find the fault before fixing it. Start with who is affected and who is not: what they share is probably working.',
      'Ping the printer from each staff computer.',
      ['Ping the printer from each staff computer. Then look at show interfaces status on the switch.',
        METHOD,
        'For the computer and for the printer: find the switch port from the Cables list, then read its status and VLAN in show interfaces status.']),
    step('Everyone is online', 'No internet', offline, 'internet',
      'Follow the path one hop at a time: computer, switch port, the switch’s port to the router, router, provider.',
      'Note who has no internet, and what address each one has.',
      ['Look at each computer’s address. 169.254 means nothing answered it. No address at all means no link.',
        'Walk the path to the provider and check each cable and each port on the way.',
        'Check the Cables list on the router. Then, on the switch, read show running-config for the port each cable ends in, and compare it with what that cable has to carry.']),
    step('The visitor is kept apart', 'Sees the office', mixed, 'printer',
      'A fix is not done until you have checked that it broke nothing else. Visitors need the internet, and only that.',
      'Ping the printer and the staff computers from the visitor’s laptop.',
      ['Ping each staff device from the visitor’s laptop.',
        'Check which VLAN every port is in, and who is plugged into it.',
        'Read show vlan brief. Match each port number with the device cabled to it.']),
    step('It survives a power cut', 'Not saved', lost, 'internet',
      'What is running on a switch and what it starts with are two different things.',
      'Compare the running settings with the saved ones.',
      ['Compare show running-config with show startup-config.',
        'Save what you fixed.',
        'Type end to leave configuration, then write memory.']),
  ],
  // One way out, for "Show me how": put the office back as it was.
  demo: (layout) => [{ step: 0, moves: [{ says: 'The quickest way to show it: every cable and setting back as it was on Friday, then saved. Yours can differ, as long as everything works.', change: () => good(layout) }] }],
}
