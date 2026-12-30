/**
 * Who sends mail with Fernside Cycles' name on it: its own server, its website, three services it pays for, and people
 * who have no business doing so. What each sends depends on the settings and records at that moment.
 *
 * This file holds answers.
 */
import { settings } from './machine'
import { judge, lookup, others, policyFor, tags, type Mail, type Row, type Sent, type Signature } from './mail'
import { OPENDKIM } from './services'
import type { World } from './world'
import { DOMAIN, readZone, type Rec } from './zone'

export const MX = '198.51.100.25', WEBSITE = '203.0.113.80', FORWARDER = '198.51.100.140'
const LEDGERLINE = '192.0.2.18', POSTBIRD = '192.0.2.37', PAYLOFT = '198.51.100.201', FORGER = '192.0.2.200', FORGER2 = '203.0.113.212'

/** A public key as it stands in a record. The middle is made up; the ends are those of a real 2048 or 1024 bit RSA key. */
export function publicKey(bits: number, random: () => number = Math.random) {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/', [begin, length] = bits >= 2048 ? ['MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA', 392] : ['MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQ', 216]
  return `${begin}${Array.from({ length: length - begin.length - 6 }, () => letters[Math.floor(random() * 64)]).join('')}IDAQAB`
}
/** The same key every time for the same name, for services that the learner does not run. */
export function keyOf(name: string, bits = 2048) {
  let seed = [...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7)
  return publicKey(bits, () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32 })
}
/** A private key file, which gives its public half back to the simulated OpenDKIM. */
export const privateKey = (key: string) => `-----BEGIN PRIVATE KEY-----\n${key.match(/.{1,64}/g)!.join('\n')}\n-----END PRIVATE KEY-----\n`
export const publicOf = (text = '') => text.replace(/-----[^-]+-----|\s/g, '')

const record = (name: string, type: string, ...data: string[]): Rec => ({ name, type, data })
const back = (ip: string, name: string) => record(`${ip.split('.').reverse().join('.')}.in-addr.arpa`, 'PTR', name)
const chain = Array.from({ length: 4 }, (_, i) => record(`spf${i + 1}.mailmango.example`, 'TXT', `v=spf1 ip4:198.51.100.${64 + i * 4}/30 -all`))
others.push(
  record('ledgerline.example', 'TXT', `v=spf1 ip4:${LEDGERLINE} -all`), record('bounce.ledgerline.example', 'TXT', `v=spf1 ip4:${LEDGERLINE} -all`), record('ll._domainkey.ledgerline.example', 'TXT', `v=DKIM1; k=rsa; p=${keyOf('ledgerline')}`),
  record('fernside.dkim.ledgerline.example', 'TXT', `v=DKIM1; k=rsa; p=${keyOf('ledgerline-fernside')}`),
  record('postbird.example', 'TXT', 'v=spf1 ip4:192.0.2.32/28 -all'), record('return.postbird.example', 'TXT', 'v=spf1 ip4:192.0.2.32/28 -all'), record('pb._domainkey.postbird.example', 'TXT', `v=DKIM1; k=rsa; p=${keyOf('postbird')}`),
  record('fernside.dkim.postbird.example', 'TXT', `v=DKIM1; k=rsa; p=${keyOf('postbird-fernside')}`),
  record('payloft.example', 'TXT', `v=spf1 ip4:${PAYLOFT} -all`), record('notify.payloft.example', 'TXT', `v=spf1 ip4:${PAYLOFT} -all`),
  record('spf.mailmango.example', 'TXT', 'v=spf1 include:spf1.mailmango.example include:spf2.mailmango.example include:spf3.mailmango.example include:spf4.mailmango.example -all'), ...chain,
  record('spf.crmly.example', 'TXT', 'v=spf1 include:spf1.mailmango.example include:spf2.mailmango.example ip4:198.51.100.90 -all'),
  record('spf.surveyfox.example', 'TXT', 'v=spf1 a:out.surveyfox.example ip4:198.51.100.96/29 -all'), record('out.surveyfox.example', 'A', '198.51.100.95'),
  record('cheap-host.example', 'TXT', `v=spf1 ip4:${FORGER} ip4:${FORGER2} -all`), record('s._domainkey.cheap-host.example', 'TXT', `v=DKIM1; k=rsa; p=${keyOf('forger')}`),
  back(MX, 'mx1.fernside.example'), back(WEBSITE, 'www.fernside.example'), back(LEDGERLINE, 'out1.ledgerline.example'), back(POSTBIRD, 'm37.postbird.example'), back(PAYLOFT, 'notify1.payloft.example'),
  back(FORWARDER, 'mail.alumni.example'), back(FORGER, 'vps-200.cheap-host.example'), back(FORGER2, 'vps-212.cheap-host.example'),
)

