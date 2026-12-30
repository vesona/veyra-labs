/** Two offices joined by an IKEv2 and IPsec tunnel, of which one end was begun by somebody else. This file holds the solution. */
import { catalog } from './catalog'
import { addresses, box, configured, KNOCKS, on, pc, sight, task, wire, works, type Job, type Talk } from './job'
import { numberOf } from './ip'
import { host, restarted, router, type World } from './model'
import { attempt, PING, reaches, tcp, udp } from './packets'
import { view } from './routes'
import { tunnelsOf } from './tunnels'

type Round = {
  hq: string; branch: string; key: string; integrity: string; group: string
  /** What the head office has instead of what was agreed. */
  slips: Partial<Record<'peer' | 'identity' | 'to' | 'key' | 'group' | 'hash' | 'route' | 'pfs', string>>
}
const rounds: Round[] = [
  { hq: '203.0.113.10', branch: '198.51.100.10', key: 'quiet-Harbour-41-lamp', integrity: 'sha256', group: '19', slips: { peer: '198.51.100.18', hash: 'esp-sha-hmac', route: '' } },
  { hq: '203.0.113.26', branch: '198.51.100.26', key: 'seven-Copper-kites-08', integrity: 'sha384', group: '20', slips: { to: '198.51.100.36', group: '14', pfs: '' } },
  { hq: '203.0.113.42', branch: '198.51.100.42', key: 'Winter-tide-63-basket', integrity: 'sha512', group: '21', slips: { key: 'Winter-tide-36-basket', identity: '198.51.100.24', route: 'ip route 10.60.0.0 255.255.255.0 203.0.113.41' } },
]
const of = (w: { round: number }) => rounds[w.round % rounds.length]
const DNS = '192.0.2.53', LINE = '255.255.255.252', LAN = '255.255.255.0'
const before = (ip: string) => ip.replace(/\d+$/, (n) => String(Number(n) - 1))

/** The internet side of both routers, which already works. */
const edge = (lan: string, ip: string, about: string) => `
  ip access-list extended OUTSIDE-IN\nremark Answers to what we asked\npermit tcp any any established\npermit udp host ${DNS} eq 53 any\npermit icmp any any echo-reply\npermit icmp any any unreachable\npermit icmp any any time-exceeded
  access-list 1 permit ${lan}.0 0.0.0.255
  interface g0/0\ndescription Internet line\nip address ${ip} ${LINE}\nip nat outside\nip access-group OUTSIDE-IN in\nno shutdown
  interface g0/1\ndescription ${about}\nip address ${lan}.1 ${LAN}\nip nat inside\nno shutdown
  ip route 0.0.0.0 0.0.0.0 ${before(ip)}\nip nat inside source list 1 interface g0/0 overload`

