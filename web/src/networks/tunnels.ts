/**
 * Tunnels between sites. A plain one (GRE) only needs a way to the far end. An encrypted one has to be agreed first,
 * as in IKEv2 (RFC 7296): the same proposal, an identity the other side accepts, the same key, the same transform.
 */
import { within } from './ip'
import { router, routers, type Iface, type RouterConfig, type World } from './model'
import { carry, memory, type Packet } from './packets'
import type { View } from './routes'
import { tunnelKey, works, type TunnelState, type Tunnels } from './wiring'

type End = { node: string; iface: string; c: RouterConfig; i: Iface; from: number }
const no = (reason: TunnelState['reason'], why: string): TunnelState => ({ up: false, reason, why })

function endOf(v: View, node: string, iface: string): End | string {
  const c = router(v.w, node).running, i = c.ifaces[iface], t = i.tunnel!
  if (!i.up) return 'The interface is shut down'
  if (i.ip === undefined) return 'The interface has no address'
  if (!t.source || t.to === undefined) return `The tunnel has no ${t.source ? 'destination' : 'source'}`
  if (!works(v.w, {}, node, t.source)) return 'The source interface is down'
  return { node, iface, c, i, from: c.ifaces[t.source].ip! }
}

export const tunnelsOf = (w: World) => routers(w).flatMap((node) => Object.keys(router(w, node).running.ifaces).filter((n) => n.startsWith('Tunnel')).map((iface) => ({ node, iface })))

export function tunnelStates(v: View): Tunnels {
  const all = tunnelsOf(v.w), ends = all.map(({ node, iface }) => endOf(v, node, iface))
  return Object.fromEntries(all.map(({ node, iface }, n) => {
    const a = ends[n]
    if (typeof a === 'string') return [tunnelKey(node, iface), no('unfinished', a)]
    const b = ends.find((e): e is End => typeof e !== 'string' && e.from === a.i.tunnel!.to && e.i.tunnel!.to === a.from)
    return [tunnelKey(node, iface), between(v, a, b)]
  }))
}

/** Whether packets of a kind get from one end to the other. They start at the routers themselves. */
const crosses = (v: View, a: End, b: End, p: Partial<Packet>) => {
  const trip = carry(v, memory(), a.node, { proto: 'udp', from: a.from, to: b.from, ...p })
  return trip.arrived === b.node && trip.p.from === a.from ? trip.wires : undefined
}

