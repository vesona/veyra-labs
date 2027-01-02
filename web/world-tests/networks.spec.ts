/** The network jobs, done by typing: ways that work, and half-right ones that must not pass. This file holds the answers. */
import { expect, test } from '@playwright/test'
import { catalog } from '../src/networks/catalog'
import { jobs, verdict } from '../src/networks/jobs'
import { newSession, type as line, type Session } from '../src/networks/session'

const job = (id: string) => jobs.find((j) => j.id === id)!
/** Each block of lines starts with the device's name and a colon. Routers and switches are put in configuration mode, and saved at the end. */
function typed(id: string, text: string, round = 0, save = true) {
  let session: Session = newSession(job(id).start(round), job(id).at)
  const out: string[] = [], enter = (one: string) => { const next = line(session, one); session = next.session; out.push(`${session.at}> ${one}`, ...next.out) }
  const leave = () => { if (session.world.nodes[session.at].kind !== 'host') { enter('end'); if (save) enter('write memory') } }
  for (const one of text.trim().split('\n').map((l) => l.trim()).filter(Boolean)) {
    const at = /^(\w+):$/.exec(one)?.[1]
    if (at) { leave(); session = { ...session, at }; if (session.world.nodes[at].kind !== 'host') enter('configure terminal') } else enter(one)
  }
  leave()
  const failed = job(id).tasks.filter((t) => !t.ok(session.world)).map((t) => t.name)
  return { session, out: out.join('\n'), failed, how: verdict(job(id), session.world) }
}
function solves(id: string, text: string, round = 0) {
  const result = typed(id, text, round)
  expect(result.out).not.toMatch(/^%(?! OSPF: R| Access VLAN does not exist)|\^$|command not found/m)
  expect(result.failed, result.out).toEqual([])
  return result
}
/** Passes everything but these. */
const falls = (id: string, text: string, names: RegExp[], round = 0, save = true) => {
  const { failed, out } = typed(id, text, round, save)
  for (const name of names) expect(failed.some((f) => name.test(f)), `${name} should fail, failed: ${failed.join(' | ') || 'nothing'}\n${out}`).toBe(true)
  expect(failed.length, `failed: ${failed.join(' | ')}`).toBe(names.length)
}

test('every job starts unfinished, and is listed', () => {
  expect(jobs.map((j) => j.id)).toEqual(catalog.map((c) => c.id))
  for (const j of jobs) for (let round = 0; round < 4; round++) {
    const w = j.start(round)
    expect(verdict(j, w), `${j.id} ${round}`).toBe('broken')
    // What is not done yet has an explanation, and nothing on the page fails to be written.
    for (const t of j.tasks) if (!t.ok(w)) expect(typeof t.why === 'string' ? t.why : t.why(w)).not.toBe('')
    expect(j.ticket(w).join() + JSON.stringify(j.sheet(w)) + JSON.stringify(j.sights(w))).not.toContain('undefined')
  }
})

/* Access lists. */

const rulesRound = [{ label: 40, gone: 24, admin: 16 }, { label: 52, gone: 20, admin: 32 }, { label: 58, gone: 28, admin: 48 }]
const parts = (round: number) => {
  const { label, gone, admin } = rulesRound[round], left = [16, 20, 24, 28].filter((n) => n !== gone)
  return {
    label: `core:\nip access-list extended HALL-IN\n5 permit tcp host 10.20.30.${label} host 192.0.2.70 eq 8443\n6 permit udp host 10.20.30.${label} host 192.0.2.72 eq 123\nip access-list extended SERVERS-IN\npermit udp host 192.0.2.72 eq 123 host 10.20.30.${label}`,
    gone: `ip access-list extended INTERNET-IN\n12 deny ip 198.51.100.${gone} 0.0.0.3 host 192.0.2.70`,
    split: `ip access-list extended INTERNET-IN\nno permit tcp 198.51.100.16 0.0.0.15 host 192.0.2.70 eq 22\nno permit tcp 198.51.100.16 0.0.0.15 host 192.0.2.70 eq 8443\n${left.map((n) => `permit tcp 198.51.100.${n} 0.0.0.3 host 192.0.2.70 eq 22 8443`).join('\n')}`,
    servers: `ip access-list extended OFFICE-IN\nno permit tcp 10.20.10.0 0.0.0.255 192.0.2.64 0.0.0.31 eq 22\npermit tcp 10.20.10.${admin} 0.0.0.7 192.0.2.64 0.0.0.31 eq 22`,
    vty: `access-list 10 permit 10.20.10.${admin} 0.0.0.7\nline vty 0 4\naccess-class 10 in`,
    lines: `ip access-list extended OFFICE-IN\nno permit tcp 10.20.10.0 0.0.0.255 host 10.20.10.1 eq 22\npermit tcp 10.20.10.${admin} 0.0.0.7 host 10.20.10.1 eq 22\nip access-list extended INTERNET-IN\nno permit tcp 198.51.100.16 0.0.0.15 host 203.0.113.2 eq 22`,
  }
}
const joined = (...text: string[]) => text.join('\n')

