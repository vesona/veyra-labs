/** The open bench as the server tells it, and the small things every part of its page needs. */
import type { Wired } from '../site/wired'
import type { Config } from '../site/model'

export type Kind = 'ubuntu' | 'rocky' | 'computer' | 'switch' | 'router'
export type BenchNode = { id: string; kind: Kind }
export type End = { node: string; port: number }
export type Cable = { id: string; a: End; b: End }
export type Net = { name: string; vlan: number; ip: string; dhcp: boolean }
export type Router = { nets: Net[]; rules: { from: string; to: string; action: 'Allow' | 'Block' }[]; internet: boolean }
export type SwitchSettings = { running: Config; startup: Config }
export type Address = { node: string; cabled: boolean; address: string | null; prefix: number; gateway: string | null; dns: string[]; dhcp: boolean }
export type Front = { id: string; lights: { name: string; failed: boolean }[]; disks: { folder: string; percent: number }[] }
export type Line = { number: number; at: string; from: string; to: string; what: string; result: string }
export type Mark = { id: string; at: string; label: string; own: boolean }
export type View = {
  epoch: number; name: string | null; nodes: BenchNode[]; cables: Cable[]; switches: Record<string, SwitchSettings>; routers: Record<string, Router>
  addresses: Address[]; fronts: Front[]; lines: Line[]; marks: Mark[]; setups: { name: string; at: string }[]; password: string
}
export type Inside = {
  desk: {
    system: string; upSeconds: number
    units: { name: string; description: string; active: string; sub: string; enabled: string }[]
    disks: { folder: string; kib: number; usedKib: number }[]
    network: { address: string; gateway: string; listening: { address: string; port: number; program: string }[] }
    journal: string[]
  }
  changed: { path: string; change: string }[]
  since: string | null
}

export const MACHINES = 4
export const KINDS: Record<Kind, { name: string; about: string }> = {
  ubuntu: { name: 'Ubuntu server', about: 'A full terminal' },
  rocky: { name: 'Rocky server', about: 'A full terminal, with dnf and firewalld' },
  computer: { name: 'Computer', about: 'Uses what the servers offer' },
  switch: { name: 'Switch', about: 'Joins machines, 12 ports' },
  router: { name: 'Router', about: 'Gives out addresses, leads to the internet' },
}
export const isMachine = (kind: Kind) => kind !== 'switch' && kind !== 'router'
export const portCount = (kind: Kind) => kind === 'switch' ? 12 : 1
export const cableAt = (cables: Cable[], node: string, port: number) =>
  cables.find((c) => (c.a.node === node && c.a.port === port) || (c.b.node === node && c.b.port === port))
export const farEnd = (cable: Cable, node: string) => cable.a.node === node ? cable.b : cable.a
/** "switch1, port 3", or only the name where there is one port. */
export const endName = (nodes: BenchNode[], end: End) => nodes.find((n) => n.id === end.node)?.kind === 'switch' ? `${end.node}, port ${end.port}` : end.node

/** Whether there is room for one more of a kind. */
export const room = (view: View, kind: Kind) => isMachine(kind)
  ? view.nodes.filter((n) => isMachine(n.kind)).length < MACHINES
  : !view.nodes.some((n) => n.kind === kind)

/** The bench in the shape the network builder's switch console and router page work on, so both are used as they are. */
export function asWired(view: View): Wired {
  return {
    nodes: view.nodes.map((n) => {
      const settings = view.switches[n.id]
      return {
        id: n.id, name: n.id, x: 0, y: 0, kind: n.kind === 'switch' || n.kind === 'router' ? n.kind : 'pc',
        sw: settings && { name: n.id, running: settings.running, startup: settings.startup, learnt: {}, tripped: [] },
      }
    }),
    links: view.cables,
    nets: Object.entries(view.routers).flatMap(([router, r]) => r.nets.map((net) => ({ ...net, router }))),
    rules: Object.values(view.routers).flatMap((r) => r.rules),
  }
}

export const clockTime = (at: string) => at.slice(11, 19)
/** Marks are kept when the app closes, so one from an earlier day says which day. */
export const markTime = (at: string) => new Date(at).toDateString() === new Date().toDateString() ? clockTime(at)
  : `${new Date(at).toLocaleDateString('en', { month: 'short', day: 'numeric' })}, ${at.slice(11, 16)}`
export const resultTone = (result: string) =>
  result === 'refused' || result === 'not found' ? 'text-bad' : result === 'no reply' ? 'text-warn' : 'text-good'
