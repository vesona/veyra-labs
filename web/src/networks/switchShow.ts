/** What a switch's show commands print, and its configuration as text. Column widths follow Cisco's own output. */
import { switchAt, type Security, type SwitchConfig, type SwitchPort, type World } from './model'
import { shortName } from './iosText'
import { bundles, priorityOf, runsTree, tree, type Member } from './layer2'
import { heardAt } from './security'
import { carries, linked, macOf, modeOf, wireAt } from './vlans'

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
const member = (all: Map<string, Member>, id: string, port: string) => all.get(`${id}/${port}`)
/** The ports as the switch talks about them: a working bundle is one line, Po1, in place of its ports. */
function logical(w: World, id: string): { name: string; short: string; p: SwitchPort; members: string[] }[] {
  const all = bundles(w), out: ReturnType<typeof logical> = [], po: ReturnType<typeof logical> = []
  for (const [name, p] of ports(w, id)) {
    const b = member(all, id, name)
    if (!b || b.suspended || !up(w, id, name)) { out.push({ name, short: shortName(name), p, members: [name] }); continue }
    const known = po.find((x) => x.short === `Po${b.n}`)
    if (known) known.members.push(name)
    else po.push({ name, short: `Po${b.n}`, p, members: [name] })
  }
  return [...out, ...po]
}
const suspended = (w: World, id: string, port: string) => !!member(bundles(w), id, port)?.suspended
const trunking = (w: World, id: string) => logical(w, id).filter(({ name }) => up(w, id, name) && !suspended(w, id, name) && modeOf(w, id, name) === 'trunk')

export function vlanBrief(w: World, id: string) {
  const c = switchAt(w, id).running
  const row = (vlan: number | string, name: string, state: string, on: string[]) => {
    const lines: string[] = []
    for (let i = 0; i < Math.max(1, on.length); i += 4) lines.push(`${i ? ' '.repeat(48) : `${String(vlan).padEnd(5)}${name.slice(0, 32).padEnd(33)}${state.padEnd(10)}`}${on.slice(i, i + 4).join(', ')}`.trimEnd())
    return lines
  }
  return ['', 'VLAN Name                             Status    Ports', '---- -------------------------------- --------- -------------------------------',
    ...known(c).flatMap((vlan) => row(vlan, c.vlans[vlan], 'active', logical(w, id).filter(({ name, p }) => p.vlan === vlan && modeOf(w, id, name) === 'access').map((x) => x.short))),
    ...['fddi-default', 'token-ring-default', 'fddinet-default', 'trnet-default'].flatMap((name, i) => row(1002 + i, name, 'act/unsup', []))]
}

export function status(w: World, id: string) {
  const s = switchAt(w, id), c = s.running
  const line = (short: string, name: string, p: SwitchPort) => {
    const link = up(w, id, name), trunk = modeOf(w, id, name) === 'trunk', single = !short.startsWith('Po')
    const state = !p.up ? 'disabled' : s.errored?.[name] ? 'err-disabled' : !link ? 'notconnect' : single && suspended(w, id, name) ? 'suspended' : !trunk && !(p.vlan in c.vlans) ? 'inactive' : 'connected'
    return `${short.padEnd(10)}${(p.name ?? '').slice(0, 18).padEnd(19)}${state.padEnd(13)}${(trunk ? 'trunk' : String(p.vlan)).padEnd(11)}${(link ? 'a-full' : 'auto').padStart(6)} ${(link ? 'a-1000' : 'auto').padStart(6)} 10/100/1000BaseTX`
  }
  return ['', 'Port      Name               Status       Vlan       Duplex  Speed Type', ...ports(w, id).map(([name, p]) => line(shortName(name), name, p)),
    ...logical(w, id).filter((x) => x.short.startsWith('Po')).map((x) => line(x.short, x.name, x.p))]
}

export function trunks(w: World, id: string) {
  const all = trunking(w, id), c = switchAt(w, id).running
  if (!all.length) return []
  const active = (p: SwitchPort) => known(c).filter((v) => carries(p, v))
  const table = (title: string, of: (p: SwitchPort, name: string) => string) => ['', `${'Port'.padEnd(12)}${title}`, ...all.map((x) => `${x.short.padEnd(12)}${of(x.p, x.name)}`)]
  const forwarding = (p: SwitchPort, name: string) => rangeText(active(p).filter((v) => { const t = tree(w, v); return !t.storm && !t.blocked.has(`${id}/${name}`) }))
  return ['', 'Port        Mode             Encapsulation  Status        Native vlan',
    ...all.map((x) => `${x.short.padEnd(12)}${(x.p.mode ? 'on' : 'auto').padEnd(17)}${'802.1q'.padEnd(15)}${'trunking'.padEnd(14)}${x.p.native}`),
    ...table('Vlans allowed on trunk', (p) => (p.allowed ? rangeText(p.allowed) : '1-4094')),
    ...table('Vlans allowed and active in management domain', (p) => rangeText(active(p))),
    ...table('Vlans in spanning tree forwarding state and not pruned', forwarding)]
}