test('access lists: two ways, every round', () => {
  for (let round = 0; round < 3; round++) {
    const p = parts(round)
    solves('rules', joined(p.label, p.gone, p.servers, p.vty), round)
    solves('rules', joined(p.label, p.split, p.servers, p.lines), round)
  }
})
test('access lists: half-right answers are refused', () => {
  const p = parts(0)
  const without = (part: string, text: string) => joined(p.label === part ? text : p.label, p.gone === part ? text : p.gone, p.servers === part ? text : p.servers, p.vty === part ? text : p.vty)
  falls('rules', without(p.label, p.label.replace('5 permit', 'permit')), [/label printer does/, /saved/])
  falls('rules', without(p.label, p.label.split('\n').slice(0, 4).join('\n')), [/label printer does/, /saved/])
  falls('rules', without(p.label, p.label.replaceAll('host 10.20.30.40', '10.20.30.32 0.0.0.31')), [/nothing else/, /opened/, /saved/])
  falls('rules', without(p.label, 'core:\nip access-list extended HALL-IN\n5 permit ip host 10.20.30.40 any\nip access-list extended SERVERS-IN\npermit udp host 192.0.2.72 eq 123 host 10.20.30.40'), [/nothing else/, /saved/])
  falls('rules', without(p.label, 'core:\nno ip access-list extended HALL-IN'), [/nothing else/, /opened/, /saved/, /label printer does/])
  falls('rules', without(p.gone, p.gone.replace('12 deny', 'deny')), [/Norden/, /saved/])
  falls('rules', without(p.gone, p.gone.replace('0.0.0.3', '0.0.0.7')), [/other suppliers/, /saved/])
  falls('rules', without(p.gone, p.gone.replace('ip 198.51.100.24 0.0.0.3 host 192.0.2.70', 'ip 198.51.100.24 0.0.0.3 any').replace('12', '5')), [/as before/, /saved/])
  falls('rules', without(p.gone, p.gone.replace('198.51.100.24 0.0.0.3', 'host 198.51.100.25')), [/Norden/, /saved/])
  falls('rules', without(p.servers, 'ip access-list extended OFFICE-IN\n5 permit tcp 10.20.10.16 0.0.0.7 192.0.2.64 0.0.0.31 eq 22'), [/servers over SSH/, /saved/])
  falls('rules', without(p.servers, 'ip access-list extended OFFICE-IN\n5 deny tcp any 192.0.2.64 0.0.0.31 eq 22'), [/servers over SSH/, /saved/])
  falls('rules', without(p.vty, p.lines.split('\n').slice(0, 3).join('\n')), [/CORE over SSH/, /saved/])
  falls('rules', without(p.vty, 'line vty 0 4\ntransport input none'), [/CORE over SSH/, /saved/])
  falls('rules', joined(p.label, p.gone, p.servers, p.vty), [/saved/], 0, false)
})

/* NAT. */

