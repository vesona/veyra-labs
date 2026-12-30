/** What a router's show commands print. Column widths follow Cisco's own output. */
import { lineText } from './aces'
import { bgpId } from './bgp'
import { baseOf, prefixText, textOf } from './ip'
import { router, type Router, type World } from './model'
import { natText, prefixLineText, shortName } from './iosText'
import { areaOf, costOf, dead, hello, isPassive, neighboursOf } from './ospf'
import { hitKey } from './packets'
import { lookup, view, type Route } from './routes'
import { state, tunnelKey } from './wiring'

type At = { w: World; id: string }
const cfg = ({ w, id }: At) => router(w, id).running
const stateText = ({ w, id }: At, name: string) => { const s = state(w, view(w).tunnels, id, name); return [s.on ? 'up' : 'administratively down', s.line ? 'up' : 'down'] }
/** Nothing here runs by a clock, so every timer shows the same moment. */
const AGE = '00:04:12'

export function interfaceBrief(at: At) {
  return [`${'Interface'.padEnd(23)}${'IP-Address'.padEnd(16)}OK? Method ${'Status'.padEnd(22)}Protocol`,
    ...Object.entries(cfg(at).ifaces).map(([name, i]) => { const [on, line] = stateText(at, name); return `${name.padEnd(23)}${(i.ip === undefined ? 'unassigned' : textOf(i.ip)).padEnd(16)}YES ${i.ip === undefined ? 'unset ' : 'manual'} ${on.padEnd(22)}${line}` })]
}

export function interfaceIp(at: At, only?: string) {
  return Object.entries(cfg(at).ifaces).filter(([name]) => !only || name === only).flatMap(([name, i]) => {
    const [on, line] = stateText(at, name)
    return [`${name} is ${on}, line protocol is ${line}`, ...(i.ip === undefined ? ['  Internet protocol processing disabled'] : [
      `  Internet address is ${textOf(i.ip)}/${i.length}`, '  Broadcast address is 255.255.255.255', `  MTU is ${i.mtu ?? 1500} bytes`,
      `  Outgoing access list is ${i.out ?? 'not set'}`, `  Inbound  access list is ${i.in ?? 'not set'}`,
      ...(i.nat ? [`  Network address translation is enabled, interface in domain ${i.nat}`] : [])])]
  })
}

export function descriptions(at: At) {
  return [`${'Interface'.padEnd(31)}${'Status'.padEnd(15)}${'Protocol'.padEnd(9)}Description`,
    ...Object.entries(cfg(at).ifaces).map(([name, i]) => { const [on, line] = stateText(at, name); return `${shortName(name).padEnd(31)}${(on === 'up' ? 'up' : 'admin down').padEnd(15)}${line.padEnd(9)}${i.about ?? ''}` })]
}

const classLength = (ip: number) => { const first = ip >>> 24; return first < 128 ? 8 : first < 192 ? 16 : 24 }
function routeLines(r: Route, child: boolean) {
  const star = r.length === 0, code = star ? (r.code.length > 1 ? `${r.code[0]}*${r.code.slice(2)}` : `${r.code}*`) : r.code
  const start = `${code.padEnd(child ? 9 : 6)}${prefixText(r.base, r.length)}`
  if (r.code === 'C' || r.code === 'L' || (r.code === 'S' && r.hops[0].via === undefined)) return [`${start} is directly connected, ${r.hops[0].iface}`]
  const where = ` [${r.distance}/${r.metric}]`
  return r.hops.map((h, i) => `${i ? ' '.repeat(start.length + where.length) : start + where} via ${textOf(h.via!)}${r.code === 'S' ? '' : `, ${AGE}`}${r.code === 'S' || r.code === 'B' ? '' : `, ${h.iface}`}`)
}