export function etherchannel(w: World, id: string) {
  const all = bundles(w), groups = new Map<number, [string, SwitchPort][]>()
  for (const [name, p] of ports(w, id)) if (p.group) groups.set(p.group.n, [...(groups.get(p.group.n) ?? []), [name, p]])
  const flag = (name: string) => (!up(w, id, name) ? 'D' : member(all, id, name)!.suspended ? 's' : 'P')
  return ['Flags:  D - down        P - bundled in port-channel', '        s - suspended', '        S - Layer2      U - in use', '', `Number of channel-groups in use: ${groups.size}`, '',
    'Group  Port-channel  Protocol    Ports', '------+-------------+-----------+-----------------------------------------------',
    ...[...groups].sort(([a], [b]) => a - b).map(([n, members]) => `${String(n).padEnd(7)}${`Po${n}(S${members.some(([name]) => flag(name) === 'P') ? 'U' : 'D'})`.padEnd(16)}${(members[0][1].group!.mode === 'on' ? '-' : 'LACP').padEnd(10)}${members.map(([name]) => `${shortName(name)}(${flag(name)})`).join('    ')}`)]
}

export function spanning(w: World, id: string, only?: number): string[] {
  const s = switchAt(w, id), c = s.running, groups = bundles(w)
  const one = (vlan: number): string[] | undefined => {
    const t = tree(w, vlan, groups)
    const rows = logical(w, id).filter(({ name, p }) => up(w, id, name) && !suspended(w, id, name) && (modeOf(w, id, name) === 'access' ? p.vlan === vlan : carries(p, vlan)))
    if (!(vlan in c.vlans) || !runsTree(s, vlan) || !rows.length || !t.root) return
    const root = switchAt(w, t.root), mine = t.sides.filter((x) => x.node === id)
    const side = (name: string) => mine.find((x) => x.ports.includes(name))
    const rootAt = rows.find(({ name }) => side(name)?.role === 'root')
    const number = (x: (typeof rows)[number]) => side(x.name)?.number ?? Object.keys(c.ports).indexOf(x.name) + 1
    const timers = '             Hello Time   2 sec  Max Age 20 sec  Forward Delay 15 sec'
    return [`VLAN${String(vlan).padStart(4, '0')}`, '  Spanning tree enabled protocol rstp',
      `  Root ID    Priority    ${priorityOf(root, vlan) + vlan}`, `             Address     ${macOf(w, t.root)}`,
      ...(t.root === id ? ['             This bridge is the root'] : [`             Cost        ${t.cost[id]}`, ...(rootAt ? [`             Port        ${number(rootAt)} (${rootAt.short.startsWith('Po') ? `Port-channel${rootAt.short.slice(2)}` : rootAt.name})`] : [])]),
      timers, '', `  Bridge ID  Priority    ${priorityOf(s, vlan) + vlan}  (priority ${priorityOf(s, vlan)} sys-id-ext ${vlan})`, `             Address     ${macOf(w, id)}`, timers, '             Aging Time  300 sec', '',
      'Interface           Role Sts Cost      Prio.Nbr Type', '------------------- ---- --- --------- -------- --------------------------------',
      ...rows.map((x) => {
        const at = side(x.name), held = at?.role === 'alternate'
        return `${x.short.padEnd(20)}${(held ? 'Altn' : at?.role === 'root' ? 'Root' : 'Desg').padEnd(5)}${(held ? 'BLK' : 'FWD').padEnd(4)}${String(at?.cost ?? 4).padEnd(10)}${`128.${number(x)}`.padEnd(9)}P2p${x.p.portfast ? ' Edge' : ''}`
      }), '']
  }
  if (only) return one(only) ?? [`Spanning tree instance(s) for vlan ${only} does not exist.`]
  const all = known(c).flatMap((v) => one(v) ?? [])
  return all.length ? all : ['No spanning tree instance exists.']
}

const ACTION: Record<Security['violation'], string> = { shutdown: 'Shutdown', restrict: 'Restrict', protect: 'Protect' }
const secure = (w: World, id: string) => ports(w, id).filter(([, p]) => p.security?.on)
const count = (w: World, id: string, port: string) => switchAt(w, id).running.ports[port].security!.macs.length + (switchAt(w, id).learned?.[port]?.length ?? 0)

export function securePorts(w: World, id: string) {
  const s = switchAt(w, id)
  return ['Secure Port  MaxSecureAddr  CurrentAddr  SecurityViolation  Security Action', '                (Count)       (Count)          (Count)',
    '---------------------------------------------------------------------------',
    ...secure(w, id).map(([name, p]) => `${shortName(name).padStart(11)}${String(p.security!.max).padStart(15)}${String(count(w, id, name)).padStart(13)}${String(s.violations?.[name] ?? 0).padStart(19)}${ACTION[p.security!.violation].padStart(17)}`),
    '---------------------------------------------------------------------------']
}

