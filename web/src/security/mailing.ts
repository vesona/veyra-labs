/**
 * The two jobs about mail protection: setting it up, and finding out why real mail fails it.
 *
 * This file holds answers. The rules come from RFC 7208, 6376, 8301 and 9989: sources/security.json.
 */
import { catalog } from './catalog'
import { task, type Job, type Sight, type Task } from './job'
import { HOME, OFFICE, file, machine, service, settings, type File } from './machine'
import { policyFor, spf, spfCost } from './mail'
import { arrives, flows, judged, keyOf, PAYLOFT_KEY, privateKey, publicOf, spread, week, WEBSITE, MX } from './senders'
import { OPENDKIM, ZONE, begin, reboot } from './services'
import { DESK, world, type World } from './world'
import { DOMAIN } from './zone'

const listed = (id: string) => catalog.find((c) => c.id === id)!

const zone = (serial: number, records: string) => `$TTL 3600
@       IN  SOA  ns1.${DOMAIN}. hostmaster.${DOMAIN}. (
                 ${serial}  ; serial: raise it with every change, or the second name server keeps the old zone
                 3600        ; refresh
                 900         ; retry
                 1209600     ; expire
                 300 )       ; negative answers
@       IN  NS   ns1.${DOMAIN}.
@       IN  NS   ns2.dnshost.example.
@       IN  A    203.0.113.10
@       IN  MX   10 mx1.${DOMAIN}.
ns1     IN  A    ${MX}
mx1     IN  A    ${MX}
www     IN  A    203.0.113.10
${records}`
/** A long TXT value, cut into strings that a zone file takes. */
const txt = (name: string, value: string) => `${name} IN TXT ( ${value.match(/.{1,200}/g)!.map((part) => `"${part}"`).join('\n        ')} )\n`

const opendkim = (extra = '') => `# OpenDKIM, asked by Postfix for every message that leaves this server
Syslog                  yes
UMask                   007
Mode                    sv
OversignHeaders         From
Socket                  local:/run/opendkim/opendkim.sock
${extra || `# Signing begins once these three are set.
#Domain                 example.com
#Selector               2020
#KeyFile                /etc/dkimkeys/example.private
`}`

const start = (records: string, files: Record<string, File>, conf?: string): World => {
  const text = zone(2027010401, records)
  const mx1 = machine('mx1', MX, {
    files: { [ZONE]: file(text), [OPENDKIM]: file(opendkim(conf)), '/etc/dkimkeys/': file('', 'opendkim', '700'), ...Object.fromEntries(Object.entries(files).filter(([path]) => !path.startsWith(HOME))) },
    services: { ssh: service('OpenBSD Secure Shell server'), named: service('BIND Domain Name Server'), postfix: service('Postfix Mail Transport Agent'), opendkim: service('OpenDKIM Milter') },
  })
  for (const name of Object.keys(mx1.services)) begin(mx1, name)
  mx1.journal = []
  return world({
    machines: { [DESK]: machine(DESK, OFFICE, { files: Object.fromEntries(Object.entries(files).filter(([path]) => path.startsWith(HOME))) }), mx1 },
    edge: { mx1: [{ port: 25, from: 'any' }, { port: 53, from: 'any' }, { port: 22, from: OFFICE }] },
    mail: { outside: text, weeks: [] },
  })
}

/* What both jobs look at. */

