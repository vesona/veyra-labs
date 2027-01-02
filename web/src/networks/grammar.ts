/**
 * Reads a line the way Cisco's command line does: words can be cut short as long as they stay clear, `?` lists what can
 * come next, and a mistake is pointed at. A command is written as one line of its form, such as
 * `ip address A.B.C.D MASK`, with what it does. `a|b` is a choice of words.
 */
import { lengthOf, numberOf } from './ip'

export type Form<C> = {
  form: string; help?: string
  /** Gets every choice and value of the form, in order. What it returns is printed. */
  does: (c: C, given: string[]) => string[] | void
  /** With "no" in front. The values may then be left out. */
  undo?: (c: C, given: string[]) => string[] | void
}

const VALUE: Record<string, { ok: (word: string) => boolean; says: string }> = {
  'A.B.C.D': { ok: (x) => numberOf(x) !== undefined, says: 'An IP address' },
  MASK: { ok: (x) => lengthOf(numberOf(x) ?? 1) !== undefined, says: 'A subnet mask, such as 255.255.255.0' },
  WILD: { ok: (x) => numberOf(x) !== undefined, says: 'A wildcard mask, such as 0.0.0.255' },
  PREFIX: { ok: (x) => /^[\d.]+\/(\d|[12]\d|3[0-2])$/.test(x) && numberOf(x.split('/')[0]) !== undefined, says: 'A network, such as 10.1.0.0/16' },
  IFACE: { ok: (x) => ifaceName(x) !== undefined, says: 'An interface, such as gi0/0, loopback0 or tunnel0' },
  WORD: { ok: () => true, says: 'A name' },
  LINE: { ok: () => true, says: 'Any text' },
}
const KINDS = ['GigabitEthernet', 'Loopback', 'Tunnel', 'Null']
/** gi0/0, g0/0, Lo0 and tunnel0 in full. */
export function ifaceName(text: string): string | undefined {
  const m = /^([a-z]+)(\d+(?:\/\d+(?:\.\d+)?)?)$/i.exec(text), kind = m && KINDS.find((k) => k.toLowerCase().startsWith(m[1].toLowerCase()))
  if (!m || !kind || (kind === 'GigabitEthernet') !== m[2].includes('/')) return
  return kind + m[2]
}

function valueOf(token: string) {
  if (Object.hasOwn(VALUE, token)) return VALUE[token]
  const range = /^<(\d+)-(\d+)>$/.exec(token)
  return range ? { ok: (x: string) => /^\d+$/.test(x) && Number(x) >= Number(range[1]) && Number(x) <= Number(range[2]), says: `A number from ${range[1]} to ${range[2]}` } : undefined
}
/** The words of a form that a typed word stands for: the choice in full, or the value itself. */
function meant(token: string, word: string): { exact: string[]; short: string[]; value?: string } {
  const value = valueOf(token)
  if (value) return { exact: [], short: [], value: value.ok(word) ? word : undefined }
  const lower = word.toLowerCase(), options = token.split('|')
  return { exact: options.filter((o) => o.toLowerCase() === lower), short: options.filter((o) => o.toLowerCase().startsWith(lower)) }
}

export type Reading<C> =
  | { ok: true; form: Form<C>; given: string[]; no: boolean }
  | { ok: false; wrong: 'invalid'; /** Which word. */ at: number } | { ok: false; wrong: 'incomplete' } | { ok: false; wrong: 'ambiguous' }

