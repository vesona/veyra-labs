/**
 * Mail as the rest of the world judges it: SPF (RFC 7208), DKIM (RFC 6376) and DMARC (RFC 9989), worked out from the
 * records that can be looked up at that moment. Who sends what for the company is in senders.ts.
 */
import { within } from './machine'
import { DOMAIN, readZone, type Rec } from './zone'

export type Verdict = 'inbox' | 'junk' | 'rejected'
/** One line of a DMARC report: what came from one address in a week, and how it was judged. */
export type Row = { ip: string; count: number; from: string; envelope: string; spf: Spf; dkim: { domain: string; selector: string; ok: boolean }[]; aligned: { spf: boolean; dkim: boolean }; verdict: Verdict; flow: string }
export type Week = { rows: Row[]; policy: Policy['p']; reported: boolean }
export type Mail = {
  /** The zone as the second name server has it. That is what the world sees. */
  outside: string
  weeks: Week[]
}

/* The world's DNS */

/** Records outside the company's own zone. Added to by senders.ts. */
export const others: Rec[] = []
const outsideRecords = (mail: Mail, name: string) => { if (!(name === DOMAIN || name.endsWith(`.${DOMAIN}`))) return others; const zone = readZone(mail.outside); return 'wrong' in zone ? [] : zone.records }

/** The records that answer a question, each CNAME on the way first. */
export function answers(mail: Mail, asked: string, type: string, hops = 0): Rec[] {
  const name = asked.toLowerCase().replace(/\.$/, ''), here = outsideRecords(mail, name).filter((r) => r.name === name), alias = here.find((r) => r.type === 'CNAME')
  if (alias && type !== 'CNAME') return [alias, ...(hops > 8 ? [] : answers(mail, alias.data[0], type, hops + 1))]
  return here.filter((r) => type === 'ANY' || r.type === type)
}
/** What a lookup gives. TXT strings are joined without a space between them, as RFC 7208 says. */
export const lookup = (mail: Mail, name: string, type: string): string[] => answers(mail, name, type).filter((r) => r.type === type).map((r) => r.data.join(''))
export const exists = (mail: Mail, name: string) => outsideRecords(mail, name).some((r) => r.name === name || r.name.endsWith(`.${name}`))

/* SPF */

export type Spf = 'pass' | 'fail' | 'softfail' | 'neutral' | 'none' | 'permerror'
const LOOKUPS = 10, EMPTY = 2
const results: Record<string, Spf> = { '+': 'pass', '-': 'fail', '~': 'softfail', '?': 'neutral' }

export function spf(mail: Mail, ip: string, domain: string, used = { lookups: 0, empty: 0 }): Spf {
  const found = lookup(mail, domain, 'TXT').filter((t) => /^v=spf1( |$)/i.test(t))
  if (!found.length) return 'none'
  if (found.length > 1) return 'permerror'
  const terms = found[0].split(/\s+/).slice(1).filter(Boolean)
  const known = /^([-+~?]?)(all|include:\S+|a(?::[^\s/]+)?(?:\/\d+)?|mx(?::[^\s/]+)?(?:\/\d+)?|ip4:\d+(?:\.\d+){3}(?:\/\d+)?|ip6:[\da-f:.]+(?:\/\d+)?|exists:\S+|ptr(?::\S+)?)$/i
  // A mistake anywhere spoils the whole record, even behind the part that would have fitted.
  if (terms.some((t) => !known.test(t) && !/^[a-z][\w.-]*=/i.test(t))) return 'permerror'
  // Each of these may stand there once.
  if (/(\sredirect=.*\sredirect=)|(\sexp=.*\sexp=)/i.test(found[0])) return 'permerror'
  /** Counts a term that needs DNS. Too many, or too many that find nothing, and the result is an error. */
  const over = () => ++used.lookups > LOOKUPS
  const none = (answers: string[]) => !answers.length && ++used.empty > EMPTY
  for (const term of terms) {
    const parts = known.exec(term)
    if (!parts) continue
    const [, sign, what] = parts, [, name, given, bits = '32'] = /^(\w+)(?::([^/]+))?(?:\/(\d+))?/.exec(what)!, target = given ?? domain
    let fits = false
    if (/^all$/i.test(name)) fits = true
    else if (/^ip4$/i.test(name)) fits = within(ip, what.slice(4))
    else if (/^ip6$/i.test(name)) fits = false
    else {
      if (over()) return 'permerror'
      if (/^include$/i.test(name)) {
        const inner = spf(mail, ip, target, used)
        if (inner === 'permerror' || inner === 'none') return 'permerror'
        fits = inner === 'pass'
      } else if (/^a$/i.test(name)) { const all = lookup(mail, target, 'A'); if (none(all)) return 'permerror'; fits = all.some((a) => within(ip, `${a}/${bits}`)) } else if (/^mx$/i.test(name)) { const all = lookup(mail, target, 'MX'); if (none(all)) return 'permerror'; fits = all.flatMap((m) => lookup(mail, m.split(' ')[1], 'A')).some((a) => within(ip, `${a}/${bits}`)) }
    }
    if (fits) return results[sign || '+']
  }
  const redirect = terms.map((t) => /^redirect=(\S+)$/i.exec(t)?.[1]).find(Boolean)
  if (!redirect) return 'neutral'
  if (over()) return 'permerror'
  const inner = spf(mail, ip, redirect, used)
  return inner === 'none' ? 'permerror' : inner
}
/** How many lookups a domain's record costs, for the tests and the review. */
export function spfCost(mail: Mail, domain: string) { const used = { lookups: 0, empty: 0 }; spf(mail, '192.0.2.254', domain, used); return used.lookups }