export function secureAddresses(w: World, id: string) {
  const s = switchAt(w, id)
  const rows = secure(w, id).flatMap(([name, p]) => [
    ...p.security!.macs.map((m) => [m.mac, m.sticky ? 'SecureSticky' : 'SecureConfigured']),
    ...(s.learned?.[name] ?? []).map((mac) => [mac, 'SecureDynamic']),
  ].map(([mac, type]) => `${String(p.vlan).padStart(4)}    ${mac}    ${type.padEnd(30)}${shortName(name)}`))
  return ['               Secure Mac Address Table', '-----------------------------------------------------------------------------',
    'Vlan    Mac Address       Type                          Ports', '----    -----------       ----                          -----', ...rows,
    '-----------------------------------------------------------------------------']
}

export function securePort(w: World, id: string, name: string) {
  const s = switchAt(w, id), x = s.running.ports[name].security, heard = heardAt(w, id)[name]?.at(-1)
  const row = (label: string, value: string | number) => `${label.padEnd(27)}: ${value}`
  return [row('Port Security', x?.on ? 'Enabled' : 'Disabled'),
    row('Port Status', !x?.on ? 'Secure-down' : s.errored?.[name] ? 'Secure-shutdown' : up(w, id, name) ? 'Secure-up' : 'Secure-down'),
    row('Violation Mode', ACTION[x?.violation ?? 'shutdown']), row('Maximum MAC Addresses', x?.max ?? 1),
    row('Total MAC Addresses', x?.on ? count(w, id, name) : 0), row('Configured MAC Addresses', x?.macs.filter((m) => !m.sticky).length ?? 0),
    row('Sticky MAC Addresses', x?.macs.filter((m) => m.sticky).length ?? 0),
    row('Last Source Address:Vlan', heard ? `${heard.mac}:${heard.vlan}` : '0000.0000.0000:0'), row('Security Violation Count', s.violations?.[name] ?? 0)]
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

/** As if every computer and router had just said something. */
export function macTable(w: World, id: string) {
  const short = new Map(logical(w, id).flatMap((x) => x.members.map((m) => [m, x.short] as const)))
  const all = Object.entries(heardAt(w, id, false)).flatMap(([port, heard]) => heard.map((e) => ({ ...e, port, secure: !!switchAt(w, id).running.ports[port].security?.on })))
    .sort((a, b) => a.vlan - b.vlan || a.mac.localeCompare(b.mac))
  return ['          Mac Address Table', '-------------------------------------------', '', 'Vlan    Mac Address       Type        Ports', '----    -----------       --------    -----',
    ...all.map((e) => `${String(e.vlan).padStart(4)}    ${e.mac}    ${(e.secure ? 'STATIC' : 'DYNAMIC').padEnd(12)}${short.get(e.port)}`), `Total Mac Addresses for this criterion: ${all.length}`]
}

export function portText(name: string, p: SwitchPort): string[] {
  return [`interface ${name}`,
    ...(p.name ? [` description ${p.name}`] : []),
    ...(p.vlan !== 1 ? [` switchport access vlan ${p.vlan}`] : []),
    ...(p.allowed ? [` switchport trunk allowed vlan ${rangeText(p.allowed)}`] : []),
    ...(p.native !== 1 ? [` switchport trunk native vlan ${p.native}`] : []),
    ...(p.mode ? [` switchport mode ${p.mode}`] : []),
    ...securityText(p.security),
    ...(p.up ? [] : [' shutdown']),
    ...(p.group ? [` channel-group ${p.group.n} mode ${p.group.mode}`] : []),
    ...(p.portfast ? [' spanning-tree portfast'] : []),
  ]
}
function securityText(x: Security | undefined): string[] {
  if (!x) return []
  return [...(x.max !== 1 ? [` switchport port-security maximum ${x.max}`] : []), ...(x.violation !== 'shutdown' ? [` switchport port-security violation ${x.violation}`] : []),
    ...(x.sticky ? [' switchport port-security mac-address sticky'] : []),
    ...x.macs.map((m) => ` switchport port-security mac-address ${m.sticky ? 'sticky ' : ''}${m.mac}`),
    ...(x.on ? [' switchport port-security'] : [])]
}
/** What a bundle's own block says: the settings of its first port. */
function bundleText(c: SwitchConfig): string[][] {
  const first = new Map<number, SwitchPort>()
  for (const p of Object.values(c.ports)) if (p.group && !first.has(p.group.n)) first.set(p.group.n, p)
  return [...first].sort(([a], [b]) => a - b).map(([n, p]) => portText(`Port-channel${n}`, { ...p, name: undefined, up: true, group: undefined, portfast: undefined, security: undefined }))
}
export function configText(c: SwitchConfig): string[] {
  const blocks = [
    [`hostname ${c.hostname}`],
    [...(c.noTree ?? []).map((v) => `no spanning-tree vlan ${v}`), ...Object.entries(c.priority ?? {}).map(([v, p]) => `spanning-tree vlan ${v} priority ${p}`)],
    ...known(c).filter((v) => v !== 1).map((v) => [`vlan ${v}`, ` name ${c.vlans[v]}`]),
    ...bundleText(c),
    ...Object.entries(c.ports).map(([name, p]) => portText(name, p)),
  ]
  return ['Building configuration...', '', ...blocks.filter((b) => b.length).flatMap((b) => ['!', ...b]), '!', 'end']
}
