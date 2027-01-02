/** One window for every device of a practice network: a router's command line, or a computer's. */
import type { Command } from '../screens/manuals'
import { completions, manual, routerPrompt, typeAt, type Mode } from './ios'
import { router, switchAt, type World } from './model'
import { switchCompletions, switchManual, switchPrompt, typeAtSwitch, type SwitchMode } from './switchIos'
import { pcPrompt, typeOnPc } from './pc'

export type Session = { world: World; /** The device whose window is open. */ at: string; modes: Record<string, Mode>; switchModes?: Record<string, SwitchMode>; begun?: string }
export const newSession = (world: World, at: string): Session => ({ world, at, modes: {} })
const modeOf = (s: Session): Mode => s.modes[s.at] ?? { at: 'exec' }
const switchMode = (s: Session): SwitchMode => s.switchModes?.[s.at] ?? { at: 'exec' }
const kind = (s: Session) => s.world.nodes[s.at].kind

export const prompt = (s: Session) => (kind(s) === 'switch' ? switchPrompt(switchAt(s.world, s.at), switchMode(s)) : kind(s) === 'router' ? routerPrompt(router(s.world, s.at), modeOf(s)) : s.begun === undefined ? pcPrompt(s.world, s.at) : '>')

/** One line as typed. The session given is left as it was. */
export function type(s: Session, line: string): { session: Session; out: string[] } {
  if (kind(s) === 'switch') {
    const { w, mode, out } = typeAtSwitch(s.world, s.at, switchMode(s), line)
    return { session: { ...s, world: w, switchModes: { ...s.switchModes, [s.at]: mode } }, out }
  }
  if (kind(s) === 'router') {
    const { w, mode, out } = typeAt(s.world, s.at, modeOf(s), line)
    return { session: { ...s, world: w, modes: { ...s.modes, [s.at]: mode } }, out }
  }
  const { session, out } = typeOnPc({ world: s.world, at: s.at, vars: {}, begun: s.begun }, line)
  return { session: { ...s, world: session.world, begun: session.begun }, out }
}

/** What a learner can change: settings and cables. Counters and the last path are left out. */
export const work = (w: World) => JSON.stringify([w.wires, Object.values(w.nodes).map((n) => n.kind !== 'host' && [n.running, n.startup, n.kind === 'switch' && [n.errored, n.learned], n.kind === 'router' && [n.ospfId, n.applied]])])

/** What Tab offers. Only the routers complete lines themselves. */
export const completesFor = (s: Session) => (kind(s) === 'switch' ? (line: string) => switchCompletions(switchMode(s), line) : kind(s) === 'router' ? (line: string) => completions(router(s.world, s.at), modeOf(s), line) : undefined)

const page = (use: string, does: string, example?: string): Command => ({ use, does, example })
const onPc: Command[] = [
  page('ping <address>', 'Asks for an answer. -c sets how often.', 'ping -c 1 192.0.2.10'), page('traceroute <address>', 'Lists the routers on the way.'),
  page('curl <address>', 'Asks for a web page. The port goes after a colon.', 'curl https://192.0.2.10:8443'),
  page('nc -zv <address> <port>', 'Tries whether a TCP port answers. Refused means nothing listens there. Timed out means that something dropped it, or its answer.', 'nc -zv 192.0.2.10 443'),
  page('nc -zvu <address> <port>', 'Tries a UDP port. No answer can also mean that the service keeps quiet, but here all of them answer.', 'nc -zvu 192.0.2.10 123'),
  page('nc -zv -p <port> <address> <port>', 'The same, sent from a port that you choose.', 'nc -zv -p 443 192.0.2.10 22'),
  page('ssh <address>', 'Tries whether one may sign in there.'), page('dig <name>', 'Asks the name server for the address behind a name.'),
  page('ip address', 'Shows this computer’s address.'), page('ip route', 'Shows where this computer sends its packets.'), page('hostname', 'Says which computer this is.'),
]
const inEveryMode: Command[] = [page('exit', 'Goes back one level.'), page('end', 'Leaves configuration.'), page('do <command>', 'Runs a show command, or another from the first level, while you configure.'), page('no <command>', 'Takes a setting back.')]
export const manualFor = (s: Session): Command[] => {
  if (kind(s) === 'host') return onPc
  if (kind(s) === 'switch') return [...switchManual(switchMode(s)), ...(switchMode(s).at === 'exec' ? [] : inEveryMode)]
  const mode = modeOf(s)
  return [...manual(router(s.world, s.at), mode), ...(mode.at === 'exec' ? [] : inEveryMode)]
}
