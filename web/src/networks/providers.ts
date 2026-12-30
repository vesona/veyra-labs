/** A company on two providers with BGP: its own addresses on both, one preferred, and no way through for others. This file holds the solution. */
import { catalog } from './catalog'
import { box, configured, on, pc, sight, task, wire, works, type Job, type Talk } from './job'
import { net, numberOf } from './ip'
import { cut, host, restarted, type World } from './model'
import { attempt, PING, tcp } from './packets'
import { view } from './routes'

/** `left` is what the predecessor typed for the first provider, with a mistake in it. */
const rounds = [
  { us: 64496, a: 64500, b: 64501, far: 64510, left: 'network 192.0.2.0 mask 255.255.255.0\nneighbor 203.0.113.1 remote-as 64510' },
  { us: 64499, a: 64505, b: 64502, far: 64511, left: 'network 192.0.2.0 mask 255.255.255.0\nneighbor 203.0.113.1 remote-as 64505\nneighbor 203.0.113.1 prefix-list OURS out\nexit\nip prefix-list OURS permit 192.0.2.0/25' },
  { us: 64497, a: 64503, b: 64508, far: 64509, left: 'network 192.0.2.0 mask 255.255.255.128\nnetwork 192.0.2.128 mask 255.255.255.128\nneighbor 203.0.113.1 remote-as 64503\nneighbor 203.0.113.1 shutdown' },
]
const of = (w: { round: number }) => rounds[w.round % rounds.length]
const LINE = '255.255.255.252', OURS = net('192.0.2.0/24')

function start(round: number): World {
  const v = of({ round }), theirs = { theirs: true, look: true }
  const w: World = {
    round, names: {},
    nodes: {
      edge: box('EDGE', ['0/0', '0/1', '0/2', '0/3'], { x: 390, y: 270 }),
      a: box('ARDEN', ['0/0', '0/1', '0/2'], { x: 230, y: 160 }, theirs), b: box('BASIN', ['0/0', '0/1', '0/2'], { x: 550, y: 160 }, theirs), far: box('EXCHANGE', ['0/0', '0/1', '0/2'], { x: 390, y: 60 }, theirs),
      booking: pc('Booking', 'Our server', '192.0.2.10/25', '192.0.2.1', { x: 230, y: 380 }, [on(443, 'Ferry tickets')]),
      office: pc('Office PC', 'Our office', '192.0.2.140/25', '192.0.2.129', { x: 550, y: 380 }),
      traveller: pc('Traveller', 'Far away', '203.0.113.140/25', '203.0.113.129', { x: 170, y: 40 }),
      weather: pc('Weather', 'A website far away', '203.0.113.150/25', '203.0.113.129', { x: 610, y: 40 }, [on(443, 'Wind from the west')], { theirs: true }),
      harbour: pc('Harbour', 'A customer of ARDEN', '203.0.113.70/27', '203.0.113.65', { x: 70, y: 235 }, [on(443, 'Berths')]),
      hotel: pc('Hotel', 'A customer of BASIN', '198.51.100.70/27', '198.51.100.65', { x: 710, y: 235 }, [on(443, 'Rooms')]),
    },
    wires: [wire('servers', 'Servers', 'edge/0/2 booking'), wire('desks', 'Office', 'edge/0/3 office'),
      wire('linea', 'Line to ARDEN', 'edge/0/0 a/0/0', { line: true }), wire('lineb', 'Line to BASIN', 'edge/0/1 b/0/0', { line: true }),
      wire('afar', 'ARDEN’s own line', 'a/0/1 far/0/0', { line: true }), wire('bfar', 'BASIN’s own line', 'b/0/1 far/0/1', { line: true }),
      wire('alan', '', 'a/0/2 harbour'), wire('blan', '', 'b/0/2 hotel'), wire('farlan', 'Internet', 'far/0/2 traveller weather')],
  }
  // Providers take nothing smaller than a /24, and nobody's default route.
  const filter = 'ip prefix-list SANE deny 0.0.0.0/0\nip prefix-list SANE permit 0.0.0.0/0 le 24'
  const far = configured(w, 'far', `interface g0/0\nip address 203.0.113.10 ${LINE}\nno shutdown\ninterface g0/1\nip address 198.51.100.10 ${LINE}\nno shutdown\ninterface g0/2\nip address 203.0.113.129 255.255.255.128\nno shutdown
    router bgp ${v.far}\nbgp router-id 203.0.113.129\nnetwork 203.0.113.128 mask 255.255.255.128\nneighbor 203.0.113.9 remote-as ${v.a}\nneighbor 198.51.100.9 remote-as ${v.b}`)
  // BASIN has the lower id, so the exchange picks it when nothing else decides.
  const a = configured(far, 'a', `${filter}\ninterface g0/0\nip address 203.0.113.1 ${LINE}\nno shutdown\ninterface g0/1\nip address 203.0.113.9 ${LINE}\nno shutdown\ninterface g0/2\nip address 203.0.113.65 255.255.255.224\nno shutdown
    router bgp ${v.a}\nbgp router-id 203.0.113.65\nnetwork 203.0.113.64 mask 255.255.255.224\nneighbor 203.0.113.2 remote-as ${v.us}\nneighbor 203.0.113.2 prefix-list SANE in\nneighbor 203.0.113.10 remote-as ${v.far}`)
  const b = configured(a, 'b', `${filter}\ninterface g0/0\nip address 198.51.100.1 ${LINE}\nno shutdown\ninterface g0/1\nip address 198.51.100.9 ${LINE}\nno shutdown\ninterface g0/2\nip address 198.51.100.65 255.255.255.224\nno shutdown
    router bgp ${v.b}\nbgp router-id 198.51.100.65\nnetwork 198.51.100.64 mask 255.255.255.224\nneighbor 198.51.100.2 remote-as ${v.us}\nneighbor 198.51.100.2 prefix-list SANE in\nneighbor 198.51.100.10 remote-as ${v.far}`)
  return configured(b, 'edge', `
    interface g0/0\ndescription Line to ARDEN\nip address 203.0.113.2 ${LINE}\nno shutdown\ninterface g0/1\ndescription Line to BASIN\nip address 198.51.100.2 ${LINE}\nno shutdown
    interface g0/2\ndescription Servers\nip address 192.0.2.1 255.255.255.128\nno shutdown\ninterface g0/3\ndescription Office\nip address 192.0.2.129 255.255.255.128\nno shutdown
    router bgp ${v.us}\nbgp router-id 192.0.2.1\n${v.left}`)
}