const real = (w: World) => flows.filter((f) => f.real && (!f.when || f.when(w)))
const forgeries = flows.filter((f) => !f.real)
/** The same company after its server has restarted. */
const restarted = (w: World) => { const after = structuredClone(w); reboot(after.machines.mx1); spread(after); return after }
const both = (w: World, check: (w: World) => boolean) => check(w) && check(restarted(w))
const comes = (name: string, ids: string[], why: string): Task => task(name, (w) => both(w, (x) => ids.every((id) => arrives(x, id))), why)
const stopped = (w: World) => forgeries.every((f) => judged(w, f.id).verdict !== 'inbox')
/** Addresses that send nothing for the company. A record that lets one of them pass lets everybody pass. */
const outsiders = ['192.0.2.200', '203.0.113.212', '198.51.100.9', '203.0.113.81']
const spfTask = task('Your SPF record is valid and refuses everybody else', (w) => outsiders.every((ip) => ['fail', 'softfail'].includes(spf(w.mail!, ip, DOMAIN))), 'There must be exactly one SPF record, within its limits, and it has to say that servers it does not name are wrong. Look at how it ends.')
const keyTask = task('Your signing key is long enough and only the server can read it', (w) => {
  const m = w.machines.mx1, path = settings(m.services.opendkim.live[OPENDKIM]).keyfile, key = m.files[path]
  return !!key && publicOf(key.text).length >= 392 && (Number(key.mode.at(-1)) & 6) === 0
}, 'The key needs 2048 bits, and no other account on the server may read it.', true)
const reportsTask = task('Reports still come to an address of yours', (w) => !!policyFor(w.mail!, DOMAIN)?.reports.some((r) => new RegExp(`^mailto:[^@,\\s]+@${DOMAIN}$`, 'i').test(r)), 'Without rua=mailto: and an address at fernside.example, nobody tells you about the next mistake.')
/** The last week was quiet: every real message came, and no false one did. */
const quiet = (w: World) => {
  const last = w.mail!.weeks.at(-1)
  return !!last && last.policy !== 'none' && last.rows.every((r) => { const f = flows.find((x) => x.id === r.flow)!; return f.real ? r.verdict === 'inbox' && (r.aligned.spf || r.aligned.dkim) : r.verdict !== 'inbox' })
}

const ends = { inbox: 'It lands in the inbox.', junk: 'It lands among the junk.', rejected: 'It is turned away.' }
const sights = (w: World): Sight[] => flows.filter((f) => f.told && (!f.when || f.when(w))).map((f) => { const v = judged(w, f.id).verdict; return { who: f.name, shows: ends[v], good: f.real === (v === 'inbox') } })

/* Setting it up. */

const guide = (name: string, text: string): [string, File] => [`${HOME}/guides/${name}.txt`, file(text, 'you', '664')]
const guides = Object.fromEntries([
  guide('ledgerline', `Ledgerline: sending invoices with your own name on them

We sign your invoices with DKIM once this name leads to our key:

  ledger._domainkey.YOUR-DOMAIN    CNAME    fernside.dkim.ledgerline.example

Bounces come back to us, so the envelope address stays bounce.ledgerline.example.
You do not need to add us to your SPF record. It would change nothing.
`),
  guide('postbird', `Postbird: newsletters from your domain

Set up one of these. Both together are best.

  Signature        bird._domainkey.YOUR-DOMAIN    CNAME    fernside.dkim.postbird.example
  Bounce address   news.YOUR-DOMAIN               CNAME    return.postbird.example

With the second, the envelope address becomes news.YOUR-DOMAIN, and our SPF record counts for it.
Until then we sign as postbird.example.
`),
  guide('payloft', `Payloft: payslips by mail

Publish our key for you. We begin to sign as soon as we find it.

  payloft._domainkey.YOUR-DOMAIN    TXT

  v=DKIM1; k=rsa; p=${PAYLOFT_KEY}

One string in a zone file holds at most 255 characters. Cut the key in two and put both parts in brackets:
  ( "v=DKIM1; k=rsa; p=FIRST PART" "SECOND PART" )
The envelope address stays notify.payloft.example.
`),
  guide('mailmango', `Mailmango: group mail

Add this to your SPF record:   include:spf.mailmango.example
`),
  guide('crmly', `Crmly: mail to customers from your address book

Add this to your SPF record:   include:spf.crmly.example
`),
])
const notes = `What we know about our mail

- People write from Outlook and the shop's phones. All of it leaves through mx1 (${MX}).
- The website sends order confirmations by itself, from ${WEBSITE}. It cannot sign them. The envelope address is ours.
- Ledgerline sends the invoices, Postbird the newsletter. Both write as ${DOMAIN}.
- The folder guides holds the instructions of every company we ever had a contract with. Nobody knows which are still in use.
- dmarc@${DOMAIN} is a mailbox that you can read.
- We do not send from any name below ${DOMAIN}.

mx1 runs BIND (${ZONE}), Postfix and OpenDKIM.
Postfix already asks OpenDKIM about every message. OpenDKIM only waits for a key and its settings.
A second name server at our provider copies the zone. The world asks that one.
`

