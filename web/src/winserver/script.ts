/**
 * The PowerShell language on the practice PC: statements, variables, expressions, loops and error handling. It runs the
 * same commands as the server's console (cmdlets.ts), with the file commands of userfiles.ts in front of them. What it
 * does not know it says, and never skips.
 */
import { args, wildcard } from '../site/psline'
import { cmdlet, positions } from './cmdlets'
import { MY_HOME } from './pc'
import type { Server } from './model'
import { prop, selectObject, show, text, type Call, type Cmdlet, type Obj, type Shell, type Value } from './shell'
import { fileCommands, memberTable } from './userfiles'

class Failed extends Error {}
type Run = { server: Server; vars: Record<string, Value>; out: string[]; steps: number }

const isObj = (v: Value): v is Obj => typeof v === 'object' && !!v && 'kind' in v
const unsupported = (what: string): never => { throw new Failed(`This practice PC does not simulate ${what}. Real PowerShell has it: try it on your own computer.`) }

// ---------------------------------------------------------------- Splitting a line

/** Where the quote or bracket that opens at `at` closes. */
function closing(src: string, at: number): number {
  const open = src[at]
  if (open === '"' || open === "'") {
    for (let i = at + 1; i < src.length; i++) {
      if (open === '"' && src[i] === '`') i++
      else if (open === '"' && src[i] === '$' && src[i + 1] === '(') i = closing(src, i + 1)
      else if (src[i] === open) { if (src[i + 1] === open) i++; else return i }
    }
    throw new Failed(`The string is missing the terminator: ${open}.`)
  }
  const end = open === '(' ? ')' : open === '{' ? '}' : ']'
  for (let i = at + 1; i < src.length; i++) {
    if (src[i] === '"' || src[i] === "'" || '({['.includes(src[i])) i = closing(src, i)
    else if (src[i] === end) return i
  }
  throw new Failed(`Missing closing '${end}'.`)
}

/** Splits at a character that stands outside every quote and bracket. A # starts a comment. */
function split(src: string, at: (c: string) => boolean): string[] {
  const parts: string[] = []
  let from = 0, i = 0
  for (; i < src.length; i++) {
    const c = src[i]
    if (c === '"' || c === "'" || '({['.includes(c)) i = closing(src, i)
    else if (c === '#' && (i === 0 || /\s/.test(src[i - 1]))) break
    else if (at(c)) { parts.push(src.slice(from, i)); from = i + 1 }
  }
  parts.push(src.slice(from, i))
  return parts.map((p) => p.trim())
}
const statements = (src: string) => split(src, (c) => c === ';' || c === '\n').filter(Boolean)

// ---------------------------------------------------------------- Values

const units: Record<string, number> = { kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3 }
const number = (v: Value): number => {
  if (typeof v === 'number') return v
  if (typeof v === 'boolean') return v ? 1 : 0
  const found = /^\s*(-?\d+(?:\.\d+)?)(kb|mb|gb)?\s*$/i.exec(text(v))
  return found ? Number(found[1]) * (units[found[2]?.toLowerCase()] ?? 1) : NaN
}
const truth = (v: Value): boolean => (Array.isArray(v) ? (v.length > 1 ? true : truth(v[0])) : typeof v === 'object' && v ? true : !!v)
const list = (v: Value): Value[] => (v === undefined ? [] : Array.isArray(v) ? v : [v])
const one = (values: Value[]): Value => (values.length > 1 ? values : values[0])

function member(value: Value, name: string): Value {
  const low = name.toLowerCase()
  if (Array.isArray(value)) {
    if (low === 'count' || low === 'length') return value.length
    return one(value.map((v) => member(v, name)).filter((v) => v !== undefined))
  }
  if (value === undefined) return low === 'count' || low === 'length' ? 0 : undefined
  if (isObj(value) && value.kind !== 'Text') return low === 'count' ? 1 : prop(value, name)
  if (low === 'length') return text(value).length
  return low === 'count' ? 1 : undefined
}