const IN: Talk[] = [['traveller', 'booking', tcp(443)], ['harbour', 'booking', tcp(443)], ['hotel', 'booking', tcp(443)]]
const OUT: Talk[] = [['office', 'weather', tcp(443)], ['office', 'harbour', tcp(443)], ['office', 'hotel', tcp(443)], ['booking', 'weather', PING]]
const online = (w: World) => works(w, [...IN, ...OUT])
const whole = (w: World): World => ({ ...w, wires: w.wires.map((l) => ({ ...l, cut: false })) })
const FAIL = [['linea', 'The line to ARDEN fails'], ['lineb', 'The line to BASIN fails'], ['afar', 'ARDEN loses its own line'], ['bfar', 'BASIN loses its own line']] as const
/** What somebody else has lost cannot be made up for here: only what our two lines can still reach has to work. */
const stands = (w: World, line: string) => [false, true].every((silent) => {
  const later = cut(w, line, silent), mine = line.startsWith('line')
  return mine ? online(later) : works(later, [['traveller', 'booking', tcp(443)], ['office', 'weather', tcp(443)], ['harbour', 'booking', tcp(443)], ['hotel', 'booking', tcp(443)]])
})
const trip = (w: World, [from, to, flow]: Talk) => attempt(w, from, numberOf(to) ?? host(w, to).ip, flow)
/** Everything we send leaves over the first line, answers too. */
const leavesByA = (w: World) => online(w) && OUT.every((t) => trip(w, t).there.wires.includes('linea')) && IN.every((t) => trip(w, t).back!.wires.includes('linea'))
const arrivesByA = (w: World) => online(w) && trip(w, IN[0]).there.wires.includes('linea') && trip(w, OUT[0]).back!.wires.includes('linea')
/** What each provider hears from us, also while something is broken and we know other ways. */
const told = (w: World) => ([['a', '203.0.113.2'], ['b', '198.51.100.2']] as const).flatMap(([node, ip]) => view(w).bgp.told[node]?.[String(numberOf(ip))] ?? [])
const onlyOurs = (w: World) => [w, ...FAIL.map(([line]) => cut(w, line))].every((x) => told(x).every((p) => p.base === OURS.ip && p.length === OURS.length))
const all = (w: World) => online(w) && FAIL.every(([id]) => stands(w, id)) && leavesByA(w) && arrivesByA(w) && onlyOurs(w)
const mended = (ok: (w: World) => boolean) => (w: World) => ok(whole(w))
const EARLY = 'Not everybody is connected yet, so this cannot be judged.'

