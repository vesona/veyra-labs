/** What a switch's show commands print, and its configuration as text. Column widths follow Cisco's own output. */
import { switchAt, type SwitchConfig, type SwitchPort, type World } from './model'
import { shortName } from './iosText'
import { carries, flood, linked, modeOf, wireAt } from './vlans'

/** 10,20,30-35, as a switch writes a list of VLANs. */
export function rangeText(all: number[]) {
  const parts: string[] = []
  for (let i = 0, from = 0; i < all.length; i++) {
    if (all[i + 1] === all[i] + 1) continue
    parts.push(i > from ? `${all[from]}-${all[i]}` : `${all[i]}`)
    from = i + 1
  }
  return parts.join(',') || 'none'
}
const known = (c: SwitchConfig) => Object.keys(c.vlans).map(Number).sort((a, b) => a - b)
const up = (w: World, id: string, port: string) => { const wire = wireAt(w, id, port); return !!wire && linked(w, wire) }
const ports = (w: World, id: string) => Object.entries(switchAt(w, id).running.ports)
const trunking = (w: World, id: string) => ports(w, id).filter(([name]) => up(w, id, name) && modeOf(w, id, name) === 'trunk')

export function vlanBrief(w: World, id: string) {
  const c = switchAt(w, id).running
  const row = (vlan: number | string, name: string, state: string, on: string[]) => {
    const lines: string[] = []
    for (let i = 0; i < Math.max(1, on.length); i += 4) lines.push(`${i ? ' '.repeat(48) : `${String(vlan).padEnd(5)}${name.slice(0, 32).padEnd(33)}${state.padEnd(10)}`}${on.slice(i, i + 4).join(', ')}`.trimEnd())
    return lines
  }
  return ['', 'VLAN Name                             Status    Ports', '---- -------------------------------- --------- -------------------------------',
    ...known(c).flatMap((vlan) => row(vlan, c.vlans[vlan], 'active', ports(w, id).filter(([name, p]) => p.vlan === vlan && modeOf(w, id, name) === 'access').map(([name]) => shortName(name)))),
    ...['fddi-default', 'token-ring-default', 'fddinet-default', 'trnet-default'].flatMap((name, i) => row(1002 + i, name, 'act/unsup', []))]
}

export function status(w: World, id: string) {
  const c = switchAt(w, id).running
  return ['', 'Port      Name               Status       Vlan       Duplex  Speed Type', ...ports(w, id).map(([name, p]) => {
    const link = up(w, id, name), trunk = modeOf(w, id, name) === 'trunk'
    const state = !p.up ? 'disabled' : !link ? 'notconnect' : !trunk && !(p.vlan in c.vlans) ? 'inactive' : 'connected'
    return `${shortName(name).padEnd(10)}${(p.name ?? '').slice(0, 18).padEnd(19)}${state.padEnd(13)}${(trunk ? 'trunk' : String(p.vlan)).padEnd(11)}${(link ? 'a-full' : 'auto').padStart(6)} ${(link ? 'a-1000' : 'auto').padStart(6)} 10/100/1000BaseTX`
  })]
}

export function trunks(w: World, id: string) {
  const all = trunking(w, id), c = switchAt(w, id).running
  if (!all.length) return []
  const active = (p: SwitchPort) => known(c).filter((v) => carries(p, v))
  const table = (title: string, of: (p: SwitchPort) => string) => ['', `${'Port'.padEnd(12)}${title}`, ...all.map(([name, p]) => `${shortName(name).padEnd(12)}${of(p)}`)]
  return ['', 'Port        Mode             Encapsulation  Status        Native vlan',
    ...all.map(([name, p]) => `${shortName(name).padEnd(12)}${(p.mode ? 'on' : 'auto').padEnd(17)}${'802.1q'.padEnd(15)}${'trunking'.padEnd(14)}${p.native}`),
    ...table('Vlans allowed on trunk', (p) => (p.allowed ? rangeText(p.allowed) : '1-4094')),
    ...table('Vlans allowed and active in management domain', (p) => rangeText(active(p))),
    ...table('Vlans in spanning tree forwarding state and not pruned', (p) => rangeText(active(p)))]
}

export function switchport(w: World, id: string, name: string) {
  const c = switchAt(w, id).running, p = c.ports[name], mode = modeOf(w, id, name)
  const vlan = (n: number) => `${n} (${c.vlans[n] ?? 'Inactive'})`
  return [`Name: ${shortName(name)}`, 'Switchport: Enabled',
    `Administrative Mode: ${p.mode === 'access' ? 'static access' : p.mode ?? 'dynamic auto'}`,
    `Operational Mode: ${!up(w, id, name) ? 'down' : mode === 'access' ? 'static access' : 'trunk'}`,
    'Administrative Trunking Encapsulation: dot1q',
    `Access Mode VLAN: ${vlan(p.vlan)}`, `Trunking Native Mode VLAN: ${vlan(p.native)}`,
    `Trunking VLANs Enabled: ${p.allowed ? rangeText(p.allowed) : 'ALL'}`]
}

/** The hardware address of a computer or router, made from its place in the network. */
export const macOf = (w: World, node: string) => `0200.4c00.${String(Object.keys(w.nodes).indexOf(node) + 1).padStart(4, '0')}`

/** As if every computer and router had just said something. */
export function macTable(w: World, id: string) {
  const found = new Map<string, { vlan: number; mac: string; port: string }>()
  for (const [node, n] of Object.entries(w.nodes)) {
    const speakers = n.kind === 'host' ? [undefined] : n.kind === 'router' ? Object.entries(n.running.ifaces).filter(([, i]) => i.up && i.ip !== undefined).map(([name]) => name) : []
    for (const iface of speakers) {
      for (const l of flood(w, { node, iface }).learnt) if (l.node === id) found.set(`${l.vlan} ${node}`, { vlan: l.vlan, mac: macOf(w, node), port: shortName(l.port) })
    }
  }
  const all = [...found.values()].sort((a, b) => a.vlan - b.vlan || a.mac.localeCompare(b.mac))
  return ['          Mac Address Table', '-------------------------------------------', '', 'Vlan    Mac Address       Type        Ports', '----    -----------       --------    -----',
    ...all.map((e) => `${String(e.vlan).padStart(4)}    ${e.mac}    DYNAMIC     ${e.port}`), `Total Mac Addresses for this criterion: ${all.length}`]
}

export function portText(name: string, p: SwitchPort): string[] {
  return [`interface ${name}`,
    ...(p.name ? [` description ${p.name}`] : []),
    ...(p.vlan !== 1 ? [` switchport access vlan ${p.vlan}`] : []),
    ...(p.allowed ? [` switchport trunk allowed vlan ${rangeText(p.allowed)}`] : []),
    ...(p.native !== 1 ? [` switchport trunk native vlan ${p.native}`] : []),
    ...(p.mode ? [` switchport mode ${p.mode}`] : []),
    ...(p.up ? [] : [' shutdown']),
  ]
}
export function configText(c: SwitchConfig): string[] {
  const blocks = [
    [`hostname ${c.hostname}`],
    ...known(c).filter((v) => v !== 1).map((v) => [`vlan ${v}`, ` name ${c.vlans[v]}`]),
    ...Object.entries(c.ports).map(([name, p]) => portText(name, p)),
  ]
  return ['Building configuration...', '', ...blocks.flatMap((b) => ['!', ...b]), '!', 'end']
}
