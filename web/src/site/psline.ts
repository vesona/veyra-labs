/**
 * Reads a line typed at a PowerShell prompt the way PowerShell does, for the simulated Windows consoles: several
 * commands on one line, pipes, quotes, lists, short command names and short parameter names.
 */

/** Stands for a comma outside quotes, so that `"Project Team",Users` stays two names. */
const COMMA = '\u0001'
export const list = (value = '') => value.split(COMMA).filter(Boolean)

/** One command and whatever it is piped into, each as its words. The command's name is in lower case. */
export type Statement = string[][]

const aliases: Record<string, string> = {
  algm: 'add-localgroupmember', dlu: 'disable-localuser', elu: 'enable-localuser', glg: 'get-localgroup', glgm: 'get-localgroupmember',
  glu: 'get-localuser', nlu: 'new-localuser', rlu: 'remove-localuser', rlgm: 'remove-localgroupmember', slu: 'set-localuser',
  gsmbs: 'get-smbshare', gsmba: 'get-smbshareaccess', grsmba: 'grant-smbshareaccess', rksmba: 'revoke-smbshareaccess',
  fl: 'format-list', ft: 'format-table', select: 'select-object', sort: 'sort-object', gci: 'get-childitem', dir: 'get-childitem', ls: 'get-childitem',
  tnc: 'test-netconnection', gip: 'get-netipconfiguration', gcm: 'get-command', echo: 'write-output', write: 'write-output',
  sasv: 'start-service', where: 'where-object', '?': 'where-object', measure: 'measure-object',
  del: 'remove-item', rm: 'remove-item', erase: 'remove-item', ri: 'remove-item', rd: 'remove-item', rmdir: 'remove-item',
  gsv: 'get-service', spsv: 'stop-service', gps: 'get-process', ps: 'get-process', spps: 'stop-process', kill: 'stop-process',
}

const spelled = new WeakMap<string[], string>()
/** A command's name in the case it was typed in, for a message that names it back. */
export const typedName = (words: string[]) => spelled.get(words) ?? words[0]

export function parse(line: string): Statement[] {
  const statements: Statement[] = []
  let stages: string[][] = [], words: string[] = [], word = '', quote = '', depth = 0, has = false
  const endWord = () => {
    if (has) {
      // A list may have spaces after its commas.
      if (words.length && (words.at(-1)!.endsWith(COMMA) || word.startsWith(COMMA))) words[words.length - 1] += word
      else words.push(word)
    }
    word = ''; has = false
  }
  const endStage = () => {
    endWord()
    if (words.length) {
      const name = words[0].toLowerCase()
      const stage = [aliases[name] ?? name, ...words.slice(1)]
      if (!aliases[name]) spelled.set(stage, words[0])
      stages.push(stage)
    }
    words = []
  }
  const endStatement = () => { endStage(); if (stages.length) statements.push(stages); stages = [] }
  for (const c of line.trim()) {
    if (quote) {
      if (c === quote) { quote = ''; if (depth) word += c } else word += c
    } else if (c === '#' && !has && !depth) break // the rest of the line is a comment
    else if (c === '"' || c === "'") {
      quote = c; has = true
      if (depth) word += c
    } else if (c === '(' || c === '{') { depth++; word += c; has = true }
    else if ((c === ')' || c === '}') && depth) { depth--; word += c }
    else if (depth) word += c
    else if (c === ';') endStatement()
    else if (c === '|') endStage()
    else if (/\s/.test(c)) endWord()
    else { word += c === ',' ? COMMA : c; has = true }
  }
  endStatement()
  return statements
}

/** What the end of a pipe asks to see. */
export type Show = { as?: 'list' | 'table'; only?: string[]; sort?: { by: string[]; down: boolean }; first?: number; last?: number; expand?: string; where?: Filter; count?: 'object' | 'number'; match?: string }
/** Whether a pipe asked for anything other than the usual view. */
export const reshapes = (show: Show) => Object.values(show).some((v) => v !== undefined)

/** The commands each Get- command can hand its object to. */
const takes: Record<string, string[]> = {
  'get-localuser': ['enable-localuser', 'disable-localuser', 'set-localuser', 'remove-localuser'],
  'get-smbshare': ['get-smbshareaccess', 'grant-smbshareaccess', 'revoke-smbshareaccess'],
  'get-service': ['start-service', 'stop-service', 'restart-service', 'set-service'],
  'get-process': ['stop-process'],
  'get-scheduledtask': ['unregister-scheduledtask'],
  'get-aduser': ['disable-adaccount', 'enable-adaccount', 'unlock-adaccount', 'set-adaccountpassword', 'set-aduser', 'remove-aduser'],
}