const publishRound = [{ ip: '203.0.113.18', gateway: '203.0.113.17', mask: '255.255.255.248', inside: '8443', udp: '51820' }, { ip: '203.0.113.42', gateway: '203.0.113.41', mask: '255.255.255.252', inside: '4433', udp: '51900' }, { ip: '203.0.113.105', gateway: '203.0.113.110', mask: '255.255.255.240', inside: '10443', udp: '51000' }]
const farm = (round: number) => {
  const v = publishRound[round]
  return {
    outside: `gate:\ninterface g0/0\nip address ${v.ip} ${v.mask}\nip nat outside\nno shutdown\nexit\nip route 0.0.0.0 0.0.0.0 ${v.gateway}`,
    inside: 'interface g0/1\nip nat inside\ninterface g0/2\nip nat inside\ninterface g0/3\nip nat inside\naccess-list 1 permit 192.168.0.0 0.0.255.255\nip nat inside source list 1 interface g0/0 overload',
    publish: `ip nat inside source static tcp 192.168.20.10 ${v.inside} interface g0/0 443\nip nat inside source static udp 192.168.20.12 51820 interface g0/0 ${v.udp}`,
    guests: 'ip access-list extended GUESTS\ndeny ip any 192.168.0.0 0.0.255.255\npermit ip any any\ninterface g0/3\nip access-group GUESTS in',
    vty: 'access-list 10 permit 192.168.10.0 0.0.0.255\nline vty 0 4\naccess-class 10 in',
    fence: `ip access-list extended OUTSIDE\npermit tcp any host ${v.ip} eq 443\npermit udp any host ${v.ip} eq ${v.udp}\npermit tcp any host ${v.ip} established\npermit udp host 198.51.100.53 eq 53 host ${v.ip}\npermit icmp any any echo-reply\ninterface g0/0\nip access-group OUTSIDE in\nip access-list extended GUESTS\n5 deny tcp any host ${v.ip} eq 22`,
  }
}
test('one address: two ways, every round', () => {
  for (let round = 0; round < 3; round++) {
    const f = farm(round), v = publishRound[round]
    solves('publish', joined(f.outside, f.inside, f.publish, f.guests, f.vty), round)
    solves('publish', joined(f.outside, 'interface range', '').split('interface range')[0] + joined(f.inside.replace('interface g0/0 overload', 'pool OUT overload').replace('ip nat inside source', `ip nat pool OUT ${v.ip} ${v.ip} netmask ${v.mask}\nip nat inside source`), f.publish.replaceAll('interface g0/0', v.ip), f.guests, f.fence), round)
  }
})
test('one address: half-right answers are refused', () => {
  const f = farm(0), all = (change: Partial<typeof f>) => { const p = { ...f, fence: '', ...change }; return joined(p.outside, p.inside, p.publish, p.guests, p.vty, p.fence) }
  falls('publish', all({ outside: f.outside.replace(/\nexit.*$/s, '\nexit') }), [/office/i, /guests go/i, /shop/i, /tunnel/i, /saved/])
  falls('publish', all({ inside: f.inside.replace('192.168.0.0 0.0.255.255', '192.168.10.0 0.0.0.255') }), [/Guests go/, /saved/, /office and the servers/i])
  falls('publish', all({ inside: f.inside.replace(' overload', '').replace('interface g0/3\nip nat inside\n', '') }), [/Guests go/, /saved/])
  falls('publish', all({ publish: 'ip nat inside source static 192.168.20.10 203.0.113.18' }), [/shop/, /tunnel/, /Nothing else/, /saved/])
  falls('publish', all({ publish: f.publish.replace('8443', '443') }), [/shop/, /saved/])
  falls('publish', all({ publish: f.publish.replace(/udp/g, 'tcp') }), [/tunnel/, /saved/])
  falls('publish', all({ guests: '' }), [/Guests see/, /saved/])
  falls('publish', all({ guests: f.guests.replace('permit ip any any', 'permit tcp any any') }), [/Guests go/, /saved/])
  falls('publish', all({ vty: '' }), [/Nothing else/, /Guests see/, /saved/])
  falls('publish', all({ vty: '', fence: 'ip access-list extended OUTSIDE\ndeny tcp any any eq 22\npermit ip any any\ninterface g0/0\nip access-group OUTSIDE in' }), [/Guests see/, /saved/])
  falls('publish', all({ vty: 'ip access-list extended GUESTS\n5 deny tcp any host 203.0.113.18 eq 22', fence: 'ip access-list extended OUTSIDE\npermit tcp any any eq 443\npermit udp any any eq 51820\npermit tcp any eq 443 any\npermit udp any eq 53 any\npermit icmp any any\npermit tcp any any established\ninterface g0/0\nip access-group OUTSIDE in' }), [/Nothing else/, /saved/])
  falls('publish', all({ fence: f.fence.replace(/permit udp host 198.*\n/, '').replace(/ip access-list extended GUESTS[\s\S]*$/, '') }), [/office/i, /Guests go/, /saved/])
  falls('publish', all({}).replaceAll('interface g0/3\nip access-group GUESTS in', 'interface g0/3\nip access-group GUESTS in\nshutdown'), [/Guests go/, /saved/])
})

/* The tunnel. */