export function routeTable(at: At, kind?: string) {
  const letters: Record<string, string[]> = { connected: ['C', 'L'], static: ['S'], ospf: ['O', 'O IA', 'O E2'], bgp: ['B'] }
  const all = view(at.w).tables[at.id].filter((r) => !kind || letters[kind].includes(r.code)), last = lookup(view(at.w).tables[at.id].filter((r) => r.length === 0), 0)
  const groups = new Map<string, Route[]>()
  for (const r of all) {
    const length = classLength(r.base), key = r.length < length ? `alone ${r.base}/${r.length}` : `${baseOf(r.base, length)}/${length}`
    groups.set(key, [...groups.get(key) ?? [], r])
  }
  return ['Codes: L - local, C - connected, S - static, B - BGP, O - OSPF, IA - OSPF inter area', '       E2 - OSPF external type 2, * - candidate default', '',
    last ? `Gateway of last resort is ${last.hops[0].via === undefined ? '0.0.0.0' : textOf(last.hops[0].via)} to network 0.0.0.0` : 'Gateway of last resort is not set', '',
    ...[...groups].flatMap(([key, routes]) => {
      const [base, length] = key.split('/').map(Number)
      if (key.startsWith('alone') || (routes.length === 1 && routes[0].length === length)) return routes.flatMap((r) => routeLines(r, false))
      const masks = new Set(routes.map((r) => r.length)).size, one = routes.length === 1 ? '1 subnets' : `${routes.length} subnets`
      return [`      ${masks > 1 ? prefixText(base, length) : prefixText(base, routes[0].length)} is ${masks > 1 ? `variably subnetted, ${one}, ${masks} masks` : `subnetted, ${one}`}`, ...routes.flatMap((r) => routeLines(r, true))]
    })]
}
/** The one route that a packet to an address would take. */
export function routeTo(at: At, ip: number) {
  const r = lookup(view(at.w).tables[at.id], ip)
  if (!r) return ['% Network not in table']
  const from: Record<string, string> = { C: 'connected', L: 'connected', S: 'static', B: `bgp ${cfg(at).bgp?.as}` }
  return [`Routing entry for ${prefixText(r.base, r.length)}${r.length ? '' : ', supernet'}`, `  Known via "${from[r.code] ?? `ospf ${cfg(at).ospf?.process}`}", distance ${r.distance}, metric ${r.metric}`, '  Routing Descriptor Blocks:',
    ...r.hops.map((h, i) => `  ${i ? ' ' : '*'} ${h.via === undefined ? `directly connected, via ${h.iface}` : `${textOf(h.via)}, via ${h.iface}`}`)]
}

export function accessLists(at: At, only?: string) {
  const r = router(at.w, at.id)
  return Object.entries(r.running.lists).filter(([name]) => !only || name === only).flatMap(([name, list]) => [`${list.standard ? 'Standard' : 'Extended'} IP access list ${name}`,
    ...list.lines.filter((l) => l.remark === undefined).map((l) => { const n = r.hits[hitKey(name, l.seq)]; return `    ${l.seq} ${lineText(l, list.standard)}${n ? ` (${n} match${n === 1 ? '' : 'es'})` : ''}` })])
}

export function translations(r: Router) {
  const end = (ip: number, port: number) => `${textOf(ip)}:${port}`, line = (a: string, b: string, c: string, d: string, e: string) => `${a.padEnd(5)}${b.padEnd(22)}${c.padEnd(22)}${d.padEnd(22)}${e}`.trimEnd()
  const fixed = r.running.nat.flatMap((n) => {
    if (n.kind !== 'static') return []
    const global = n.global ?? r.running.ifaces[n.iface!]?.ip
    return global === undefined ? [] : [n.proto ? line(n.proto, end(global, n.globalPort!), end(n.inside, n.insidePort!), '---', '---') : line('---', textOf(global), textOf(n.inside), '---', '---')]
  })
  const live = r.translations.map((t) => line(t.proto, end(t.global, t.globalPort), end(t.inside, t.insidePort), end(t.far, t.farPort), end(t.far, t.farPort)))
  return fixed.length + live.length ? [line('Pro', 'Inside global', 'Inside local', 'Outside local', 'Outside global'), ...fixed, ...live] : []
}
export function natStatistics(r: Router) {
  const c = r.running, side = (which: string) => Object.entries(c.ifaces).filter(([, i]) => i.nat === which).map(([n]) => n).join(', '), fixed = c.nat.filter((n) => n.kind === 'static').length
  return [`Total active translations: ${fixed + r.translations.length} (${fixed} static, ${r.translations.length} dynamic; ${r.translations.length} extended)`, 'Outside interfaces:', `  ${side('outside')}`, 'Inside interfaces:', `  ${side('inside')}`,
    'Dynamic mappings:', ...c.nat.filter((n) => n.kind === 'dynamic').flatMap((n) => ['-- Inside Source', `${natText(n).replace('ip nat inside source list', 'access-list')} refcount ${r.translations.length}`])]
}

