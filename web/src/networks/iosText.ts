/** A router's configuration as text, in the order a Cisco router writes it. */
import { lineText } from './aces'
import { firewallText } from './firewall'
import { maskOf, prefixText, textOf } from './ip'
import type { Iface, NatRule, Router, RouterConfig } from './model'

export const shortName = (name: string) => name.replace('GigabitEthernet', 'Gi').replace('Loopback', 'Lo').replace('Tunnel', 'Tu').replace('Null', 'Nu')
const some = (on: unknown, ...text: string[]) => (on ? text : [])

export function ifaceText(name: string, i: Iface): string[] {
  const t = i.tunnel
  return [`interface ${name}`,
    ...some(i.about, ` description ${i.about}`),
    ...some(i.encap, ` encapsulation dot1Q ${i.encap?.vlan}${i.encap?.native ? ' native' : ''}`),
    i.ip === undefined ? ' no ip address' : ` ip address ${textOf(i.ip)} ${textOf(maskOf(i.length!))}`,
    ...some(i.in, ` ip access-group ${i.in} in`), ...some(i.out, ` ip access-group ${i.out} out`), ...some(i.zone, ` zone-member security ${i.zone}`),
    ...some(i.mtu, ` ip mtu ${i.mtu}`), ...some(i.nat, ` ip nat ${i.nat}`),
    ...some(i.hello, ` ip ospf hello-interval ${i.hello}`), ...some(i.dead, ` ip ospf dead-interval ${i.dead}`),
    ...some(i.point, ' ip ospf network point-to-point'), ...some(i.ospf, ` ip ospf ${i.ospf?.process} area ${i.ospf?.area}`), ...some(i.cost, ` ip ospf cost ${i.cost}`),
    ...some(!i.up, ' shutdown'),
    ...some(t?.source, ` tunnel source ${t?.source}`), ...some(t?.ipsec, ' tunnel mode ipsec ipv4'), ...some(t?.to !== undefined, ` tunnel destination ${textOf(t?.to ?? 0)}`), ...some(t?.profile, ` tunnel protection ipsec profile ${t?.profile}`),
  ]
}

export function natText(n: NatRule) {
  if (n.kind === 'dynamic') return `ip nat inside source list ${n.list} ${n.pool ? `pool ${n.pool}` : `interface ${n.iface}`}${n.overload ? ' overload' : ''}`
  const outside = n.iface ? `interface ${n.iface}` : textOf(n.global!)
  return `ip nat inside source static ${n.proto ? `${n.proto} ${textOf(n.inside)} ${n.insidePort} ${outside} ${n.globalPort}` : `${textOf(n.inside)} ${outside}`}`
}
const listsText = (c: RouterConfig) => Object.entries(c.lists).flatMap(([name, list]) => [`ip access-list ${list.standard ? 'standard' : 'extended'} ${name}`, ...list.lines.map((l) => ` ${l.seq} ${lineText(l, list.standard)}`)])

function cryptoText({ crypto: k }: RouterConfig) {
  return [
    ...Object.entries(k.proposals).flatMap(([n, p]) => [`crypto ikev2 proposal ${n}`, ...some(p.encryption.length, ` encryption ${p.encryption.join(' ')}`), ...some(p.integrity.length, ` integrity ${p.integrity.join(' ')}`), ...some(p.group.length, ` group ${p.group.join(' ')}`)]),
    ...Object.entries(k.policies).flatMap(([n, p]) => [`crypto ikev2 policy ${n}`, ...p.map((x) => ` proposal ${x}`)]),
    ...Object.entries(k.keyrings).flatMap(([n, peers]) => [`crypto ikev2 keyring ${n}`, ...peers.flatMap((p) => [` peer ${p.name}`, ...some(p.address !== undefined, `  address ${textOf(p.address ?? 0)}${p.length === 32 ? '' : ` ${textOf(maskOf(p.length ?? 32))}`}`),
      ...(p.local && p.local === p.remote ? [`  pre-shared-key ${p.local}`] : [...some(p.local, `  pre-shared-key local ${p.local}`), ...some(p.remote, `  pre-shared-key remote ${p.remote}`)])])]),
    ...Object.entries(k.profiles).flatMap(([n, p]) => [`crypto ikev2 profile ${n}`, ...some(p.remote, ` match identity remote address ${textOf(p.remote?.ip ?? 0)} ${textOf(maskOf(p.remote?.length ?? 32))}`),
      ...some(p.accepts, ` authentication remote ${p.accepts}`), ...some(p.local, ` authentication local ${p.local}`), ...some(p.keyring, ` keyring local ${p.keyring}`)]),
    ...Object.entries(k.transforms).flatMap(([n, t]) => [`crypto ipsec transform-set ${n} ${t.cipher}${t.hash ? ` ${t.hash}` : ''}`, ` mode ${t.transport ? 'transport' : 'tunnel'}`]),
    ...Object.entries(k.ipsec).flatMap(([n, p]) => [`crypto ipsec profile ${n}`, ...some(p.transforms.length, ` set transform-set ${p.transforms.join(' ')}`), ...some(p.group, ` set pfs group${p.group}`), ...some(p.profile, ` set ikev2-profile ${p.profile}`)]),
  ]
}