/* DKIM */

/** `tag=value; tag=value`, as DKIM and DMARC records are written. */
export const tags = (text: string): Record<string, string> => Object.fromEntries(text.split(';').map((t) => /^\s*(\w+)\s*=\s*(.*?)\s*$/s.exec(t)).filter((t) => !!t).map((t) => [t[1].toLowerCase(), t[2]]))

/** A signature: whose it claims to be, and the public half of the key it was made with. */
export type Signature = { domain: string; selector: string; key: string }
export function dkim(mail: Mail, s: Signature): boolean {
  const found = lookup(mail, `${s.selector}._domainkey.${s.domain}`, 'TXT'), record = tags(found[0] ?? '')
  // Two records under one name leave it open which counts, so receivers may take either. Here that fails.
  if (found.length !== 1 || (record.v && record.v !== 'DKIM1') || (record.k && record.k !== 'rsa')) return false
  // Spaces inside the key are allowed. A key under 1024 bits is not taken (RFC 8301).
  return (record.p ?? '').replace(/\s+/g, '') === s.key && s.key.length > 200
}

/* DMARC */

export type Policy = { p: 'none' | 'quarantine' | 'reject'; strictSpf: boolean; strictDkim: boolean; reports: string[] }
const strengths = ['none', 'quarantine', 'reject'] as const
/** The registered domain above a name. All names here have two parts. */
const organisation = (name: string) => name.split('.').slice(-2).join('.')

/** The policy for a From address, from the domain itself or else from the one above it. */
export function policyFor(mail: Mail, from: string): Policy | undefined {
  const read = (name: string) => { const found = lookup(mail, `_dmarc.${name}`, 'TXT').filter((t) => /^v\s*=\s*DMARC1\s*(;|$)/.test(t)); return found.length === 1 ? tags(found[0]) : undefined }
  const own = read(from), t = own ?? read(organisation(from))
  if (!t) return undefined
  const asked = own ? t.p : (exists(mail, from) ? t.sp : t.np ?? t.sp) ?? t.p, at = strengths.indexOf(asked as 'none')
  // In test mode every policy counts one step weaker.
  const p = strengths[Math.max(0, at - (t.t === 'y' ? 1 : 0))]
  return { p, strictSpf: t.aspf === 's', strictDkim: t.adkim === 's', reports: (t.rua ?? '').split(',').map((r) => r.trim()).filter(Boolean) }
}

/** One kind of mail as it arrives. */
export type Sent = { flow: string; ip: string; count: number; from: string; envelope: string; signatures: Signature[] }
export function judge(mail: Mail, sent: Sent): Row {
  const policy = policyFor(mail, sent.from), checked = spf(mail, sent.ip, sent.envelope)
  const signed = sent.signatures.map((s) => ({ domain: s.domain, selector: s.selector, ok: dkim(mail, s) }))
  const same = (name: string, strict = false) => (strict ? name === sent.from : organisation(name) === organisation(sent.from))
  const aligned = { spf: checked === 'pass' && same(sent.envelope, policy?.strictSpf), dkim: signed.some((s) => s.ok && same(s.domain, policy?.strictDkim)) }
  // Large receivers ask for SPF or DKIM from everybody, and put what has neither with the junk.
  const known = checked === 'pass' || signed.some((s) => s.ok)
  const verdict: Verdict = aligned.spf || aligned.dkim ? 'inbox' : policy?.p === 'reject' ? 'rejected' : policy?.p === 'quarantine' || !known ? 'junk' : 'inbox'
  return { flow: sent.flow, ip: sent.ip, count: sent.count, from: sent.from, envelope: sent.envelope, spf: checked, dkim: signed, aligned, verdict }
}
