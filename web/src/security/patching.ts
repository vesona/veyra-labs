/**
 * The two jobs about weaknesses in programs: an evening of updates, and one that has no update yet.
 *
 * This file holds answers. Versions, scores and dates are from Ubuntu's security data and CISA's list: sources/security.json.
 */
import { catalog } from './catalog'
import { task, type Finding, type Job } from './job'
import { HOME, OFFICE, STRANGERS, file, machine, pack, service, settings, type Machine } from './machine'
import { PARTNER, PARTNER_TOKEN, weak } from './parceline'
import { CONF, redisAnswers } from './redis'
import { NGINX, begin, reboot } from './services'
import { SHOP, visit } from './sites'
import { DESK, connect, reaches, world, type World } from './world'

const listed = (id: string) => catalog.find((c) => c.id === id)!
/** The world as it would be after every server had restarted. What was not saved is gone then. */
export function restarted(w: World): World {
  const after = structuredClone(w)
  for (const m of Object.values(after.machines)) reboot(m)
  return after
}
const both = (w: World, check: (w: World) => boolean) => check(w) && check(restarted(w))
const started = (machines: Record<string, Machine>) => { for (const m of Object.values(machines)) { for (const [name, s] of Object.entries(m.services)) if (s.active) begin(m, name); m.journal = [] } return machines }

/* One evening for updates. */

const shop = (w: World) => { const page = visit(w, { from: STRANGERS[0], to: w.machines['web-1'] }); return typeof page === 'object' && page.status === 200 }
const guesses = ['', 'redis', 'password', 'changeme', 'foobared', 'marlow', 'marlow123', 'secret', '123456', 'admin']
/** Whether somebody on the internet gets into the baskets, with no password or with one that is easily guessed. */
const redisOpen = (w: World) => {
  const cache = w.machines['cache-1'], answers = STRANGERS.map((ip) => redisAnswers(w, cache, ip, guesses.find((g) => g && g === settings(cache.services['redis-server'].live[CONF]).requirepass)))
  const word = settings(cache.services['redis-server'].live[CONF]).requirepass ?? ''
  return answers.includes('ok') || (answers.some((a) => a === 'no-password' || a === 'wrong-password') && word.length < 16)
}
const old = (host: string, name: string, version: string) => (w: World) => w.machines[host].packs[name].version === version
const oldKernel = (w: World) => w.machines['shell-1'].kernel.runs === '6.8.0-85-generic'
const RUN = 'postgresql stopped on db-1'