export function ospfNeighbours(at: At) {
  const all = neighboursOf(at.w, view(at.w).tunnels, at.id)
  return all.length ? ['', 'Neighbor ID     Pri   State           Dead Time   Address         Interface', ...all.map((n) => `${textOf(n.id).padEnd(16)}${(n.state.endsWith('-') ? '0' : '1').padStart(3)}   ${n.state.padEnd(16)}00:00:3${n.id % 10}    ${textOf(n.ip).padEnd(16)}${n.iface}`)] : []
}
export function ospfInterfaces(at: At, brief: boolean, only?: string) {
  const c = cfg(at), { w, id } = at, all = Object.keys(c.ifaces).filter((n) => areaOf(w, id, n) !== undefined && (!only || n === only)), near = neighboursOf(w, view(w).tunnels, id)
  const up = (n: string) => state(w, view(w).tunnels, id, n).line, kind = (n: string) => (n.startsWith('Loopback') ? 'LOOP' : !up(n) ? 'DOWN' : c.ifaces[n].point || n.startsWith('Tunnel') ? 'P2P' : 'BCAST')
  if (brief) return ['Interface    PID   Area            IP Address/Mask    Cost  State Nbrs F/C', ...all.map((n) => { const i = c.ifaces[n], mine = near.filter((x) => x.iface === n); return `${shortName(n).padEnd(13)}${String(c.ospf!.process).padEnd(6)}${String(areaOf(w, id, n)).padEnd(16)}${`${textOf(i.ip!)}/${i.length}`.padEnd(19)}${String(costOf(i, n, c.ospf!.reference)).padEnd(6)}${kind(n).padEnd(6)}${mine.filter((x) => x.full).length}/${mine.length}` })]
  return all.flatMap((n) => {
    const i = c.ifaces[n], [on, line] = stateText(at, n), mine = near.filter((x) => x.iface === n)
    return [`${n} is ${on}, line protocol is ${line}`, `  Internet Address ${textOf(i.ip!)}/${i.length}, Area ${areaOf(w, id, n)}`,
      `  Process ID ${c.ospf!.process}, Router ID ${textOf(router(w, id).ospfId ?? 0)}, Network Type ${n.startsWith('Loopback') ? 'LOOPBACK' : i.point || n.startsWith('Tunnel') ? 'POINT_TO_POINT' : 'BROADCAST'}, Cost: ${costOf(i, n, c.ospf!.reference)}`,
      `  Timer intervals configured, Hello ${hello(i)}, Dead ${dead(i)}, Wait ${dead(i)}, Retransmit 5`, isPassive(w, id, n) ? '    No Hellos (Passive interface)' : '    Hello due in 00:00:04',
      `  Neighbor Count is ${mine.length}, Adjacent neighbor count is ${mine.filter((x) => x.full).length}`]
  })
}
export function ospfSummary(at: At) {
  const c = cfg(at), o = c.ospf!, r = router(at.w, at.id)
  const quiet = Object.keys(c.ifaces).filter((n) => isPassive(at.w, at.id, n))
  return ['*** IP Routing is NSF aware ***', '', `Routing Protocol is "ospf ${o.process}"`, '  Outgoing update filter list for all interfaces is not set', '  Incoming update filter list for all interfaces is not set', `  Router ID ${textOf(r.ospfId ?? 0)}`,
    ...(o.originate || o.redistribute.length ? ['  It is an autonomous system boundary router'] : []), '  Maximum path: 4', '  Routing for Networks:', ...o.networks.map((n) => `    ${textOf(n.range.net)} ${textOf(n.range.wild)} area ${n.area}`),
    ...Object.entries(c.ifaces).filter(([, i]) => i.ospf).map(([n, i]) => `  Routing on Interfaces Configured Explicitly (Area ${i.ospf!.area}): ${n}`), ...(quiet.length ? ['  Passive Interface(s):', ...quiet.map((n) => `    ${n}`)] : []), '  Distance: (default is 110)']
}

