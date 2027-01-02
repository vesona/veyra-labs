/**
 * The switch's command line: the part of Cisco's IOS that VLANs, access ports and trunks need. It reads lines with the
 * router's grammar (grammar.ts). The show commands and the configuration as text are in switchShow.ts.
 */
import { joinNumber, piped, split, unread } from './cli'
import { ask, endings, ifaceName, read, type Form } from './grammar'
import { switchAt, type Security, type Switch, type SwitchConfig, type SwitchPort, type World } from './model'
import { priorityOf } from './layer2'
import { forget, settle } from './security'
import * as show from './switchShow'

export type SwitchMode = { at: 'exec' | 'config' } | { at: 'if'; ports: string[]; /** Chosen as the bundle rather than port by port. */ bundle?: number } | { at: 'vlan'; ids: number[] }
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
  cmd('show etherchannel summary', 'The bundles and what each port in one is doing', (s) => show.etherchannel(s.w, s.id)),
  cmd('show spanning-tree', 'Which switch is the root, and which ports forward', (s) => show.spanning(s.w, s.id)),
  cmd('show spanning-tree vlan <1-4094>', 'The same for one VLAN', (s, [n]) => show.spanning(s.w, s.id, Number(n))),
  cmd('show port-security', 'The ports that only take known addresses', (s) => show.securePorts(s.w, s.id)),
  cmd('show port-security address', 'The addresses those ports know', (s) => show.secureAddresses(s.w, s.id)),
  cmd('show port-security interface IFACE', 'One of those ports in detail', (s, [i]) => (s.c.ports[ifaceName(i)!] ? show.securePort(s.w, s.id, ifaceName(i)!) : NO_PORT(s.c))),
]
/** Removes sticky and learned addresses, so that the port learns again. */
function clearSecure(s: C, what: string, port?: string) {
  for (const [name, p] of Object.entries(s.c.ports)) {
    if (!p.security || (port && name !== port)) continue
    if (what !== 'dynamic') p.security.macs = p.security.macs.filter((m) => !m.sticky)
    if (what !== 'sticky') delete s.s.learned?.[name]
  }
}
function save(s: C) { s.s.startup = structuredClone(s.c); return ['Building configuration...', '[OK]'] }
const exec: F[] = [
  ...looks,
  cmd('enable', '', () => []), cmd('terminal length <0-512>', '', () => []),
  cmd('configure terminal', 'Changes the configuration', (s) => { s.mode = { at: 'config' }; return ['Enter configuration commands, one per line.  End with CNTL/Z.'] }),
  cmd('write memory', 'Saves the running configuration', save), cmd('write', '', save), cmd('copy running-config startup-config', 'Saves the running configuration', save),
  cmd('reload', 'Restarts the switch with what was saved', (s) => {
    const lost = JSON.stringify(s.c) !== JSON.stringify(s.s.startup)
    s.s.running = structuredClone(s.s.startup)
    delete s.s.errored; delete s.s.violations; delete s.s.learned
    return [...(lost ? ['The configuration had changes that were not saved. They are gone.'] : []), 'The switch has restarted.']
  }),
  cmd('clear port-security all|sticky|dynamic', 'Makes secure ports forget addresses', (s, [what]) => clearSecure(s, what)),
  cmd('clear port-security all|sticky|dynamic interface IFACE', '', (s, [what, i]) => { const name = ifaceName(i)!; if (!s.c.ports[name]) return NO_PORT(s.c); clearSecure(s, what, name) }),
]