export const providers: Job = {
  ...catalog.find((c) => c.id === 'providers')!, lesson: 'routes-that-heal', at: 'edge', start,
  ticket: () => ['A ferry company sells its tickets online. When its line failed in July, nobody could book for a day. Now there is a second provider, and the company has its own addresses, 192.0.2.0/24.',
    'EDGE should speak BGP with both. Whoever wants to book reaches us over either, and so do we reach everybody. If a line or a provider fails, the other takes over by itself.',
    'ARDEN is fast and paid by the month. BASIN is slow and charges by the gigabyte. While ARDEN works, what we send leaves through it, and what comes from far away arrives through it.',
    'Announce our 192.0.2.0/24 as one network and nothing else. Above all, ARDEN and BASIN must never reach each other or anybody else through us.',
    'Somebody has tried the session with ARDEN already. It never worked. Save it when you are done.'],
  sheet: (w) => { const v = of(w); return [['Our AS', String(v.us)], ['Our addresses', '192.0.2.0/24, half for servers (Gi0/2), half for the office (Gi0/3)'], ['ARDEN', `AS ${v.a}, 203.0.113.1 on Gi0/0`], ['BASIN', `AS ${v.b}, 198.51.100.1 on Gi0/1`], ['EXCHANGE', `AS ${v.far}, where the two providers meet`], ['Looking glass', 'On ARDEN, BASIN and EXCHANGE you may look, but change nothing']] },
  hints: [
    '`show ip bgp summary` says how a session stands. A number in the last column means it is up. A word there means it is not, and the two ends usually disagree about an AS number or an address.',
    'BGP announces a network only if the routing table has exactly that one, with the same mask. The servers and the office have half of it each. A route to null0 for the whole block is the usual way to have it.',
    'Look at yourself from outside: `show ip bgp 192.0.2.0` on EXCHANGE shows every way that leads to you, and which one it takes.',
    'For what you send, the choice is yours: the path with the highest local preference wins. For what comes in, others choose, and you can only make one path look longer.',
    'A router with two providers passes on to each what it learned from the other, unless a filter stops it. `show ip bgp neighbors … advertised-routes` shows what a neighbour is told.',
    'A new policy works only for what is said after it. `clear ip bgp * soft` lets both sides say everything again. A route map also has an unwritten end that denies the rest.',
  ],
  sights: (w) => {
    const way = (who: string, t: Talk) => { const s = sight(w, who, t), wires = trip(w, t).there.wires; return s.good ? { ...s, shows: wires.includes('linea') ? 'Works, over ARDEN’s line.' : 'Works, over BASIN’s line.' } : s }
    return [way('Traveller books a ferry', IN[0]), way('Office PC reads the weather', OUT[0]), way('Harbour books a ferry', IN[1]), way('Hotel books a ferry', IN[2]), way('Office PC opens the hotel’s page', OUT[2])]
  },
  tasks: [
    task('Customers and the office are connected', mended(online), (w) => { const [from, to] = [...IN, ...OUT].find((t) => !works(whole(w), [t]))!; return `${w.nodes[from].name} does not reach ${w.nodes[to].name}, with every line in place.` }),
    task('Either provider can fail', mended((w) => FAIL.every(([id]) => stands(w, id))), (w) => `${FAIL.find(([id]) => !stands(whole(w), id))![1]}, and somebody is cut off.`),
    task('What we send leaves through ARDEN', mended(leavesByA), (w) => (online(whole(w)) ? 'Something still leaves through BASIN while ARDEN works.' : EARLY)),
    task('What comes from far away arrives through ARDEN', mended(arrivesByA), (w) => (online(whole(w)) ? 'EXCHANGE still sends what is for us through BASIN.' : EARLY)),
    task('Only our own network is announced', mended((w) => online(w) && onlyOurs(w)), (w) => (online(whole(w)) ? 'One of the providers hears something else from us, now or when a line fails.' : EARLY), true),
    task('It is saved', mended((w) => all(restarted(w))), 'After a restart, not all of this is true. Finish the rest first, then save.'),
  ],
  after: ['What you announce can be held back by a prefix list that permits your own network, or by an AS path list that permits only what starts here (`^$`). Many use both, so that one mistake does no harm.',
    'Prepending is a request. Hotel is BASIN’s own customer, and BASIN still sends it to you directly. Some providers offer communities, which let you ask for more.',
    'Two routers instead of one would also survive the failure of EDGE itself.'],
}