/** Turns a pipe into the one command it amounts to. A stage it cannot carry out is an error, never quietly dropped. */
export function flatten(stages: Statement): { words: string[]; show: Show } | { error: string } {
  // (Get-Service Spooler).Status is the same as asking for that one property.
  const of = stages.length === 1 && stages[0].length === 1 ? /^\((get-(?!acl\b)[^()]+)\)\.(\w+)$/i.exec(typedName(stages[0])) : null
  if (of) {
    const inner = flatten(parse(of[1])[0])
    if ('error' in inner) return inner
    return { words: inner.words, show: { ...inner.show, ...(/^count$/i.test(of[2]) ? { count: 'number' as const } : { expand: of[2] }) } }
  }
  let words = stages[0]
  const show: Show = {}
  if (stages.some((stage) => stage.some((w) => /^\d?>>?/.test(w)))) return { error: 'This server does not simulate writing output to a file with >. Set-Content writes a file.' }
  for (const [name, ...rest] of stages.slice(1)) {
    const values = rest.filter((w) => !w.startsWith('-')).flatMap(list)
    if (name === 'format-list') { show.as = 'list'; if (values.some((v) => v !== '*')) show.only = values }
    else if (name === 'format-table') { show.as = 'table'; if (values.length) show.only = values }
    else if (name === 'select-object') {
      const { named, loose, unknown } = args(rest, ['property', 'first', 'last', 'expandproperty'])
      if (unknown) return { error: `This server does not simulate Select-Object -${unknown}.` }
      const wanted = list(named.property).concat(loose.flatMap(list))
      if (wanted.includes('*')) show.as = 'list'
      else if (wanted.length) show.only = wanted
      if (named.first) show.first = Number(named.first)
      if (named.last) show.last = Number(named.last)
      if (named.expandproperty) show.expand = named.expandproperty
    } else if (name === 'sort-object') {
      const { named, loose, unknown } = args(rest, ['property'], ['descending'])
      if (unknown) return { error: `This server does not simulate Sort-Object -${unknown}.` }
      // Sorting what was already cut down would give another answer than the one worked out here.
      if (show.first !== undefined || show.last !== undefined) return { error: 'This server simulates Sort-Object only before Select-Object -First or -Last.' }
      show.sort = { by: list(named.property).concat(loose.flatMap(list)), down: 'descending' in named }
    } else if (name === 'where-object') {
      // Filtering what was already cut down would give another answer than the one worked out here.
      if (show.first !== undefined || show.last !== undefined) return { error: 'This server simulates Where-Object only before Select-Object -First or -Last.' }
      const filter = whereFilter(rest)
      if ('error' in filter) return filter
      if (show.where) return { error: 'This server simulates one Where-Object in a line. Join the tests with -and.' }
      show.where = filter
    } else if (name === 'measure-object') {
      if (rest.length) return { error: 'This server simulates Measure-Object only for counting.' }
      show.count = 'object'
    } else if (name === 'select-string') {
      const { named, loose, unknown } = args(rest, ['pattern'], ['simplematch'])
      const pattern = named.pattern ?? loose[0]
      if (unknown || !pattern || words[0] !== 'get-content') return { error: 'This server simulates Select-String only as Get-Content <file> | Select-String <text>.' }
      show.match = 'simplematch' in named ? pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : pattern
    } else if (name === 'out-host' || name === 'out-string' || name === 'more') continue
    else if (takes[words[0]]?.includes(name)) {
      const given = words.slice(1), at = given.findIndex((w) => /^-(name|identity|taskname)$/i.test(w))
      const target = at >= 0 ? given[at + 1] : given.find((w) => !w.startsWith('-'))
      if (!target || target.includes('*')) return { error: `Name the one you mean first, for example: ${words[0]} <name> | ${name}` }
      words = [name, target, ...rest]
    } else return { error: `This server does not simulate piping ${words[0]} into ${name}.` }
  }
  return { words, show }
}

export type Args = { named: Record<string, string>; loose: string[]; whatIf: boolean; unknown?: string }

const common = ['force', 'confirm', 'whatif', 'passthru', 'verbose', 'erroraction']
const commonSwitches = ['force', 'confirm', 'whatif', 'passthru', 'verbose']

/**
 * A command's named values and the ones given by position. A name may be cut short as long as it still means one thing,
 * and may be written -Name:value. A name the command does not have comes back in `unknown`.
 */