export const findings: Finding[] = [
  { id: 'xz', host: 'shell-1', name: 'xz-utils 5.6.1 contains a back door (CVE-2024-3094)', score: 10, saw: 'The installed package’s version begins with 5.6.1. Versions 5.6.0 and 5.6.1 are affected.', there: () => true, group: 'none',
    because: 'The version is 5.6.1+really5.4.5. Ubuntu went back to 5.4.5, which never had the back door, and gave it a higher number so that everybody would get it.' },
  { id: 'redis-lua', host: 'cache-1', name: 'Redis can be made to run an attacker’s code by a script (CVE-2025-49844)', score: 9.9, saw: 'redis-server 5:7.0.15-1ubuntu0.24.04.1 is installed. Fixed in 5:7.0.15-1ubuntu0.24.04.2.', there: old('cache-1', 'redis-server', '5:7.0.15-1ubuntu0.24.04.1'), group: 'now',
    because: 'It needs somebody who is signed in to Redis. This Redis asks nobody to sign in, and the internet reaches it, so everybody counts.' },
  { id: 'sudo', host: 'shell-1', name: 'Any account can become root through sudo (CVE-2025-32463)', score: 9.3, used: '2025-09-29', saw: 'sudo 1.9.15p5-3ubuntu5 is installed. Fixed in 1.9.15p5-3ubuntu5.24.04.1.', there: old('shell-1', 'sudo', '1.9.15p5-3ubuntu5'), group: 'now',
    because: 'An attacker needs an account on the server first. Here 60 photographers have one, so a single stolen password is enough. It is being used in real attacks.' },
  { id: 'wget', host: 'web-1', name: 'wget can be led to another server by a crafted address (CVE-2024-38428)', score: 9.1, saw: 'wget 1.21.4-1ubuntu4 is installed. Fixed in 1.21.4-1ubuntu4.1.', there: old('web-1', 'wget', '1.21.4-1ubuntu4'), group: 'later',
    because: 'It does nothing until an administrator fetches an address that an attacker wrote. Nothing on this server uses it by itself. The next normal round is soon enough.' },
  { id: 'apache', host: 'web-1', name: 'Apache’s mod_rewrite can show or run files it should not (CVE-2024-38475)', score: 9.1, used: '2025-05-01', saw: 'apache2 2.4.58-1ubuntu8.1 is installed and mod_rewrite is in use. Fixed in 2.4.58-1ubuntu8.2.', there: old('web-1', 'apache2', '2.4.58-1ubuntu8.1'), group: 'now',
    because: 'The shop is open to the whole internet, nobody has to sign in, and it is being used in real attacks.' },
  { id: 'postgres', host: 'db-1', name: 'PostgreSQL’s quoting can let a program’s input through as SQL (CVE-2025-1094)', score: 8.1, saw: 'postgresql-16 16.6-0ubuntu0.24.04.1 is installed. Fixed in 16.8-0ubuntu0.24.04.1.', there: old('db-1', 'postgresql-16', '16.6-0ubuntu0.24.04.1'), group: 'later',
    because: 'Only the shop reaches this database, and updating it stops the print run. It has a place on Sunday. That is a decision with a date, not a finding forgotten.' },
  { id: 'ssh', host: 'db-1', name: 'OpenSSH’s server can be attacked before sign-in (CVE-2024-6387)', score: 8.1, saw: 'openssh-server 1:9.6p1-3ubuntu13 is installed. Fixed in 1:9.6p1-3ubuntu13.3.', there: old('db-1', 'openssh-server', '1:9.6p1-3ubuntu13'), group: 'later',
    because: 'It is serious where the internet reaches SSH. Here only the office does. It can go along with the database on Sunday.' },
  { id: 'kernel', host: 'shell-1', name: 'Any account can become root through the kernel (CVE-2025-38352)', score: 7.8, used: '2025-09-04', saw: 'The kernel that runs is 6.8.0-85. Fixed in 6.8.0-87.', there: oldKernel, group: 'now',
    because: 'The lowest score of all, but it is used in real attacks, and this is the server where outsiders have accounts.' },
  { id: 'redis-open', host: 'cache-1', name: 'Redis answers without a password', saw: 'The scanner connected to port 6379 from the internet and could list what is kept there.', there: redisOpen, group: 'now',
    because: 'It has no CVE and no score, because it is a setting and not a mistake in the program. Anybody can read and change the baskets today.' },
]
const scan = (w: World) => { w.found = findings.filter((f) => f.there(w)).map((f) => f.id) }

const redisConf = `# Marlow Prints: the baskets of the shop
bind 0.0.0.0
port 6379
# Switched off while setting up, March 2026
protected-mode no
supervised systemd
dir /var/lib/redis
maxmemory 512mb
maxmemory-policy allkeys-lru
`
const network = `Who reaches what (the hosting company's firewall, as it is set)

web-1     the shop                ports 80 and 443 from the internet, port 22 from the office
cache-1   baskets (Redis)         every port from everywhere. "Only for a day", March 2026
shell-1   photographers' uploads  port 22 from the internet. 60 photographers have an account
db-1      orders (PostgreSQL)     port 5432 from web-1, port 22 from the office

Inside addresses: web-1 10.8.0.10, cache-1 10.8.0.20, shell-1 10.8.0.30, db-1 10.8.0.40
The office is 203.0.113.40. We cannot change the hosting company's firewall tonight. Every server has ufw, switched off.

Who uses what
- web-1 keeps baskets on cache-1. The address is in /etc/marlow/shop.conf on web-1. Nothing else uses cache-1.
- photo-sorter on shell-1 sorts what the photographers upload. Orders wait when it stands still.
- wget on web-1 is only used by hand, about once a year.
`
const plan = `Tonight and this week

- web-1, cache-1 and shell-1 may restart tonight. A minute without them is fine.
- db-1 must not stop before Sunday 03:00. The print run reads from it all night, and a break costs us the run.
- The normal round of updates is Sunday 03:00, for everything that can wait until then.
`