type Seen<C> = { c: Candidate<C>; kind: 'line' | 'value' | 'exact' | 'short'; word: string }
type Candidate<C> = { form: Form<C>; tokens: string[]; given: string[] }
/** Forms that fit the words so far, narrowed one word at a time. */
function narrow<C>(forms: Form<C>[], words: string[]): { left: Candidate<C>[]; at: number; ambiguous?: boolean } {
  let left: Candidate<C>[] = forms.map((form) => ({ form, tokens: form.form.split(' '), given: [] }))
  for (let i = 0; i < words.length; i++) {
    const seen = left.flatMap((c): Seen<C>[] => {
      if (c.tokens[i] === undefined) return c.tokens.at(-1) === 'LINE' ? [{ c, kind: 'line', word: '' }] : []
      const m = meant(c.tokens[i], words[i])
      const seen = (kind: Seen<C>['kind'], word: string): Seen<C> => ({ c, kind, word })
      return [...(m.value === undefined ? [] : [seen('value', m.value)]), ...m.exact.map((word) => seen('exact', word)), ...m.short.filter((x) => !m.exact.includes(x)).map((word) => seen('short', word))]
    })
    if (!seen.length) return { left, at: i }
    // A whole word wins over one cut short, and a keyword over a name that could be anything.
    const free = (x: (typeof seen)[number]) => x.kind === 'line' || (x.kind === 'value' && ['WORD', 'LINE'].includes(x.c.tokens[i]))
    const exact = seen.filter((x) => x.kind === 'exact'), firm = seen.filter((x) => !free(x))
    const keep = exact.length ? exact : firm.length ? firm : seen
    const words2 = new Set(keep.filter((x) => x.kind === 'short').map((x) => x.word.toLowerCase()))
    if (words2.size > 1) return { left, at: i, ambiguous: true }
    left = keep.map(({ c, kind, word }) => ({ ...c, given: kind === 'line' ? [...c.given.slice(0, -1), `${c.given.at(-1)} ${words[i]}`] : valueOf(c.tokens[i]) || c.tokens[i].includes('|') ? [...c.given, word] : c.given }))
  }
  return { left, at: words.length }
}

export function read<C>(all: Form<C>[], typed: string[]): Reading<C> {
  const no = typed[0]?.toLowerCase() === 'no', words = no ? typed.slice(1) : typed, shift = no ? 1 : 0
  if (!words.length) return { ok: false, wrong: 'incomplete' }
  const { left, at, ambiguous } = narrow(no ? all.filter((f) => f.undo) : all, words)
  if (ambiguous) return { ok: false, wrong: 'ambiguous' }
  if (at < words.length) {
    return { ok: false, wrong: 'invalid', at: at + shift }
  }
  const whole = left.find((c) => c.tokens.length <= words.length) ?? (no ? left.find((c) => c.tokens.slice(words.length).every((t) => valueOf(t) || t.includes('|'))) : undefined)
  return whole ? { ok: true, form: whole.form, given: whole.given, no } : { ok: false, wrong: 'incomplete' }
}

/** What can come next, for a line that ends in a question mark. `sh?` lists words, `show ?` lists the next ones. */
export function ask<C>(all: Form<C>[], line: string): string[] {
  const words = line.trim().split(/\s+/).filter(Boolean), part = /\S$/.test(line) ? words.pop() : undefined
  const no = words[0]?.toLowerCase() === 'no', before = no ? words.slice(1) : words
  const { left, at } = narrow(no ? all.filter((f) => f.undo) : all, before)
  if (at < before.length) return ['% Unrecognized command']
  const next = new Map<string, string>()
  for (const c of left) {
    const token = c.tokens[before.length], value = token && valueOf(token)
    if (!token) next.set('<cr>', '')
    else if (value) { if (!part) next.set(token, value.says) }
    else for (const word of token.split('|')) if (word.toLowerCase().startsWith((part ?? '').toLowerCase())) next.set(word, c.tokens.length === before.length + 1 || !next.get(word) ? c.form.help ?? '' : next.get(word)!)
  }
  if (part) return [[...next.keys()].filter((k) => k !== '<cr>').sort().join('  ') || '% Unrecognized command']
  const wide = Math.max(12, ...[...next.keys()].map((k) => k.length)) + 2
  return [...next].sort(([a], [b]) => Number(a === '<cr>') - Number(b === '<cr>') || a.localeCompare(b)).map(([k, says]) => `  ${says ? k.padEnd(wide) + says : k}`)
}
/** The words that can stand where the last one is being typed, for Tab. */
export function endings<C>(all: Form<C>[], line: string): string[] {
  const words = line.trim().split(/\s+/).filter(Boolean), part = /\S$/.test(line) ? words.pop()! : '', no = words[0]?.toLowerCase() === 'no', before = no ? words.slice(1) : words
  const { left, at } = narrow(no ? all.filter((f) => f.undo) : all, before)
  if (at < before.length) return []
  return [...new Set(left.flatMap((c) => { const token = c.tokens[before.length]; return token && !valueOf(token) ? token.split('|').filter((w) => w.toLowerCase().startsWith(part.toLowerCase())) : [] }))].sort()
}