function ospfText({ ospf: o }: RouterConfig) {
  return !o ? [] : [`router ospf ${o.process}`, ...some(o.id !== undefined, ` router-id ${textOf(o.id ?? 0)}`), ...some(o.reference !== 100, ` auto-cost reference-bandwidth ${o.reference}`),
    ...o.redistribute.map((from) => ` redistribute ${from} subnets`), ...some(o.quiet, ' passive-interface default'), ...o.passive.map((i) => ` ${o.quiet ? 'no ' : ''}passive-interface ${i}`),
    ...o.networks.map((n) => ` network ${textOf(n.range.net)} ${textOf(n.range.wild)} area ${n.area}`), ...some(o.originate, ` default-information originate${o.originate?.always ? ' always' : ''}`)]
}

function bgpText({ bgp: b }: RouterConfig) {
  return !b ? [] : [`router bgp ${b.as}`, ...some(b.id !== undefined, ` bgp router-id ${textOf(b.id ?? 0)}`), ' bgp log-neighbor-changes',
    ...b.networks.map((n) => ` network ${textOf(n.base)} mask ${textOf(maskOf(n.length))}`), ...b.redistribute.map((from) => ` redistribute ${from}`),
    ...Object.entries(b.neighbours).flatMap(([ip, n]) => {
      const at = ` neighbor ${textOf(Number(ip))}`
      return [...some(n.as !== undefined, `${at} remote-as ${n.as}`), ...some(n.about, `${at} description ${n.about}`), ...some(n.off, `${at} shutdown`), ...some(n.multihop, `${at} ebgp-multihop 255`), ...some(n.source, `${at} update-source ${n.source}`),
        ...some(n.self, `${at} next-hop-self`), ...some(n.weight !== undefined, `${at} weight ${n.weight}`),
        ...(['in', 'out'] as const).flatMap((way) => [...some(n.prefixes[way], `${at} prefix-list ${n.prefixes[way]} ${way}`), ...some(n.maps[way], `${at} route-map ${n.maps[way]} ${way}`), ...some(n.paths[way], `${at} filter-list ${n.paths[way]} ${way}`)])]
    })]
}
export const prefixLineText = (l: { seq: number; allow: boolean; base: number; length: number; ge?: number; le?: number }) =>
  `seq ${l.seq} ${l.allow ? 'permit' : 'deny'} ${prefixText(l.base, l.length)}${l.ge === undefined ? '' : ` ge ${l.ge}`}${l.le === undefined ? '' : ` le ${l.le}`}`

export function configText(r: Router, c: RouterConfig): string[] {
  const blocks = [
    [`hostname ${c.hostname}`], some(c.logDrops, 'ip inspect log drop-pkt'), ...firewallText(c.fw), cryptoText(c), ...Object.entries(c.ifaces).map(([name, i]) => ifaceText(name, i)), ospfText(c), bgpText(c),
    [...Object.entries(c.pools).map(([n, p]) => `ip nat pool ${n} ${textOf(p.from)} ${textOf(p.to)} netmask ${textOf(maskOf(p.length))}`), ...c.nat.map(natText)],
    c.routes.map((s) => `ip route ${textOf(s.base)} ${textOf(maskOf(s.length))}${s.iface ? ` ${s.iface}` : ''}${s.via === undefined ? '' : ` ${textOf(s.via)}`}${s.distance === 1 ? '' : ` ${s.distance}`}`),
    Object.entries(c.pathLists).flatMap(([n, l]) => l.map((x) => `ip as-path access-list ${n} ${x.allow ? 'permit' : 'deny'} ${x.pattern}`)),
    listsText(c),
    Object.entries(c.prefixLists).flatMap(([n, l]) => l.map((x) => `ip prefix-list ${n} ${prefixLineText(x)}`)),
    Object.entries(c.maps).flatMap(([n, l]) => l.flatMap((e) => [`route-map ${n} ${e.allow ? 'permit' : 'deny'} ${e.seq}`, ...some(e.prefixes.length, ` match ip address prefix-list ${e.prefixes.join(' ')}`), ...some(e.paths.length, ` match as-path ${e.paths.join(' ')}`),
      ...some(e.metric !== undefined, ` set metric ${e.metric}`), ...some(e.weight !== undefined, ` set weight ${e.weight}`), ...some(e.preference !== undefined, ` set local-preference ${e.preference}`), ...some(e.prepend, ` set as-path prepend ${e.prepend?.join(' ')}`)])),
    ['line vty 0 4', ...some(c.vty.in, ` access-class ${c.vty.in} in`), ` transport input ${c.vty.ssh && c.vty.telnet ? 'ssh telnet' : c.vty.ssh ? 'ssh' : c.vty.telnet ? 'telnet' : 'none'}`],
  ].filter((b) => b.length)
  return ['Building configuration...', '', `! ${r.name}`, ...blocks.flatMap((b) => ['!', ...b]), '!', 'end']
}