function compare(op: string, left: Value, right: Value): Value {
  const name = op.replace(/^-[ci](?=eq|ne|like|notlike|match|notmatch|contains|in$|replace|split)/, '-').slice(1)
  if (name === 'contains' || name === 'notcontains') return list(left).some((v) => truth(compare('-eq', v, right))) === (name === 'contains')
  if (name === 'in' || name === 'notin') return list(right).some((v) => truth(compare('-eq', v, left))) === (name === 'in')
  // With a list on the left, a comparison keeps the ones that pass.
  if (Array.isArray(left)) return left.filter((v) => truth(compare(op, v, right)))
  const a = text(left).toLowerCase(), b = text(right).toLowerCase()
  const numbers = typeof left === 'number' && !Number.isNaN(number(right))
  const order = numbers ? number(left) - number(right) : a.localeCompare(b)
  const pattern = () => { try { return new RegExp(text(right), 'i') } catch { throw new Failed(`Invalid regular expression pattern: ${text(right)}.`) } }
  switch (name) {
    case 'eq': return numbers ? order === 0 : a === b
    case 'ne': return numbers ? order !== 0 : a !== b
    case 'gt': return order > 0
    case 'ge': return order >= 0
    case 'lt': return order < 0
    case 'le': return order <= 0
    case 'like': return wildcard(text(right)).test(text(left))
    case 'notlike': return !wildcard(text(right)).test(text(left))
    case 'match': return pattern().test(text(left))
    case 'notmatch': return !pattern().test(text(left))
    default: return unsupported(`the operator ${op}`)
  }
}

function variable(run: Run, name: string): Value {
  const low = name.toLowerCase()
  if (low === 'true') return true
  if (low === 'false') return false
  if (low === 'null') return undefined
  if (low === 'home') return MY_HOME
  if (low === 'pwd') return run.server.pc!.cwd
  if (low === 'env:username') return 'alex'
  if (low === 'env:userprofile') return MY_HOME
  if (low === 'env:temp') return `${MY_HOME}\\AppData\\Local\\Temp`
  if (low === 'env:computername') return 'PRACTICE-PC'
  if (low.startsWith('env:')) return unsupported(`$${name}`)
  return run.vars[low === 'psitem' ? '_' : low]
}

const named = /^\$(\{[^}]+\}|env:\w+|\w+)/i

/** Text in double quotes, with the values put in. */
function filled(run: Run, src: string): string {
  let out = ''
  for (let i = 0; i < src.length; i++) {
    const c = src[i], rest = src.slice(i)
    if (c === '`') out += ({ n: '\n', t: '\t' } as Record<string, string>)[src[i + 1]] ?? src[i + 1] ?? '', i++
    else if (c === '"' && src[i + 1] === '"') out += '"', i++
    else if (rest.startsWith('$(')) {
      const end = closing(src, i + 1)
      out += list(block(run, src.slice(i + 2, end))).map(text).join(' ')
      i = end
    } else {
      const found = named.exec(rest)
      if (found) { out += list(variable(run, found[1].replace(/[{}]/g, ''))).map(text).join(' '); i += found[0].length - 1 } else out += c
    }
  }
  return out
}

// ---------------------------------------------------------------- Expressions

const operator = /^(-[ci]?(?:eq|ne|gt|ge|lt|le|like|notlike|match|notmatch|contains|notcontains|in|notin|split|join|replace)|-and|-or|-xor|-is|-as|-f)\b/i