export function bgpSummary(at: At) {
  const c = cfg(at), v = view(at.w).bgp, mine = v.sessions.filter((s) => s.node === at.id)
  return [`BGP router identifier ${textOf(bgpId(c))}, local AS number ${c.bgp!.as}`, `BGP table version is ${(v.paths[at.id]?.length ?? 0) + 1}, main routing table version ${(v.paths[at.id]?.length ?? 0) + 1}`, '',
    'Neighbor        V           AS MsgRcvd MsgSent   TblVer  InQ OutQ Up/Down  State/PfxRcd',
    ...mine.map((s) => {
      const got = v.paths[at.id].flat().filter((p) => p.from === Number(s.neighbour)).length
      return `${textOf(Number(s.neighbour)).padEnd(16)}4 ${String(c.bgp!.neighbours[s.neighbour].as ?? '').padStart(12)} ${(s.up ? '14' : '0').padStart(7)} ${(s.up ? '15' : '0').padStart(7)} ${(s.up ? '6' : '1').padStart(8)}    0    0 ${(s.up ? AGE : 'never').padEnd(8)} ${s.up ? String(got).padStart(8) : s.state}`
    })]
}
type Shown = { base: number; length: number; next: number; metric: number; preference: number; weight: number; as: number[]; origin: string; from?: number; internal?: boolean }
const bgpLine = (p: Shown, best: boolean, first: boolean) => {
  const where = prefixText(p.base, p.length), width = 18
  return ` *${best ? '>' : ' '}${p.internal ? 'i' : ' '} ${(first ? where : '').padEnd(width)}${textOf(p.next).padEnd(16)}${String(p.internal || p.from === undefined || p.metric ? p.metric : '').padStart(10)} ${(p.internal || p.preference !== 100 ? String(p.preference) : '').padStart(6)} ${String(p.weight).padStart(6)} ${[...p.as, p.origin].join(' ')}`
}
export function bgpTable(at: At) {
  const paths = view(at.w).bgp.paths[at.id] ?? []
  if (!paths.length) return []
  return [`BGP table version is ${paths.length + 1}, local router ID is ${textOf(bgpId(cfg(at)))}`, 'Status codes: * valid, > best, i - internal', 'Origin codes: i - IGP, e - EGP, ? - incomplete', '',
    '     Network          Next Hop            Metric LocPrf Weight Path', ...paths.flatMap((group) => group.map((p, i) => bgpLine(p, i === 0, i === 0)))]
}
export function bgpFor(at: At, base: number, length?: number) {
  const group = (view(at.w).bgp.paths[at.id] ?? []).filter((g) => (length === undefined ? baseOf(base, g[0].length) === g[0].base : g[0].base === base && g[0].length === length)).sort((a, b) => b[0].length - a[0].length)[0]
  if (!group) return ['% Network not in table']
  return [`BGP routing table entry for ${prefixText(group[0].base, group[0].length)}, version ${group.length + 1}`, `Paths: (${group.length} available, best #1)`,
    ...group.flatMap((p, i) => [`  ${p.as.join(' ') || 'Local'}`, `    ${textOf(p.next)} from ${textOf(p.from ?? 0)} (${textOf(p.fromId)})`, `      Origin ${p.origin === 'i' ? 'IGP' : 'incomplete'}, metric ${p.metric}, localpref ${p.preference}, ${p.weight ? `weight ${p.weight}, ` : ''}valid, ${p.from === undefined ? 'sourced, local' : p.internal ? 'internal' : 'external'}${i ? '' : ', best'}`])]
}
/** What a neighbour is told, or what was kept of what it said. */
export function bgpNeighbour(at: At, ip: number, what: 'advertised-routes' | 'routes') {
  const v = view(at.w).bgp, s = v.sessions.find((x) => x.node === at.id && x.neighbour === String(ip))
  if (!s) return ['% No such neighbor or address family']
  if (!s.up) return ['% Neighbor not established']
  const here = v.sessions.find((x) => x.node === s.peer && x.peer === at.id)?.neighbour
  // Shown as this router holds them, before its own AS is put in front.
  const list = what === 'routes' ? v.paths[at.id].flat().filter((p) => p.from === ip) : v.told[s.peer!][here!].map((p) => ({ ...p, as: p.internal ? p.as : p.as.slice(1), from: undefined, internal: false }))
  return ['     Network          Next Hop            Metric LocPrf Weight Path', ...list.map((p) => bgpLine(p, true, true)), '', `Total number of prefixes ${list.length}`]
}

