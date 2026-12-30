/** A farm behind one public address: NAT, two published services, and a guest network. This file holds the solution. */
import { catalog } from './catalog'
import { addresses, box, configured, KNOCKS, on, pc, sight, task, wire, works, type Job, type Talk } from './job'
import { maskOf, numberOf, textOf } from './ip'
import { restarted, router, type World } from './model'
import { attempt, PING, reaches, tcp, udp } from './packets'

const rounds = [
  { ip: '203.0.113.18', gateway: '203.0.113.17', length: 29, inside: 8443, udp: 51820 },
  { ip: '203.0.113.42', gateway: '203.0.113.41', length: 30, inside: 4433, udp: 51900 },
  // The provider's side can have the last address of the block as well as the first.
  { ip: '203.0.113.105', gateway: '203.0.113.110', length: 28, inside: 10443, udp: 51000 },
]
const of = (w: { round: number }) => rounds[w.round % rounds.length]
const DNS = '198.51.100.53', TUNNEL = 51820

function start(round: number): World {
  const v = of({ round }), dns = { dns: numberOf(DNS) }
  const w: World = {
    round, names: { 'orchard.example': v.ip, 'news.example': '198.51.100.80', 'updates.example': '198.51.100.81' },
    nodes: {
      gate: box('GATE', ['0/0', '0/1', '0/2', '0/3'], { x: 390, y: 220 }),
      isp: box('Provider', ['0/0', '0/1'], { x: 390, y: 60 }, { theirs: true }),
      office: pc('Office PC', 'The office', '192.168.10.20/24', '192.168.10.1', { x: 90, y: 220 }, [on(445, 'files')], dns),
      shop: pc('Shop', 'Server', '192.168.20.10/24', '192.168.20.1', { x: 690, y: 170 }, [on(22, ''), on(80, 'Status page for staff'), on(v.inside, 'Orchard farm shop: apples, pears, cider')], dns),
      way: pc('Way in', 'Server for the farm’s own VPN', '192.168.20.12/24', '192.168.20.1', { x: 690, y: 270 }, [on(22, ''), on(TUNNEL, 'WireGuard', 'udp')], dns),
      guest: pc('Guest', 'A phone in the café', '192.168.30.55/24', '192.168.30.1', { x: 390, y: 380 }, [], dns),
      names: pc('Name server', 'The provider’s', `${DNS}/24`, '198.51.100.1', { x: 170, y: 40 }, [on(53, 'dns', 'udp')], { theirs: true }),
      news: pc('News', 'A website', '198.51.100.80/24', '198.51.100.1', { x: 600, y: 30 }, [on(80, 'News of the day'), on(443, 'News of the day')], { theirs: true }),
      customer: pc('Customer', 'Somebody at home', '198.51.100.200/24', '198.51.100.1', { x: 700, y: 92 }, [], dns),
    },
    wires: [wire('lan', 'Office', 'gate/0/1 office'), wire('servers', 'Servers', 'gate/0/2 shop way'), wire('cafe', 'Café', 'gate/0/3 guest'), wire('uplink', 'Internet line', 'gate/0/0 isp/0/0'), wire('out', 'Internet', 'isp/0/1 names news customer')],
  }
  // The provider's router knows no private addresses, as on the real internet.
  const isp = configured(w, 'isp', `interface g0/0\nip address ${v.gateway} ${mask(v.length)}\nno shutdown\ninterface g0/1\nip address 198.51.100.1 255.255.255.0\nno shutdown`)
  return configured(isp, 'gate', `
    interface g0/0\ndescription Internet line\ninterface g0/1\ndescription Office\nip address 192.168.10.1 255.255.255.0\nno shutdown
    interface g0/2\ndescription Servers\nip address 192.168.20.1 255.255.255.0\nno shutdown\ninterface g0/3\ndescription Guests in the cafe\nip address 192.168.30.1 255.255.255.0\nno shutdown`)
}
const mask = (length: number) => textOf(maskOf(length))

const ONLINE = (from: string): Talk[] => [[from, DNS, udp(53)], [from, 'news', tcp(443)], [from, 'news', tcp(80)], [from, 'news', PING]]
const shopOpen = (w: World) => reaches(w, 'customer', of(w).ip, tcp(443)) && attempt(w, 'customer', numberOf(of(w).ip)!, tcp(443)).there.arrived === 'shop'
const tunnelOpen = (w: World) => { const a = attempt(w, 'customer', numberOf(of(w).ip)!, udp(of(w).udp)); return a.how === 'open' && a.there.arrived === 'way' }
/** Everything a stranger could try, on every address the router has or answers for. */
function hidden(w: World) {
  const { ip } = of(w), targets = new Set([ip, ...addresses(w, 'gate'), '192.168.20.10', '192.168.20.12', '192.168.10.20', ...router(w, 'gate').running.nat.flatMap((n) => (n.kind === 'static' && n.global !== undefined ? [textOf(n.global)] : []))])
  return [...targets].every((to) => KNOCKS.every((k) => (to === ip && k.port === 443) || !reaches(w, 'customer', to, k)) && (to === ip || !reaches(w, 'customer', to, tcp(443))))
    && !reaches(w, 'customer', ip, tcp(of(w).inside)) && (of(w).udp === TUNNEL || !reaches(w, 'customer', ip, udp(TUNNEL)))
}
const guestsApart = (w: World) => (['office', 'shop', 'way'] as const).every((to) => [PING, tcp(22), tcp(80), tcp(445), tcp(of(w).inside), udp(TUNNEL)].every((f) => !reaches(w, 'guest', to, f)))
  && addresses(w, 'gate').every((ip) => !reaches(w, 'guest', ip, tcp(22)) && !reaches(w, 'guest', ip, tcp(23)))