function start(round: number): World {
  const v = of({ round }), dns = { dns: numberOf(DNS) }, s = v.slips
  const w: World = {
    round, names: { 'news.example': '192.0.2.80' },
    nodes: {
      hq: box('HQ', ['0/0', '0/1'], { x: 230, y: 210 }), branch: box('BRANCH', ['0/0', '0/1'], { x: 550, y: 210 }),
      isp: box('Internet', ['0/0', '0/1', '0/2'], { x: 390, y: 90 }, { theirs: true }),
      files: pc('Files', 'Server', '10.50.0.10/24', '10.50.0.1', { x: 90, y: 350 }, [on(22, ''), on(445, 'files'), on(80, 'Stock list: 212 items')], dns),
      office: pc('Office PC', 'Head office', '10.50.0.30/24', '10.50.0.1', { x: 270, y: 350 }, [], dns),
      till: pc('Till', 'Branch', '10.60.0.21/24', '10.60.0.1', { x: 510, y: 350 }, [on(22, '')], dns),
      printer: pc('Printer', 'Branch', '10.60.0.40/24', '10.60.0.1', { x: 690, y: 350 }, [on(9100, 'ready')], dns),
      names: pc('Name server', 'On the internet', `${DNS}/24`, '192.0.2.1', { x: 170, y: 40 }, [on(53, 'dns', 'udp')], { theirs: true }),
      news: pc('News', 'A website', '192.0.2.80/24', '192.0.2.1', { x: 600, y: 30 }, [on(443, 'News of the day'), on(80, 'News of the day')], { theirs: true }),
      stranger: pc('Stranger', 'Somebody on the internet', '192.0.2.200/24', '192.0.2.1', { x: 700, y: 92 }),
    },
    wires: [wire('hqlan', 'Head office', 'hq/0/1 files office'), wire('branchlan', 'Branch', 'branch/0/1 till printer'), wire('hqline', 'Line', 'hq/0/0 isp/0/0'), wire('branchline', 'Line', 'branch/0/0 isp/0/1'), wire('out', 'Internet', 'isp/0/2 names news stranger')],
  }
  const isp = configured(w, 'isp', `interface g0/0\nip address ${before(v.hq)} ${LINE}\nno shutdown\ninterface g0/1\nip address ${before(v.branch)} ${LINE}\nno shutdown\ninterface g0/2\nip address 192.0.2.1 ${LAN}\nno shutdown`)
  const branch = configured(isp, 'branch', edge('10.60.0', v.branch, 'Branch'))
  return configured(branch, 'hq', `${edge('10.50.0', v.hq, 'Head office')}
    crypto ikev2 proposal BRANCH\nencryption aes-cbc-256\nintegrity ${v.integrity}\ngroup ${s.group ?? v.group}
    crypto ikev2 policy BRANCH\nproposal BRANCH
    crypto ikev2 keyring BRANCH\npeer BRANCH\naddress ${s.peer ?? v.branch}\npre-shared-key ${s.key ?? v.key}
    crypto ikev2 profile BRANCH\nmatch identity remote address ${s.identity ?? v.branch} 255.255.255.255\nauthentication local pre-share\nauthentication remote pre-share\nkeyring local BRANCH
    crypto ipsec transform-set BRANCH esp-aes 256 ${s.hash ?? 'esp-sha256-hmac'}\nmode tunnel
    crypto ipsec profile BRANCH\nset transform-set BRANCH\nset ikev2-profile BRANCH\n${s.pfs === '' ? '' : `set pfs group${v.group}`}
    interface Tunnel0\ndescription Branch\nip address 10.255.0.1 ${LINE}\ntunnel source g0/0\ntunnel mode ipsec ipv4\ntunnel destination ${s.to ?? v.branch}\ntunnel protection ipsec profile BRANCH
    ${s.route ?? 'ip route 10.60.0.0 255.255.255.0 10.255.0.2'}`)
}

const ACROSS: Talk[] = [['till', 'files', tcp(80)], ['till', 'files', tcp(445)], ['office', 'printer', tcp(9100)], ['files', 'printer', tcp(9100)], ['office', 'till', tcp(22)], ['office', 'till', PING]]
const ONLINE: Talk[] = (['office', 'files', 'till', 'printer'] as const).flatMap((from): Talk[] => [[from, DNS, udp(53)], [from, 'news', tcp(443)]])
/** Nothing of what crosses may be readable on the way, in either direction. */
const sealed = (w: World) => ACROSS.every(([from, to, flow]) => { const a = attempt(w, from, host(w, to).ip, flow); return a.how === 'open' && a.there.sealed && a.back?.sealed })
const localExit = (w: World) => works(w, ONLINE) && (['office', 'till'] as const).every((from) => !attempt(w, from, host(w, 'news').ip, tcp(443)).there.tunnelled)
/** What was agreed is in use, and neither end offers anything else. */
function asAgreed(w: World) {
  const v = of(w), up = tunnelsOf(w).flatMap(({ node, iface }) => { const t = view(w).tunnels[`${node}/${iface}`]; return t?.up ? [{ node, iface, t }] : [] })
  const right = up.length > 0 && up.every(({ node, iface, t }) => {
    const { crypto, ifaces } = router(w, node).running, ipsec = crypto.ipsec[ifaces[iface].tunnel!.profile ?? '']
    return t.agreed?.encryption === 'aes-cbc-256' && t.agreed.integrity === v.integrity && t.agreed.group === v.group && t.agreed.cipher === 'esp-aes 256' && t.agreed.hash === 'esp-sha256-hmac' && ipsec?.group === v.group
      && ipsec.transforms.every((x) => crypto.transforms[x].cipher === 'esp-aes 256' && crypto.transforms[x].hash === 'esp-sha256-hmac')
  })
  return right && (['hq', 'branch'] as const).every((id) => {
    const { proposals, policies } = router(w, id).running.crypto
    return Object.values(policies).flat().every((p) => { const x = proposals[p]; return !x || (x.encryption.every((e) => e === 'aes-cbc-256') && x.integrity.every((i) => i === v.integrity) && x.group.every((g) => g === v.group)) })
  })
}
const hidden = (w: World) => [...addresses(w, 'hq'), ...addresses(w, 'branch'), '10.50.0.10', '10.60.0.21', '10.60.0.40'].every((to) => [...KNOCKS, tcp(9100), tcp(9100, 443), tcp(445, 500), tcp(22, 500)].every((k) => !reaches(w, 'stranger', to, k)))
const all = (w: World) => sealed(w) && localExit(w) && asAgreed(w) && hidden(w)

