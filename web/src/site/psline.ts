/**
 * Reads a line typed at a PowerShell prompt the way PowerShell does, for the simulated Windows consoles: several
 * commands on one line, pipes, quotes, lists, short command names and short parameter names.
 */

/** Stands for a comma outside quotes, so that `"Project Team",Users` stays two names. */
const COMMA = '\u0001'
export const list = (value = '') => value.split(COMMA).filter(Boolean)

/** Stands for a $ inside single quotes, for a console that fills in variables. `asTyped` puts the $ back. */
const LITERAL = '\u0002'
export const asTyped = (word: string) => word.replaceAll(LITERAL, '$')

/** One command and whatever it is piped into, each as its words. The command's name is in lower case. */
export type Statement = string[][]

const aliases: Record<string, string> = {
  algm: 'add-localgroupmember', dlu: 'disable-localuser', elu: 'enable-localuser', glg: 'get-localgroup', glgm: 'get-localgroupmember',
  glu: 'get-localuser', nlu: 'new-localuser', rlu: 'remove-localuser', rlgm: 'remove-localgroupmember', slu: 'set-localuser',
  gsmbs: 'get-smbshare', gsmba: 'get-smbshareaccess', grsmba: 'grant-smbshareaccess', rksmba: 'revoke-smbshareaccess',
  fl: 'format-list', ft: 'format-table', select: 'select-object', sort: 'sort-object', gci: 'get-childitem', dir: 'get-childitem', ls: 'get-childitem',
  tnc: 'test-netconnection', gip: 'get-netipconfiguration', gcm: 'get-command', echo: 'write-output', write: 'write-output',
  sasv: 'start-service', where: 'where-object', '?': 'where-object', measure: 'measure-object', '%': 'foreach-object', foreach: 'foreach-object',
  md: 'mkdir', del: 'remove-item', rm: 'remove-item', erase: 'remove-item', ri: 'remove-item', rd: 'remove-item', rmdir: 'remove-item',
  gsv: 'get-service', spsv: 'stop-service', gps: 'get-process', ps: 'get-process', spps: 'stop-process', kill: 'stop-process',
}

/** Which words of a command had quotes: `$name = 'Dana'` is a value, `$name = Dana` runs a command. */
const quotedWords = new WeakMap<string[], Set<number>>()
export const wasQuoted = (words: string[], at: number) => !!quotedWords.get(words)?.has(at)

const spelled = new WeakMap<string[], string>()
/** A command's name in the case it was typed in, for a message that names it back. */
export const typedName = (words: string[]) => spelled.get(words) ?? words[0]

/** A command's words with its full name in lower case, whether it was typed whole or as a short name. `quoted` says which words had quotes. */
export function command(words: string[], quoted?: Set<number>) {
  const name = words[0].toLowerCase()
  const full = [aliases[name] ?? name, ...words.slice(1)]
  if (!aliases[name]) spelled.set(full, words[0])
  if (quoted) quotedWords.set(full, quoted)
  return full
}