/** The key that Payloft asks its customer to publish, and the name it goes under. */
export const PAYLOFT_KEY = keyOf('payloft-fernside')
/** Whether a name leads to the name a service asked for. */
const leads = (mail: Mail, name: string, to: string) => lookup(mail, name, 'CNAME')[0] === to
const signature = (selector: string, key: string, domain = DOMAIN): Signature => ({ domain, selector, key })

export type Flow = { id: string; name: string; real: boolean; /** Known from the start, so that it may be shown. */ told: boolean; missed: string; /** Set for mail that not every job has. */ when?: (w: World) => boolean; sent: (w: World) => Omit<Sent, 'flow'> }

/** The signature the company's own server puts on, when OpenDKIM runs and has a key. */
function own(w: World): Signature[] {
  const { live, active } = w.machines.mx1.services.opendkim, s = settings(live[OPENDKIM]), { postfix } = w.machines.mx1.services
  return active && postfix.active && s.domain && s.selector && s.keyfile && /s/.test(s.mode ?? 'sv') ? [signature(s.selector, publicOf(live[s.keyfile]), s.domain.toLowerCase())] : []
}

export const flows: Flow[] = [
  { id: 'reply', name: 'A reply from customer service', real: true, told: true, missed: 'Customer service: customers say they never got our answers.', sent: (w) => ({ ip: MX, count: 412, from: DOMAIN, envelope: DOMAIN, signatures: own(w) }) },
  // Forwarding keeps the message and its signature, but it now comes from somebody else's address.
  { id: 'forwarded', name: 'A reply to a customer whose university forwards it', real: true, told: true, missed: 'Customer service: a customer who reads mail through the university gets nothing from us.', sent: (w) => ({ ip: FORWARDER, count: 9, from: DOMAIN, envelope: DOMAIN, signatures: own(w) }) },
  { id: 'form', name: 'An order confirmation from the website', real: true, told: true, missed: 'Shop: customers ask whether their order went through. No confirmation came.', sent: () => ({ ip: WEBSITE, count: 268, from: DOMAIN, envelope: DOMAIN, signatures: [] }) },
  { id: 'invoice', name: 'An invoice, sent by Ledgerline', real: true, told: true, missed: 'Accounts: a business customer has not seen this month’s invoice.', sent: ({ mail }) => ({ ip: LEDGERLINE, count: 73, from: DOMAIN, envelope: 'bounce.ledgerline.example', signatures: [leads(mail!, `ledger._domainkey.${DOMAIN}`, 'fernside.dkim.ledgerline.example') ? signature('ledger', keyOf('ledgerline-fernside')) : signature('ll', keyOf('ledgerline'), 'ledgerline.example')] }) },
  { id: 'news', name: 'The newsletter, sent by Postbird', real: true, told: true, missed: 'Marketing: hardly anybody opened this week’s newsletter.', sent: ({ mail }) => ({ ip: POSTBIRD, count: 3120, from: DOMAIN, envelope: leads(mail!, `news.${DOMAIN}`, 'return.postbird.example') ? `news.${DOMAIN}` : 'postbird.example', signatures: [leads(mail!, `bird._domainkey.${DOMAIN}`, 'fernside.dkim.postbird.example') ? signature('bird', keyOf('postbird-fernside')) : signature('pb', keyOf('postbird'), 'postbird.example')] }) },
  // Payloft signs as soon as its key can be found under the customer's name, whatever the state of the rest.
  { id: 'pay', name: 'A payslip, sent by Payloft', real: true, told: false, missed: 'Staff: several people did not get their payslip by mail.', sent: ({ mail }) => ({ ip: PAYLOFT, count: 24, from: DOMAIN, envelope: 'notify.payloft.example', signatures: tags(lookup(mail!, `payloft._domainkey.${DOMAIN}`, 'TXT')[0] ?? '').p ? [signature('payloft', PAYLOFT_KEY)] : [] }) },
  { id: 'club', name: 'News for the cycling club, sent by Mailmango', real: true, told: true, when: (w) => !!w.sorted.club, missed: 'The cycling club: no news came this week.', sent: () => ({ ip: '198.51.100.77', count: 86, from: DOMAIN, envelope: DOMAIN, signatures: [] }) },
  { id: 'forged', name: 'A false invoice in your name', real: false, told: true, missed: '', sent: () => ({ ip: FORGER, count: 190, from: DOMAIN, envelope: 'cheap-host.example', signatures: [signature('s', keyOf('forger'), 'cheap-host.example')] }) },
  { id: 'forged-sub', name: 'A false payment request from pay.fernside.example', real: false, told: true, missed: '', sent: () => ({ ip: FORGER2, count: 41, from: `pay.${DOMAIN}`, envelope: 'cheap-host.example', signatures: [signature('s', keyOf('forger'), 'cheap-host.example')] }) },
]

export const judged = (w: World, id: string): Row => { const flow = flows.find((f) => f.id === id)!; return judge(w.mail!, { flow: id, ...flow.sent(w) }) }
export const arrives = (w: World, id: string) => { const row = judged(w, id); return row.verdict === 'inbox' && (row.aligned.spf || row.aligned.dkim) }