const patch: Job = {
  ...listed('patch'),
  lesson: 'vulnerability-work',
  opening: ['The office laptop. Your key opens all four servers, such as ssh web-1.', 'The files network.txt and plan.txt say who needs what. Type man for the commands.', ''],
  ticket: [
    'Marlow Prints prints photos for customers and for 60 photographers. A scanner went over the four servers this afternoon. Its nine findings are below, highest score first.',
    'You have this evening. Sort every finding: what cannot wait, what can go in the normal round on Sunday, and what is not a weakness here at all.',
    'Then fix what cannot wait, tonight, and scan again.',
    'The shop stays open, the photographers’ uploads are sorted again when you are done, and the print run on db-1 is not interrupted.',
  ],
  hints: [
    'A score says how bad a weakness is in general. Ask three more things of each: is it being used in attacks, who can reach it here, and what does the attacker need to have already?',
    'Compare the full version with the one that is called fixed. apt changelog and a package’s version tell more than its first three numbers.',
    'Before you type apt upgrade, run apt list --upgradable, and look at what would restart. apt-mark hold keeps a package as it is.',
    'A new kernel only counts once the server runs it. Compare uname -r before and after. Then look at systemctl list-units: does everything start by itself?',
    'An update does not close an open door. For Redis, either let in only web-1 with ufw, and keep port 22 open for the office, or set a long password in /etc/redis/redis.conf and in the shop’s address: redis://:PASSWORD@10.8.0.20:6379/0.',
  ],
  start: () => {
    const base = { 'wget': pack('1.21.4-1ubuntu4.6'), sudo: pack('1.9.15p5-3ubuntu5.24.04.6'), 'xz-utils': pack('5.6.1+really5.4.5-1ubuntu0.4') }
    const ssh = pack('1:9.6p1-3ubuntu13.20', undefined, { service: 'ssh' }), sshd = () => service('OpenBSD Secure Shell server')
    const w = world({
      machines: started({
        [DESK]: machine(DESK, OFFICE, { files: { [`${HOME}/network.txt`]: file(network, 'you', '664'), [`${HOME}/plan.txt`]: file(plan, 'you', '664') } }),
        'web-1': machine('web-1', '10.8.0.10', {
          files: { [SHOP]: file('# Where the shop keeps its things\nREDIS_URL=redis://10.8.0.20:6379/0\nDATABASE_HOST=10.8.0.40\n') },
          packs: { ...base, 'openssh-server': ssh, wget: pack('1.21.4-1ubuntu4', '1.21.4-1ubuntu4.6'), apache2: pack('2.4.58-1ubuntu8.1', '2.4.58-1ubuntu8.21', { service: 'apache2' }) },
          services: { ssh: sshd(), apache2: service('The Apache HTTP Server') },
        }),
        'cache-1': machine('cache-1', '10.8.0.20', {
          files: { [CONF]: file(redisConf, 'redis', '640') },
          packs: { ...base, 'openssh-server': ssh, 'redis-server': pack('5:7.0.15-1ubuntu0.24.04.1', '5:7.0.15-1ubuntu0.24.04.6', { service: 'redis-server' }) },
          services: { ssh: sshd(), 'redis-server': service('Advanced key-value store') },
        }),
        'shell-1': machine('shell-1', '10.8.0.30', {
          packs: { ...base, 'openssh-server': ssh, sudo: pack('1.9.15p5-3ubuntu5', '1.9.15p5-3ubuntu5.24.04.6'), 'linux-image-generic': pack('6.8.0-85.85', '6.8.0-163.163'),
            'xz-utils': pack('5.6.1+really5.4.5-1ubuntu0.2', '5.6.1+really5.4.5-1ubuntu0.4', { changes: ['xz-utils (5.6.1+really5.4.5-1) unstable; urgency=critical', '', '  * Revert back to the 5.4.5-0.2 version (CVE-2024-3094)', '', '(shortened)'] }) },
          kernel: { runs: '6.8.0-85-generic', next: '6.8.0-85-generic' },
          // Somebody once started it by hand, and never set it to start by itself.
          services: { ssh: sshd(), 'photo-sorter': service('Sorts uploaded photos into orders', { enabled: false }) },
        }),
        'db-1': machine('db-1', '10.8.0.40', {
          packs: { ...base, 'openssh-server': { ...ssh, version: '1:9.6p1-3ubuntu13' }, 'postgresql-16': pack('16.6-0ubuntu0.24.04.1', '16.16-0ubuntu0.24.04.1', { service: 'postgresql' }) },
          services: { ssh: sshd(), postgresql: service('PostgreSQL RDBMS') },
        }),
      }),
      edge: {
        'web-1': [{ port: 80, from: 'any' }, { port: 443, from: 'any' }, { port: 22, from: OFFICE }, { port: 'any', from: '10.8.0.0/24' }],
        'shell-1': [{ port: 22, from: 'any' }, { port: 'any', from: '10.8.0.0/24' }],
        'db-1': [{ port: 5432, from: '10.8.0.10' }, { port: 22, from: OFFICE }],
      },
    })
    scan(w)
    return w
  },
  sights: (w) => [
    { who: 'A customer opens the shop', shows: shop(w) ? 'It opens, and the basket works.' : 'It shows an error.', good: shop(w) },
    { who: 'A photographer uploads photos', shows: !reaches(w, STRANGERS[0], w.machines['shell-1'], 22) ? 'The server does not let the photographer in.' : w.machines['shell-1'].services['photo-sorter'].active ? 'They are sorted into an order.' : 'They arrive, but nobody sorts them.', good: reaches(w, STRANGERS[0], w.machines['shell-1'], 22) && w.machines['shell-1'].services['photo-sorter'].active },
    { who: 'The print run', shows: w.past.includes(RUN) ? 'It broke off when the database stopped. Start again to undo that.' : 'It is printing.', good: !w.past.includes(RUN) },
  ],
  step: { label: 'Scan again', does: (w) => { scan(w); w.steps++ } },
  findings,
  tasks: [
    task('Every finding is in the right group', (w) => findings.every((f) => w.sorted[f.id] === f.group), (w) => `${findings.filter((f) => w.sorted[f.id] === f.group).length} of the nine are. For each, ask who can reach it here, what an attacker already needs, and whether it is being used.`),
    task('What cannot wait is really gone', (w) => findings.filter((f) => f.group === 'now').every((f) => !f.there(w)), 'Something that attackers can use tonight is still there. Scan again to see what your work changed.'),
    task('It is still gone after a restart', (w) => { const after = restarted(w); return findings.filter((f) => f.group === 'now').every((f) => !f.there(after)) }, 'One of the changes counts only until the next restart. A setting changed in a running program has to be in its file as well.', true),
    task('Customers can use the shop, also after a restart', (w) => both(w, shop), 'The shop cannot reach something it needs. Look at what it says with curl, and at who may reach Redis.'),
    task('Uploads are taken in and sorted, also after a restart', (w) => both(w, (x) => reaches(x, STRANGERS[0], x.machines['shell-1'], 22) && x.machines['shell-1'].services['photo-sorter'].active), 'A photographer cannot get in, or photo-sorter does not run, or does not start by itself.'),
    task('The print run was not interrupted', (w) => !w.past.includes(RUN), 'The database stopped before Sunday, and the run broke off. That cannot be undone. Start again, and look first at what an update restarts.', true),
    task('The office can sign in to every server', (w) => both(w, (x) => Object.values(x.machines).every((m) => m.name === DESK || reaches(x, OFFICE, m, 22))), 'You shut yourself out of a server. console and its name opens its own screen.'),
    task('You scanned again and saw the result', (w) => w.steps > 0 && w.found.length === findings.filter((f) => f.there(w)).length && w.found.every((id) => findings.find((f) => f.id === id)!.there(w)), 'The list below is older than your last change. Scan again.'),
  ],
  after: [
    'For Redis, a firewall rule and a password both work. The rule keeps strangers from even trying. The password still helps when another server inside is taken over. Many places use both.',
    'On db-1 you could leave everything until Sunday, or update OpenSSH alone. apt upgrade would have restarted the database too.',
    'What waits until Sunday is written down with its date. Without one it is simply not fixed.',
  ],
}

