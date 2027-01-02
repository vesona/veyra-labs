/** Three zones: a zone-based firewall between staff, a server room open to the world, and the internet. This file holds the solution. */
import { catalog } from './catalog'
import { box, configured, KNOCKS, lets, on, pc, sight, task, wire, works, type Job, type Talk } from './job'
import { textOf } from './ip'
import { host, restarted, type World } from './model'
import { attempt, PING, reaches, tcp, udp } from './packets'

/** What changes from round to round: the staff network, the port the partner uses, and what is wrong already. */
const rounds = [{ lan: '10.30.10', port: 8443 }, { lan: '10.44.20', port: 9443 }, { lan: '172.25.8', port: 5666 }]
const of = (w: { round: number }) => rounds[w.round % rounds.length]
const WEB = '192.0.2.10', CUSTOMER = '198.51.100.20', PARTNER = '198.51.100.50', SITE = '198.51.100.80'

function start(round: number): World {
  const v = of({ round }), turn = round % rounds.length
  const staff = (name: string, role: string, last: number, y: number) => pc(name, role, `${v.lan}.${last}/24`, `${v.lan}.1`, { x: 100, y }, [on(445, 'files'), on(3389, 'desktop')])
  const out = (name: string, role: string, ip: string, y: number, serves = [on(443, 'Welcome')]) => pc(name, role, `${ip}/24`, '198.51.100.1', { x: 720, y }, serves)
  const w: World = {
    round, names: {}, background: [{ from: 'partner', to: 'web', proto: 'tcp', port: v.port }],
    nodes: {
      fw: box('FW', ['0/0', '0/1', '0/2'], { x: 410, y: 190 }),
      admin: staff('Admin PC', 'The administrator', 10, 120), desk: staff('Desk PC', 'Staff', 25, 270),
      web: pc('Web', 'The public web server', `${WEB}/24`, '192.0.2.1', { x: 410, y: 370 }, [on(22, ''), on(443, 'Our shop'), on(v.port, 'status')]),
      customer: out('Customer', 'Anybody on the internet', CUSTOMER, 60),
      partner: out('Partner', 'The partner’s monitor', PARTNER, 190),
      site: out('Site', 'A website and name server on the internet', SITE, 320, [on(80, 'News'), on(443, 'News'), on(53, 'names', 'udp'), on(22, ''), on(23, ''), on(25, '')]),
    },
    wires: [wire('lan', 'Staff', 'fw/0/0 admin desk'), wire('dmz', 'Server room', 'fw/0/1 web'), wire('out', 'Internet', 'fw/0/2 customer partner site')],
  }
  const kind = turn === 0 ? 'match-all' : 'match-any'
  return configured(w, 'fw', `
    class-map type inspect ${kind} STAFF-WEB
    match protocol http
    ${turn === 1 ? '' : 'match protocol https'}
    match protocol dns
    policy-map type inspect STAFF-OUT
    class type inspect STAFF-WEB
    ${turn === 2 ? 'pass' : 'inspect'}
    exit
    exit
    zone security inside
    exit
    zone security outside
    exit
    zone-pair security STAFF source inside destination outside
    service-policy type inspect STAFF-OUT
    exit
    interface g0/0\ndescription Staff\nip address ${v.lan}.1 255.255.255.0\nzone-member security inside\nno shutdown
    interface g0/1\ndescription Server room\nip address 192.0.2.1 255.255.255.0\nno shutdown
    interface g0/2\ndescription Internet\nip address 198.51.100.1 255.255.255.0\nzone-member security outside\nno shutdown`)
}

const BROWSE: Talk[] = (['desk', 'admin'] as const).flatMap((who): Talk[] => [[who, 'site', tcp(80)], [who, 'site', tcp(443)], [who, 'site', udp(53)]])
const SHOP: Talk[] = [['customer', 'web', tcp(443)]]
const SERVERS: Talk[] = [['desk', 'web', tcp(443)], ['admin', 'web', tcp(443)], ['admin', 'web', tcp(22)]]
const NAMES: Talk[] = [['web', 'site', udp(53)]]
const partnerIn = (w: World) => reaches(w, 'partner', 'web', tcp(of(w).port))
const lan = (w: World, n: number) => `${of(w).lan}.${n}`
const first = (w: World, talks: Talk[]) => { const [from, to, flow] = talks.find((t) => !works(w, [t]))!; return `${w.nodes[from].name} cannot reach ${w.nodes[to].name} (${flow.proto} ${flow.port}).` }

