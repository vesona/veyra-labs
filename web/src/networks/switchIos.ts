/**
 * The switch's command line: the part of Cisco's IOS that VLANs, access ports and trunks need. It reads lines with the
 * router's grammar (grammar.ts). The show commands and the configuration as text are in switchShow.ts.
 */
import { joinNumber, piped, split, unread } from './cli'
import { ask, endings, ifaceName, read, type Form } from './grammar'
import { switchAt, type Switch, type SwitchConfig, type SwitchPort, type World } from './model'
import * as show from './switchShow'

export type SwitchMode = { at: 'exec' | 'config' } | { at: 'if'; ports: string[] } | { at: 'vlan'; ids: number[] }
const PROMPT: Record<SwitchMode['at'], string> = { exec: '', config: '(config)', if: '(config-if)', vlan: '(config-vlan)' }
export const switchPrompt = (s: Switch, mode: SwitchMode) => `${s.running.hostname}${mode.at === 'if' && mode.ports.length > 1 ? '(config-if-range)' : PROMPT[mode.at]}#`

type C = { w: World; id: string; s: Switch; c: SwitchConfig; mode: SwitchMode }
type F = Form<C>
const cmd = (form: string, help: string, does: F['does'], undo?: F['undo']): F => ({ form, help, does, undo })
const WRONG_LIST = '% A list of VLANs looks like 10,20 or 30-35.'

/** "10,20,30-32" as numbers, or nothing when it is not such a list. */
export function vlanList(text: string): number[] | undefined {
  const found = new Set<number>()
  for (const piece of text.replaceAll(' ', '').split(',')) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(piece), from = Number(m?.[1]), to = Number(m?.[2] ?? m?.[1])
    if (!m || from < 1 || to > 4094 || to < from) return
    for (let n = from; n <= to; n++) found.add(n)
  }
  return [...found].sort((a, b) => a - b)
}
const defaultName = (id: number) => `VLAN${String(id).padStart(4, '0')}`
const addVlan = (c: SwitchConfig, id: number) => { c.vlans[id] ??= defaultName(id) }

/** "gi0/2", "gi0/2 - 4" and "gi0/1, gi0/3" as the ports they name. */
function portsIn(c: SwitchConfig, text: string): string[] | undefined {
  const all: string[] = []
  for (const piece of text.replaceAll(' ', '').split(',')) {
    const [first, last] = piece.split('-'), name = ifaceName(first)
    if (!name || !(name in c.ports)) return
    const [stem, from] = name.split('/'), to = last === undefined ? Number(from) : Number(last.split('/').at(-1))
    if (!(to >= Number(from))) return
    for (let n = Number(from); n <= to; n++) { if (!(`${stem}/${n}` in c.ports)) return; all.push(`${stem}/${n}`) }
  }
  return all
}
const NO_PORT = (c: SwitchConfig) => [`% No such interface. The ports are ${Object.keys(c.ports)[0]} to ${Object.keys(c.ports).at(-1)}.`]

const looks: F[] = [
  cmd('show vlan brief', 'Each VLAN with its name and access ports', (s) => show.vlanBrief(s.w, s.id)),
  cmd('show vlan', '', (s) => show.vlanBrief(s.w, s.id)),
  cmd('show interfaces status', 'Each port: link, VLAN or trunk', (s) => show.status(s.w, s.id)),
  cmd('show interfaces trunk', 'The trunks, their native VLAN and what they carry', (s) => show.trunks(s.w, s.id)),
  cmd('show interfaces IFACE switchport', 'The VLAN settings of one port', (s, [i]) => (s.c.ports[ifaceName(i)!] ? show.switchport(s.w, s.id, ifaceName(i)!) : NO_PORT(s.c))),
  cmd('show mac address-table', 'Which hardware address was seen on which port', (s) => show.macTable(s.w, s.id)),
  cmd('show running-config', 'The configuration in use now', (s) => show.configText(s.c)),
  cmd('show running-config interface IFACE', 'One port of it', (s, [i]) => (s.c.ports[ifaceName(i)!] ? ['Building configuration...', '', ...show.portText(ifaceName(i)!, s.c.ports[ifaceName(i)!]), 'end'] : NO_PORT(s.c))),
  cmd('show startup-config', 'The configuration a restart would load', (s) => show.configText(s.s.startup).slice(1)),
]
function save(s: C) { s.s.startup = structuredClone(s.c); return ['Building configuration...', '[OK]'] }
const exec: F[] = [
  ...looks,
  cmd('enable', '', () => []), cmd('terminal length <0-512>', '', () => []),
  cmd('configure terminal', 'Changes the configuration', (s) => { s.mode = { at: 'config' }; return ['Enter configuration commands, one per line.  End with CNTL/Z.'] }),
  cmd('write memory', 'Saves the running configuration', save), cmd('write', '', save), cmd('copy running-config startup-config', 'Saves the running configuration', save),
  cmd('reload', 'Restarts the switch with what was saved', (s) => {
    const lost = JSON.stringify(s.c) !== JSON.stringify(s.s.startup)
    s.s.running = structuredClone(s.s.startup)
    return [...(lost ? ['The configuration had changes that were not saved. They are gone.'] : []), 'The switch has restarted.']
  }),
]