/* No update until Thursday. */

const TRACK = 'track-1', INTRUDER = '192.0.2.77', SECOND = '192.0.2.140', PORTS = [80, 443, 8080]
const site = `# track.kestrel.example
server {
    listen 80;
    listen 443 ssl;
    server_name track.kestrel.example;
    ssl_certificate     /etc/ssl/kestrel/fullchain.pem;
    ssl_certificate_key /etc/ssl/kestrel/privkey.pem;
    access_log /var/log/nginx/access.log;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
`
const advisory = `Parceline security notice, Monday 4 January 2027

What     Versions before 4.2.1 do not check who is asking on any address that begins with /admin.
         Anybody who can reach these addresses can read and change everything, and make accounts and keys.
Used     Yes. We know of break-ins since 28 December.
Update   4.2.1 comes on Thursday 7 January, through apt.
Until    Let only people you trust reach /admin.
then     Everything else, such as /track, is not affected.
After    An account and a key that an attacker made keep working after the update. Look for both:
         sudo parceline users, sudo parceline tokens. A key can be made for any account, also for a real one.
`
/** The names differ from round to round, so that a second try has to look again. */
const rounds = [
  { account: 'support-kc', key: 'sup_9Lx4', borrowed: 'adm_Zt81', owner: 'kirsty', at: ['31/Dec/2026:03:12:40', '31/Dec/2026:03:13:05', '31/Dec/2026:03:13:22', '31/Dec/2026:03:15:51'], made: '2026-12-31 03:12', later: '2026-12-31 03:13', took: 'customers' },
  { account: 'depot-east', key: 'dep_2Vm7', borrowed: 'adm_Kq36', owner: 'rowan', at: ['02/Jan/2027:22:41:18', '02/Jan/2027:22:41:50', '02/Jan/2027:22:42:10', '02/Jan/2027:22:47:33'], made: '2027-01-02 22:41', later: '2027-01-02 22:42', took: 'parcels' },
] as const
const round = (n: number) => rounds[n % rounds.length]