const browsesOnly = (w: World) => [25, 77].every((n) => [22, 23, 25].every((p) => !lets(w, 'desk', lan(w, n), 'site', tcp(p))))
/** Nothing else gets in from the internet, also not from the addresses next to the partner's. */
const shut = (w: World) => {
  const port = of(w).port
  const open = (from: string, source: string, to: string, ports: number[]) => [...KNOCKS, tcp(port), udp(53)].some((flow) => !ports.includes(flow.port!) && lets(w, from, source, to, flow))
  return !open('customer', CUSTOMER, 'web', [443]) && !open('partner', PARTNER, 'web', [443, port]) && !open('customer', '198.51.100.51', 'web', [443])
    && ['admin', 'desk'].every((to) => !open('customer', CUSTOMER, to, []) && !lets(w, 'customer', CUSTOMER, to, PING) && !open('site', SITE, to, []) && !open('partner', PARTNER, to, []))
}
const adminOnly = (w: World) => [25, 11, 9].every((n) => !lets(w, 'desk', lan(w, n), 'web', tcp(22))) && [445, 3389, of(w).port].every((p) => !lets(w, 'desk', lan(w, 25), 'web', tcp(p)))
const contained = (w: World) => ['admin', 'desk'].every((to) => [PING, tcp(22), tcp(445), tcp(3389), udp(53)].every((flow) => !lets(w, 'web', WEB, to, flow)))
  && [tcp(22), tcp(23), tcp(25), tcp(80), tcp(443), PING].every((flow) => !lets(w, 'web', WEB, 'site', flow))
const logged = (w: World) => [22, 23, 445, 3389].every((p) => attempt(w, 'customer', host(w, 'web').ip, tcp(p)).memory.logs.length > 0)
const all = (w: World) => works(w, [...BROWSE, ...SHOP, ...SERVERS, ...NAMES]) && partnerIn(w) && browsesOnly(w) && shut(w) && adminOnly(w) && contained(w) && logged(w)

const SYMPTOM = ['Also, staff have opened no website since the firewall was changed last week.', 'Also, since the firewall was changed last week, staff cannot open secure (https) websites.', 'Also, staff websites have only timed out since the firewall was changed last week.']

export const edge: Job = {
  ...catalog.find((c) => c.id === 'edge')!, lesson: 'router-rules', at: 'fw', start,
  ticket: (w) => [
    'A shop has one firewall between three networks: the staff, a server room with its public web server, and the internet. Each is to be a zone of its own, and only what is listed here may pass.',
    'Staff open websites (http and https) and look up names on the internet. Nothing else of theirs is asked for, and remote logins and mail are not allowed out.',
    'Anybody on the internet opens the shop on the web server, port 443. Staff open it too, and only the administrator’s computer may also manage it over SSH.',
    `The partner’s monitor at ${PARTNER} also has to reach the web server. The partner cannot say which port it uses. It keeps trying.`,
    'The web server looks up names on the internet. It starts nothing else, and never anything towards the staff.',
    'Whatever the internet tries at the web server and is turned away is written to the firewall’s log.',
    SYMPTOM[w.round % rounds.length],
    'Save it.'],
  sheet: (w) => [['Staff', `${of(w).lan}.0/24 on Gi0/0, administrator .10`], ['Server room', `${textOf(host(w, 'web').ip)} on Gi0/1`], ['Internet', 'Gi0/2'], ['Partner', PARTNER]],
  hints: [
    'Look first. `show zone security`, `show zone-pair security` and `show policy-map type inspect zone-pair`.',
    'Write down who may start a conversation with whom. Each such direction needs its own zone pair.',
    'The counters under each class say how many packets it took. Try a connection from a computer, then look again.',
    'A class can ask for a protocol, an access list, or both. Say whether one match is enough or all of them are needed.',
    'The log shows the addresses and ports of what was thrown away, where the policy asks for a log. `show logging`.',
  ],
  sights: (w) => [
    sight(w, 'Desk PC opens a website', ['desk', 'site', tcp(443)]), sight(w, 'Customer opens the shop', ['customer', 'web', tcp(443)]),
    sight(w, 'Partner’s monitor reaches the server', ['partner', 'web', tcp(of(w).port)]), sight(w, 'Customer tries SSH on the server', ['customer', 'web', tcp(22)], false),
  ],
  tasks: [
    task('Staff use the web and look up names', (w) => works(w, BROWSE), (w) => first(w, BROWSE)),
    task('Staff start nothing else that was ruled out', browsesOnly, 'A staff computer can still log in to, or send mail to, a server on the internet.', true),
    task('The shop is open, and staff can manage it', (w) => works(w, [...SHOP, ...SERVERS]), (w) => first(w, [...SHOP, ...SERVERS])),
    task('The partner’s monitor gets in', partnerIn, 'It still gets no answer.'),
    task('The internet reaches nothing else', shut, 'Something else can be reached from the internet.', true),
    task('Only the administrator manages the server', adminOnly, 'Another staff computer can do more on the server than open the shop.', true),
    task('The web server looks up names and starts nothing else', (w) => works(w, NAMES) && contained(w), (w) => (works(w, NAMES) ? 'The web server can start something that it has no need for.' : 'The web server cannot look up names.')),
    task('What is turned away is logged', logged, 'Something tried from the internet at the web server is dropped without a trace.', true),
    task('It is saved', (w) => all(restarted(w)), 'After a restart, not all of this is true. Finish the rest first, then save.'),
  ],
  after: ['An access list on an interface can do much of this, but it remembers nothing, so the answers need lines of their own. A zone firewall keeps track of each conversation.',
    'New interfaces join a zone and get its rules at once. An interface in no zone reaches no zone at all.',
    'Larger sites use a separate firewall that also looks inside the traffic, and send its log to a central server.'],
}
