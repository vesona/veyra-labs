/** What a network job is made of, and what the jobs share. The jobs themselves are in jobs.ts. */
import type { Listed } from './catalog'
import { typeAt, type Mode } from './ios'
import { net, numberOf, textOf } from './ip'
import { emptyConfig, router, switchAt, type Host, type Router, type Service, type Switch, type SwitchPort, type Wire, type World } from './model'
import { typeAtSwitch, type SwitchMode } from './switchIos'
import { attempt, carry, memory, reaches, tcp, type Flow } from './packets'
import { view } from './routes'

export type Task = { name: string; ok: (w: World) => boolean; why: string | ((w: World) => string); /** It works, but not safely, when only this is left. */ safety?: boolean }
/** One line under the map: who tries what, and how it goes. */
export type Sight = { who: string; shows: string; good: boolean }
export type Job = Listed & {
  /** The request, as it reached you. Each line is a paragraph. Addresses differ from round to round. */
  ticket: (w: World) => string[]
  /** What came with the request: names and what belongs to them. */
  sheet: (w: World) => [string, string][]
  hints: string[]
  /** A lesson that teaches what the job needs. */
  lesson: string
  /** The device whose window is open at the start. */
  at: string
  /** `round` counts how often it was started. */
  start: (round: number) => World
  sights: (w: World) => Sight[]
  tasks: Task[]
  /** Read after it is done: other ways that work, and what each is good for. */
  after: string[]
}
export const task = (name: string, ok: Task['ok'], why: Task['why'], safety?: boolean): Task => ({ name, ok, why, safety })

export function verdict(job: Job, w: World): 'fixed' | 'unsafe' | 'broken' {
  const left = job.tasks.filter((t) => !t.ok(w))
  return !left.length ? 'fixed' : left.every((t) => t.safety) ? 'unsafe' : 'broken'
}

// Building a network.

type Place = { x: number; y: number }
export const box = (name: string, ports: string[], at: Place, more: Partial<Router> = {}): Router => {
  const c = emptyConfig(name)
  for (const p of ports) c.ifaces[`GigabitEthernet${p}`] = { up: false }
  return { kind: 'router', name, ...at, running: c, startup: structuredClone(c), hits: {}, translations: [], ...more }
}
export const pc = (name: string, role: string, address: string, gateway: string, at: Place, serves: Service[] = [], more: Partial<Host> = {}): Host =>
  ({ kind: 'host', name, role, ...at, ...net(address), gateway: numberOf(gateway)!, serves, ...more })
export const sw = (name: string, ports: string[], at: Place): Switch => {
  const port = (): SwitchPort => ({ vlan: 1, native: 1, up: true })
  const running = { hostname: name, vlans: { 1: 'default' }, ports: Object.fromEntries(ports.map((p) => [`GigabitEthernet${p}`, port()])) }
  return { kind: 'switch', name, ...at, running, startup: structuredClone(running) }
}
export const on = (port: number, what: string, proto: 'tcp' | 'udp' = 'tcp'): Service => ({ proto, port, what })
/** `router/0/1` is that router's port, and a name alone is a computer. */
export const wire = (id: string, name: string, ends: string, more: Partial<Wire> = {}): Wire =>
  ({ id, name, ends: ends.split(' ').map((e) => { const [node, ...port] = e.split('/'); return port.length ? { node, iface: `GigabitEthernet${port.join('/')}` } : { node } }), ...more })

/** Types a configuration into a router, as somebody did before the job began, and saves it. */
export function configured(w: World, id: string, text: string): World {
  // Whoever typed it could sign in, also where a learner may only look.
  let world: World = { ...w, nodes: { ...w.nodes, [id]: { ...router(w, id), look: false } } }, mode: Mode = { at: 'config' }
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const next = typeAt(world, id, mode, line)
    if (next.out.some((l) => l.startsWith('%') || l.includes('^')) && !next.out[0].startsWith('% OSPF')) throw new Error(`${id}: ${line}\n${next.out.join('\n')}`)
    world = next.w
    mode = next.mode
  }
  const r = router(world, id)
  world = { ...world, nodes: { ...world.nodes, [id]: { ...r, look: router(w, id).look, startup: structuredClone(r.running), applied: undefined } } }
  return world
}

/** The same for a switch. */
export function configuredSwitch(w: World, id: string, text: string): World {
  let world = w, mode: SwitchMode = { at: 'config' }
  for (const line of text.split('\n').map((l) => l.trim()).filter(Boolean)) {
    const next = typeAtSwitch(world, id, mode, line)
    if (next.out.some((l) => l.startsWith('%') || l.includes('^'))) throw new Error(`${id}: ${line}\n${next.out.join('\n')}`)
    world = next.w
    mode = next.mode
  }
  const s = switchAt(world, id)
  return { ...world, nodes: { ...world.nodes, [id]: { ...s, startup: structuredClone(s.running) } } }
}

// Looking at the result.

/** A conversation that has to work, or must not. An address is a device's name, or written out. */
export type Talk = [from: string, to: string, flow: Flow]
export const works = (w: World, all: Talk[]) => all.every(([from, to, flow]) => reaches(w, from, to, flow))

/** Whether a packet gets as far as a computer. `source` can be any address on the sender's side, also one that nobody has yet. */
export function lets(w: World, from: string, source: string, to: string, flow: Flow) {
  const n = w.nodes[to], ip = numberOf(to) ?? (n as Host).ip, trip = carry(view(w), memory(), from, { proto: flow.proto, from: numberOf(source)!, fromPort: flow.from ?? 50200, to: ip, toPort: flow.port ?? 1, ...(flow.proto === 'icmp' ? { icmp: 'echo' } : {}) })
  return trip.arrived !== undefined && (numberOf(to) !== undefined || trip.arrived === to)
}
/** Every address of a router that is set. */
export const addresses = (w: World, id: string) => Object.values(router(w, id).running.ifaces).flatMap((i) => (i.ip === undefined ? [] : [textOf(i.ip)]))
/** The ports somebody from outside would try first. Some filters trust what comes from a well-known port, so that is tried too. */
export const KNOCKS = [22, 23, 80, 443, 445, 3389, 8080].flatMap((port) => [tcp(port), tcp(port, 443), tcp(port, 53), tcp(port, 80)])

const SAYS = { open: 'Works.', refused: 'Refused.', filtered: 'A router turns it away.', unreachable: 'A router knows no way there.', timeout: 'No answer.' }
/** A try as a line under the map. `want` is false for what must not work. */
export function sight(w: World, who: string, [from, to, flow]: Talk, want = true): Sight {
  const { how } = attempt(w, from, numberOf(to) ?? (w.nodes[to] as Host).ip, flow)
  return { who, shows: want || how !== 'open' ? SAYS[how] : 'Gets in.', good: (how === 'open') === want }
}