const tunnelRound = [{ hq: '203.0.113.10', branch: '198.51.100.10', key: 'quiet-Harbour-41-lamp', hash: 'sha256', group: '19' }, { hq: '203.0.113.26', branch: '198.51.100.26', key: 'seven-Copper-kites-08', hash: 'sha384', group: '20' }, { hq: '203.0.113.42', branch: '198.51.100.42', key: 'Winter-tide-63-basket', hash: 'sha512', group: '21' }]
const fixes = [
  'crypto ikev2 keyring BRANCH\npeer BRANCH\naddress 198.51.100.10\nexit\nexit\ncrypto ipsec transform-set BRANCH esp-aes 256 esp-sha256-hmac\nip route 10.60.0.0 255.255.255.0 10.255.0.2',
  'interface tunnel0\ntunnel destination 198.51.100.26\ncrypto ikev2 proposal BRANCH\ngroup 20\ncrypto ipsec profile BRANCH\nset pfs group20',
  'crypto ikev2 keyring BRANCH\npeer BRANCH\npre-shared-key Winter-tide-63-basket\ncrypto ikev2 profile BRANCH\nmatch identity remote address 198.51.100.42 255.255.255.255\nno ip route 10.60.0.0 255.255.255.0 203.0.113.41\nip route 10.60.0.0 255.255.255.0 Tunnel0',
]
const joinedSites = (round: number) => {
  const v = tunnelRound[round]
  return {
    hq: `hq:\n${fixes[round]}`, hqList: `ip access-list extended OUTSIDE-IN\npermit udp host ${v.branch} eq 500 host ${v.hq} eq 500\npermit esp host ${v.branch} host ${v.hq}`,
    crypto: `branch:\ncrypto ikev2 proposal P\nencryption aes-cbc-256\nintegrity ${v.hash}\ngroup ${v.group}\ncrypto ikev2 policy P\nproposal P\ncrypto ikev2 keyring K\npeer HQ\naddress ${v.hq}\npre-shared-key ${v.key}\ncrypto ikev2 profile I\nmatch identity remote address ${v.hq} 255.255.255.255\nauthentication local pre-share\nauthentication remote pre-share\nkeyring local K`,
    set: `crypto ipsec transform-set T esp-aes 256 esp-sha256-hmac\nmode tunnel\ncrypto ipsec profile S\nset transform-set T\nset ikev2-profile I\nset pfs group${v.group}`,
    face: `interface tunnel 0\nip address 10.255.0.2 255.255.255.252\ntunnel source g0/0\ntunnel mode ipsec ipv4\ntunnel destination ${v.hq}\ntunnel protection ipsec profile S`,
    route: 'ip route 10.50.0.0 255.255.255.0 10.255.0.1', list: 'ip access-list extended OUTSIDE-IN\npermit udp any any eq 500\npermit esp any any',
  }
}
test('tunnel: two ways, every round', () => {
  for (let round = 0; round < 3; round++) {
    const t = joinedSites(round)
    solves('tunnel', joined(...Object.values(t)), round)
    solves('tunnel', joined(...Object.values({ ...t, route: 'router ospf 1\nnetwork 10.0.0.0 0.255.255.255 area 0\npassive-interface g0/1', hqList: `${t.hqList}\n${round === 1 ? 'no ip route 10.60.0.0 255.255.255.0 10.255.0.2' : round === 2 ? 'no ip route 10.60.0.0 255.255.255.0 Tunnel0' : 'no ip route 10.60.0.0 255.255.255.0 10.255.0.2'}\nrouter ospf 1\nnetwork 10.0.0.0 0.255.255.255 area 0\npassive-interface g0/1` })), round)
  }
})
test('tunnel: half-right answers are refused', () => {
  const t = joinedSites(0), all = (change: Partial<typeof t>) => joined(...Object.values({ ...t, ...change }))
  const down = [/reach each other/, /encrypted/, /sheet/, /saved/]
  falls('tunnel', all({ hq: t.hq.split('\nip route')[0] }), [/reach each other/, /encrypted/, /saved/])
  falls('tunnel', all({ hqList: '' }), down)
  falls('tunnel', all({ list: 'ip access-list extended OUTSIDE-IN\npermit udp any any eq 500' }), down)
  falls('tunnel', all({ list: 'ip access-list extended OUTSIDE-IN\npermit ip any any' }), [/from outside/, /saved/])
  // Bent until it fits: the branch takes over the head office's weaker check, or both use an old group.
  falls('tunnel', all({ hq: t.hq.replace(' esp-sha256-hmac', ' esp-sha-hmac'), set: t.set.replace('esp-sha256-hmac', 'esp-sha-hmac') }), [/sheet/, /saved/])
  falls('tunnel', all({ crypto: t.crypto.replace('group 19', 'group 19 2') }), [/sheet/, /saved/])
  falls('tunnel', all({ crypto: t.crypto.replace('group 19', 'group 14') }), down)
  falls('tunnel', all({ crypto: t.crypto.replace('quiet', 'Quiet') }), down)
  falls('tunnel', all({ hq: `${t.hq}\ninterface tunnel0\nno tunnel protection ipsec profile BRANCH\nno tunnel mode ipsec ipv4`, face: t.face.replace('\ntunnel protection ipsec profile S', '').replace('\ntunnel mode ipsec ipv4', ''), list: 'ip access-list extended OUTSIDE-IN\npermit gre any any', hqList: 'ip access-list extended OUTSIDE-IN\npermit gre any any' }), [/encrypted/, /sheet/, /saved/])
  falls('tunnel', all({ route: 'no ip route 0.0.0.0 0.0.0.0 198.51.100.9\nip route 203.0.113.10 255.255.255.255 198.51.100.9\nip route 0.0.0.0 0.0.0.0 10.255.0.1' }), [/own line/, /saved/])
})

/* The ring. */

const south = `south:\ninterface lo0\nip address 10.0.0.3 255.255.255.255\ninterface g0/0\nip address 10.3.10.1 255.255.255.0\nno shut\ninterface g0/1\nip address 10.0.23.2 255.255.255.252\nip ospf cost 100\nno shut\ninterface g0/2\nip address 10.0.13.2 255.255.255.252\nno shut
router ospf 1\nnetwork 10.0.0.0 0.255.255.255 area 0\npassive-interface g0/0`
const radio = 'interface g0/2\nip ospf cost 100'
const repairs = [
  { hq: 'hq:\nrouter ospf 1\ndefault-information originate', north: 'north:\nrouter ospf 1\nnetwork 10.0.12.0 0.0.0.3 area 0' },
  { hq: 'hq:\nrouter ospf 1\npassive-interface g0/0', north: 'north:\nrouter ospf 1\nno passive-interface g0/2\ninterface g0/1\nno ip ospf hello-interval' },
  { hq: 'hq:\nrouter ospf 1\nnetwork 10.0.13.0 0.0.0.3 area 0', north: 'north:\nrouter ospf 1\nrouter-id 10.0.0.2\ninterface g0/1\nno ip mtu\ndo clear ip ospf process' },
]
test('ring: two ways, every round', () => {
  repairs.forEach((r, round) => {
    solves('ring', joined(r.hq, r.north, radio, south), round)
    // Written on the interfaces, closed by default, and with a cost only just high enough.
    solves('ring', joined(r.hq, r.north, 'interface g0/2\nip ospf cost 3', `south:\ninterface lo0\nip address 10.0.0.3 255.255.255.255\nip ospf 7 area 0\ninterface g0/0\nip address 10.3.10.1 255.255.255.0\nip ospf 7 area 0\nno shut\ninterface g0/1\nip address 10.0.23.2 255.255.255.252\nip ospf 7 area 0\nip ospf cost 3\nno shut\ninterface g0/2\nip address 10.0.13.2 255.255.255.252\nip ospf 7 area 0\nno shut\nrouter ospf 7\npassive-interface default\nno passive-interface g0/1\nno passive-interface g0/2`), round)
  })
})
test('ring: half-right answers are refused', () => {
  const [r0, r1, r2] = repairs
  falls('ring', joined(r0.hq, r0.north, south.replace('\nip ospf cost 100', '')), [/only the spare/, /saved/])
  falls('ring', joined(r0.hq, r0.north, south), [/only the spare/, /saved/])
  falls('ring', joined(r0.north, radio, south), [/online/, /one line/, /only the spare/, /saved/])
  falls('ring', joined(r0.hq, 'north:', radio, south), [/one line/, /only the spare/, /saved/])
  falls('ring', joined(r0.hq, r0.north, radio, south.replace('\npassive-interface g0/0', '')), [/strange router/, /saved/])
  falls('ring', joined(r1.hq, r1.north.replace('\nno passive-interface g0/2', ''), radio, south), [/one line/, /saved/], 1)
  falls('ring', joined(r1.north, radio, south), [/strange router/, /saved/], 1)
  // A new id is taken at once while there are no neighbours yet, so the router need not be asked to.
  solves('ring', joined(r2.hq, r2.north.replace('\ndo clear ip ospf process', ''), radio, south), 2)
  // Fixed routes reach everything until a line fails.
  falls('ring', joined(r0.hq, r0.north, radio, south.split('router ospf')[0], 'ip route 0.0.0.0 0.0.0.0 10.0.13.1\nhq:\nip route 10.3.10.0 255.255.255.0 10.0.13.2\nrouter ospf 1\nredistribute static subnets'), [/one line/, /saved/])
})

