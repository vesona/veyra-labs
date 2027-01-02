/**
 * The two little languages that pick events out: the event pattern of an EventBridge rule (JSON), and the filter
 * pattern of a CloudWatch Logs metric filter ({ $.field = value && ... }). What either has that is not worked out here
 * is turned away with a message, never ignored.
 */

/** What is wrong, or what is real and not simulated. */
export type Problem = { wrong: string } | { not: string }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
/** * stands for any text. */
const wildcard = (pattern: string, value: string) => new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*')}$`, 's').test(value)

const operators = ['prefix', 'suffix', 'anything-but', 'exists', 'wildcard', 'equals-ignore-case']
/** One of the values listed for a field. */
function fits(wanted: unknown, had: unknown): boolean {
  if (!isObject(wanted)) return had === wanted
  const [[operator, value]] = Object.entries(wanted)
  if (operator === 'exists') return (had !== undefined) === value
  if (typeof had !== 'string') return false
  if (operator === 'prefix') return had.startsWith(String(value))
  if (operator === 'suffix') return had.endsWith(String(value))
  if (operator === 'wildcard') return wildcard(String(value), had)
  if (operator === 'equals-ignore-case') return had.toLowerCase() === String(value).toLowerCase()
  return ![value].flat().some((v) => (isObject(v) ? fits(v, had) : v === had))
}
function matches(pattern: Record<string, unknown>, event: unknown): boolean {
  // A list in the event fits when any one of its items does.
  if (Array.isArray(event)) return event.some((item) => matches(pattern, item))
  return Object.entries(pattern).every(([key, wanted]) => {
    const had = isObject(event) ? event[key] : undefined
    if (!Array.isArray(wanted)) return matches(wanted as Record<string, unknown>, had)
    return wanted.some((w) => (Array.isArray(had) ? had.some((h) => fits(w, h)) : fits(w, had)))
  })
}
export const patternMatches = (pattern: string, event: unknown) => matches(JSON.parse(pattern) as Record<string, unknown>, event)

export function patternProblem(text: string): Problem | undefined {
  let pattern: unknown
  try { pattern = JSON.parse(text) } catch { return { wrong: 'Event pattern is not valid. Reason: it is not valid JSON' } }
  const check = (at: Record<string, unknown>): Problem | undefined => {
    for (const [key, value] of Object.entries(at)) {
      if (key === '$or') return { not: '$or in an event pattern' }
      if (Array.isArray(value)) {
        const odd = value.filter(isObject).flatMap((o) => Object.keys(o)).find((o) => !operators.includes(o))
        if (odd) return { not: `${odd} in an event pattern` }
      } else if (isObject(value)) { const found = check(value); if (found) return found }
      else return { wrong: `Event pattern is not valid. Reason: "${key}" must be an object or an array` }
    }
  }
  return isObject(pattern) && Object.keys(pattern).length ? check(pattern) : { wrong: 'Event pattern is not valid. Reason: it must be a JSON object' }
}

type Test = (event: unknown) => boolean
const field = (event: unknown, path: string) => path.split('.').reduce<unknown>((at, key) => {
  const [, name, index] = /^([^[]*)(?:\[(\d+)\])?$/.exec(key) ?? []
  const found = isObject(at) ? at[name] : undefined
  return index === undefined ? found : Array.isArray(found) ? found[Number(index)] : undefined
}, event)

/** Reads { ($.a = x) && ($.b != "y*") || ... }. `&&` binds tighter than `||`. */
function read(pattern: string): Test | undefined {
  const words = pattern.trim().match(/"(?:\\.|[^"])*"|&&|\|\||!=|[{}()=]|[^\s{}()=!&|"]+/g) ?? []
  let at = 0
  const take = (word: string) => words[at] === word && ++at > 0
  const one = (): Test | undefined => {
    if (take('(')) { const inner = either(); return inner && take(')') ? inner : undefined }
    const path = /^\$\.(.+)$/.exec(words[at] ?? '')?.[1]
    if (!path) return
    at++
    const not = words[at] === '!=', known = take('=') || take('!=')
    const value = words[at++]
    if (!known || value === undefined || /^[{}()=&|]/.test(value)) return
    const wanted = value.startsWith('"') ? value.slice(1, -1).replace(/\\(.)/g, '$1') : value
    return (event) => { const had = field(event, path); return had !== undefined && had !== null && typeof had !== 'object' && wildcard(wanted, String(had)) !== not }
  }
  const both = (): Test | undefined => {
    let test = one()
    while (test && take('&&')) { const a = test, b = one(); test = b && ((e) => a(e) && b(e)) }
    return test
  }
  const either = (): Test | undefined => {
    let test = both()
    while (test && take('||')) { const a = test, b = both(); test = b && ((e) => a(e) || b(e)) }
    return test
  }
  if (!take('{')) return
  const test = either()
  return test && take('}') && at === words.length ? test : undefined
}
export const filterMatches = (pattern: string, event: unknown) => read(pattern)?.(event) ?? false
export function filterProblem(pattern: string): Problem | undefined {
  if (/[<>%]|\bIS\b|NOT EXISTS/.test(pattern.replace(/"(?:\\.|[^"])*"/g, ''))) return { not: 'Comparing numbers, IS, NOT EXISTS and %expressions% in a filter pattern' }
  if (!pattern.trim().startsWith('{')) return { not: 'A filter pattern for plain text. Patterns for JSON fields, { $.eventName = ... },' }
  if (!read(pattern)) return { wrong: 'Invalid filter pattern' }
}