/** Brings the second name server up to date. It takes the zone over only when its serial number has gone up. */
export function spread(w: World) {
  const named = w.machines.mx1?.services.named
  if (!w.mail || !named?.active) return
  const text = Object.values(named.live)[0] ?? '', now = readZone(text), had = readZone(w.mail.outside)
  if (text === w.mail.outside || 'wrong' in now || 'wrong' in had) return
  if (now.serial > had.serial) w.mail.outside = text
}

/** One week of mail with the records as they are. Reports come when a record asks for them at an address of the company. */
export function week(w: World) {
  const mail = w.mail!, rows = flows.filter((f) => !f.when || f.when(w)).map((f) => judged(w, f.id)), policy = policyFor(mail, DOMAIN)
  const reported = !!policy?.reports.some((r) => new RegExp(`^mailto:[^@,\\s]+@${DOMAIN}(!\\d+[kmgt]?)?$`, 'i').test(r))
  mail.weeks.push({ rows, policy: policy?.p ?? 'none', reported })
  w.steps++
  for (const row of rows) { const flow = flows.find((f) => f.id === row.flow)!; if (flow.real && row.verdict !== 'inbox') w.told.push(`Week ${w.steps}. ${flow.missed}`) }
  // What is turned away comes back to the envelope address. The services keep theirs, except one that passes it on.
  for (const row of rows) if (row.verdict === 'rejected' && [DOMAIN, 'bounce.ledgerline.example', `news.${DOMAIN}`].includes(row.envelope) && row.from === DOMAIN) w.machines.desk.files[`/home/you/bounces/week-${w.steps}-${row.flow}.txt`] = { text: bounce(row), owner: 'you', mode: '664' }
  if (reported) w.machines.desk.files[`/home/you/reports/week-${w.steps}.xml`] = { text: report(rows, w), owner: 'you', mode: '664' }
}

/** An aggregate report as RFC 9990 lays it out, from one large receiver. */
function report(rows: Row[], w: World) {
  const day = 1799020800 + (w.steps - 1) * 604800, policy = policyFor(w.mail!, DOMAIN)
  return `<?xml version="1.0" encoding="UTF-8"?>
<feedback xmlns="urn:ietf:params:xml:ns:dmarc-2.0">
  <version>1.0</version>
  <report_metadata>
    <org_name>bigmail.example</org_name>
    <email>dmarc-reports@bigmail.example</email>
    <report_id>${day}.${DOMAIN}</report_id>
    <date_range><begin>${day}</begin><end>${day + 604799}</end></date_range>
  </report_metadata>
  <policy_published>
    <domain>${DOMAIN}</domain>
    <p>${policy?.p ?? 'none'}</p>
  </policy_published>
${rows.map((r) => `  <record>
    <row>
      <source_ip>${r.ip}</source_ip>
      <count>${r.count}</count>
      <policy_evaluated>
        <disposition>${r.verdict === 'rejected' ? 'reject' : r.aligned.spf || r.aligned.dkim ? 'pass' : r.verdict === 'junk' && w.mail!.weeks.at(-1)!.policy === 'quarantine' ? 'quarantine' : 'none'}</disposition>
        <dkim>${r.aligned.dkim ? 'pass' : 'fail'}</dkim>
        <spf>${r.aligned.spf ? 'pass' : 'fail'}</spf>
      </policy_evaluated>
    </row>
    <identifiers>
      <header_from>${r.from}</header_from>
      <envelope_from>${r.envelope}</envelope_from>
    </identifiers>
    <auth_results>
${r.dkim.map((d) => `      <dkim><domain>${d.domain}</domain><selector>${d.selector}</selector><result>${d.ok ? 'pass' : 'fail'}</result></dkim>\n`).join('')}      <spf><domain>${r.envelope}</domain><result>${r.spf}</result></spf>
    </auth_results>
  </record>`).join('\n')}
</feedback>
`
}

/** What a receiver writes back about mail it turned away, with its verdict on every check. */
function bounce(r: Row) {
  const why = { pass: 'designates', permerror: 'could not be judged by the record of', none: 'finds no record of' }[r.spf as string] ?? 'is not named by'
  return `Delivery has failed: ${flows.find((f) => f.id === r.flow)!.name}

  550 5.7.1 Message refused by the DMARC policy of ${r.from} (p=reject)

The receiving server added this:

  Authentication-Results: bigmail.example;
      dmarc=fail (p=reject) header.from=${r.from};
      spf=${r.spf} (${r.ip} ${why} ${r.envelope}) smtp.mailfrom=${r.envelope};
${r.dkim.map((d) => `      dkim=${d.ok ? 'pass' : 'fail'}${d.ok ? '' : ' (no usable key, or the signature does not fit it)'} header.d=${d.domain} header.s=${d.selector}`).join(';\n') || '      dkim=none (the message is not signed)'}
`
}