export function ikeSessions(at: At) {
  const v = view(at.w), up = Object.entries(cfg(at).ifaces).flatMap(([name, i]) => { const t = v.tunnels[tunnelKey(at.id, name)]; return t?.up && t.agreed ? [{ i, t }] : [] })
  if (!up.length) return []
  const c = cfg(at)
  return [' IPv4 Crypto IKEv2  SA', '', ...up.flatMap(({ i, t }, n) => {
    const [cipher, size] = [t.agreed!.encryption.replace(/-\d+$/, '').toUpperCase(), t.agreed!.encryption.split('-').at(-1)], side = (ip: number) => `${textOf(ip)}/500`
    return ['Tunnel-id Local                 Remote                fvrf/ivrf            Status', `${String(n + 1).padEnd(10)}${side(c.ifaces[i.tunnel!.source!].ip!).padEnd(22)}${side(i.tunnel!.to!).padEnd(22)}none/none            READY`,
      `      Encr: ${cipher}, keysize: ${size}, Hash: ${t.agreed!.integrity.toUpperCase()}, DH Grp:${t.agreed!.group}, Auth sign: PSK, Auth verify: PSK`, '      Life/Active Time: 86400/252 sec']
  })]
}
export function ipsecSessions(at: At) {
  const r = router(at.w, at.id), c = r.running, v = view(at.w)
  return Object.entries(c.ifaces).filter(([, i]) => i.tunnel?.profile).flatMap(([name, i]) => {
    const t = v.tunnels[tunnelKey(at.id, name)], out = r.hits[`${name} out`] ?? 0, into = r.hits[`${name} in`] ?? 0, from = textOf(c.ifaces[i.tunnel!.source ?? '']?.ip ?? 0), to = textOf(i.tunnel!.to ?? 0)
    return ['', `interface: ${name}`, `    Crypto map tag: ${name}-head-0, local addr ${from}`, '', '   local  ident (addr/mask/prot/port): (0.0.0.0/0.0.0.0/0/0)', '   remote ident (addr/mask/prot/port): (0.0.0.0/0.0.0.0/0/0)', `   current_peer ${to} port 500`,
      `    #pkts encaps: ${out}, #pkts encrypt: ${out}, #pkts digest: ${out}`, `    #pkts decaps: ${into}, #pkts decrypt: ${into}, #pkts verify: ${into}`, '', `     local crypto endpt.: ${from}, remote crypto endpt.: ${to}`,
      ...(t?.agreed ? ['     inbound esp sas:', `        transform: ${t.agreed.cipher}${t.agreed.hash ? ` ${t.agreed.hash}` : ''} ,`, '        Status: ACTIVE(ACTIVE)', '     outbound esp sas:', `        transform: ${t.agreed.cipher}${t.agreed.hash ? ` ${t.agreed.hash}` : ''} ,`, '        Status: ACTIVE(ACTIVE)'] : ['     inbound esp sas:', '', '     outbound esp sas:'])]
  })
}
export function cryptoSession(at: At) {
  const c = cfg(at), v = view(at.w)
  const all = Object.entries(c.ifaces).filter(([, i]) => i.tunnel?.profile)
  return all.length ? ['Crypto session current status', ...all.flatMap(([name, i]) => { const up = v.tunnels[tunnelKey(at.id, name)]?.up; return ['', `Interface: ${name}`, `Session status: ${up ? 'UP-ACTIVE' : 'DOWN'}`, `Peer: ${textOf(i.tunnel!.to ?? 0)} port 500`, ...(up ? [`  IKEv2 SA: local ${textOf(c.ifaces[i.tunnel!.source!].ip!)}/500 remote ${textOf(i.tunnel!.to!)}/500 Active`] : []), '  IPSEC FLOW: permit ip 0.0.0.0/0.0.0.0 0.0.0.0/0.0.0.0', `        Active SAs: ${up ? 2 : 0}, origin: crypto map`] })] : []
}