const staff: Talk[] = [['office', 'shop', tcp(80)], ['office', 'shop', tcp(22)], ['office', 'way', tcp(22)], ['office', '192.168.10.1', tcp(22)]]
const inside = (w: World) => works(w, [...ONLINE('office'), ...ONLINE('shop'), ...ONLINE('way')])
const all = (w: World) => inside(w) && works(w, ONLINE('guest')) && shopOpen(w) && tunnelOpen(w) && works(w, staff) && hidden(w) && guestsApart(w)
const why = (w: World, from: string) => (reaches(w, from, DNS, udp(53)) ? 'Names are answered, but websites are not reached.' : reaches(w, from, 'news', tcp(443)) ? 'Websites answer, but the name server does not. Without it, no browser finds anything.' : `${w.nodes[from].name} gets no answer from outside yet.`)

export const publish: Job = {
  ...catalog.find((c) => c.id === 'publish')!, lesson: 'router-rules', at: 'gate', start,
  ticket: (w) => ['The orchard farm has its internet line since this morning. Its router GATE knows the networks inside, and nothing else yet.',
    'Everybody should get online: the office, the servers and the guests in the café. The provider gave us one public address, so they have to share it.',
    `Customers open https://orchard.example. It leads to our public address, port 443. The shop itself listens on port ${of(w).inside}.`,
    `The family works from home through the farm’s own VPN server. It listens on UDP ${TUNNEL}, and their phones are set to our public address, UDP ${of(w).udp}.`,
    'Nothing else may answer from outside. That includes the router, which I still want to reach over SSH from the office.',
    'Guests get the internet and nothing of ours, not even the router’s sign-in. Save it, because the power here is not good.'],
  sheet: (w) => { const v = of(w); return [['Our public address', `${v.ip}, mask ${mask(v.length)}`], ['Provider’s router', v.gateway], ['Name server', DNS], ['Office', '192.168.10.0/24, on Gi0/1'], ['Servers', '192.168.20.0/24, on Gi0/2'], ['Guests', '192.168.30.0/24, on Gi0/3'], ['Shop', `192.168.20.10, TCP ${v.inside}`], ['VPN server', `192.168.20.12, UDP ${TUNNEL}`]] },
  hints: [
    'Start with the line itself. Give Gi0/0 its address, switch it on, and ping the provider’s router from GATE. Then tell GATE where everything it does not know should go.',
    'NAT needs three things: which side of each interface is inside or outside, a list of who may share the address, and the rule that joins them. `overload` lets many share one address.',
    '`show ip nat translations` shows what was translated. If it stays empty after a ping from the office, one of the three parts is missing.',
    'A published service is a static rule for one port. The number customers use and the number the server listens on can differ.',
    'Try from the customer’s computer what a stranger would try. A filter that trusts whatever comes from port 443 or 53 trusts everybody, because a sender chooses that number.',
    'If you put an access list on the internet line, remember that it also sees every answer that comes back, and that NAT happens after it on the way in.',
  ],
  sights: (w) => [sight(w, 'Office PC opens a website', ['office', 'news', tcp(443)]), sight(w, 'Office PC looks up a name', ['office', DNS, udp(53)]), sight(w, 'Guest opens a website', ['guest', 'news', tcp(443)]), sight(w, 'Customer opens the shop', ['customer', of(w).ip, tcp(443)]),
    sight(w, 'Phone at home starts the VPN', ['customer', of(w).ip, udp(of(w).udp)]), sight(w, 'Stranger signs in to GATE', ['customer', of(w).ip, tcp(22)], false), sight(w, 'Guest opens the staff page', ['guest', 'shop', tcp(80)], false), sight(w, 'Guest signs in to GATE', ['guest', '192.168.30.1', tcp(22)], false)],
  tasks: [
    task('The office and the servers are online', inside, (w) => why(w, ['office', 'shop', 'way'].find((f) => !works(w, ONLINE(f)))!)),
    task('Guests go online', (w) => works(w, ONLINE('guest')), (w) => why(w, 'guest')),
    task('Customers reach the shop', shopOpen, 'From outside, port 443 of the public address does not lead to the shop yet.'),
    task('The family’s tunnel gets through', tunnelOpen, (w) => `From outside, UDP ${of(w).udp} of the public address does not lead to the VPN server yet.`),
    task('Staff still reach the servers and GATE', (w) => works(w, staff), 'From the office, a server’s own page or SSH to a server or to GATE no longer works.'),
    task('Nothing else answers from outside', hidden, 'A stranger still gets an answer on a port that nobody published. Try the router too, and try from an unusual source port.', true),
    task('Guests see nothing of ours', guestsApart, 'A guest still reaches the office, a server or the router’s sign-in on one of its addresses.', true),
    task('It is saved', (w) => all(restarted(w)), 'After a restart, not all of this is true. Finish the rest first, then save.'),
  ],
  after: ['Hiding the router can be done where people sign in (`access-class`) or at the line (an access list on Gi0/0). The first is short and covers every interface. The second also stops what nobody has thought of yet, but it has to let every answer back in.',
    'From inside, orchard.example does not lead to the shop with this kind of NAT. Farms and offices usually give the name its inside address on their own name server.'],
}
