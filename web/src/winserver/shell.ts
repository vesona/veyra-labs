/**
 * The server's PowerShell: lines, pipes, variables, $_ and script blocks, filters and the way results are printed. The
 * cmdlets themselves are in the files beside this one and are listed in cmdlets.ts. It reads a line with the same
 * reader as the other Windows consoles (../site/psline.ts).
 */
import { args, asTyped, bareValue, command, list, parse, readFilter, typedName, unknownCommand, wasQuoted, whereFilter, type Filter, type Statement } from '../site/psline'
import { cmdlet as named, positions } from './cmdlets'
import { HOME, type Server } from './model'
import { runScript } from './script'
import { MY_HOME } from './pc'

/**
 * One object in a pipe: what kind it is, what it stands for, and what it shows. A view names the columns of the usual
 * table when that is not every property; a heading is printed above it.
 */
export type Obj = { kind: string; ref: string; props: Record<string, unknown>; secure?: string; view?: string[]; heading?: string
  /** Where Windows heads a column otherwise than by the property's name, on one line or two, or makes it wider. */
  titles?: Record<string, string>; widths?: number[]
  /** How wide a column may be in a table: a longer text is cut and ends in three dots. */
  cut?: Record<string, number>
  /** Numbers that Windows sets to the left, and columns of numbers whose heading alone it sets to the left. */
  left?: string[]; headLeft?: string[]
  /** Columns that Windows sets to the right under their headings, such as yes-or-no settings of the network commands. */
  right?: string[]
  /** Columns whose heading is set to the right though they hold words. */
  headRight?: string[]
  /** What a list shows, under which labels, when that is not every property by its own name. */
  listed?: [label: string, property: string][]
  /** How the usual table or list words a value, where that is not the value itself, such as a size in GB. */
  shown?: Record<string, string> }
export type Secure = { secure: string }
export type Value = string | boolean | number | Secure | Obj | Value[] | undefined

export type Call = {
  server: Server
  /** Parameters by name, without the dash. A switch is there with an empty value. */
  named: Record<string, Value>
  loose: Value[]
  /** What the pipe handed over. Undefined when nothing is piped in. */
  input?: Obj[]
  /** Whether an object passes the command's -Filter. Without one, every object does. */
  passes: (o: Obj) => boolean
  print: (...lines: string[]) => void
  /** Stops the command with PowerShell's kind of error. */
  fail: (message: string) => never
  /** Asks for a password on the next line. */
  ask: () => Secure
  /** What the command is about, as -WhatIf names it. */
  target?: string
  /** Set when the command ran with -WhatIf, so nothing may change. */
  whatIf: boolean
}
export type Cmdlet = {
  name: string
  params: string[]
  switches?: string[]
  use: string
  does: string
  run: (call: Call) => Obj[] | void
  /** What -WhatIf prints, where the command words it in its own way. */
  whatIf?: (target: string) => string
}

export type Shell = {
  server: Server
  out: string[]
  vars: Record<string, Value>
  /** A line that stopped to ask for a password, and the ones already typed for it. */
  pending?: { statement: Statement; rest: Statement[]; answers: string[] }
}

class Failed extends Error {}
class NeedsInput extends Error {}

export const prompt = 'PS C:\\>'
/** The practice PC's prompt says which folder you are in. */
export const promptOf = (server: Server) => (server.pc ? `PS ${server.pc.cwd}>` : prompt)

/** How each kind of object is shown when the pipe does not choose: a table of these, or a list of everything. */
const views: Record<string, string[] | 'list'> = {
  ADGroup: 'list', ADMember: 'list', ADUser: 'list', ADObject: 'list', TestNet: 'list', PortFilter: 'list', TaskAction: 'list', TaskPrincipal: 'list', TaskSettings: 'list', TaskInfo: 'list', Registry: 'list',
}

const isObj = (v: Value): v is Obj => typeof v === 'object' && !!v && 'kind' in v
export const text = (v: Value): string => {
  if (v === undefined) return ''
  if (typeof v === 'boolean') return v ? 'True' : 'False'
  if (Array.isArray(v)) return v.length === 1 ? text(v[0]) : `{${v.map(text).join(', ')}}`
  if (isObj(v)) return v.ref
  if (typeof v === 'object') return 'System.Security.SecureString'
  return String(v)
}