/** With `literal`, a $ in single quotes is marked, so that it is not taken for a variable. */
export function parse(line: string, literal = false): Statement[] {
  const statements: Statement[] = []
  let stages: string[][] = [], words: string[] = [], word = '', quote = '', depth = 0, has = false, quoted = false, marked = new Set<number>()
  const endWord = () => {
    if (has) {
      // A list may have spaces after its commas.
      if (words.length && (words.at(-1)!.endsWith(COMMA) || word.startsWith(COMMA))) words[words.length - 1] += word
      else words.push(word)
      if (quoted) marked.add(words.length - 1)
    }
    word = ''; has = false; quoted = false
  }
  const endStage = () => {
    endWord()
    if (words.length) {
      stages.push(command(words, marked))
    }
    words = []; marked = new Set()
  }
  const endStatement = () => { endStage(); if (stages.length) statements.push(stages); stages = [] }
  for (const c of line.trim()) {
    if (quote) {
      if (c === quote) { quote = ''; if (depth) word += c } else word += literal && c === '$' && quote === "'" && !depth ? LITERAL : c
    } else if (c === '#' && !has && !depth) break // the rest of the line is a comment
    else if (c === '"' || c === "'") {
      quote = c; has = true
      if (depth) word += c
      else quoted = true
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

/** Commands that Windows has and at least one of these consoles does not play. */
const real = new Set(`
  shutdown restart-computer stop-computer regedit reg sfc dism chkdsk diskpart notepad mmc servermanager update-help get-help help get-member get-command get-date get-hotfix get-computerinfo get-ciminstance get-wmiobject get-mpcomputerstatus
  gpedit.msc services.msc eventvwr taskschd.msc lusrmgr.msc compmgmt.msc dsa.msc gpmc.msc dnsmgmt.msc dhcpmgmt.msc
  cd set-location pwd get-location type cat get-content set-content add-content copy copy-item move move-item remove-item rename-item test-path set-acl get-acl takeown
  ping tracert pathping netstat ipconfig nslookup net netsh get-netadapter get-nettcpconnection get-netroute get-netipaddress get-netipconfiguration new-netipaddress set-netipaddress get-dnsclientserveraddress set-dnsclientserveraddress get-dnsclientcache test-netconnection
  enable-psremoting test-wsman enter-pssession invoke-command
  sc.exe get-service start-service stop-service restart-service set-service get-process stop-process schtasks get-scheduledtask wevtutil get-winevent get-eventlog auditpol secedit
  get-windowsfeature install-windowsfeature wbadmin get-volume get-disk get-partition
  new-smbshare set-smbshare remove-smbshare block-smbshareaccess unblock-smbshareaccess
  new-localgroup remove-localgroup rename-localuser get-localuser get-localgroup new-localuser
  gpupdate gpresult get-gporeport backup-gpo dcdiag repadmin netdom nltest set-dnsserverresourcerecord get-dnsserverroothint get-dhcpserverindc get-wbdisk get-wbjob get-wbbackupset dsquery dsadd dsmod dnscmd
`.trim().split(/\s+/))

/** The answer to a command a console does not have. `help` is the word that lists the ones it does. */
export function unknownCommand(words: string[], help = 'man') {
  const typed = typedName(words)
  if (real.has(words[0])) return [`${typed} is a real command, but it is not simulated on this server.`, `Type ${help} for the ones that are.`]
  return [
    `${typed} : The term '${typed}' is not recognized as the name of a cmdlet, function, script file, or operable program. Check the spelling of the name, or if a path was included, verify that the path is correct and try again.`,
    `If Windows has this command, it is not simulated here. Type ${help} for the ones that are.`,
  ]
}

/** A filter that has been read: the properties it asks about, and whether an object with these values passes. */
export type Filter = { properties: string[]; passes: (valueOf: (property: string) => string) => boolean }
type Passes = Filter['passes']
type FilterRules = {
  /** An Active Directory -Filter: it names a property without `$_.` and always compares it with something. */
  directory?: boolean
  /** What a value stands for, as it was typed: a word, something in quotes, or a variable. */
  resolve?: (typed: string) => string
  /** Also takes a plain $_, which asks about the object itself, named ''. */
  self?: boolean
}

const operators = ['eq', 'ne', 'like', 'notlike', 'match', 'notmatch', 'gt', 'ge', 'lt', 'le']
/** A value without its quotes, and $true as true. */
export const bareValue = (typed: string) => typed.replace(/^(["'])(.*)\1$/s, '$2').replace(/^\$(true|false)$/i, '$1')
const whereHelp = 'This server simulates Where-Object as: Where-Object Status -eq Running, or Where-Object { $_.Status -eq \'Running\' }.'
const directoryHelp = 'This server reads tests such as Name -like \'n*\' or Enabled -eq $false, joined by -and or -or.'

/**
 * Reads tests such as `$_.Status -eq 'Running' -and $_.Name -like 'n*'`, with -not and brackets. PowerShell takes -and and
 * -or in the order they are written; an Active Directory -Filter takes every -and before any -or.
 */
export function readFilter(text: string, { directory = false, resolve = bareValue, self = false }: FilterRules = {}): Filter | { error: string } {
  const token = /'[^']*'|"[^"]*"|[()]|!(?=[$(\s])|[^\s()'"]+/g
  const words = text.match(token) ?? []
  const help = { error: directory ? directoryHelp : whereHelp }
  if (!words.length || text.replace(token, '').trim()) return help
  const properties: string[] = []
  const isJoin = (word?: string) => /^-(and|or)$/i.test(word ?? '')
  let at = 0

  /** One test, something in brackets, or either after -not. */
  function one(negated = false): Passes {
    const word = words[at++]
    if (word === '!' || /^-not$/i.test(word ?? '')) { const inner = one(true); return (valueOf) => !inner(valueOf) }
    if (word === '(') {
      const inner = joined()
      if (words[at++] !== ')') throw help
      return inner
    }
    const property = self && /^\$(?:_|psitem)$/i.test(word ?? '') ? '' : (directory ? /^([a-z][\w-]*)$/i : /^\$(?:_|psitem)\.(\w+)$/i).exec(word ?? '')?.[1]
    if (property === undefined) throw help
    properties.push(property)
    if (words[at] === undefined || words[at] === ')' || isJoin(words[at])) {
      if (directory) throw help
      return (valueOf) => holds(valueOf(property))
    }
    const op = operators.find((o) => `-${o}` === words[at].toLowerCase()), typed = words[at + 1]
    if (!op || typed === undefined || /^[()]$/.test(typed)) throw help
    // PowerShell would turn the property itself round and compare that, which is hardly ever what was meant.
    if (negated && !directory) throw { error: `-not takes only the next word. Put the test in brackets: -not (${word} ${words[at]} ${typed}).` }
    at += 2
    const value = resolve(typed)
    return (valueOf) => holds(valueOf(property), op, value)
  }

  /** Tests up to the closing bracket or the end. With `ands`, only as far as the next -or. */
  function joined(ands = false): Passes {
    let left = directory && !ands ? joined(true) : one()
    while (isJoin(words[at]) && !(ands && /^-or$/i.test(words[at]))) {
      const both = /^-and$/i.test(words[at++]), first = left, second = directory && !ands ? joined(true) : one()
      left = both ? (valueOf) => first(valueOf) && second(valueOf) : (valueOf) => first(valueOf) || second(valueOf)
    }
    return left
  }

  try {
    const passes = joined()
    return at === words.length ? { properties, passes } : help
  } catch (refused) {
    if (refused && typeof refused === 'object' && 'error' in refused) return refused as { error: string }
    throw refused
  }
}

/** What follows Where-Object, in the short form or between braces. */
export function whereFilter(rest: string[], resolve = bareValue, self = false): Filter | { error: string } {
  const words = rest.filter((w) => !/^-(filterscript|property|value)$/i.test(w))
  const block = words.length === 1 ? /^\{(.*)\}$/s.exec(words[0].trim())?.[1] : undefined
  if (block !== undefined) return readFilter(block, { resolve, self })
  const [property, typedOp, typed, ...more] = words
  const op = operators.find((o) => `-${o}` === typedOp?.toLowerCase())
  if (!/^\w+$/.test(property ?? '') || more.length || (typedOp !== undefined && (!op || typed === undefined))) return { error: whereHelp }
  const value = typed === undefined ? undefined : resolve(typed)
  return { properties: [property], passes: (valueOf) => holds(valueOf(property), op, value) }
}

/** The pattern of a name with * and ?, as PowerShell matches it, without regard to case. */
export const wildcard = (pattern: string) => ({ test: (text: string) => like(text, pattern) })

/** Whether a text fits a pattern with * and ?, in any case. Not a regular expression: one with many * can take minutes. */
function like(text: string, pattern: string) {
  const [given, wanted] = [text.toLowerCase(), pattern.toLowerCase()]
  let at = 0, next = 0, star = -1, from = 0
  while (at < given.length) {
    if (wanted[next] === '*') {
      star = next++
      from = at
    } else if (wanted[next] === '?' || wanted[next] === given[at]) {
      next++
      at++
    } else if (star >= 0) {
      // Let the last * take one more letter, and try again after it.
      next = star + 1
      at = ++from
    } else return false
  }
  while (wanted[next] === '*') next++
  return next === wanted.length
}

const units: Record<string, number> = { kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3, tb: 1024 ** 4 }
/** A number as PowerShell reads it, with 5MB as five megabytes. Anything else is not a number. */
function number(text: string) {
  const found = /^(-?\d+(?:\.\d+)?)(kb|mb|gb|tb)?$/i.exec(text)
  return found ? Number(found[1]) * (units[found[2]?.toLowerCase()] ?? 1) : NaN
}
const matches = (pattern: string, text: string) => { try { return new RegExp(pattern, 'i').test(text) } catch { return false } }

/** One test on a value. Without an operator it asks whether there is anything there. */
function holds(found: string, op?: string, value = '') {
  const a = found.toLowerCase(), b = value.toLowerCase()
  const apart = number(a) - number(b)
  const order = Number.isNaN(apart) ? a.localeCompare(b) : apart
  switch (op) {
    case undefined: return a !== '' && a !== 'false' && a !== '0'
    case 'eq': return a === b || apart === 0
    case 'ne': return a !== b && apart !== 0
    case 'like': return wildcard(value).test(found)
    case 'notlike': return !wildcard(value).test(found)
    case 'match': return matches(value, found)
    case 'notmatch': return !matches(value, found)
    case 'gt': return order > 0
    case 'ge': return order >= 0
    case 'lt': return order < 0
    default: return order <= 0
  }
}