const chooses = (s: C, text: string) => { const ports = portsIn(s.c, text); if (!ports) return NO_PORT(s.c); s.mode = { at: 'if', ports } }
const config: F[] = [
  cmd('interface IFACE', 'Chooses a port to configure', (s, [n]) => chooses(s, n)),
  cmd('interface range LINE', 'Chooses several ports, such as gi0/2 - 4', (s, [t]) => chooses(s, t)),
  cmd('vlan LINE', 'Creates a VLAN, or opens it to name it', (s, [t]) => {
    const ids = vlanList(t)
    if (!ids) return [WRONG_LIST]
    for (const id of ids) addVlan(s.c, id)
    s.mode = { at: 'vlan', ids }
  }, (s, [t]) => {
    const ids = vlanList(t ?? '')
    if (!ids) return [WRONG_LIST]
    if (ids.includes(1)) return ['%Default VLAN 1 may not be deleted.']
    for (const id of ids) delete s.c.vlans[id]
  }),
  cmd('hostname WORD', 'Names the switch', (s, [n]) => { s.c.hostname = n.slice(0, 20) }),
]
const vlanForms: F[] = [
  cmd('name WORD', 'Says what the VLAN is for', (s, [n]) => {
    const { ids } = s.mode as { ids: number[] }
    if (ids.length > 1 || ids[0] === 1) return ['% A name can be given to one VLAN, other than VLAN 1.']
    s.c.vlans[ids[0]] = n.slice(0, 32)
  }, (s) => { for (const id of (s.mode as { ids: number[] }).ids) if (id !== 1) s.c.vlans[id] = defaultName(id) }),
]

const chosen = (s: C) => (s.mode as { ports: string[] }).ports
const each = (form: string, help: string, does: (p: SwitchPort, given: string[], s: C) => void, undo?: (p: SwitchPort, given: string[]) => void): F =>
  cmd(form, help, (s, g) => { for (const name of chosen(s)) does(s.c.ports[name], g, s) }, undo && ((s, g) => { for (const name of chosen(s)) undo(s.c.ports[name], g) }))