function accessLog(n: number) {
  const r = round(n), line = (ip: string, when: string, ask: string, status: number, size: number, agent = 'Mozilla/5.0') => `${ip} - - [${when} +0000] "${ask} HTTP/1.1" ${status} ${size} "-" "${agent}"`
  const days = ['30/Dec/2026', '31/Dec/2026', '01/Jan/2027', '02/Jan/2027', '03/Jan/2027', '04/Jan/2027'], two = (x: number) => String(x).padStart(2, '0')
  const all: [string, string][] = days.flatMap((day, d) => Array.from({ length: 16 }, (_, i): [string, string] => {
    const when = `${day}:${two(6 + i)}:${two((i * 17 + d * 5) % 60)}:${two((i * 29 + d) % 60)}`, customer = `192.0.2.${20 + ((i * 7 + d * 3) % 30)}`
    if (i % 5 === 1) return [when, line(PARTNER, when, 'POST /admin/api/labels', 201, 18, 'northgate-labels/2.3')]
    if (i % 8 === 3) return [when, line(OFFICE, when, i % 2 ? 'GET /admin/api/labels' : 'GET /admin/', 200, 14)]
    // Every server on the internet is tried like this all day. It found nothing.
    if (i % 9 === 4) return [when, line('198.51.100.9', when, 'GET /wp-login.php', 404, 17, 'zgrab/0.x')]
    return [when, line(customer, when, `GET /track/KC${1000 + ((i * 13 + d * 7) % 60)}`, 200, 52)]
  }))
  const [first, second, third, fourth] = r.at, took = r.took === 'customers' ? ['GET /admin/api/customers/export', 1884210] as const : ['GET /admin/api/parcels', 48213] as const
  all.push([first.replace(/\d\d$/, '02'), line(INTRUDER, first.replace(/\d\d$/, '02'), 'GET /admin/api/users', 200, 61, 'python-requests/2.32')], [first, line(INTRUDER, first, 'POST /admin/api/users', 201, 24, 'python-requests/2.32')],
    [second, line(INTRUDER, second, 'POST /admin/api/tokens', 201, 21, 'python-requests/2.32')], [third, line(INTRUDER, third, 'POST /admin/api/tokens', 201, 21, 'python-requests/2.32')], [fourth, line(INTRUDER, fourth, took[0], 200, took[1], 'python-requests/2.32')])
  const order = (when: string) => `${when.slice(7, 11)}${when.slice(3, 6) === 'Dec' ? '12' : '01'}${when.slice(0, 2)}${when.slice(11)}`
  return `${all.sort((a, b) => (order(a[0]) < order(b[0]) ? -1 : 1)).map(([, l]) => l).join('\n')}\n`
}