/** A property by name, whatever its case. */
export const prop = (o: Obj, name: string): Value => {
  const key = Object.keys(o.props).find((k) => k.toLowerCase() === name.toLowerCase())
  return key === undefined ? undefined : (o.props[key] as Value)
}

const passes = (filter: Filter, o: Obj) => filter.passes((name) => { const had = name ? prop(o, name) : o.ref; return Array.isArray(had) && !had.length ? '' : text(had) })

type Session = { server: Server; vars: Record<string, Value>; out: string[]; answers: string[]; asked: number }

/** What a word of a command stands for: a variable, something in brackets, or itself. */
function valueOf(session: Session, word: string): Value {
  if (/^\$true$/i.test(word)) return true
  if (/^\$false$/i.test(word)) return false
  if (/^\$null$/i.test(word)) return undefined
  // The two variables of Windows itself that lessons use.
  const env = /^\$env:(temp|username|userprofile)((?:\\.*)?)$/i.exec(word)
  const me = session.server.pc ? MY_HOME : HOME
  if (env) return ({ temp: `${me}\\AppData\\Local\\Temp`, userprofile: me, username: me.slice(me.lastIndexOf('\\') + 1) } as Record<string, string>)[env[1].toLowerCase()] + env[2]
  // Kept by PowerShell itself, and not to be set.
  const home = /^\$home((?:\\.*)?)$/i.exec(word)
  if (home) return me + home[1]
  const variable = /^\$(\w+|_)(\[(\d+)\])?((?:\.\w+)*)$/.exec(word)
  if (variable) {
    let found = session.vars[variable[1].toLowerCase()]
    if (found === undefined) return undefined
    if (variable[2]) found = (Array.isArray(found) ? found : [found])[Number(variable[3])]
    return dotted(found, variable[4])
  }
  const bracketed = /^@?\((.*)\)((?:\.\w+)*)$/s.exec(word)
  if (bracketed) {
    // ($user.Name) is the value itself. Anything else in brackets is a command to run.
    if (/^\$[\w.[\]]+$/.test(bracketed[1].trim())) return dotted(valueOf(session, bracketed[1].trim()), bracketed[2])
    const statements = parse(bracketed[1], true), [first] = statements[0] ?? []
    // ('Dana', 'Omar') is a list of values.
    if (first && statements.length === 1 && statements[0].length === 1 && first.length === 1 && wasQuoted(first, 0)) return dotted(values(session, typedName(first)), bracketed[2])
    const results = statements.flatMap((s) => pipeline(session, s))
    return dotted(results.length === 1 ? results[0] : results, bracketed[2])
  }
  return asTyped(filledIn(session, word))
}
/** "$first.$last" and "$($user.Name) (left)" with the values put in. A name that nothing was kept under stays as it is. */
const filledIn = (session: Session, words: string) => words.replace(/\$(\([^()]*\))|\$(env:(?:temp|username|userprofile)|home)\b|\$(\w+)/gi, (whole, inBrackets?: string, windows?: string, name?: string) =>
  inBrackets ? text(valueOf(session, inBrackets)) : windows ? text(valueOf(session, `$${windows}`))
    : name!.toLowerCase() in session.vars ? text(session.vars[name!.toLowerCase()]) : whole)

const dotted = (value: Value, path = ''): Value => path.split('.').filter(Boolean).reduce<Value>((v, name) =>
  Array.isArray(v) ? v.map((one) => (isObj(one) ? prop(one, name) : undefined)) : v !== undefined && isObj(v) ? prop(v, name) : undefined, value)

/** A value in a filter, as it was typed. Only single quotes keep a variable's name as it is. */
const filterValue = (session: Session) => (typed: string) => (typed.startsWith("'") || /^\$(true|false)$/i.test(typed) ? bareValue(typed) : text(valueOf(session, bareValue(typed))))