/** Messages a router writes by itself about what does not work now. */
export function logging(at: At) {
  const { w, id } = at, c = cfg(at), v = view(w), out: string[] = []
  for (const [name, i] of Object.entries(c.ifaces)) {
    const t = v.tunnels[tunnelKey(id, name)]
    if (i.tunnel?.profile && t && !t.up && t.why) {
      if (t.reason === 'peer') out.push('%IKEV2-3-NEG_ABORT: Negotiation aborted due to ERROR: Maximum number of retransmissions reached')
      else if (['proposal', 'identity', 'key', 'transform', 'mode'].includes(t.reason!)) out.push(`%IKEV2-3-NEG_ABORT: Negotiation aborted due to ERROR: ${t.why}`)
      if (t.reason === 'loop') out.push(`%ADJ-5-PARENT: Midchain parent maintenance for IP midchain out of ${name} - looped chain attempting to stack`)
      out.push(`%LINEPROTO-5-UPDOWN: Line protocol on Interface ${name}, changed state to down`)
    }
    const area = areaOf(w, id, name)
    if (area === undefined || i.tunnel) continue
    const wire = w.wires.find((l) => l.ends.some((e) => e.node === id && e.iface === name))
    for (const e of wire?.cut ? [] : wire?.ends ?? []) {
      if (e.node === id || !e.iface || w.nodes[e.node].kind !== 'router') continue
      const far = router(w, e.node), other = areaOf(w, e.node, e.iface), ip = far.running.ifaces[e.iface].ip
      if (other === undefined || ip === undefined || isPassive(w, e.node, e.iface) || isPassive(w, id, name)) continue
      if (other !== area) out.push(`%OSPF-4-ERRRCV: Received invalid packet: mismatched area ID from ${other === 0 ? 'backbone area' : `area ${other}`} from ${textOf(ip)}, ${name}`)
      else if (far.ospfId === router(w, id).ospfId) out.push(`%OSPF-4-DUP_RTRID_NBR: OSPF detected duplicate router-id ${textOf(far.ospfId ?? 0)} from ${textOf(ip)} on interface ${name}`)
    }
  }
  return ['Syslog logging: enabled', 'Log Buffer (8192 bytes):', '', ...out]
}
export const prefixLists = (at: At) => Object.entries(cfg(at).prefixLists).flatMap(([n, l]) => [`ip prefix-list ${n}: ${l.length} entries`, ...l.map((x) => `   ${prefixLineText(x)}`)])