/** "10,20", "add 30", "remove 20", "all" or "none". */
function allow(s: C, [text]: string[]) {
  const [word, ...rest] = text.trim().split(/\s+/), how = ['add', 'remove', 'all', 'none'].find((k) => k.startsWith(word.toLowerCase()))
  const list = how === 'all' || how === 'none' ? [] : vlanList((how ? rest : [word, ...rest]).join(''))
  if (!list || ((how === 'all' || how === 'none') && rest.length)) return [WRONG_LIST]
  for (const name of chosen(s)) {
    const p = s.c.ports[name], had = p.allowed ?? Array.from({ length: 4094 }, (_, i) => i + 1)
    const next = how === 'add' ? [...new Set([...had, ...list])].sort((a, b) => a - b) : how === 'remove' ? had.filter((v) => !list.includes(v)) : list
    if (how === 'all' || next.length === 4094) delete p.allowed
    else p.allowed = next
  }
}
const ifForms: F[] = [
  each('switchport mode access|trunk', 'Access: one VLAN, for a device. Trunk: many VLANs, tagged', (p, [m]) => { p.mode = m as 'trunk' }, (p) => { delete p.mode }),
  each('switchport access vlan <1-4094>', 'The VLAN of an access port', (p, [n]) => { p.vlan = Number(n) }, (p) => { p.vlan = 1 }),
  cmd('switchport trunk allowed vlan LINE', 'What a trunk carries: a list, or add, remove, all, none', allow, (s) => { for (const name of chosen(s)) delete s.c.ports[name].allowed }),
  each('switchport trunk native vlan <1-4094>', 'The VLAN that crosses a trunk without a tag', (p, [n]) => { p.native = Number(n) }, (p) => { p.native = 1 }),
  each('switchport trunk encapsulation dot1q', '', () => {}),
  each('description LINE', 'Says what the port is for', (p, [t]) => { p.name = t }, (p) => { delete p.name }),
  each('shutdown', 'Switches the port off', (p) => { p.up = false }, (p) => { p.up = true }),
]
/** As on the real switch, naming a VLAN for a port creates it when it is missing. */
const made = (s: C, given: string[]) => {
  const id = Number(given[0])
  if (id in s.c.vlans) return
  addVlan(s.c, id)
  return [`% Access VLAN does not exist. Creating vlan ${id}`]
}
const access = ifForms[1], setAccess = access.does
access.does = (s, g) => { const said = made(s, g); setAccess(s, g); return said }

const forms: Record<SwitchMode['at'], F[]> = { exec, config, if: ifForms, vlan: vlanForms }
const outerOf = (mode: SwitchMode) => (mode.at === 'if' || mode.at === 'vlan' ? config : [])
export function switchCompletions(mode: SwitchMode, line: string): string[] {
  const inside = mode.at === 'exec' ? null : /^\s*do\s+(.*)$/i.exec(line)
  return inside ? endings(exec, inside[1]) : endings([...forms[mode.at], ...outerOf(mode)], line)
}
const PLAIN: Record<string, string> = { IFACE: '<interface>', WORD: '<name>', LINE: '<list>' }
export const switchManual = (mode: SwitchMode) => [...forms[mode.at], ...outerOf(mode)].filter((f) => f.help).map((f) => ({ use: f.form.replace(/IFACE|WORD|LINE/g, (t) => (f.form.startsWith('description') ? '<text>' : PLAIN[t])), does: `${f.help}.` }))

/** One line typed at a switch. The world given is left as it was. */
export function typeAtSwitch(before: World, id: string, mode: SwitchMode, asTyped: string): { w: World; mode: SwitchMode; out: string[] } {
  const line = joinNumber(asTyped), prompt = switchPrompt(switchAt(before, id), mode)
  const { first, said, pipes } = split(line)
  const same = (out: string[] = [], next: SwitchMode = mode) => ({ w: before, mode: next, out })
  if (!said.length || said[0].startsWith('!')) return same()
  const table = forms[mode.at], outer = outerOf(mode)
  if (/\?$/.test(line)) {
    const text = line.trimStart().slice(0, -1), mine = ask(table, text)
    return same(mine[0]?.startsWith('% Unr') && outer.length ? ask(outer, text) : mine)
  }
  if (mode.at !== 'exec') {
    if (first === 'end') return same([], { at: 'exec' })
    if (first === 'exit') return same([], mode.at === 'config' ? { at: 'exec' } : { at: 'config' })
    if (first === 'do') return { ...typeAtSwitch(before, id, { at: 'exec' }, line.trim().slice(2)), mode }
  } else if (first === 'exit' || first === 'end') return same()

  const w = structuredClone(before), s = switchAt(w, id), c: C = { w, id, s, c: s.running, mode }
  let found = read(table, said)
  // From inside a port or a VLAN, another one can be opened straight away.
  if (!found.ok && found.wrong === 'invalid' && outer.length) { const wider = read(outer, said); if (wider.ok || wider.wrong !== 'invalid' || wider.at > found.at) found = wider }
  if (!found.ok) return same(unread(found, line, said, prompt))
  const out = (found.no ? found.form.undo! : found.form.does)(c, found.given) ?? []
  const shown = piped(out, pipes)
  if ('wrong' in shown) return same([shown.wrong])
  return { w, mode: c.mode, out: shown.out }
}