const chooses = (s: C, text: string) => { const ports = portsIn(s.c, text); if (!ports) return NO_PORT(s.c); s.mode = { at: 'if', ports } }
/** The trees of the VLANs a list names are changed one by one. */
function trees(text: string, does: (vlan: number) => void) {
  const ids = vlanList(text)
  if (!ids) return [WRONG_LIST]
  for (const id of ids) does(id)
}
const setPriority = (c: SwitchConfig, vlan: number, value: number) => {
  c.priority = { ...c.priority, [vlan]: value }
  if (value === 32768) delete c.priority[vlan]
  if (!Object.keys(c.priority).length) delete c.priority
}
/** What `root primary` chooses: 24576, or one step below whoever is lower already. */
function asRoot(s: C, vlan: number) {
  const lowest = Math.min(32768, ...Object.entries(s.w.nodes).filter(([id, n]) => id !== s.id && n.kind === 'switch').map(([id]) => priorityOf(switchAt(s.w, id), vlan)))
  return lowest > 24576 ? 24576 : Math.max(0, lowest - 4096)
}
const treeForms: F[] = [
  cmd('spanning-tree vlan WORD', 'Runs spanning tree for a VLAN again', (s, [t]) => trees(t, (v) => { s.c.noTree = s.c.noTree?.filter((x) => x !== v); if (!s.c.noTree?.length) delete s.c.noTree }),
    (s, [t]) => trees(t ?? '', (v) => { s.c.noTree = [...new Set([...(s.c.noTree ?? []), v])].sort((a, b) => a - b) })),
  cmd('spanning-tree vlan WORD priority <0-61440>', 'The lowest priority becomes the root. Steps of 4096', (s, [t, n]) => (Number(n) % 4096 ? ['% Bridge Priority must be in increments of 4096.'] : trees(t, (v) => setPriority(s.c, v, Number(n)))),
    (s, [t]) => trees(t, (v) => setPriority(s.c, v, 32768))),
  cmd('spanning-tree vlan WORD root primary|secondary', 'Sets a priority that makes this switch the root, or the next in line', (s, [t, which]) => trees(t, (v) => setPriority(s.c, v, which === 'primary' ? asRoot(s, v) : 28672)),
    (s, [t]) => trees(t, (v) => setPriority(s.c, v, 32768))),
  cmd('spanning-tree mode rapid-pvst', '', () => {}),
]
const chooseBundle = (s: C, n: string) => {
  const ports = Object.keys(s.c.ports).filter((p) => s.c.ports[p].group?.n === Number(n))
  if (!ports.length) return ['% No port is in that group. Put the ports in it first, with channel-group.']
  s.mode = { at: 'if', ports, bundle: Number(n) }
}
const config: F[] = [
  ...treeForms,
  cmd('interface port-channel <1-48>', 'Configures all ports of a bundle at once', (s, [n]) => chooseBundle(s, n)),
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
  cmd('shutdown', 'Switches the port off', (s) => { for (const name of chosen(s)) { s.c.ports[name].up = false; forget(s.s, name) } }, (s) => { for (const name of chosen(s)) s.c.ports[name].up = true }),
  cmd('channel-group <1-48> mode active|passive|on', 'Puts the port in a bundle. active and passive use LACP', (s, [n, how]) => {
    const fresh = !Object.values(s.c.ports).some((p) => p.group?.n === Number(n))
    for (const name of chosen(s)) s.c.ports[name].group = { n: Number(n), mode: how as 'on' }
    if (fresh) return [`Creating a port-channel interface Port-channel ${n}`]
  }),
  cmd('channel-group', '', () => ['% Incomplete command.'], (s) => { for (const name of chosen(s)) delete s.c.ports[name].group }),
  each('spanning-tree portfast', 'For a port with one computer: it forwards at once', (p) => { p.portfast = true }, (p) => { delete p.portfast }),
  cmd('switchport port-security', 'Lets only known addresses use the port', (s) => secured(s, (x) => { x.on = true }), (s) => { for (const name of chosen(s)) { const x = s.c.ports[name].security; if (x) delete x.on; forget(s.s, name) } }),
  each('switchport port-security maximum <1-128>', 'How many addresses the port takes', (p, [n]) => { security(p).max = Number(n) }, (p) => { security(p).max = 1 }),
  each('switchport port-security violation shutdown|restrict|protect', 'What happens to a stranger. shutdown switches the port off', (p, [v]) => { security(p).violation = v as 'restrict' }, (p) => { security(p).violation = 'shutdown' }),
  cmd('switchport port-security mac-address WORD', 'An address the port takes, set by hand', (s, [m]) => {
    if (!MAC.test(m.toLowerCase())) return ['% An address looks like 0011.2233.4455.']
    for (const name of chosen(s)) {
      const x = security(s.c.ports[name])
      if (x.macs.length >= x.max && !x.macs.some((k) => k.mac === m.toLowerCase())) return [`Total secure mac-addresses on interface ${name} has reached maximum limit.`]
      keep(x, m)
      // An address set by hand takes the place of one that was only learned.
      if (x.macs.length + (s.s.learned?.[name]?.length ?? 0) > x.max) delete s.s.learned?.[name]
    }
  }, (s, [m]) => { for (const name of chosen(s)) drop(security(s.c.ports[name]), m) }),
  cmd('switchport port-security mac-address sticky', 'Writes the addresses the port learns into the configuration', (s) => {
    for (const name of chosen(s)) {
      const x = security(s.c.ports[name])
      x.sticky = true
      for (const mac of s.s.learned?.[name] ?? []) x.macs.push({ mac, sticky: true })
      delete s.s.learned?.[name]
    }
  }, (s) => { for (const name of chosen(s)) { const x = security(s.c.ports[name]); delete x.sticky; x.macs = x.macs.filter((m) => !m.sticky) } }),
  each('switchport port-security mac-address sticky WORD', '', (p, [m]) => { keep(security(p), m, true) }, (p, [m]) => { drop(security(p), m) }),
]
const security = (p: SwitchPort): Security => (p.security ??= { max: 1, violation: 'shutdown', macs: [] })
const MAC = /^[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4}$/
function keep(x: Security, typed: string, sticky?: boolean) {
  const mac = typed.toLowerCase()
  if (!MAC.test(mac) || x.macs.some((m) => m.mac === mac)) return
  x.macs.push({ mac, ...(sticky ? { sticky } : {}) })
}
const drop = (x: Security, mac?: string) => { x.macs = x.macs.filter((m) => mac && m.mac !== mac.toLowerCase()) }
/** As on the real switch, a port has to be set to access or trunk before it can be secured. */
function secured(s: C, does: (x: Security) => void) {
  const open = chosen(s).find((name) => !s.c.ports[name].mode)
  if (open) return [`Command rejected: ${open} is a dynamic port.`]
  for (const name of chosen(s)) does(security(s.c.ports[name]))
}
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
const plain = (form: string, token: string) => (form.startsWith('description') ? '<text>' : form.includes('mac-address') ? '<address>' : form.includes('spanning-tree') ? '<vlans>' : PLAIN[token])
export const switchManual = (mode: SwitchMode) => [...forms[mode.at], ...outerOf(mode)].filter((f) => f.help).map((f) => ({ use: f.form.replace(/IFACE|WORD|LINE/g, (t) => plain(f.form, t)), does: `${f.help}.` }))

/** One line typed at a switch. The world given is left as it was. */
export function typeAtSwitch(before: World, id: string, mode: SwitchMode, asTyped: string): { w: World; mode: SwitchMode; out: string[] } {
  const line = joinNumber(asTyped).replace(/\b(po|port-channel)\s*(\d+)\b/i, 'port-channel $2'), prompt = switchPrompt(switchAt(before, id), mode)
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
  settle(w)
  return { w, mode: c.mode, out: shown.out }
}