const mail: Job = {
  ...listed('mail'),
  lesson: 'mail-protection',
  opening: ['The office laptop. The file mail.txt says what is known, and the folder guides holds the services’ instructions.', 'Sign in with ssh mx1. Type man for the commands.', ''],
  ticket: [
    'Fernside Cycles sells bicycles. Since last week, customers get false invoices with our name on them, and some have paid.',
    'Make sure that false mail in the name of fernside.example no longer reaches an inbox. That includes names below it, such as pay.fernside.example.',
    'Everything that is really ours has to keep arriving. We are not sure that we know everything that sends for us.',
    'You are done when a whole week has passed under the stricter rule and nothing of ours got lost. The button for the week is under Seen from outside.',
  ],
  hints: [
    'Begin with a DMARC record that only watches: v=DMARC1; p=none; rua=mailto:dmarc@fernside.example. Let a week pass and read what comes in.',
    'For each line of the report, find out who owns the address: dig -x and the address. Then decide whether it is yours.',
    'DMARC wants SPF or DKIM to pass for the name that the reader sees. A pass for a service’s own name does not count.',
    'For your own mail: make a key on mx1 with sudo opendkim-genkey -b 2048 -d fernside.example -s NAME -D /etc/dkimkeys, put NAME.txt into the zone, set Domain, Selector and KeyFile in /etc/opendkim.conf, and restart opendkim.',
    'There is an SPF record already. Change that one. Two of them are an error, and then none counts.',
    'After every change to the zone: raise the serial, sudo named-checkzone fernside.example /etc/bind/db.fernside.example, sudo rndc reload. Compare dig @mx1 with dig alone to see whether the world has it.',
    'When a report shows only strangers failing, ask for more: p=quarantine or p=reject.',
  ],
  start: () => start('@       IN  TXT  "v=spf1 mx ?all"\n', { ...guides, [`${HOME}/mail.txt`]: file(notes, 'you', '664') }),
  sights,
  step: { label: 'Let a week pass', does: week },
  reports: true,
  tasks: [
    comes('Mail from your people is recognised, also when it is forwarded', ['reply', 'forwarded'], 'SPF breaks when mail is forwarded, because it then comes from another address. Only a signature survives that.'),
    comes('The website’s confirmations are recognised', ['form'], 'The website cannot sign, so only SPF can speak for it.'),
    comes('Invoices and the newsletter are recognised', ['invoice', 'news'], 'One of the two services does not send in your name yet. Its guide says what it needs.'),
    comes('So is everything else that is yours', ['pay'], 'Something of yours is not recognised yet. Let a week pass with reports on, and find out who each address is.'),
    task('False mail no longer reaches an inbox', (w) => both(w, stopped), 'Mail that fails every check still gets in, from your own name or from one below it. The DMARC record decides what happens to it.'),
    spfTask, keyTask, reportsTask,
    task('A week has passed under the stricter rule without a loss', (w) => quiet(w) && real(w).every((f) => arrives(w, f.id)) && stopped(w), 'Let a week pass with everything in place, and look at what comes in.'),
    task('No real mail was lost on the way there', (w) => w.mail!.weeks.every((x) => x.policy === 'none' || x.rows.every((r) => r.verdict === 'inbox' || !flows.find((f) => f.id === r.flow)!.real)), 'The stricter rule came before every real sender was ready, and people missed mail. Start again, and let a week pass with p=none first.', true),
  ],
  after: [
    'Both quarantine and reject pass here. The current standard, RFC 9989, asks for at least a month with p=none before p=quarantine, and warns domains whose people write to mailing lists against p=reject.',
    'The newsletter works with either of its two records. With both, one can fail without anybody noticing.',
    'Reports stay on. The next service that somebody signs up for shows up there first.',
  ],
}