/* Two providers. */

const bgpRound = [{ us: 64496, a: 64500, b: 64501, fix: 'neighbor 203.0.113.1 remote-as 64500' }, { us: 64499, a: 64505, b: 64502, fix: 'exit\nno ip prefix-list OURS\nip prefix-list OURS permit 192.0.2.0/24' }, { us: 64497, a: 64503, b: 64508, fix: 'no network 192.0.2.0 mask 255.255.255.128\nno network 192.0.2.128 mask 255.255.255.128\nnetwork 192.0.2.0 mask 255.255.255.0\nno neighbor 203.0.113.1 shutdown' }]
const twice = (round: number) => {
  const v = bgpRound[round], bgp = `router bgp ${v.us}`
  return {
    fix: `edge:\nip route 192.0.2.0 255.255.255.0 null0\n${bgp}\n${v.fix}`, second: `${bgp}\nneighbor 198.51.100.1 remote-as ${v.b}`,
    filter: `ip as-path access-list 1 permit ^$\n${bgp}\nneighbor 203.0.113.1 filter-list 1 out\nneighbor 198.51.100.1 filter-list 1 out`,
    prefer: `route-map A-IN permit 10\nset local-preference 200\nroute-map B-OUT permit 10\nset as-path prepend ${v.us} ${v.us}\n${bgp}\nneighbor 203.0.113.1 route-map A-IN in\nneighbor 198.51.100.1 route-map B-OUT out`, clear: 'do clear ip bgp * soft',
  }
}
test('providers: two ways, every round', () => {
  for (let round = 0; round < 3; round++) {
    const p = twice(round), v = bgpRound[round]
    solves('providers', joined(...Object.values(p)), round)
    solves('providers', joined(p.fix, p.second, `ip prefix-list MINE seq 5 permit 192.0.2.0/24\nroute-map TO-A permit 10\nmatch ip address prefix-list MINE\nroute-map TO-B permit 10\nmatch ip address prefix-list MINE\nset as-path prepend ${v.us} ${v.us} ${v.us}\nrouter bgp ${v.us}\nneighbor 203.0.113.1 route-map TO-A out\nneighbor 198.51.100.1 route-map TO-B out\nneighbor 203.0.113.1 weight 500`, 'do clear ip bgp *'), round)
  }
})
test('providers: half-right answers are refused', () => {
  const p = twice(0), all = (change: Partial<typeof p>) => joined(...Object.values({ ...p, ...change }))
  const EVERY = [/connected/, /provider can fail/, /leaves through/, /arrives through/, /own network/, /saved/]
  falls('providers', all({ fix: p.fix.replace('ip route 192.0.2.0 255.255.255.0 null0\n', '') }), EVERY)
  falls('providers', all({ second: '', filter: p.filter.replace(/\nneighbor 198.*$/, ''), prefer: p.prefer.replace(/\nneighbor 198.*$/, '') }), [/provider can fail/, /saved/])
  falls('providers', all({ filter: '' }), [/own network/, /saved/])
  falls('providers', all({ prefer: p.prefer.replace('\nneighbor 198.51.100.1 route-map B-OUT out', '') }), [/arrives through/, /saved/])
  falls('providers', all({ prefer: p.prefer.replace('\nneighbor 203.0.113.1 route-map A-IN in', '').replace('prepend 64496 64496', 'prepend 64496') }), [/leaves through/, /saved/])
  falls('providers', all({ clear: '' }), [/leaves through/, /arrives through/, /own network/])
  falls('providers', all({ fix: `${p.fix}\nnetwork 192.0.2.0 mask 255.255.255.128` }), [/own network/, /saved/])
  falls('providers', all({ prefer: `${p.prefer}\nip prefix-list NONE deny 0.0.0.0/0 le 32\nrouter bgp 64496\nneighbor 198.51.100.1 prefix-list NONE out` }), [/provider can fail/, /saved/])
})