export const tunnel: Job = {
  ...catalog.find((c) => c.id === 'tunnel')!, lesson: 'site-tunnels', at: 'branch', start,
  ticket: () => ['The new branch opens tomorrow. Its till has to read the stock list on Files at the head office, and the head office prints on the branch’s printer.',
    'Both routers are online, each through its own line. Between them is only the internet, so what crosses has to be encrypted. The two managers agreed on the sheet below.',
    'A colleague set up HQ from the same sheet, in a hurry, and is on holiday now. Nothing has been done at the branch, and nobody has tried it.',
    'Keep to the sheet at both ends. If something does not match, correct it. Do not weaken it until it fits.',
    'Each office goes on using its own line for the internet, and nobody outside may get in. Save both routers.'],
  sheet: (w) => { const v = of(w); return [['HQ, outside', v.hq], ['BRANCH, outside', v.branch], ['Head office network', '10.50.0.0/24'], ['Branch network', '10.60.0.0/24'], ['Tunnel network', '10.255.0.0/30, HQ is .1'], ['IKEv2', `AES-CBC-256, ${v.integrity.toUpperCase().replace('SHA', 'SHA-')}, group ${v.group}`], ['IPsec', 'ESP with AES-256 and SHA-256 (HMAC), tunnel mode'], ['Perfect forward secrecy', `group ${v.group}`], ['Shared key', v.key]] },
  hints: [
    'Read HQ’s configuration beside the sheet, line by line, before you build the other end. `show running-config | section crypto` prints that part alone. Being nearly the same is what makes a mistake here hard to see.',
    'The branch needs the same parts as HQ: a proposal and a policy, a keyring, an IKEv2 profile, a transform set, an IPsec profile, and an interface Tunnel0 that uses it. The addresses change sides.',
    'The two routers can only talk if their outside lists let them. IKEv2 uses UDP port 500, and the encrypted packets are a protocol of their own, `esp`.',
    '`show crypto ikev2 sa` is empty until both ends agree. `show logging` says how far they got. No answer at all is a different problem from an answer that does not match.',
    'When the tunnel is up and nothing crosses, look at the routes. Each router has to know that the other network is behind the tunnel.',
    '`show crypto ipsec sa` counts what was sealed and what was opened. If only one of them grows, packets leave and no answer returns.',
  ],
  sights: (w) => [sight(w, 'Till reads the stock list', ['till', 'files', tcp(80)]), sight(w, 'Office PC prints at the branch', ['office', 'printer', tcp(9100)]), sight(w, 'Till opens a website', ['till', 'news', tcp(443)]), sight(w, 'Office PC opens a website', ['office', 'news', tcp(443)]),
    sight(w, 'Stranger signs in to HQ', ['stranger', of(w).hq, tcp(22)], false), sight(w, 'Stranger signs in to BRANCH', ['stranger', of(w).branch, tcp(22)], false)],
  tasks: [
    task('The offices reach each other', (w) => works(w, ACROSS), 'The two networks do not reach each other yet. Begin with whether the tunnel is up at both ends.'),
    task('What crosses is encrypted, both ways', sealed, 'No traffic crosses inside an encrypted tunnel in both directions yet.'),
    task('Both ends keep to the sheet', asAgreed, 'The tunnel is not up with exactly what was agreed, or one end still offers something else.', true),
    task('Each office uses its own line for the internet', localExit, 'An office cannot reach the internet, or its web traffic takes the way through the tunnel.'),
    task('Nobody gets in from outside', hidden, 'A stranger gets an answer from a router or from a computer behind it.', true),
    task('It is saved', (w) => all(restarted(w)), 'After both routers restart, not all of this is true. Finish the rest first, then save on both.'),
  ],
  after: ['A route can name the far end of the tunnel or the interface Tunnel0. OSPF over the tunnel works as well, and pays off once there is a third office.',
    'Encryption makes every packet longer. On real lines, people set `ip mtu 1400` and `ip tcp adjust-mss 1360` on the tunnel, so that large packets still fit. Without it, small tests work and large files hang.',
    'A shared key is only as good as the way it was passed on. Larger companies use certificates instead.'],
}