/* Finding what is wrong. */

const NEW = keyOf('fernside-2027'), OLD = keyOf('fernside-2025')
const signing = (selector: string) => `Domain                  ${DOMAIN}\nSelector                ${selector}\nKeyFile                 /etc/dkimkeys/${selector}.private\n`
const good = {
  spf: `@       IN  TXT  "v=spf1 mx ip4:${WEBSITE} -all"\n`,
  key: txt('s2027._domainkey', `v=DKIM1; h=sha256; k=rsa; p=${NEW}`),
  ledger: 'ledger._domainkey  IN  CNAME  fernside.dkim.ledgerline.example.\n',
  news: 'news    IN  CNAME  return.postbird.example.\n',
  pay: txt('payloft._domainkey', `v=DKIM1; k=rsa; p=${PAYLOFT_KEY}`),
  dmarc: `_dmarc  IN  TXT  "v=DMARC1; p=reject; rua=mailto:dmarc@${DOMAIN}"\n`,
}
/** Each round breaks two things that do not look alike. `log` says what people remember, which is never the cause itself. */
const faults: { parts: Partial<typeof good>; log: string; club?: boolean }[] = [
  {
    parts: { spf: `${good.spf}@       IN  TXT  "v=spf1 include:spf.mailmango.example ~all"\n`, key: txt('s2027._domainkey', `v=DKIM1; h=sha256; k=rsa; p=${OLD}`) },
    log: '- 2 January, Rowan: made a new signing key, as we do every other year, and put it in DNS.\n- 3 January, Kirsty: tried Mailmango for the club’s mail. We did not take it.\n- 4 January: customers say they get no mail from us.\n',
  },
  {
    parts: { spf: `@       IN  TXT  "v=spf1 mx include:spf.mailmango.example include:spf.crmly.example include:spf.surveyfox.example ip4:${WEBSITE} -all"\n`, ledger: 'ledger._domainkey  IN  CNAME  fernside.dkim.ledgerline.example\n' }, club: true,
    log: '- 28 December: the contract with Crmly ended. We moved the customers’ addresses to the shop system.\n- 2 January, Kirsty: Surveyfox runs our customer survey this spring. We added what they asked for. It is off until March, so leave it in.\n- 3 January, Rowan: put the zone’s lines in order and lined them up.\n- Mailmango sends the club’s mail with our envelope address, every week.\n',
  },
  {
    parts: { key: `s2027._domainkey IN TXT "v=DKIM1; h=sha256; k=rsa; p=${NEW.slice(0, 200)}"\ns2027._domainkey IN TXT "${NEW.slice(200)}"\n`, dmarc: `_dmarc  IN  TXT  "v=DMARC1; p=reject; adkim=s; aspf=s; rua=mailto:dmarc@${DOMAIN}"\n` },
    log: '- 2 January, Rowan: copied the zone by hand into a clean file. The old one was full of comments.\n- 3 January, Kirsty: read that strict is safer, and set the DMARC record to it.\n- 4 January: the first complaints.\n',
  },
]
const bouncesStart = (round: number): World => {
  const n = round % faults.length, fault = faults[n], r = { ...good, ...fault.parts }
  const w = start(r.spf + r.key + r.ledger + r.news + r.pay + r.dmarc, {
    [`${HOME}/changes.txt`]: file(`What changed lately, as people remember it\n\n${fault.log}`, 'you', '664'),
    '/etc/dkimkeys/s2027.private': file(privateKey(NEW), 'opendkim', '600'), '/etc/dkimkeys/s2025.private': file(privateKey(OLD), 'opendkim', '600'),
  }, signing('s2027'))
  if (fault.club) w.sorted.club = 'yes'
  week(w)
  return w
}
const strictest = (w: World, from: string) => policyFor(w.mail!, from)?.p === 'reject'