/** Reads an expression from `src`, such as 'x' * [int]$size or $_.Length -gt 1KB. */
function evaluate(run: Run, src: string): Value {
  let at = 0
  const space = () => { while (/\s/.test(src[at] ?? '')) at++ }
  const take = (pattern: RegExp) => { space(); const found = pattern.exec(src.slice(at)); if (found) at += found[0].length; return found }

  function primary(): Value {
    space()
    const c = src[at]
    if (c === "'" || c === '"') {
      const end = closing(src, at), inside = src.slice(at + 1, end)
      at = end + 1
      return c === "'" ? inside.replace(/''/g, "'") : filled(run, inside)
    }
    if (c === '(' || src.startsWith('@(', at) || src.startsWith('$(', at)) {
      const open = c === '(' ? at : at + 1, end = closing(src, open), inside = src.slice(open + 1, end)
      at = end + 1
      return c === '@' ? list(block(run, inside)) : block(run, inside)
    }
    if (c === '{') { const end = closing(src, at), whole = src.slice(at, end + 1); at = end + 1; return whole }
    if (src.startsWith('@{', at)) return unsupported('hashtables, @{ }')
    const type = take(/^\[(\w+)\]/)
    if (type) {
      const value = unary()
      const kind = type[1].toLowerCase()
      if (kind === 'int' || kind === 'long' || kind === 'double') {
        const n = number(value)
        if (Number.isNaN(n)) throw new Failed(`Cannot convert value "${text(value)}" to type "System.${kind === 'int' ? 'Int32' : kind === 'long' ? 'Int64' : 'Double'}".`)
        return kind === 'double' ? n : Math.round(n)
      }
      if (kind === 'string') return list(value).map(text).join(' ')
      return unsupported(`the type [${type[1]}]`)
    }
    const name = take(/^\$(\{[^}]+\}|env:\w+|\w+)/i)
    if (name) return variable(run, name[1].replace(/[{}]/g, ''))
    const digits = take(/^\d+(\.\d+)?(kb|mb|gb)?(?![\w\\])/i)
    if (digits) return number(digits[0])
    const word = take(/^[^\s,)+|]+/)
    if (word) return word[0]
    throw new Failed('Missing expression after an operator.')
  }

  function postfix(): Value {
    let value = primary()
    for (;;) {
      const dot = /^\.(\w+)(\()?/.exec(src.slice(at))
      if (dot) {
        at += dot[0].length
        if (!dot[2]) { value = member(value, dot[1]); continue }
        const end = closing(src, at - 1), given = src.slice(at, end).trim()
        at = end + 1
        const method = dot[1].toLowerCase()
        if (method === 'toupper' && !given) value = text(value).toUpperCase()
        else if (method === 'tolower' && !given) value = text(value).toLowerCase()
        else return unsupported(`the method .${dot[1]}()`)
      } else if (src[at] === '[') {
        const end = closing(src, at), index = number(evaluate(run, src.slice(at + 1, end)))
        at = end + 1
        const all = typeof value === 'string' ? [...value] : list(value)
        value = all[index < 0 ? all.length + index : index]
      } else return value
    }
  }

  function unary(): Value {
    if (take(/^(-not\b|!)/i)) return !truth(unary())
    const joined = take(/^-(join|split)\b/i)
    if (joined) return joined[1].toLowerCase() === 'join' ? list(unary()).map(text).join('') : text(unary()).trim().split(/\s+/)
    if (take(/^-(?=[$(])/)) return -number(unary())
    const negative = take(/^-\d+(\.\d+)?(kb|mb|gb)?/i)
    if (negative) return number(negative[0])
    return postfix()
  }

  function commas(): Value {
    const first = unary()
    if (!take(/^,/)) return first
    const all = [first]
    do all.push(unary()); while (take(/^,/))
    return all
  }

  function range(): Value {
    const from = commas()
    if (!take(/^\.\./)) return from
    const a = number(from), b = number(commas())
    if (!(Math.abs(b - a) < 1000)) return unsupported('a range of more than a thousand numbers')
    return Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => a + (b >= a ? i : -i))
  }

  function times(): Value {
    let left = range()
    for (let found = take(/^[*/%]/); found; found = take(/^[*/%]/)) {
      const right = number(range())
      if (found[0] === '*' && (typeof left === 'string' || Array.isArray(left))) {
        if (!(right >= 0 && right <= 100000)) return unsupported('repeating something that often')
        left = typeof left === 'string' ? left.repeat(right) : Array.from({ length: right }, () => left as Value[]).flat()
        continue
      }
      if (found[0] !== '*' && right === 0) throw new Failed('Attempted to divide by zero.')
      const a = number(left)
      if (Number.isNaN(a) || Number.isNaN(right)) throw new Failed(`You cannot use "${found[0]}" on these values.`)
      left = found[0] === '*' ? a * right : found[0] === '/' ? a / right : a % right
    }
    return left
  }

  function plus(): Value {
    let left = times()
    for (let found = take(/^(\+|-(?=\s|\d|\$|\())/); found; found = take(/^(\+|-(?=\s|\d|\$|\())/)) {
      const right = times()
      if (found[0] === '+' && Array.isArray(left)) left = [...left, ...list(right)]
      else if (found[0] === '+' && typeof left === 'string') left = left + list(right).map(text).join(' ')
      else {
        const a = number(left ?? 0), b = number(right ?? 0)
        if (Number.isNaN(a) || Number.isNaN(b)) throw new Failed(`Cannot convert value "${text(Number.isNaN(a) ? left : right)}" to type "System.Int32".`)
        left = found[0] === '+' ? a + b : a - b
      }
    }
    return left
  }

  function comparison(): Value {
    let left = plus()
    for (;;) {
      space()
      const op = operator.exec(src.slice(at))?.[0].toLowerCase()
      if (!op || /^-(and|or|xor)$/.test(op)) return left
      at += op.length
      if (op === '-is' || op === '-as' || op === '-f') return unsupported(`the operator ${op}`)
      const right = plus()
      if (/split$/.test(op)) left = list(left).flatMap((v) => text(v).split(new RegExp(text(right), 'i')))
      else if (/join$/.test(op)) left = list(left).map(text).join(text(right))
      else if (/replace$/.test(op)) {
        const [find, put] = list(right)
        const swap = (v: Value) => text(v).replace(new RegExp(text(find), 'gi'), text(put))
        left = Array.isArray(left) ? left.map(swap) : swap(left)
      } else left = compare(op, left, right)
    }
  }

  let value = comparison()
  for (let found = take(/^-(and|or|xor)\b/i); found; found = take(/^-(and|or|xor)\b/i)) {
    const right = truth(comparison()), left = truth(value), op = found[1].toLowerCase()
    value = op === 'and' ? left && right : op === 'or' ? left || right : left !== right
  }
  space()
  if (at < src.length) throw new Failed(`Unexpected token '${src.slice(at).split(/\s/)[0]}' in expression or statement.`)
  return value
}

// ---------------------------------------------------------------- Commands

const aliases: Record<string, string> = {
  cd: 'set-location', chdir: 'set-location', sl: 'set-location', pwd: 'get-location', gl: 'get-location', cat: 'get-content', type: 'get-content', gc: 'get-content',
  copy: 'copy-item', cp: 'copy-item', cpi: 'copy-item', mv: 'move-item', move: 'move-item', mi: 'move-item', ren: 'rename-item', rni: 'rename-item', gi: 'get-item',
  ni: 'new-item', ac: 'add-content', gm: 'get-member', help: 'get-help', gci: 'get-childitem', dir: 'get-childitem', ls: 'get-childitem', del: 'remove-item',
  rm: 'remove-item', ri: 'remove-item', rd: 'remove-item', rmdir: 'remove-item', erase: 'remove-item', md: 'mkdir', echo: 'write-output', write: 'write-output',
  fl: 'format-list', ft: 'format-table', select: 'select-object', sort: 'sort-object', where: 'where-object', '?': 'where-object', '%': 'foreach-object',
  foreach: 'foreach-object', measure: 'measure-object', clc: 'clear-content', gcm: 'get-command',
}
const full = (name: string) => aliases[name.toLowerCase()] ?? name.toLowerCase()

/** The words of one command, each as it was typed. Words joined by commas stay one. */
function words(src: string): string[] {
  const out: string[] = []
  for (const part of split(src, (c) => /\s/.test(c)).filter(Boolean)) {
    if (out.length && (out.at(-1)!.endsWith(',') || part.startsWith(','))) out[out.length - 1] += part
    else out.push(part)
  }
  return out
}

/** What a word given to a command stands for. */
function argument(run: Run, word: string): Value {
  const parts = split(word, (c) => c === ',').filter(Boolean)
  if (parts.length > 1) return parts.flatMap((p) => list(argument(run, p)))
  if (word.startsWith('{')) return word
  if (/^["'($@[]/.test(word)) {
    // "$folder\file.txt" without quotes: a variable with text after it is filled in like text in quotes.
    return /^\$[\w:]+[\\/-]/.test(word) ? filled(run, word) : evaluate(run, word)
  }
  if (/^-?\d+(\.\d+)?(kb|mb|gb)?$/i.test(word)) return number(word)
  return word.includes('$') ? filled(run, word) : word
}

type Command = { name: string; typed: string; rest: string[]; action?: string }

function cmd(src: string): Command {
  const [first, ...rest] = words(src)
  const found = rest.findIndex((w) => /^-(erroraction|ea)$/i.test(w))
  const action = found >= 0 ? rest.splice(found, 2)[1]?.toLowerCase() : undefined
  return { name: full(first), typed: first, rest, action }
}

const errorText = (run: Run, message: string) => {
  run.vars.error = [{ kind: 'Text', ref: message, props: {} }, ...list(run.vars.error).slice(0, 19)]
  return message.split('\n')
}

/** Runs a command with its words worked out. */
function invoke(run: Run, { name, typed: spelled, rest }: Command, input?: Obj[]): Obj[] {
  const own: Cmdlet | undefined = fileCommands.find((c) => c.name.toLowerCase() === name) ?? cmdlet(name)
  if (!own) throw new Failed(`${spelled} : The term '${spelled}' is not recognized here. It is not one of the commands on this practice PC.\nType man for the ones that are. If Windows has it, try it on your own computer.`)
  if (/-(AD|GP|DnsServer|DhcpServer|WB)/i.test(name)) throw new Failed(`${name} : The term '${spelled}' is not recognized as the name of a cmdlet, function, script file, or operable program.`)
  const fail = (message: string): never => { throw new Failed(`${own.name} : ${message}`) }
  // Parameter names are read first; each value is put aside and looked up again afterwards.
  const held: Value[] = []
  const typed = rest.map((w) => (/^-[a-z]+(:.*)?$/i.test(w) ? w : `\u0002${held.push(argument(run, w)) - 1}`))
  const given = args(typed, own.params.map((p) => p.toLowerCase()), (own.switches ?? []).map((s) => s.toLowerCase()))
  if (given.unknown) fail(`A parameter cannot be found that matches parameter name '${given.unknown}'.\nIf Windows has this parameter, it is not simulated here.`)
  const back = (w: string) => (w.startsWith('\u0002') ? held[Number(w.slice(1))] : w)
  const values: Record<string, Value> = Object.fromEntries(Object.entries(given.named).map(([k, v]) => [k, v === '' ? '' : back(v)]))
  let loose = given.loose.map(back)
  const order = own.params.length ? positions[own.name] ?? own.params : []
  if (order.length) {
    const open = order.filter((p) => !(p in values) && !(input && (p === 'path' || p === 'name')))
    if (loose.length > open.length) fail(`A positional parameter cannot be found that accepts argument '${text(loose[open.length])}'.`)
    loose.forEach((value, i) => { values[open[i]] = value })
    loose = []
  }
  const call: Call = {
    server: given.whatIf ? structuredClone(run.server) : run.server, named: values, loose, input, fail, whatIf: given.whatIf,
    passes: () => true, print: (...lines) => { run.out.push(...lines) }, ask: () => unsupported('typing a password here'),
  }
  const result = own.run(call) ?? []
  if (call.whatIf) { run.out.push(own.whatIf?.(call.target ?? '') ?? `What if: Performing the operation "${own.name}"${call.target ? ` on target "${call.target}"` : ''}.`); return [] }
  return result
}

/** A plain value in a pipe is wrapped as text, and remembered so that False and 5 stay what they were. */
const plain = new WeakMap<Obj, Value>()
const asObj = (v: Value): Obj => {
  if (isObj(v)) return v
  const wrapped: Obj = { kind: 'Text', ref: text(v), props: { Length: text(v).length } }
  plain.set(wrapped, v)
  return wrapped
}
const asValue = (o: Obj): Value => (o.kind !== 'Text' ? o : plain.has(o) ? plain.get(o) : o.ref)

/** Prints what came out of a statement: text line by line, objects as tables and lists. */
function print(run: Run, values: Value[], as?: 'list' | 'table', only: string[] = [], all = false) {
  const objects = values.filter((v) => v !== undefined).map(asObj)
  for (let from = 0, to = 1; from < objects.length; to++) {
    if (to < objects.length && objects[to].kind === objects[from].kind) continue
    show(run, objects.slice(from, to), as, only, all)
    from = to
  }
}

/** A script block, run once with $_ standing for the item. */
function within(run: Run, item: Value, src: string): Value[] {
  const before = run.vars._
  run.vars._ = item
  const out = list(block(run, src))
  run.vars._ = before
  return out
}

const inside = (braced: string) => braced.trim().replace(/^\{([\s\S]*)\}$/, '$1')

/** One stage that works on what is piped into it. Undefined when the name is not one of these. */
function shaping(run: Run, { name, rest }: Command, input: Obj[]): Obj[] | undefined {
  const plain = rest.filter((w) => !/^-[a-z]/i.test(w))
  const has = (flag: string) => rest.some((w) => w.toLowerCase().startsWith(`-${flag}`))
  const names = () => plain.flatMap((w) => list(argument(run, w))).map(text)
  if (name === 'where-object') {
    const braces = rest.find((w) => w.startsWith('{'))
    if (braces) return input.filter((o) => truth(one(within(run, asValue(o), inside(braces)))))
    const words = rest.filter((w) => !/^-(property|value)$/i.test(w))
    const not = /^-not$/i.test(words[0] ?? '')
    const [property, op, value] = not ? words.slice(1) : words
    if (!property) throw new Failed('Where-Object : Give a test, for example Where-Object Length -gt 100.')
    return input.filter((o) => {
      const had = member(asValue(o), property)
      return op ? truth(compare(op.toLowerCase(), had, argument(run, value ?? ''))) : truth(had) !== not
    })
  }
  if (name === 'foreach-object') {
    const braces = rest.filter((w) => w.startsWith('{'))
    if (braces.length > 1) return unsupported('ForEach-Object with -Begin or -End blocks')
    if (!braces.length) return input.map((o) => asObj(member(asValue(o), plain[0] ?? '')))
    return input.flatMap((o) => within(run, asValue(o), inside(braces[0]))).map(asObj)
  }
  if (name === 'select-object') {
    const skip = rest.findIndex((w) => /^-(unique|index|excludeproperty)/i.test(w))
    if (skip >= 0) return unsupported(`Select-Object ${rest[skip]}`)
    return selectObject(rest.map((w) => w.replace(/,\s+/g, ',').replace(/,/g, '\u0001')), input)
  }
  if (name === 'sort-object') {
    const by = names(), down = has('desc')
    const key = (o: Obj, n?: string) => (n ? member(asValue(o), n) : asValue(o))
    const order = (a: Value, b: Value) => (typeof a === 'number' && typeof b === 'number' ? a - b : text(a).localeCompare(text(b), 'en', { numeric: true }))
    return [...input].sort((a, b) => (by.length ? by : [undefined]).reduce((found, n) => found || order(key(a, n), key(b, n)), 0) * (down ? -1 : 1))
  }
  if (name === 'measure-object') {
    const property = names()[0]
    const figures = input.map((o) => number(property ? member(asValue(o), property) : asValue(o)))
    const sum = has('sum') ? figures.reduce((a, b) => a + b, 0) : ''
    return [{ kind: 'Measure', ref: '', props: { Count: input.length, Average: has('ave') ? figures.reduce((a, b) => a + b, 0) / (figures.length || 1) : '', Sum: sum, Maximum: has('max') ? Math.max(...figures) : '', Minimum: has('min') ? Math.min(...figures) : '', Property: property ?? '' } }]
  }
  if (name === 'get-member') return memberTable(input[0]) ?? unsupported('Get-Member for anything but files and folders')
  return undefined
}

/** The stages of a pipe, each handing its objects on. */
function pipeline(run: Run, src: string): Value[] {
  const stages = split(src, (c) => c === '|')
  let input: Obj[] | undefined
  for (const [i, stage] of stages.entries()) {
    if (!stage) throw new Failed('An empty pipe element is not allowed.')
    if (/(^|\s)\d?>>?($|\s)/.test(stage.replace(/(["'])(?:(?!\1).)*\1|\{[\s\S]*\}/g, ''))) return unsupported('writing output to a file with >. Set-Content writes a file')
    if (i === 0 && /^(["'$(@[]|!|-not\b|-join\b|\d+(\.\d+)?(kb|mb|gb)?\s*($|[-+*/%,]|\.\.|-[a-z]))/i.test(stage)) {
      input = list(evaluate(run, stage)).map(asObj)
      continue
    }
    const command = cmd(stage)
    if (command.name === 'format-list' || command.name === 'format-table') {
      const only = command.rest.filter((w) => !w.startsWith('-')).flatMap((w) => list(argument(run, w))).map(text)
      print(run, (input ?? []).map(asValue), command.name === 'format-list' ? 'list' : 'table', only.filter((o) => o !== '*'), only.includes('*'))
      input = []
      continue
    }
    if (command.name === 'out-null') { input = []; continue }
    if (command.name === 'out-host' || command.name === 'out-string') continue
    try {
      input = shaping(run, command, input ?? []) ?? invoke(run, command, input)
    } catch (error) {
      // A command's own error is reported and the line goes on, unless -ErrorAction Stop asks for it to count.
      const missing = error instanceof Failed && / : The term '|does not simulate/.test(error.message)
      if (!(error instanceof Failed) || missing || command.action === 'stop') throw error
      if (command.action !== 'silentlycontinue') run.out.push(...errorText(run, error.message))
      input = []
    }
  }
  return (input ?? []).map(asValue)
}

// ---------------------------------------------------------------- Statements

/** The brackets or braces that `src` starts with, and what follows them. */
function group(src: string, open: '(' | '{', after: string): [string, string] {
  const from = src.trimStart()
  if (from[0] !== open) throw new Failed(`Missing '${open}' after '${after}'.`)
  const end = closing(from, 0)
  return [from.slice(1, end), from.slice(end + 1).trimStart()]
}

function statement(run: Run, src: string): Value[] {
  if (++run.steps > 2000) throw new Failed('This practice PC stops a script after 2000 steps. Nothing is wrong with your computer.')
  const keyword = /^(foreach|if|while|try|function|switch|for|do)\b\s*(?=[({]|[\w-]+\s*[({])/i.exec(src)?.[1].toLowerCase()
  if (keyword === 'foreach') {
    const [head, after] = group(src.slice(7), '(', 'foreach')
    const found = /^\s*\$(\w+)\s+in\s+([\s\S]+)$/i.exec(head)
    if (!found) throw new Failed("Missing variable name after 'foreach', as in foreach ($file in Get-ChildItem) { }.")
    const [body, rest] = group(after, '{', 'foreach')
    const out = pipeline(run, found[2].trim()).flatMap((item) => { run.vars[found[1].toLowerCase()] = item; return list(block(run, body)) })
    return [...out, ...(rest ? statement(run, rest) : [])]
  }
  if (keyword === 'if') {
    let rest = src.slice(2), out: Value[] = [], done = false
    for (;;) {
      const [test, after] = group(rest, '(', 'if')
      const [body, next] = group(after, '{', 'if')
      if (!done && truth(block(run, test))) { out = list(block(run, body)); done = true }
      const other = /^(elseif|else)\b/i.exec(next)
      if (!other) return out
      if (other[1].toLowerCase() === 'else') return done ? out : list(block(run, group(next.slice(4), '{', 'else')[0]))
      rest = next.slice(6)
    }
  }
  if (keyword === 'while') {
    const [test, after] = group(src.slice(5), '(', 'while')
    const [body] = group(after, '{', 'while')
    const out: Value[] = []
    while (truth(block(run, test))) {
      if (++run.steps > 2000) throw new Failed('This practice PC stops a loop after 2000 rounds.')
      out.push(...list(block(run, body)))
    }
    return out
  }
  if (keyword === 'try') {
    const [body, after] = group(src.slice(3), '{', 'try')
    let rest = after, caught: string | undefined, final: string | undefined
    const handler = /^catch\b\s*/i.exec(rest)
    if (handler) {
      if (rest[handler[0].length] === '[') return unsupported('a catch for one kind of error')
      ;[caught, rest] = group(rest.slice(handler[0].length), '{', 'catch')
    }
    if (/^finally\b/i.test(rest)) [final] = group(rest.slice(7), '{', 'finally')
    if (caught === undefined && final === undefined) throw new Failed('The Try statement is missing its Catch or Finally block.')
    const out: Value[] = []
    try {
      for (const line of statements(body)) out.push(...statement(run, line))
    } catch (error) {
      if (!(error instanceof Failed) || caught === undefined || /does not simulate/.test(error.message)) throw error
      errorText(run, error.message)
      out.push(...within(run, error.message.replace(/^[\w-]+ : /, ''), caught))
    }
    return [...out, ...(final === undefined ? [] : list(block(run, final)))]
  }
  if (keyword) return unsupported(keyword === 'function' ? 'writing functions' : `the ${keyword} statement`)
  const set = /^((?:\$\w+\s*,\s*)*\$\w+)\s*(\+|-)?=(?!=)\s*([\s\S]+)$/.exec(src)
  if (set) {
    const targets = set[1].split(',').map((t) => t.trim().slice(1).toLowerCase())
    const values = pipeline(run, set[3])
    if (targets.length > 1) targets.forEach((t, i) => { run.vars[t] = i === targets.length - 1 ? one(values.slice(i)) : values[i] })
    else if (set[2]) run.vars[targets[0]] = evaluate({ ...run, vars: { ...run.vars, _a: run.vars[targets[0]], _b: one(values) } }, `$_a ${set[2]} $_b`)
    else run.vars[targets[0]] = one(values)
    return []
  }
  if (/^\$\w+(\.\w+)+\s*=/.test(src)) return unsupported('changing a property of an object')
  return pipeline(run, src)
}

/** The statements of a block or of a bracket, and what they give back. */
function block(run: Run, src: string): Value {
  return one(statements(src).flatMap((s) => statement(run, s)))
}

/** One typed line. What it did before a failure stays done, as on Windows. */
export function runScript(server: Server, line: string, vars: Record<string, Value>): Shell {
  const run: Run = { server: structuredClone(server), vars: { ...vars }, out: [], steps: 0 }
  try {
    for (const source of statements(line)) {
      try {
        print(run, statement(run, source))
      } catch (error) {
        if (!(error instanceof Failed)) throw error
        run.out.push(...errorText(run, error.message))
      }
    }
  } catch (error) {
    if (!(error instanceof Failed)) throw error
    run.out.push(...errorText(run, error.message))
  }
  return { server: run.server, vars: run.vars, out: run.out }
}
