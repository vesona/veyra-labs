/**
 * The server's PowerShell: lines, pipes, variables, $_ and script blocks, filters and the way results are printed. The
 * cmdlets themselves are in the files beside this one and are listed in cmdlets.ts. It reads a line with the same
 * reader as the other Windows consoles (../site/psline.ts).
 */
import { args, list, notRecognized, parse, typedName, type Statement } from '../site/psline'
import { cmdlet as named, positions } from './cmdlets'
import type { Server } from './model'

/**
 * One object in a pipe: what kind it is, what it stands for, and what it shows. A view names the columns of the usual
 * table when that is not every property; a heading is printed above it.
 */
export type Obj = { kind: string; ref: string; props: Record<string, unknown>; secure?: string; view?: string[]; heading?: string }
export type Secure = { secure: string }
export type Value = string | boolean | number | Secure | Obj | Value[] | undefined

export type Call = {
  server: Server
  /** Parameters by name, without the dash. A switch is there with an empty value. */
  named: Record<string, Value>
  loose: Value[]
  /** What the pipe handed over. Undefined when nothing is piped in. */
  input?: Obj[]
  print: (...lines: string[]) => void
  /** Stops the command with PowerShell's kind of error. */
  fail: (message: string) => never
  /** Asks for a password on the next line. */
  ask: () => Secure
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

/** How each kind of object is shown when the pipe does not choose: a table of these, or a list of everything. */
const views: Record<string, string[] | 'list'> = {
  ADGroup: 'list', ADMember: 'list', ADUser: 'list', ADObject: 'list',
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

const like = (value: string, pattern: string) =>
  new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i').test(value)

/**
 * A filter such as Name -like 'j*' -and Enabled -eq $true, as -Filter and Where-Object write it. -or binds more loosely
 * than -and here; brackets around the whole of one test are allowed.
 */
export function matches(o: Obj, filter: string, value: (word: string) => Value): boolean {
  const bare = filter.trim().replace(/^\{(.*)\}$/s, '$1').trim()
  if (!bare || bare === '*') return true
  return bare.split(/\s+-or\s+/i).some((either) => either.split(/\s+-and\s+/i).every((test) => {
    const found = /^\(?\s*(?:\$_\.)?([\w-]+)\s+-(eq|ne|like|notlike)\s+(.+?)\s*\)?$/i.exec(test.trim())
    if (!found) {
      const flag = /^(!|-not\s+)?\$_\.(\w+)$/i.exec(test.trim())
      if (flag) return (text(prop(o, flag[2])) === 'True') !== !!flag[1]
      throw new Failed(`This server reads tests such as Name -like 'n*' or Enabled -eq $false, joined by -and or -or.`)
    }
    const [, name, op, raw] = found
    const bared = raw.replace(/^(['"])(.*)\1$/, '$2')
    const wanted = /^\$(true|false)$/i.test(bared) ? bared.slice(1) : text(value(bared))
    const had = text(prop(o, name))
    const same = /like$/i.test(op) ? like(had, wanted) : had.toLowerCase() === wanted.toLowerCase()
    return /^(ne|notlike)$/i.test(op) ? !same : same
  }))
}

const shortNames: Record<string, string> = { '?': 'where-object', where: 'where-object', '%': 'foreach-object', foreach: 'foreach-object', measure: 'measure-object' }

type Session = { server: Server; vars: Record<string, Value>; out: string[]; answers: string[]; asked: number }

/** What a word of a command stands for: a variable, something in brackets, or itself. */
function valueOf(session: Session, word: string): Value {
  if (/^\$true$/i.test(word)) return true
  if (/^\$false$/i.test(word)) return false
  if (/^\$null$/i.test(word)) return undefined
  const variable = /^\$(\w+|_)(\[(\d+)\])?((?:\.\w+)*)$/.exec(word)
  if (variable) {
    let found = session.vars[variable[1].toLowerCase()]
    if (found === undefined) return undefined
    if (variable[2]) found = (Array.isArray(found) ? found : [found])[Number(variable[3])]
    return dotted(found, variable[4])
  }
  const bracketed = /^@?\((.*)\)((?:\.\w+)*)$/s.exec(word)
  if (bracketed) {
    const results = parse(bracketed[1]).flatMap((s) => pipeline(session, s))
    return dotted(results.length === 1 ? results[0] : results, bracketed[2])
  }
  return word
}
const dotted = (value: Value, path = ''): Value => path.split('.').filter(Boolean).reduce<Value>((v, name) =>
  Array.isArray(v) ? v.map((one) => (isObj(one) ? prop(one, name) : undefined)) : v !== undefined && isObj(v) ? prop(v, name) : undefined, value)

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
  for (const [typed, ...rest] of stages) {
    const name = shortNames[typed] ?? typed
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
    // A variable or a bracketed expression at the head of a pipe hands its objects on.
    if (/^[$(]/.test(name)) {
      const found = valueOf(session, name)
      const all = many(found)
      if (all.every(isObj)) input = all as Obj[]
      else { session.out.push(...all.map(text)); input = []; printed = true }
      continue
    }
    input = invoke(session, name, typedName([typed, ...rest]), rest, input)
  }
  return printed ? [] : input ?? []
}

/** The parameters that a piped object can fill. */
const piped = ['identity', 'name', 'policy', 'target', 'scopeid']

function invoke(session: Session, name: string, typed: string, rest: string[], input?: Obj[]): Obj[] {
  const cmdlet = named(name)
  if (!cmdlet) throw new Failed(`${notRecognized(typed)}\nType man for the commands this server knows.`)
  const fail = (message: string): never => { throw new Failed(`${cmdlet.name} : ${message}`) }
  const given = args(rest, cmdlet.params.map((p) => p.toLowerCase()), (cmdlet.switches ?? []).map((s) => s.toLowerCase()))
  if (given.unknown) fail(`A parameter cannot be found that matches parameter name '${given.unknown}'.`)
  // Words given without a parameter name fill the cmdlet's positions in order. What a pipe brings fills the first.
  const order = positions[cmdlet.name]
  if (order) {
    const open = order.filter((p, i) => !(p in given.named) && !(i === 0 && input && piped.includes(p)))
    if (given.loose.length > open.length) fail(`A positional parameter cannot be found that accepts argument '${given.loose[open.length]}'.`)
    given.loose.forEach((word, i) => { given.named[open[i]] = word })
    given.loose = []
  }
  const whatIf = given.whatIf
  const call: Call = {
    server: whatIf ? structuredClone(session.server) : session.server,
    named: Object.fromEntries(Object.entries(given.named).map(([k, v]) => [k, k === 'filter' ? v : values(session, v)])),
    loose: given.loose.map((w) => values(session, w)),
    input, fail, whatIf,
    print: (...lines) => session.out.push(...lines),
    ask: () => {
      const answer = session.answers[session.asked++]
      if (answer === undefined) throw new NeedsInput()
      return { secure: answer }
    },
  }
  const result = cmdlet.run(call) ?? []
  if (whatIf) { session.out.push(`What if: Performing the operation "${cmdlet.name}".`); return [] }
  return result
}

function whereObject(session: Session, rest: string[], input: Obj[]): Obj[] {
  const block = rest.find((w) => w.startsWith('{'))
  // Both forms: Where-Object { $_.Name -eq 'x' } and Where-Object Name -eq x.
  const filter = block ?? rest.filter((w, i) => !(i === 0 && /^-filterscript$/i.test(w))).map((w, i) => (i === 2 ? `'${w}'` : w)).join(' ')
  return input.filter((o) => matches(o, filter, (w) => valueOf(session, w)))
}

function forEachObject(session: Session, rest: string[], input: Obj[]): Obj[] {
  const block = rest.find((w) => w.startsWith('{'))
  if (!block) throw new Failed('ForEach-Object : Give the commands in braces, for example { $_.Name }.')
  const body = block.slice(1, -1)
  const before = session.vars._
  const out = input.flatMap((item) => {
    session.vars._ = item
    const member = /^\s*\$_\.(\w+)\s*$/.exec(body)
    if (member) { session.out.push(text(prop(item, member[1]))); return [] }
    return parse(body).flatMap((s) => pipeline(session, s))
  })
  session.vars._ = before
  return out
}

function selectObject(rest: string[], input: Obj[]): Obj[] {
  const { named, loose } = args(rest, ['property', 'first', 'last', 'expandproperty'])
  let out = input
  if (named.first) out = out.slice(0, Number(named.first))
  if (named.last) out = out.slice(-Number(named.last))
  if (named.expandproperty) {
    return out.flatMap((o) => many(prop(o, named.expandproperty)).map((v) => (isObj(v) ? v : { kind: 'Text', ref: text(v), props: { [named.expandproperty]: v } })))
  }
  const wanted = list(named.property).concat(loose.flatMap(list)).filter((w) => w !== '*')
  if (!wanted.length) return out
  return out.map((o) => ({ kind: 'Selected', ref: o.ref, props: Object.fromEntries(wanted.map((w) => [Object.keys(o.props).find((k) => k.toLowerCase() === w.toLowerCase()) ?? w, prop(o, w)])) }))
}

/** Prints objects as PowerShell would: a table of a few values, or a list. */
function show(session: Session, objects: Obj[], as?: 'list' | 'table', only: string[] = [], all = false) {
  if (!objects.length) return
  if (objects.every((o) => o.kind === 'Text')) { session.out.push(...objects.map((o) => o.ref)); return }
  const view = views[objects[0].kind]
  const usual = !only.length && !all && as !== 'list' ? objects[0].view : undefined
  const names = only.length ? only : usual ?? Object.keys(objects[0].props)
  const form = as ?? (usual ? 'table' : view === 'list' || names.length > 5 ? 'list' : 'table')
  if (objects[0].heading) session.out.push('', objects[0].heading)
  const rows = objects.map((o) => names.map((n) => text(prop(o, n))))
  const titles = names.map((n) => Object.keys(objects[0].props).find((k) => k.toLowerCase() === n.toLowerCase()) ?? n)
  if (form === 'list') {
    const wide = Math.max(...titles.map((t) => t.length))
    session.out.push('', ...rows.flatMap((row) => [...row.map((v, i) => `${titles[i].padEnd(wide)} : ${v}`.trimEnd()), '']))
    return
  }
  const widths = titles.map((t, i) => Math.max(t.length, ...rows.map((r) => r[i].length)) + 1)
  const line = (cells: string[]) => cells.map((c, i) => c.padEnd(widths[i])).join('').trimEnd()
  session.out.push('', line(titles), line(titles.map((t) => '-'.repeat(t.length))), ...rows.map(line), '')
}

/** $name = something, typed with or without spaces. */
function assignment(statement: Statement): { name: string; rest: Statement } | undefined {
  const [first, ...others] = statement
  const found = /^\$(\w+)(?:=(.*))?$/s.exec(first[0])
  if (!found) return
  let words = first.slice(1)
  if (found[2] === undefined) {
    if (!words[0]?.startsWith('=')) return
    words = [words[0].slice(1), ...words.slice(1)].filter(Boolean)
  } else if (found[2]) words = [found[2], ...words]
  if (!words.length) return
  const name = words[0].toLowerCase()
  return { name: found[1], rest: [[shortNames[name] ?? name, ...words.slice(1)], ...others] }
}

/** Runs one statement. It changes nothing unless all of it could run. */
function statement(shell: Shell, one: Statement, answers: string[]): Shell {
  const session: Session = { server: structuredClone(shell.server), vars: { ...shell.vars }, out: [], answers, asked: 0 }
  try {
    const kept = assignment(one)
    const result = pipeline(session, kept ? kept.rest : one)
    if (kept) session.vars[kept.name.toLowerCase()] = result.length === 1 ? result[0] : result.length ? result : undefined
    else show(session, result)
    return { server: session.server, vars: session.vars, out: [...shell.out, ...session.out] }
  } catch (error) {
    if (error instanceof NeedsInput) return { ...shell, pending: { statement: one, rest: [], answers } }
    if (!(error instanceof Failed)) throw error
    // What was done before the failure stays done, as it does on Windows.
    return { server: session.server, vars: session.vars, out: [...shell.out, ...session.out, ...error.message.split('\n')] }
  }
}

export function run(server: Server, line: string, pending?: Shell['pending'], vars: Record<string, Value> = {}): Shell {
  let shell: Shell = { server, out: [], vars }
  const statements = pending ? [pending.statement, ...pending.rest] : parse(line)
  let answers = pending ? [...pending.answers, line] : []
  for (let i = 0; i < statements.length; i++) {
    shell = statement(shell, statements[i], answers)
    answers = []
    if (shell.pending) return { ...shell, pending: { ...shell.pending, rest: statements.slice(i + 1) } }
  }
  return shell
}