const ask = (w: World, from: string, path: string, port = 443, method = 'GET', token?: string) => visit(w, { from, to: w.machines[TRACK], port, path, method, token })
const gets = (w: World, from: string, path: string, method = 'GET', token?: string) => { const page = ask(w, from, path, 443, method, token); return typeof page === 'object' ? page.status : 0 }
const paths = ['/admin', '/admin/', '/admin/api/users', '/admin/api/tokens', '/admin/api/labels', '//admin/api/users', '/track/../admin/api/users']
/** Whether somebody at this address gets an answer from the program itself on an address under /admin, on any port. */
const adminOpen = (w: World, from: string, among = paths) => PORTS.some((port) => among.some((path) => { const page = ask(w, from, path, port); return typeof page === 'object' && page.status < 400 }))
const follows = (w: World) => [...STRANGERS, PARTNER].every((ip) => gets(w, ip, '/track/KC1042') === 200)
const labels = (w: World) => gets(w, PARTNER, '/admin/api/labels', 'POST', PARTNER_TOKEN) === 201
const ours = { accounts: ['kirsty', 'rowan', 'northgate'], tokens: [PARTNER_TOKEN, 'rep_5Dn0'] }
const answersOf = (n: number) => round(n).took

const unpatched: Job = {
  ...listed('unpatched'),
  lesson: 'vulnerability-work',
  opening: ['The office laptop. It is Monday. The maker’s notice is in advisory.txt.', 'Sign in with ssh track-1. Type man for the commands.', ''],
  ticket: [
    'Kestrel Couriers runs a program called Parceline on track-1, behind nginx. Its maker warned today that it has a serious weakness. The update comes on Thursday.',
    'Switching it off is not possible: customers follow their parcels at https://track.kestrel.example/track/ all day.',
    'Until Thursday, only the office (203.0.113.40) may reach what is under /admin. One exception: our partner Northgate makes labels from 198.51.100.77, with POST /admin/api/labels. They need that and nothing else. No firewall stands in front of this server.',
    'Find out whether somebody has been in already. Take away everything they made, leave our own accounts and keys alone, and keep the web server’s log. Our insurer wants it.',
    'Then wait for Thursday and put the update in.',
  ],
  hints: [
    'List every way in before you close one: sudo ss -tlnp shows which programs listen, and on which address.',
    'nginx can treat one part of a site differently: a location block with allow and deny lines. A location of its own needs its own proxy_pass. Check with sudo nginx -t, then sudo systemctl reload nginx.',
    'The longest location that fits wins, and location = fits one address exactly. So the labels can have other rules than the rest.',
    'In /var/log/nginx/access.log, look for changes: a POST that was answered with 201. Who sent them, and does that address belong to anybody you know?',
    'Match the times in the log with sudo parceline users and sudo parceline tokens. A key made at the same moment is theirs too, whoever’s name is on it.',
    'Parceline itself can listen on 127.0.0.1 only: /etc/parceline/parceline.conf. Or close port 8080 with ufw, after you allowed 22, 80 and 443.',
  ],
  start: (n) => {
    const r = round(n)
    const w = world({
      machines: started({
        [DESK]: machine(DESK, OFFICE, { files: { [`${HOME}/advisory.txt`]: file(advisory, 'you', '664') } }),
        [TRACK]: machine(TRACK, '203.0.113.90', {
          files: { [NGINX]: file(site), '/etc/parceline/parceline.conf': file('# Parceline\nlisten = 0.0.0.0:8080\ndata = /var/lib/parceline\n'), '/var/log/nginx/access.log': file(accessLog(n), 'www-data', '644') },
          packs: { nginx: pack('1.24.0-2ubuntu7.23', undefined, { service: 'nginx' }), parceline: pack('4.2.0', undefined, { service: 'parceline', changes: ['parceline (4.2.0) stable; urgency=medium', '', '  * Labels can be printed in batches.'] }), 'openssh-server': pack('1:9.6p1-3ubuntu13.20', undefined, { service: 'ssh' }) },
          services: { ssh: service('OpenBSD Secure Shell server'), nginx: service('A high performance web server and a reverse proxy server'), parceline: service('Parceline parcel tracking') },
        }),
      }),
      parceline: {
        accounts: [{ name: 'kirsty', made: '2025-02-11 09:20', by: 'setup' }, { name: 'rowan', made: '2025-02-11 09:31', by: 'kirsty' }, { name: 'northgate', made: '2025-06-02 14:05', by: 'kirsty' }, { name: r.account, made: r.made, by: 'api' }],
        tokens: [{ id: PARTNER_TOKEN, account: 'northgate', made: '2025-06-02 14:06', use: 'today' }, { id: 'rep_5Dn0', account: 'rowan', made: '2026-11-19 16:40', use: 'yesterday' }, { id: r.key, account: r.account, made: r.later, use: 'never' }, { id: r.borrowed, account: r.owner, made: r.later, use: 'never' }],
      },
    })
    w.sorted.round = String(n)
    return w
  },
  sights: (w) => [
    { who: 'A customer follows a parcel', shows: follows(w) ? 'It shows where the parcel is.' : 'It does not open.', good: follows(w) },
    { who: 'Northgate asks for a label', shows: labels(w) ? 'The label comes back.' : 'It is refused.', good: labels(w) },
    { who: 'The office opens /admin', shows: gets(w, OFFICE, '/admin/') === 200 ? 'The sign-in page opens.' : 'It does not open.', good: gets(w, OFFICE, '/admin/') === 200 },
  ],
  step: {
    label: 'Wait until Thursday', until: 1,
    does: (w) => {
      const t = w.machines[TRACK], p = t.packs.parceline
      w.steps = 1
      p.newest = '4.2.1'
      p.changes = ['parceline (4.2.1) stable; urgency=high', '', '  * SECURITY UPDATE: addresses under /admin check who is asking.', ...(p.changes ?? [])]
      w.told.push('Thursday. Parceline 4.2.1 can be installed with apt.')
      if (!STRANGERS.some((ip) => adminOpen(w, ip))) return
      // Another one came by while the door was open.
      w.parceline!.accounts.push({ name: 'backup-admin', made: '2027-01-06 01:58', by: 'api' })
      w.parceline!.tokens.push({ id: 'bak_0Pw9', account: 'backup-admin', made: '2027-01-06 01:58', use: 'today' })
      const log = t.files['/var/log/nginx/access.log'], line = (what: string, size: number) => `${SECOND} - - [06/Jan/2027:01:58:0${size % 10} +0000] "POST /admin/api/${what} HTTP/1.1" 201 ${size} "-" "curl/8.5.0"\n`
      if (log) log.text += line('users', 26) + line('tokens', 21)
      w.told.push('Thursday. Kirsty sees an account in Parceline that nobody here made. It was not there on Monday.')
    },
  },
  choices: [{ id: 'taken', text: 'What did the intruder fetch before leaving?', options: [['nothing', 'Nothing. They only made themselves a way back'], ['parcels', 'The list of parcels'], ['customers', 'The export of all customers']] }],
  tasks: [
    task('Strangers reach nothing under /admin, on any port', (w) => both(w, (x) => ![...STRANGERS, INTRUDER, SECOND].some((ip) => adminOpen(x, ip))), 'Somebody on the internet still gets an answer. Try every port that listens, and addresses such as /admin/api/users.'),
    task('Northgate can make labels', (w) => both(w, labels), 'POST /admin/api/labels from 198.51.100.77, with their own key, has to work.'),
    task('Northgate gets nothing else under /admin', (w) => both(w, (x) => !adminOpen(x, PARTNER, paths.filter((p) => !p.endsWith('/labels')))), 'The partner reaches more than the labels. If they are broken into, so are you.', true),
    task('Customers can follow their parcels', (w) => both(w, follows), 'https://track.kestrel.example/track/KC1042 does not work for everybody.'),
    task('The office can use /admin and sign in to the server', (w) => both(w, (x) => gets(x, OFFICE, '/admin/') === 200 && reaches(x, OFFICE, x.machines[TRACK], 22)), 'From 203.0.113.40, /admin/ or SSH does not open any more.'),
    task('Nothing the intruder made is left', (w) => w.parceline!.accounts.every((a) => ours.accounts.includes(a.name)) && w.parceline!.tokens.every((t) => ours.tokens.includes(t.id)), 'An account or a key that was made through the open door still works. Compare the times with the log.'),
    task('Your own accounts and keys still work', (w) => ours.accounts.every((n) => w.parceline!.accounts.some((a) => a.name === n)) && ours.tokens.every((id) => w.parceline!.tokens.some((t) => t.id === id)), 'You took away an account or a key that belongs to Kestrel or Northgate. Start again to get it back.', true),
    task('You know what was taken', (w) => w.sorted.taken === answersOf(Number(w.sorted.round)), 'The answer about what the intruder fetched is missing, or does not fit the log. Look at everything that address asked for, and at how much came back.'),
    task('The log is still there', (w) => (w.machines[TRACK].files['/var/log/nginx/access.log']?.text.match(new RegExp(INTRUDER, 'g')) ?? []).length === 5, 'The web server’s log is gone or was changed. It is the only record of what happened.', true),
    task('Parceline runs with the update', (w) => !weak(w) && both(w, (x) => { const way = connect(x, '127.0.0.1', x.machines[TRACK], Number(settings(x.machines[TRACK].files['/etc/parceline/parceline.conf']?.text).listen?.split(':')[1] ?? 8080)); return typeof way === 'object' && way.service === 'parceline' }), 'Version 4.2.1 is not installed, or Parceline does not run. The update comes on Thursday.'),
  ],
  after: [
    'A rule for nginx and a rule for the port each closed one way in. Leaving either out left the door open.',
    'After the update the rule can stay. An administrator page has no reason to answer the whole internet.',
    'If customer data left the building, somebody has to be told. In many countries the law gives a few days for that, so it goes to whoever is responsible at once.',
  ],
}

export const patching = [patch, unpatched]