const bounces: Job = {
  ...listed('bounces'),
  lesson: 'mail-protection',
  opening: ['The office laptop. The folder bounces holds what other servers sent back, reports the week’s report, and changes.txt what people remember.', 'Sign in with ssh mx1. Type man for the commands.', ''],
  ticket: [
    'Fernside Cycles has had SPF, DKIM and DMARC for a year, with the strictest rule: what fails is turned away. It worked well until last week.',
    'Now part of our own mail is turned away too. More than one thing was changed over the holidays.',
    'Find out what is wrong and repair it. The rule stays p=reject, because the false invoices have not stopped.',
    'Then let a week pass, to be sure that nothing of ours gets lost any more.',
  ],
  hints: [
    'Sort before you repair: which mail fails, and which still arrives? Mail from one sender that fails only when forwarded says something different from mail that always fails.',
    'A bounce holds the other server’s own verdict: spf, dkim and dmarc, each with the name it was judged for.',
    'permerror means that the record itself is broken: two of them, something misspelled, or more than ten lookups. Each include costs one, and so does everything inside it.',
    'Look a record up the way a receiver does, with dig, and compare it with what the zone file seems to say. A name without a dot at the end gets the zone’s own name added.',
    'sudo opendkim-testkey -d fernside.example -s SELECTOR -k KEYFILE -vvv compares the key on the server with the one in DNS.',
    'Relaxed alignment lets news.fernside.example speak for fernside.example. Strict does not.',
  ],
  start: bouncesStart,
  sights,
  step: { label: 'Let a week pass', does: week },
  reports: true,
  tasks: [
    comes('Mail from your people is recognised, also when it is forwarded', ['reply', 'forwarded'], 'Your own mail fails one of its two checks, or both. Ask for each: which record speaks for it, and what does a receiver see there?'),
    comes('The website’s confirmations are recognised', ['form'], 'Only SPF can speak for the website. Something keeps a receiver from getting as far as its address.'),
    task('Every service that sends for you is recognised', (w) => both(w, (x) => real(x).filter((f) => ['invoice', 'news', 'pay', 'club'].includes(f.id)).every((f) => arrives(x, f.id))), 'Invoices, the newsletter, payslips or the club’s mail fail. Look up the name that each depends on, with dig.'),
    task('What is still in use stays in the SPF record', (w) => !w.sorted.club || spf(w.mail!, '198.51.100.97', DOMAIN) === 'pass', 'You took out a service that is still wanted. The file changes.txt says which.'),
    task('Your SPF record stays within ten lookups', (w) => spfCost(w.mail!, DOMAIN) <= 10, 'Count again: a, mx and include each cost one, also inside the records you include. Above ten the result is an error for whoever comes last.'),
    task('The strictest rule still stands, for names below yours too', (w) => strictest(w, DOMAIN) && strictest(w, `pay.${DOMAIN}`), 'The DMARC record no longer says p=reject for everything. That lets the false invoices in again.', true),
    task('False mail no longer reaches an inbox', (w) => both(w, stopped), 'Mail that fails every check still gets in.'),
    spfTask, keyTask, reportsTask,
    task('A week has passed without a loss', (w) => quiet(w) && real(w).every((f) => arrives(w, f.id)) && stopped(w), 'Let a week pass after the repair, and look at what comes in.'),
  ],
  after: [
    'Two faults hide each other. Mail that still passes one check looks healthy, until something such as forwarding takes that one away.',
    'In a real company, change one record at a time and look it up from outside afterwards. A record that reads well in the zone file can mean something else.',
    'A new key goes next to the old one, under a selector of its own. When DNS has it, the server changes over, and the old one goes a week later.',
  ],
}

export const mailing = [mail, bounces]