/** An Active Directory -Filter. * is everything. "Name -eq '$name'" has the value put in, as in any text in double quotes. */
function directoryFilter(session: Session, raw: string): (o: Obj) => boolean {
  const bare = raw.trim().replace(/^\{(.*)\}$/s, '$1').trim().replace(/'[^']*'|"[^"]*"/g, (part) => filledIn(session, part))
  if (!bare || bare === '*') return () => true
  const filter = readFilter(bare, { directory: true, resolve: filterValue(session) })
  if ('error' in filter) throw new Failed(filter.error)
  return (o) => passes(filter, o)
}

/** A parameter's value, keeping a comma list as a list. */
const values = (session: Session, raw: string): Value => {
  const parts = list(raw).map((w) => valueOf(session, w))
  return parts.length > 1 ? parts.flatMap((p) => (Array.isArray(p) ? p : [p])) : parts.length ? parts[0] : ''
}

/** A value as the list it is. */
export const many = (v: Value): Value[] => (v === undefined || v === '' ? [] : Array.isArray(v) ? v : [v])

function pipeline(session: Session, stages: Statement): Obj[] {
  let input: Obj[] | undefined
  let printed = false
  for (const stage of stages) {
    const [name, ...rest] = stage
    // Text in quotes at the head of a pipe is a value, as it was typed.
    if (stage === stages[0] && !rest.length && wasQuoted(stage, 0)) {
      const value = text(valueOf(session, typedName(stage)))
      input = [{ kind: 'Text', ref: value, props: { Length: value.length } }]
      continue
    }
    if (name.startsWith('@{') || rest.some((word, i) => /^@\w+$/.test(word) && !wasQuoted(stage, i + 1))) {
      throw new Failed('This server does not simulate a table of parameters such as @{ Name = "x" }. Type the parameters in the command.')
    }
    if (name === 'where-object') { input = whereObject(session, rest, input ?? []); continue }
    if (name === 'foreach-object') { input = forEachObject(session, rest, input ?? []); continue }
    if (name === 'select-object') { input = selectObject(rest, input ?? []); continue }
    if (name === 'sort-object') {
      const by = rest.filter((w) => !w.startsWith('-')).flatMap(list)
      const down = rest.some((w) => /^-desc/i.test(w))
      input = [...input ?? []].sort((a, b) => text(prop(a, by[0] ?? 'Name')).localeCompare(text(prop(b, by[0] ?? 'Name')), 'en', { numeric: true }) * (down ? -1 : 1))
      continue
    }
    if (name === 'measure-object') { input = [{ kind: 'Measure', ref: '', props: { Count: input?.length ?? 0 } }]; continue }
    if (name === 'format-list' || name === 'format-table') {
      const only = rest.filter((w) => !w.startsWith('-')).flatMap(list)
      show(session, input ?? [], name === 'format-list' ? 'list' : 'table', only.filter((o) => o !== '*'), only.includes('*'))
      input = []; printed = true
      continue
    }
    if (name === 'out-null') { input = []; continue }
    if (name === 'out-host' || name === 'out-string') continue
    if (/^\$\w+(\.\w+)*\.\w+\(/.test(name)) throw new Failed('This server does not simulate calling a method, such as .Clone(). Nothing was changed.')
    if (/^\$\w+(\.\w+)+$/.test(name) && rest[0] === '=') throw new Failed('This server does not simulate changing a property of an object. Nothing was changed. Use a cmdlet instead.')
    // A variable or a bracketed expression at the head of a pipe hands its objects on.
    if (/^[$(]/.test(name)) {
      const found = valueOf(session, name)
      const all = many(found)
      if (all.every(isObj)) input = all as Obj[]
      else { session.out.push(...all.map(text)); input = []; printed = true }
      continue
    }
    input = invoke(session, stage, input)
  }
  return printed ? [] : input ?? []
}

/** The parameters that a piped object can fill. */
const piped = ['identity', 'name', 'policy', 'target', 'scopeid', 'string']

function invoke(session: Session, stage: string[], input?: Obj[]): Obj[] {
  const [name, ...rest] = stage
  const cmdlet = named(name)
  // The practice PC has none of the server's own commands, as a real PC without the management tools has none.
  if (session.server.pc && /-(AD|GP|DnsServer|DhcpServer|WB)/i.test(name)) throw new Failed(`${name} : The term '${name}' is not recognized as the name of a cmdlet, function, script file, or operable program.`)
  if (!cmdlet) throw new Failed(unknownCommand(stage).join('\n'))
  const fail = (message: string): never => { throw new Failed(`${cmdlet.name} : ${message}`) }
  const given = args(rest, cmdlet.params.map((p) => p.toLowerCase()), (cmdlet.switches ?? []).map((s) => s.toLowerCase()))
  if (given.unknown) fail(`A parameter cannot be found that matches parameter name '${given.unknown}'.\nIf Windows has this parameter, it is not simulated here.`)
  // Words given without a parameter name fill the cmdlet's positions in order. What a pipe brings fills the first.
  const order = positions[cmdlet.name]
  if (order) {
    const open = order.filter((p, i) => !(p in given.named) && !(i === 0 && input && piped.includes(p)))
    if (given.loose.length > open.length) fail(`A positional parameter cannot be found that accepts argument '${given.loose[open.length]}'.`)
    given.loose.forEach((word, i) => { given.named[open[i]] = word })
    given.loose = []
  }
  const whatIf = given.whatIf
  // A filter is a little language of its own: Active Directory fills its variables in even from single quotes.
  if (given.named.filter) given.named.filter = asTyped(given.named.filter)
  const call: Call = {
    server: whatIf ? structuredClone(session.server) : session.server,
    named: Object.fromEntries(Object.entries(given.named).map(([k, v]) => [k, k === 'filter' || k === 'filterhashtable' ? v : values(session, v)])),
    // Get-CimInstance has a filter language of its own, which it reads itself.
    passes: directoryFilter(session, (['Get-CimInstance', 'Get-ChildItem'].includes(cmdlet.name) ? undefined : given.named.filter) ?? '*'),
    loose: given.loose.map((w) => values(session, w)),
    input, fail, whatIf,
    print: (...lines) => { session.out.push(...lines) },
    ask: () => {
      const answer = session.answers[session.asked++]
      if (answer === undefined) throw new NeedsInput()
      return { secure: answer }
    },
  }
  const result = cmdlet.run(call) ?? []
  if (whatIf) { session.out.push(cmdlet.whatIf?.(call.target ?? '') ?? `What if: Performing the operation "${cmdlet.name}"${call.target ? ` on target "${call.target}"` : ''}.`); return [] }
  return result
}

function whereObject(session: Session, rest: string[], input: Obj[]): Obj[] {
  const filter = whereFilter(rest, filterValue(session), true)
  if ('error' in filter) throw new Failed(filter.error)
  return input.filter((o) => passes(filter, o))
}

function forEachObject(session: Session, rest: string[], input: Obj[]): Obj[] {
  if (/^\(.*\bin\b/i.test(rest[0] ?? '')) throw new Failed('This server does not simulate the foreach loop. Pipe the objects into ForEach-Object { } instead.')
  const block = rest.find((w) => w.startsWith('{'))
  // ForEach-Object Name and ForEach-Object { $_.Name } both print that property.
  const member = block ? /^\{\s*\$_\.(\w+)\s*\}$/.exec(block)?.[1] : /^\w+$/.exec(rest.at(-1) ?? '')?.[0]
  if (member) { session.out.push(...input.map((item) => text(prop(item, member)))); return [] }
  if (!block) throw new Failed('ForEach-Object : Give the commands in braces, for example { $_.Name }.')
  const before = session.vars._
  const out = input.flatMap((item) => {
    session.vars._ = item
    return parse(block.slice(1, -1), true).flatMap((s) => pipeline(session, s))
  })
  session.vars._ = before
  return out
}

export function selectObject(rest: string[], input: Obj[]): Obj[] {
  const { named, loose } = args(rest, ['property', 'first', 'last', 'expandproperty', 'skip'])
  let out = input
  if (named.skip) out = out.slice(Number(named.skip))
  if (named.first) out = out.slice(0, Number(named.first))
  if (named.last) out = out.slice(-Number(named.last))
  if (named.expandproperty) {
    return out.flatMap((o) => many(prop(o, named.expandproperty)).map((v) => (isObj(v) ? v : { kind: 'Text', ref: text(v), props: { [named.expandproperty]: v } })))
  }
  const wanted = list(named.property).concat(loose.flatMap(list)).filter((w) => w !== '*')
  if (!wanted.length) return out
  return out.map((o) => ({ kind: 'Selected', ref: o.ref, right: o.right, left: o.left, props: Object.fromEntries(wanted.map((w) => [Object.keys(o.props).find((k) => k.toLowerCase() === w.toLowerCase()) ?? w, prop(o, w)])) }))
}

/** How wide the console is. */
const LINE = 120

/** A list's value on as many lines as it needs, broken between words where it can be. */
const wrapped = (value: string, room: number) => value.split('\n').flatMap((line) => {
  const parts: string[] = []
  let rest = line
  while (rest.length > room) {
    const space = rest.lastIndexOf(' ', room)
    parts.push(rest.slice(0, space > 0 ? space : room))
    rest = rest.slice(space > 0 ? space + 1 : room)
  }
  return [...parts, rest]
})

/** Prints objects as PowerShell would: a table of a few values, or a list. */
export function show(session: { out: string[] }, objects: Obj[], as?: 'list' | 'table', only: string[] = [], all = false) {
  if (!objects.length) return
  // An alias and the address behind it have different properties, so each kind of answer gets its own table.
  const shape = (o: Obj) => Object.keys(o.props).join()
  const other = objects[0].kind === 'DnsAnswer' && !only.length ? objects.findIndex((o) => shape(o) !== shape(objects[0])) : -1
  // An address that follows an alias in the same answer is shown as a list, as Windows does.
  const listAt = !only.length && !as ? objects.findIndex((o) => o.listed) : -1
  if (listAt > 0) { show(session, objects.slice(0, listAt), as, only, all); show(session, objects.slice(listAt), 'list', only, all); return }
  // A table starts again, under its own heading, where the next object belongs under another one.
  const next = !only.length && !as ? objects.findIndex((o) => o.heading !== objects[0].heading) : -1
  if (next > 0) { show(session, objects.slice(0, next), as, only, all); show(session, objects.slice(next), as, only, all); return }
  if (other > 0) { show(session, objects.slice(0, other), as, only, all); show(session, objects.slice(other), as, only, all); return }
  if (objects.every((o) => o.kind === 'Text')) { session.out.push(...objects.map((o) => o.ref)); return }
  const view = views[objects[0].kind]
  const usual = !only.length && !all && as !== 'list' ? objects[0].view : undefined
  const names = only.length ? only : usual ?? Object.keys(objects[0].props)
  const form = as ?? (usual ? 'table' : view === 'list' || names.length > 5 ? 'list' : 'table')
  const listed = form === 'list' && !only.length && !all ? objects[0].listed : undefined
  // Windows drops the heading once the properties are named.
  if (objects[0].heading && !only.length) session.out.push('', objects[0].heading)
  // In a table a long text stops at the end of its first line or where there is no more room.
  const short = (o: Obj, n: string, whole: string) => {
    const room = only.length ? undefined : o.cut?.[n]
    const first = whole.split('\n')[0].trimEnd()
    return form === 'list' || !room || (first === whole && whole.length <= room) ? whole : `${first.slice(0, room - 3)}...`
  }
  const rows = objects.map((o) => (listed?.map(([, p]) => p) ?? names).map((n) => short(o, n, (only.length ? undefined : o.shown?.[n]) ?? text(prop(o, n)))))
  const titles = listed?.map(([label]) => label) ?? names.map((n) => Object.keys(objects[0].props).find((k) => k.toLowerCase() === n.toLowerCase()) ?? n)
  if (form === 'list') {
    const wide = Math.max(...titles.map((t) => t.length))
    session.out.push('', ...rows.flatMap((row) => [...row.flatMap((v, i) => wrapped(v, LINE - wide - 3).map((part, n) => `${n ? ' '.repeat(wide + 3) : `${titles[i].padEnd(wide)} : `}${part}`.trimEnd())), '']))
    return
  }
  const heads = titles.map((t) => ((only.length ? undefined : objects[0].titles?.[t]) ?? t).split('\n'))
  const widths = titles.map((_, i) => Math.max((only.length ? undefined : objects[0].widths?.[i]) ?? 0, ...heads[i].map((h) => h.length), ...rows.map((r) => r[i].length)) + 1)
  // PowerShell sets a column of numbers to the right.
  const named = (some: string[] | undefined, n: string) => !!some?.some((one) => one.toLowerCase() === n.toLowerCase())
  const numbers = names.map((n) => objects.some((o) => typeof prop(o, n) === 'number') && objects.every((o) => ['number', 'undefined'].includes(typeof prop(o, n))))
  const right = names.map((n, i) => named(objects[0].right, n) || (numbers[i] && !named(objects[0].left, n)))
  const headRight = names.map((n, i) => (right[i] && numbers[i] && !named(objects[0].headLeft, n)) || (!only.length && named(objects[0].headRight, n)))
  const line = (cells: string[], to = right) => cells.map((c, i) => (to[i] ? `${c.padStart(widths[i] - 1)} ` : c.padEnd(widths[i]))).join('').trimEnd()
  const head = heads.some((h) => h.length > 1) ? [0, 1].map((n) => line(heads.map((h) => h[n] ?? ''), headRight)) : [line(heads.map((h) => h[0]), headRight)]
  session.out.push('', ...head, line(heads.map((h) => '-'.repeat(Math.max(...h.map((l) => l.length)))), headRight), ...rows.map((r) => line(r)), '')
}

/** $name = something, typed with or without spaces: either a value or a command whose results are kept. */
function assignment(session: Session, statement: Statement): { name: string; value?: Value; rest?: Statement } | undefined {
  const [first, ...others] = statement
  const found = /^\$(\w+)(?:=(.*))?$/s.exec(first[0])
  if (!found) return
  // The words after the = sign, and the place of the first of them among all the words.
  let words = first.slice(1), at = 1
  if (found[2] === undefined) {
    if (!words[0]?.startsWith('=')) return
    if (words[0] === '=') { words = words.slice(1); at = 2 } else words = [words[0].slice(1), ...words.slice(1)]
  } else if (found[2]) { words = [found[2], ...words]; at = 0 }
  if (!words.length) return
  const name = found[1].toLowerCase()
  if (words.length === 1 && !others.length && (wasQuoted(first, at) || /^(\d+|\$[\w.[\]]+|@\(.*\))$/s.test(words[0]))) return { name, value: values(session, words[0]) }
  return { name, rest: [command(words, new Set(words.flatMap((_, i) => (wasQuoted(first, at + i) ? [i] : [])))), ...others] }
}

/**
 * Runs one statement. What it did before a failure stays done, as on Windows. A statement that stops to ask for a
 * password does nothing yet: it runs from its start once the password is there.
 */
function statement(shell: Shell, one: Statement, answers: string[]): Shell {
  const session: Session = { server: structuredClone(shell.server), vars: { ...shell.vars }, out: [], answers, asked: 0 }
  try {
    const kept = assignment(session, one)
    const result = kept && !kept.rest ? [] : pipeline(session, kept?.rest ?? one)
    if (kept) session.vars[kept.name] = kept.rest ? (result.length > 1 ? result : result[0]) : kept.value
    else show(session, result)
    return { server: session.server, vars: session.vars, out: [...shell.out, ...session.out] }
  } catch (error) {
    if (error instanceof NeedsInput) return { ...shell, pending: { statement: one, rest: [], answers } }
    if (!(error instanceof Failed)) throw error
    return { server: session.server, vars: session.vars, out: [...shell.out, ...session.out, ...error.message.split('\n')] }
  }
}

export function run(server: Server, line: string, pending?: Shell['pending'], vars: Record<string, Value> = {}): Shell {
  // The practice PC runs the whole language; see script.ts.
  if (server.pc) return runScript(server, line, vars)
  let shell: Shell = { server, out: [], vars }
  const statements = pending ? [pending.statement, ...pending.rest] : parse(line, true)
  let answers = pending ? [...pending.answers, line] : []
  for (let i = 0; i < statements.length; i++) {
    shell = statement(shell, statements[i], answers)
    answers = []
    if (shell.pending) return { ...shell, pending: { ...shell.pending, rest: statements.slice(i + 1) } }
  }
  return shell
}