/* VLANs and trunks. */

const floorsRound = [{ studio: 10, accounts: 20, servers: 30, block: '10.44' }, { studio: 110, accounts: 120, servers: 130, block: '172.20' }, { studio: 15, accounts: 25, servers: 99, block: '192.168' }]
const moveIn = (round: number) => {
  const v = floorsRound[round]
  return {
    repair: [`sw2:\ninterface g0/3\nswitchport access vlan ${v.studio}`, `sw1:\ninterface g0/2\nswitchport trunk allowed vlan add ${v.studio}\nswitchport trunk allowed vlan remove ${v.servers}`, `r1:\ninterface g0/0.${v.studio}\nencapsulation dot1q ${v.studio}`][round],
    down: `sw1:\nvlan ${v.accounts}\nname ACCOUNTS\ninterface g0/4\nswitchport mode access\nswitchport access vlan ${v.accounts}\ninterface range g0/1 - 2\nswitchport trunk allowed vlan add ${v.accounts}`,
    up: `sw2:\nvlan ${v.accounts}\ninterface g0/4\nswitchport mode access\nswitchport access vlan ${v.accounts}\ninterface g0/1\nswitchport trunk allowed vlan add ${v.accounts}`,
    route: `r1:\ninterface g0/0.${v.accounts}\nencapsulation dot1q ${v.accounts}\nip address ${v.block}.${v.accounts}.1 255.255.255.0`,
    // The same network carried without a tag instead: the native VLAN, on every trunk, with its gateway on the port itself.
    native: `r1:\ninterface g0/0\nip address ${v.block}.${v.accounts}.1 255.255.255.0\nsw1:\ninterface range g0/1 - 2\nswitchport trunk native vlan ${v.accounts}\nsw2:\ninterface g0/1\nswitchport trunk native vlan ${v.accounts}`,
    tagged: `r1:\ninterface g0/0.${v.accounts}\nencapsulation dot1q ${v.accounts} native\nip address ${v.block}.${v.accounts}.1 255.255.255.0\nsw1:\ninterface range g0/1 - 2\nswitchport trunk native vlan ${v.accounts}\nsw2:\ninterface g0/1\nswitchport trunk native vlan ${v.accounts}`,
  }
}
test('VLANs: four ways, every round', () => {
  for (let round = 0; round < 3; round++) {
    const m = moveIn(round), v = floorsRound[round]
    solves('floors', joined(m.repair, m.down, m.up, m.route), round)
    solves('floors', joined(m.repair, m.down, m.up, m.native), round)
    solves('floors', joined(m.repair, m.down, m.up, m.tagged), round)
    // A list written out in full, and other numbers for the subinterface.
    solves('floors', joined(m.repair, m.down.replace(`allowed vlan add ${v.accounts}`, `allowed vlan ${v.studio},${v.accounts},${v.servers}`) + `\ninterface g0/2\nswitchport trunk allowed vlan ${v.studio},${v.accounts}`, m.up.replace(`allowed vlan add ${v.accounts}`, `allowed vlan ${v.studio},${v.accounts}`), m.route.replace(`g0/0.${v.accounts}`, 'g0/0.7')), round)
  }
})
test('VLANs: half-right answers are refused', () => {
  const m = moveIn(0), all = (change: Partial<typeof m>) => { const p = { ...m, ...change }; return joined(p.repair, p.down, p.up, p.route) }
  const noAccounts = [/Accounts works/, /reach each other/, /saved/]
  falls('floors', all({ repair: '' }), [/Studio works/, /reach each other/, /saved/])
  falls('floors', all({ route: '' }), [/Accounts works/, /reach each other/, /saved/])
  // Without "add" the new list takes the place of the old one.
  falls('floors', all({ down: m.down.replace('allowed vlan add', 'allowed vlan') }), [/Studio works/, /Accounts works/, /reach each other/, /saved/])
  falls('floors', all({ up: m.up.split('\ninterface g0/1')[0] }), noAccounts)
  falls('floors', all({ down: m.down.split('\ninterface range')[0] }), noAccounts)
  falls('floors', all({ down: `${m.down}\nswitchport trunk allowed vlan all` }), [/links carry/, /saved/])
  // A desk port left as a trunk gets the PC online, and lets it choose its network.
  falls('floors', all({ up: `${m.up}\ninterface g0/4\nswitchport mode trunk\nswitchport trunk native vlan 20` }), [/port gives no other/, /saved/])
  falls('floors', all({}), [/saved/], 0, false)
})

/* The second cable. */

