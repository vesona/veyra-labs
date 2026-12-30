/**
 * The terminal of the cloud jobs: a laptop at the office, and the servers it can sign in to. It reads a line as Bash
 * does, as far as working with `aws` needs it: quotes, variables, $( ), pipes, && and ;, files and here documents.
 * The programs themselves are in programs.ts.
 */
import type { Cloud, Instance } from './model'
import { programs } from './programs'

/** One step of being signed in to a server. `agent` is set when the key was lent to it, with ssh -A. */
export type SignedIn = { id: string; agent: boolean }
/** Everything a job starts with and leaves behind. It is plain data, and it is what is saved. */
export type Desk = {
  cloud: Cloud
  /** The files on the laptop, and on each server by its id. */
  files: Record<string, string>
  disks: Record<string, Record<string, string>>
}
export type Session = {
  desk: Desk
  vars: Record<string, string>
  /** The servers signed in to, one from the other. Empty on the laptop. */
  at: SignedIn[]
  /** What was typed of a line that is not finished yet. */
  begun?: string
  /** The file an editor has open. */
  editing?: string
}

/** What a program is given, and what it leaves. */
export type Job = {
  session: Session
  words: string[]
  /** What the pipe or a file handed over. */
  input?: string
  /** The server this runs on, or nothing on the laptop. */
  server?: Instance
  files: Record<string, string>
}
export type Done = { out: string[]; failed?: boolean }

export const OFFICE = '203.0.113.40'
export const newSession = (desk: Desk): Session => ({ desk, vars: {}, at: [] })
export const serverAt = (s: Session) => { const here = s.at.at(-1); return here && s.desk.cloud.instances.find((i) => i.id === here.id) }
export const filesAt = (s: Session) => { const here = s.at.at(-1); return here ? (s.desk.disks[here.id] ??= {}) : s.desk.files }
const plainPrompt = (server?: Instance) => (server ? `[ec2-user@ip-${server.privateIp.replaceAll('.', '-')} ~]$` : 'you@laptop:~$')
export const prompt = (s: Session) => (s.begun === undefined ? plainPrompt(serverAt(s)) : '>')

/** The line goes on: a quote is open, or it ends in a backslash or a pipe. */
class Unfinished extends Error {}
class Misread extends Error {}

/** A part of a word. In single quotes nothing is replaced, and in quotes of either kind spaces do not split. */
type Piece = { text: string; quoted: boolean; literal: boolean }
type Token = { word: Piece[] } | { sign: string; body?: string; literal?: boolean }

const signs = ['2>/dev/null', '&>/dev/null', '2>&1', '&&', '||', '<<-', '<<', '>>', '|', ';', '\n', '>', '<', '&', '(', ')']

/** Finds where a $( ends, minding quotes and brackets inside it. */
function closing(line: string, from: number) {
  for (let i = from, depth = 1, quote = ''; i < line.length; i++) {
    const c = line[i]
    if (quote) { if (c === '\\' && quote === '"') i++; else if (c === quote) quote = '' } else if (c === '"' || c === "'") quote = c
    else if (c === '\\') i++
    else if (c === '(') depth++
    else if (c === ')' && !--depth) return i
  }
  throw new Unfinished()
}

