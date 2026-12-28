/**
 * What a building job is made of. A job is a place and a few steps, each bringing one new idea and only the kit it
 * needs. A step is judged by what can reach what, never by how it was built. Each step has three hints (what to look
 * at, what to do, exactly how), says in plain words what is not working yet, and can be shown: see `demo`.
 */
import { newSwitch, node, type Kind, type Node, type Wired } from '../site/wired'

export type Box = { kind: 'switch' | 'router'; name: string }
export type Room = { name: string; x: number; y: number; w: number; h: number }
/** Why a step is not there yet: who notices, and one sentence that says where to look. */
export type Fault = { node: string; says: string }
export type Flow = { from: string; to: string; path?: string[] }
export type Step = {
  title: string
  /** What the plan writes beside whoever is affected. */
  mark: string
  /** The one thing to do now, for somebody who asks. Nothing when this step is met. */
  next: (w: Wired) => string | undefined
  /** Whether the first thing to do has been done, so that it is no longer said. */
  begun: (w: Wired) => boolean
  /** Why it matters and the one new idea, in a sentence or two. */
  idea: string
  first: string
  kit: Box['kind'][]
  hints: [look: string, act: string, exactly: string]
  flows: (w: Wired) => Flow[]
  /** Nothing when the step is met. */
  fault: (w: Wired) => Fault | undefined
}
/** One move of "Show me how": what to say, and the network after it. */
export type Move = { says: string; change: (w: Wired) => Wired }
export type Job = {
  id: string
  title: string
  brief: string
  rooms: Room[]
  /** Said when the last step passes. */
  done: string
  /** What the switch's page says above its console. */
  console: string
  /** Whether a router's networks are given a VLAN number here. Otherwise there is only the untagged one. */
  vlans?: boolean
  /** How many different arrangements there are, for starting again. */
  layouts: number
  start: (layout: number) => Wired
  steps: Step[]
  demo: (layout: number) => { step: number; moves: Move[] }[]
}

export const PLAN = { w: 1040, h: 500 }

export const BOXES: Record<Box['kind'], Box & { most: number }> = {
  switch: { kind: 'switch', name: 'Switch', most: 1 },
  router: { kind: 'router', name: 'Router', most: 1 },
}

export const newBox = (kind: Box['kind'], x: number, y: number): Node =>
  kind === 'switch' ? { id: 'switch', kind, name: 'Switch', x, y, sw: newSwitch('Switch') } : { id: 'router', kind, name: 'Router', x, y }

export const thing = (id: string, kind: Kind, name: string, x: number, y: number): Node => ({ id, kind, name, x, y, fixed: true })
export const computers = (w: Wired) => w.nodes.filter((n) => n.kind === 'pc')
export const hosts = (w: Wired) => w.nodes.filter((n) => n.kind === 'pc' || n.kind === 'printer')
/** Which steps up to and including `step` are not met, first one first. */
export const unmet = (job: Job, w: Wired, step: number) =>
  job.steps.slice(0, step + 1).flatMap((s, i) => { const fault = s.fault(w); return fault ? [{ step: i, ...fault }] : [] })

/** The one thing to do next, for the steps up to this one. */
export const nextMove = (job: Job, w: Wired, step: number) =>
  job.steps.slice(0, step + 1).map((s) => s.next(w)).find(Boolean) ?? 'Press Test the network.'

export const nodeName = (w: Wired, id: string) => id === 'internet' ? 'the internet' : node(w, id).name