const vlanOf = [10, 140, 35]
const spare = (round: number, { bundle = ['active', 'active'], root = 'priority 4096', guard = 'switchport port-security mac-address sticky', extra = '' } = {}) => {
  const vlan = vlanOf[round]
  const desks = (ports: string) => `interface range ${ports}\nswitchport mode access\n${guard}\nswitchport port-security`
  const pair = (mode: string) => `interface range g0/1 - 2\nchannel-group 1 mode ${mode}`
  // The old address on Desk 2 has to go before the port learns the new computer.
  const old = round === 0 ? 'interface g0/5\nno switchport port-security mac-address sticky 0200.4c00.00a7\nshutdown\nno shutdown\n' : ''
  return `swa:\n${bundle[0] ? pair(bundle[0]) : ''}\n${old}${desks('g0/4 - 5')}\ncore:\n${bundle[1] ? pair(bundle[1]) : ''}\nspanning-tree vlan 1,${vlan} ${root}\nswb:\n${desks('g0/3 - 4')}\n${extra}`
}

test('the second cable: several ways, every round', () => {
  for (let round = 0; round < 3; round++) {
    solves('spare', spare(round), round)
    // A bundle without LACP, the root chosen by name, and another violation action.
    solves('spare', spare(round, { bundle: ['on', 'on'], root: 'root primary', guard: 'switchport port-security violation restrict\nswitchport port-security mac-address sticky' }), round)
    solves('spare', spare(round, { bundle: round === 1 ? ['passive', 'active'] : ['active', 'passive'] }), round)
  }
})
test('the second cable: half-right answers are refused', () => {
  falls('spare', spare(0, { bundle: ['', ''] }), [/work as one/, /saved/])
  // Neither end asks, so the ports stay out of use and floor 1 has only the way over floor 2.
  falls('spare', spare(0, { bundle: ['passive', 'passive'] }), [/work as one/, /straight/, /cable can fail/, /saved/])
  falls('spare', spare(0, { root: 'priority 32768' }), [/straight/, /saved/])
  falls('spare', spare(0, { guard: 'description desk' }), [/only its computer/, /saved/])
  falls('spare', spare(0, { guard: 'switchport port-security maximum 2\nswitchport port-security mac-address sticky' }), [/only its computer/, /saved/])
  falls('spare', spare(0, { extra: 'swb:\nno spanning-tree vlan 1,10' }), [/Loop protection/, /saved/])
  falls('spare', spare(0), [/only its computer/, /saved/], 0, false)
})

/* Three zones. */

const edgeRounds = [{ lan: '10.30.10', port: 8443 }, { lan: '10.44.20', port: 9443 }, { lan: '172.25.8', port: 5666 }]
const edge = (round: number, o: { fix?: string; partner?: string; admin?: string; log?: string; dns?: string; more?: string } = {}) => {
  const { lan, port } = edgeRounds[round]
  const fix = o.fix ?? ['class-map type inspect match-any STAFF-WEB\nexit', 'class-map type inspect match-any STAFF-WEB\nmatch protocol https\nexit', 'policy-map type inspect STAFF-OUT\nclass type inspect STAFF-WEB\ninspect\nexit\nexit'][round]
  return `fw:
${fix}
zone security dmz
exit
interface g0/1
zone-member security dmz
exit
ip access-list extended PARTNER
permit tcp host 198.51.100.50 host 192.0.2.10 eq ${o.partner ?? port}
exit
ip access-list extended ADMIN
permit tcp ${o.admin ?? `host ${lan}.10`} host 192.0.2.10 eq 22
exit
class-map type inspect match-any SHOP
match protocol https
match access-group name PARTNER
exit
class-map type inspect match-any FROM-STAFF
match protocol https
match access-group name ADMIN
exit
class-map type inspect NAMES
match protocol dns
exit
policy-map type inspect PUBLIC
class type inspect SHOP
inspect
exit
class class-default
${o.log ?? 'drop log'}
exit
exit
policy-map type inspect STAFF-DMZ
class type inspect FROM-STAFF
inspect
exit
exit
policy-map type inspect LOOKUP
class type inspect NAMES
${o.dns ?? 'inspect'}
exit
exit
zone-pair security PUBLIC source outside destination dmz
service-policy type inspect PUBLIC
exit
zone-pair security MANAGE source inside destination dmz
service-policy type inspect STAFF-DMZ
exit
zone-pair security LOOKUP source dmz destination outside
service-policy type inspect LOOKUP
exit
${o.more ?? ''}`
}

test('three zones: more than one way, every round', () => {
  for (let round = 0; round < 3; round++) {
    solves('edge', edge(round), round)
    // Names passed in both directions without being tracked, each direction by a pair of its own.
    solves('edge', edge(round, { dns: 'pass', more: 'class-map type inspect match-all ANSWERS\nmatch protocol udp\nmatch access-group name FROM-DNS\nexit\nip access-list extended FROM-DNS\npermit udp host 198.51.100.80 eq 53 host 192.0.2.10\nexit\npolicy-map type inspect BACK\nclass type inspect ANSWERS\npass\nexit\nclass class-default\ndrop log\nexit\nexit\nzone-pair security PUBLIC source outside destination dmz\nservice-policy type inspect PUBLIC\nexit\npolicy-map type inspect PUBLIC\nclass type inspect ANSWERS\npass' }), round)
  }
})
test('three zones: half-right answers are refused', () => {
  const port = edgeRounds[0].port
  falls('edge', edge(0, { fix: '' }), [/use the web/, /saved/])
  falls('edge', edge(0, { partner: String(port + 1) }), [/partner/, /saved/])
  falls('edge', edge(0, { admin: '10.30.10.0 0.0.0.255' }), [/administrator/, /saved/])
  falls('edge', edge(0, { log: 'drop' }), [/logged/, /saved/])
  falls('edge', edge(0, { more: 'class-map type inspect match-any EVERY\nmatch protocol tcp\nmatch protocol udp\nexit\npolicy-map type inspect STAFF-OUT\nclass type inspect EVERY\ninspect' }), [/ruled out/, /saved/])
  falls('edge', edge(0), [/saved/], 0, false)
})