function between(v: View, a: End, b: End | undefined): TunnelState {
  const t = a.i.tunnel!
  if (!t.profile) {
    // Without encryption a router does not ask whether the far side is there. It only needs a way to it.
    const trip = carry(v, memory(), a.node, { proto: 'gre', from: a.from, to: t.to! })
    if (!trip.arrived && trip.lost === 'route') return no('path', 'There is no route to the far end')
    return b && !b.i.tunnel!.profile && !t.ipsec && !b.i.tunnel!.ipsec && crosses(v, a, b, { proto: 'gre' }) && crosses(v, b, a, { proto: 'gre' })
      ? { up: true, peer: b.node, peerIface: b.iface, encrypted: false, wires: trip.wires } : no('peer', 'Nothing answers at the far end')
  }
  if (!b) return no('peer', 'Nobody answers at the far end')
  const wires = crosses(v, a, b, { fromPort: 500, toPort: 500 })
  if (!wires || !crosses(v, b, a, { fromPort: 500, toPort: 500 })) return no('peer', 'No answer on UDP port 500')
  if (!b.i.tunnel!.profile) return no('peer', 'The far end does not ask for encryption')
  const [pa, pb] = [part(a), part(b)]
  if (typeof pa === 'string') return no('unfinished', pa)
  if (typeof pb === 'string') return no('peer', 'The far end is not ready')

  // First messages: the two sides need one encryption, one integrity check and one group in common.
  const both = pa.proposals.flatMap((x) => pb.proposals.flatMap((y) => {
    const [encryption, integrity, group] = (['encryption', 'integrity', 'group'] as const).map((k) => x[k].find((one) => y[k].includes(one)))
    return encryption && integrity && group ? [{ encryption, integrity, group }] : []
  }))[0]
  if (!both) return no('proposal', 'Failed to find a matching policy')
  // Then each side proves who it is. Both have to accept the other's address and know the same keys.
  const accepts = (p: Part, from: number) => p.profile.remote && within(from, p.profile.remote.ip, p.profile.remote.length)
  if (!accepts(pa, b.from) || !accepts(pb, a.from)) return no('identity', 'Failed to locate an item in the database')
  if (pa.profile.local !== 'pre-share' || pb.profile.local !== 'pre-share' || pa.profile.accepts !== 'pre-share' || pb.profile.accepts !== 'pre-share') return no('identity', 'Auth exchange failed')
  const key = (p: Part, from: number) => p.peers.filter((x) => x.address !== undefined && within(from, x.address, x.length ?? 32)).sort((x, y) => (y.length ?? 32) - (x.length ?? 32))[0]
  const [ka, kb] = [key(pa, b.from), key(pb, a.from)]
  if (!ka?.local || !kb?.local || ka.local !== kb.remote || kb.local !== ka.remote) return no('key', 'Auth exchange failed')
  if (!!t.ipsec !== !!b.i.tunnel!.ipsec) return no('mode', 'There was no IPSEC policy found for received TS')
  const inner = pa.transforms.find((x) => pb.transforms.some((y) => x.cipher === y.cipher && x.hash === y.hash)), pfsA = pa.pfs, pfsB = pb.pfs
  if (!inner || pfsA !== pfsB) return no('transform', 'Received no proposal chosen notify')
  if (!crosses(v, a, b, { proto: 'esp' }) || !crosses(v, b, a, { proto: 'esp' })) return no('path', 'The keys are agreed, but no encrypted packets arrive')
  return { up: true, peer: b.node, peerIface: b.iface, encrypted: true, wires, agreed: { ...both, cipher: inner.cipher, hash: inner.hash } }
}

/** What a router offers when no proposal is written: Cisco's defaults (IOS XE), without the oldest ones. */
export const DEFAULT = { encryption: ['aes-cbc-256', 'aes-cbc-192', 'aes-cbc-128'], integrity: ['sha512', 'sha384', 'sha256', 'sha1', 'md5'], group: ['5', '2'] }
export const DEFAULT_SET = { cipher: 'esp-aes', hash: 'esp-sha-hmac', transport: true }

type Part = NonNullable<Exclude<ReturnType<typeof part>, string>>
/** Everything one end brings to the talks, or what is missing. */
function part(e: End) {
  const { crypto } = e.c, name = e.i.tunnel!.profile!, ipsec = crypto.ipsec[name] ?? (name === 'default' ? { transforms: [], profile: undefined, group: undefined } : undefined)
  if (!ipsec) return `There is no IPsec profile called ${name}`
  if (!ipsec.profile) return `The IPsec profile ${name} names no IKEv2 profile`
  const profile = crypto.profiles[ipsec.profile]
  if (!profile) return `There is no IKEv2 profile called ${ipsec.profile}`
  const policies = Object.values(crypto.policies).flat()
  const written = policies.flatMap((p) => crypto.proposals[p] ?? []).filter((p) => p.encryption.length && p.group.length && (p.integrity.length || p.encryption.every((x) => x.includes('gcm'))))
    .map((p) => (p.integrity.length ? p : { ...p, integrity: ['none'] }))
  const transforms = ipsec.transforms.map((t) => crypto.transforms[t]).filter(Boolean)
  return { profile, peers: (profile.keyring && crypto.keyrings[profile.keyring]) || [], proposals: policies.length ? written : [DEFAULT], transforms: ipsec.transforms.length ? transforms : [DEFAULT_SET], pfs: ipsec.group }
}