function tokens(line: string): Token[] {
  const out: Token[] = []
  let word: Piece[] | undefined, at = 0
  const add = (text: string, quoted: boolean, literal: boolean) => { (word ??= []).push({ text, quoted, literal }) }
  const end = () => { if (word) out.push({ word }); word = undefined }
  const substitution = () => { const close = line[at] === '`' ? line.indexOf('`', at + 1) : closing(line, at + 2); if (close < 0) throw new Unfinished(); const text = line[at] === '`' ? `$(${line.slice(at + 1, close)})` : line.slice(at, close + 1); at = close + 1; return text }
  while (at < line.length) {
    const c = line[at]
    if (c === '\\') {
      if (at + 1 >= line.length) throw new Unfinished()
      if (line[at + 1] !== '\n') add(line[at + 1], true, true)
      at += 2
    } else if (c === "'") {
      const close = line.indexOf("'", at + 1)
      if (close < 0) throw new Unfinished()
      add(line.slice(at + 1, close), true, true)
      at = close + 1
    } else if (c === '"') {
      add('', true, true)
      for (at++; line[at] !== '"';) {
        if (at >= line.length) throw new Unfinished()
        if (line[at] === '\\' && '"\\$`\n'.includes(line[at + 1] ?? ' ')) { if (line[at + 1] !== '\n') add(line[at + 1], true, true); at += 2 } else if (line[at] === '`' || line.startsWith('$(', at)) add(substitution(), true, false)
        else { const text = /^(?:\$|[^"\\$`]+|\\)/.exec(line.slice(at))![0]; const more = text === '$' ? /^\$(?:\{\w+\}|\w+|\?)?/.exec(line.slice(at))![0] : text; add(more, true, false); at += more.length }
      }
      at++
    } else if (c === '`' || line.startsWith('$(', at)) add(substitution(), false, false)
    else if (c === ' ' || c === '\t') { end(); at++ } else if (c === '#' && !word) { while (at < line.length && line[at] !== '\n') at++ } else {
      const sign = signs.find((s) => line.startsWith(s, at) && !(word && s[0] === '2'))
      if (sign) {
        end()
        at += sign.length
        if (sign.startsWith('<<')) at = hereDocument(line, at, sign, out)
        else out.push({ sign })
      } else { const text = /^(?:\$(?:\{\w+\}|\w+|\?)?|[^\s\\'"`$|;&<>()]+)/.exec(line.slice(at))![0]; add(text, false, false); at += text.length }
    }
  }
  end()
  return out
}

/** <<EOF: everything up to a line that says EOF. With the word in quotes, nothing in it is replaced. */
function hereDocument(line: string, from: number, sign: string, out: Token[]) {
  const found = /^[ \t]*(['"]?)([\w-]+)\1/.exec(line.slice(from))
  if (!found) throw new Misread("syntax error near unexpected token `newline'")
  const start = line.indexOf('\n', from), rest = line.slice(from + found[0].length, start < 0 ? undefined : start)
  if (start < 0) throw new Unfinished()
  const lines = line.slice(start + 1).split('\n'), stop = lines.findIndex((l) => (sign === '<<-' ? l.replace(/^\t+/, '') : l) === found[2])
  if (stop < 0) throw new Unfinished()
  out.push({ sign: '<<', body: lines.slice(0, stop).map((l) => `${l}\n`).join(''), literal: !!found[1] })
  // What stood after the word on its own line still counts, such as > file.
  out.push(...tokens(rest), { sign: '\n' })
  return start + 1 + lines.slice(0, stop + 1).join('\n').length
}

type Command = { words: Piece[][]; into?: { file: Piece[]; add: boolean }; from?: Piece[]; body?: string; literal?: boolean; quiet?: boolean; all?: boolean }
/** Commands joined by pipes, and what has to be true of the one before for it to run. */
type Line = { when: 'always' | 'worked' | 'failed'; pipe: Command[] }

function parse(line: string): Line[] {
  const lines: Line[] = []
  let when: Line['when'] = 'always', pipe: Command[] = [], command: Command = { words: [] }
  const all = tokens(line), begun = () => command.words.length || command.into || command.body !== undefined
  const unexpected = (sign: string) => new Misread(`syntax error near unexpected token \`${sign === '\n' ? 'newline' : sign}'`)
  const close = () => { if (begun()) lines.push({ when, pipe: [...pipe, command] }); pipe = []; command = { words: [] }; when = 'always' }
  for (let i = 0; i < all.length; i++) {
    const token = all[i]
    if ('word' in token) { command.words.push(token.word); continue }
    const { sign } = token, next = all[i + 1]
    if (sign === '(' || sign === ')') throw unexpected(sign)
    if (sign === '&') throw new Misread('Running something in the background is not simulated here.')
    if (sign === '<<') { command.body = token.body; command.literal = token.literal } else if (sign === '2>&1') command.all = true
    else if (sign === '2>/dev/null') command.quiet = true
    else if (sign === '&>/dev/null') command.into = { file: [{ text: '/dev/null', quoted: true, literal: true }], add: false }
    else if (sign === '>' || sign === '>>' || sign === '<') {
      if (!next || !('word' in next)) throw unexpected(next && 'sign' in next ? next.sign : '\n')
      if (sign === '<') command.from = next.word; else command.into = { file: next.word, add: sign === '>>' }
      i++
    } else if (sign === ';' || sign === '\n') {
      if (pipe.length && !begun()) { if (sign === '\n') continue; throw unexpected(sign) }
      if (sign === '\n' && !begun()) continue
      close()
    } else {
      if (!begun()) throw unexpected(sign)
      if (sign === '|') { pipe.push(command); command = { words: [] } } else { close(); when = sign === '&&' ? 'worked' : 'failed' }
    }
  }
  if ((pipe.length || when !== 'always') && !begun()) throw new Unfinished()
  close()
  return lines
}

/** Fills in variables and $( ). What comes from an unquoted one is split into words. */
function words(s: Session, pieces: Piece[]): string[] {
  const out: string[] = []
  let word: string | undefined
  for (const p of pieces) {
    const text = p.literal ? p.text : filled(s, p.text)
    if (p.quoted || !p.text.startsWith('$')) { word = (word ?? '') + text; continue }
    const parts = text.split(/\s+/)
    parts.forEach((part, i) => { if (i) { if (word) out.push(word); word = undefined } if (part) word = (word ?? '') + part })
  }
  if (word !== undefined) out.push(word)
  return out
}
function filled(s: Session, text: string) {
  if (text.startsWith('$(')) return execute(s, text.slice(2, -1)).out.join('\n').replace(/\n+$/, '')
  return text.replace(/\$(?:\{(\w+)\}|(\w+|\?))/g, (_, a: string, b: string) => s.vars[a ?? b] ?? '')
}
const bodyOf = (s: Session, c: Command) => (c.literal ? c.body! : c.body!.replace(/\$\([^)]*\)|\$\{\w+\}|\$\w+/g, (found) => filled(s, found)))

/** Runs what stands between two separators. */
function runPipe(s: Session, pipe: Command[]): Done {
  let input: string | undefined, last: Done = { out: [] }
  const shown: string[] = []
  for (const [i, c] of pipe.entries()) {
    const files = filesAt(s)
    if (c.from) { const name = words(s, c.from)[0] ?? '', path = tidy(name); if (!(path in files)) return { out: [`-bash: ${name}: No such file or directory`], failed: true }; input = files[path] }
    if (c.body !== undefined) input = bodyOf(s, c)
    // NAME=value on its own sets a variable. In front of a command it is not needed here.
    const first = c.words[0]?.[0], set = first && !first.quoted && /^(\w+)=(.*)$/s.exec(first.text)
    if (set && c.words.length === 1) {
      const value = [{ ...first, text: set[2] }, ...c.words[0].slice(1)].map((p) => (p.literal ? p.text : filled(s, p.text))).join('')
      s.vars[set[1]] = value
      last = { out: [], failed: c.words[0].some((p) => p.text.startsWith('$(')) && s.vars['?'] !== '0' }
      continue
    }
    const all = c.words.flatMap((w) => words(s, w))
    last = all.length ? start(s, all, input) : { out: [] }
    if (last.failed && c.quiet) last = { ...last, out: [] }
    const target = c.into && words(s, c.into.file)[0]
    // What a failed command says goes to the screen, not into the file or the pipe.
    if (last.failed && !c.all && (target || i < pipe.length - 1)) { shown.push(...last.out); last = { out: [], failed: true } }
    if (target) {
      const text = last.out.map((l) => `${l}\n`).join(''), path = tidy(target)
      if (path !== '/dev/null') files[path] = (c.into!.add ? files[path] ?? '' : '') + text
      last = { ...last, out: [] }
    }
    input = last.out.map((l) => `${l}\n`).join('')
  }
  return { out: [...shown, ...last.out], failed: last.failed }
}
/** ./file, ~/file and file are the same one: there is one folder. */
export const tidy = (path: string) => path.replace(/^(~|\/home\/(ec2-user|you))\//, '').replace(/^(\.\/)+/, '')

function start(s: Session, all: string[], input?: string): Done {
  const name = all[0], files = filesAt(s), job: Job = { session: s, words: all.slice(1), input, server: serverAt(s), files }
  if (name === 'bash' || name === 'sh' || /^(\.|~)?\//.test(name)) {
    const path = tidy(name === 'bash' || name === 'sh' ? all[1] ?? '' : name)
    if (!(path in files)) return { out: [`-bash: ${all[1] ?? name}: No such file or directory`], failed: true }
    return script(s, files[path])
  }
  const program = Object.hasOwn(programs, name) ? programs[name] : undefined
  if (!program) return { out: [['for', 'while', 'if', 'function', 'case'].includes(name) ? `Loops and tests such as ${name} are not simulated here. Type the commands one by one.` : `-bash: ${name}: command not found`], failed: true }
  return program(job)
}

/** Runs a file of commands. With `set -e` in it, it stops at the first that fails. */
export function script(s: Session, text: string): Done {
  const strict = /^set -\w*e/m.test(text)
  return execute({ ...s, vars: { ...s.vars } }, text, strict)
}

/** Runs a whole line, or many. */
export function execute(s: Session, line: string, strict = false): Done {
  const out: string[] = []
  let failed = false
  for (const { when, pipe } of parse(line)) {
    if (when === 'worked' ? failed : when === 'failed' && !failed) continue
    const done = runPipe(s, pipe)
    out.push(...done.out)
    failed = !!done.failed
    s.vars['?'] = failed ? '1' : '0'
    if (failed && strict) break
  }
  return { out, failed }
}

/** One line as typed. The session that comes back is a new one, and the one given is left as it was. */
export function type(before: Session, typed: string): { session: Session; out: string[] } {
  const session = structuredClone(before), line = session.begun === undefined ? typed : `${session.begun}\n${typed}`
  delete session.begun
  delete session.editing
  try {
    return { out: execute(session, line).out, session }
  } catch (error) {
    if (error instanceof Unfinished) return { session: { ...structuredClone(before), begun: line }, out: [] }
    if (error instanceof Misread) return { session, out: [`-bash: ${error.message}`] }
    throw error
  }
}