/* Other ways that a learner with some practice may well take. */

test('the second cable: other ways', () => {
  for (let round = 0; round < 3; round++) {
    const vlan = vlanOf[round]
    // Addresses written by hand, sticky ones cleared as a whole, and the floor switch raised so that the core wins.
    const desks = (ports: string[], macs: number[]) => ports.map((p, i) => `interface ${p}\nswitchport mode access\nswitchport port-security mac-address 0200.4c00.000${macs[i]}\nswitchport port-security`).join('\n')
    const clear = round === 0 ? 'interface g0/5\nno switchport port-security\ndo clear port-security sticky\nshutdown\nno shutdown\n' : ''
    const pair = (n: number) => `interface range g0/1-2\nchannel-group ${n} mode active`
    solves('spare', `swa:\n${pair(2)}\n${clear}exit\n${desks(['g0/4', 'g0/5'], [5, 6])}\nexit\nspanning-tree vlan 1,${vlan} priority 61440\ncore:\n${pair(1)}\nswb:\nspanning-tree vlan 1,${vlan} priority 61440\n${desks(['g0/3', 'g0/4'], [7, 8])}`, round)
  }
})
test('three zones: other ways', () => {
  for (let round = 0; round < 3; round++) {
    const { lan, port } = edgeRounds[round]
    // Classes of their own beside the broken one, access lists alone, other zone names and one switch for every drop.
    solves('edge', `fw:
ip inspect log drop-pkt
class-map type inspect match-any BROWSE
match protocol http
match protocol https
match protocol dns
exit
policy-map type inspect STAFF-OUT
no class type inspect STAFF-WEB
class type inspect BROWSE
inspect
exit
exit
zone security servers
exit
interface g0/1
zone-member security servers
exit
ip access-list extended PUBLIC-IN
permit tcp any host 192.0.2.10 eq 443
permit tcp host 198.51.100.50 host 192.0.2.10 eq ${port}
exit
ip access-list extended STAFF-IN
permit tcp ${lan}.0 0.0.0.255 host 192.0.2.10 eq 443
permit tcp host ${lan}.10 host 192.0.2.10 eq 22
exit
ip access-list extended LOOKUPS
permit udp host 192.0.2.10 any eq 53
exit
class-map type inspect PUBLIC-IN
match access-group name PUBLIC-IN
exit
class-map type inspect STAFF-IN
match access-group name STAFF-IN
exit
class-map type inspect LOOKUPS
match access-group name LOOKUPS
exit
policy-map type inspect A
class type inspect PUBLIC-IN
inspect
exit
exit
policy-map type inspect B
class type inspect STAFF-IN
inspect
exit
exit
policy-map type inspect C
class type inspect LOOKUPS
inspect
exit
exit
zone-pair security A source outside destination servers
service-policy type inspect A
exit
zone-pair security B source inside destination servers
service-policy type inspect B
exit
zone-pair security C source servers destination outside
service-policy type inspect C`, round)
  }
})

test('access lists: a filter for the router that is too wide, or lets in one admin only, is refused', () => {
  const p = parts(0)
  for (const vty of ['access-list 10 permit 10.20.10.16 0.0.0.15', 'access-list 10 permit 10.20.10.0 0.0.0.31', 'access-list 10 permit host 10.20.10.18'])
    falls('rules', joined(p.label, p.gone, p.servers, `${vty}\nline vty 0 4\naccess-class 10 in`), [/CORE over SSH/, /saved/])
})
test('VLANs: the name in the request is looked at', () => {
  const m = moveIn(0), text = (down: string) => joined(m.repair, down, m.up, m.route)
  falls('floors', text(m.down.replace('name ACCOUNTS\n', '')), [/Accounts works/, /saved/])
  falls('floors', text(m.down.replace('ACCOUNTS', 'SALES')), [/Accounts works/, /saved/])
})
test('VLANs: a link carries nothing that has no business on it', () => {
  const m = moveIn(0), v = floorsRound[0]
  falls('floors', joined(m.repair, m.down.replace(`add ${v.accounts}`, `add ${v.accounts},${v.servers}`), `${m.up}\nvlan ${v.servers}\ninterface g0/1\nswitchport trunk allowed vlan add ${v.servers}`, m.route), [/links carry/, /saved/])
})

test('VLANs: a computer\u2019s port that is not set to access is refused', () => {
  const m = moveIn(0)
  falls('floors', joined(m.repair, m.down.replace('switchport mode access\n', ''), m.up, m.route), [/port gives no other/, /saved/])
})