export function args(rest: string[], params: string[], switches: string[] = []): Args {
  const all = [...params, ...switches, ...common], plain = [...switches, ...commonSwitches]
  const found: Args = { named: {}, loose: [], whatIf: false }
  for (let i = 0; i < rest.length; i++) {
    const word = rest[i]
    if (!/^-[a-z]/i.test(word)) { found.loose.push(word); continue }
    const [, given, joined] = /^-([^:]+)(?::(.*))?$/.exec(word)!
    const low = given.toLowerCase(), matches = all.filter((p) => p.startsWith(low))
    const name = all.includes(low) ? low : matches.length === 1 ? matches[0] : undefined
    if (!name) { found.unknown ??= given; continue }
    const value = joined ?? (plain.includes(name) || rest[i + 1] === undefined || /^-[a-z]/i.test(rest[i + 1]) ? '' : rest[++i])
    if (name === 'whatif') found.whatIf = value.toLowerCase() !== '$false'
    else found.named[name] = value
  }
  return found
}

/** What PowerShell says to a name it does not know. */
export const notRecognized = (name: string) =>
  `${name} : The term '${name}' is not recognized as the name of a cmdlet, function, script file, or operable program. Check the spelling of the name, or if a path was included, verify that the path is correct and try again.`

/** One test on a property, as Where-Object makes it: `Status -eq 'Running'`, or `Enabled` on its own. */
export type Test = { property: string; op?: string; value?: string; not?: boolean }
/** Tests joined by one of -and and -or. */
export type Filter = { tests: Test[]; any: boolean }

const operators = ['eq', 'ne', 'like', 'notlike', 'match', 'notmatch', 'gt', 'ge', 'lt', 'le']
const bareValue = (text: string) => text.trim().replace(/^(["'])(.*)\1$/, '$2').replace(/^\$(true|false)$/i, '$1')
const filterHelp = { error: 'This server simulates Where-Object as: Where-Object Status -eq Running, or Where-Object { $_.Status -eq \'Running\' }.' }

/** What follows Where-Object, in the short form or between braces. */
export function whereFilter(rest: string[]): Filter | { error: string } {
  const block = rest.length === 1 ? /^\{(.*)\}$/.exec(rest[0].trim())?.[1] : undefined
  if (block === undefined) {
    const [property, op, value, ...more] = rest
    if (!property || more.length || property.startsWith('-') || property.startsWith('{')) return filterHelp
    if (op === undefined) return { tests: [{ property }], any: false }
    const known = operators.find((o) => `-${o}` === op.toLowerCase())
    return known && value !== undefined ? { tests: [{ property, op: known, value: bareValue(value) }], any: false } : filterHelp
  }
  const joins = [...block.matchAll(/\s-(and|or)\s/gi)].map((m) => m[1].toLowerCase())
  if (new Set(joins).size > 1) return { error: 'This server does not simulate -and and -or in the same test.' }
  const tests: Test[] = []
  for (const part of block.split(/\s-(?:and|or)\s/i)) {
    const found = /^\s*(-not\s+|!\s*)?\$(?:_|psitem)\.(\w+)\s*(?:-(\w+)\s+(\S.*?))?\s*$/i.exec(part)
    const op = found?.[3]?.toLowerCase()
    if (!found || (op && !operators.includes(op))) return filterHelp
    tests.push({ property: found[2], op, value: op ? bareValue(found[4]) : undefined, not: !!found[1] })
  }
  return { tests, any: joins[0] === 'or' }
}

/** The pattern of a name with * and ?, as PowerShell matches it, without regard to case. */
export const wildcard = (pattern: string) => new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i')

function holds({ op, value = '', not }: Test, found: string) {
  const a = found.toLowerCase(), b = value.toLowerCase()
  const numbers = Number(a) - Number(b)
  const order = Number.isNaN(numbers) ? a.localeCompare(b) : numbers
  const yes = op === undefined ? a !== '' && a !== 'false' && a !== '0'
    : op === 'eq' ? a === b : op === 'ne' ? a !== b
      : op === 'like' ? wildcard(value).test(found) : op === 'notlike' ? !wildcard(value).test(found)
        : op === 'match' || op === 'notmatch' ? matches(value, found) === (op === 'match')
          : op === 'gt' ? order > 0 : op === 'ge' ? order >= 0 : op === 'lt' ? order < 0 : order <= 0
  return yes !== !!not
}
const matches = (pattern: string, text: string) => { try { return new RegExp(pattern, 'i').test(text) } catch { return false } }

/** Whether a row, given as the value of each property, passes the filter. */
export const passesFilter = ({ tests, any }: Filter, valueOf: (property: string) => string) =>
  any ? tests.some((t) => holds(t, valueOf(t.property))) : tests.every((t) => holds(t, valueOf(t.property)))
