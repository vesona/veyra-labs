/**
 * The `aws` command: it reads a typed line the way the real one does, calls the operation (operations.ts) and prints the
 * answer. What each command takes is in shapes.json, which is made from AWS's own models by tools/aws-shapes.py.
 */
import { search } from 'jmespath'
import type { Caller } from './access'
import { REGION, type Cloud } from './model'
import { GLOBAL_REGION } from './watch'
import { AwsError, NotSimulated, call, type Input } from './operations'
import { json, table, text } from './output'
import { storage } from './s3cli'
import shapes from './shapes.json' with { type: 'json' }

export type Kind = 'string' | 'integer' | 'boolean' | ['list', Kind] | { [member: string]: Kind }
type Spec = { op: string; params: Record<string, Kind>; required: string[]; others: string[] }
const commands = shapes as unknown as Record<string, Record<string, Spec>>
/** The service behind a command's first word, where it has another name. */
const services: Record<string, string> = { s3api: 's3' }

/** The computer the command is typed on: its files, and who its programs act as. */
export type Seat = { cloud: Cloud; caller: Caller; files: Record<string, string> }
export type Printed = { out: string[]; failed?: boolean }

/** A line the tool itself turns down, before AWS is asked. */
export class Usage extends Error {}
const usage = ['', 'usage: aws [options] <command> <subcommand> [<subcommand> ...] [parameters]', 'To see help text, you can run:', '', '  aws help', '  aws <command> help', '  aws <command> <subcommand> help', '']
const misuse = (message: string): never => { throw new Usage([...usage, message].join('\n')) }

/** ResourceGroupName as resource-group-name. Runs of capitals stay together, as in the real tool. */
export const dashed = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2').toLowerCase()

/** Key=Value,Other=[a,b],Third={Inner=x}, the short way to write what would otherwise be JSON. */
export function shorthand(source: string): Record<string, unknown> {
  let at = 0
  const stop = (expected: string): never => { throw new Usage(`\nError parsing parameter: Expected: '${expected}', received: '${source[at] ?? 'EOF'}' for input:\n${source}\n${' '.repeat(at)}^`) }
  const space = () => { while (/\s/.test(source[at] ?? '')) at++ }
  const expect = (c: string) => { space(); if (source[at] !== c) stop(c); at++; space() }
  const key = () => { const found = /^[\w.#/:-]*/.exec(source.slice(at))![0]; at += found.length; return found }
  const quoted = (mark: string) => {
    const found = (mark === '"' ? /^"((?:\\"|[^"])*)"/ : /^'((?:\\'|[^'])*)'/).exec(source.slice(at))
    if (!found) return stop(mark)
    at += found[0].length
    return found[1].replaceAll(`\\${mark}`, mark)
  }
  const plain = (rule: RegExp) => { const mark = source[at]; if (mark === '"' || mark === "'") return quoted(mark); const found = rule.exec(source.slice(at))?.[0] ?? ''; at += found.length; return found.replaceAll('\\,', ',').trimEnd() }
  const first = () => plain(/^(?:\\,|[^,[\]{}\s"'=])(?:\\,|[^,\]}])*/)
  const inner = (): unknown => (source[at] === '[' ? listOf() : source[at] === '{' ? dictOf() : first())
  const listOf = () => { expect('['); const out: unknown[] = []; while (source[at] !== ']') { out.push(inner()); space(); if (source[at] !== ']') expect(',') } at++; return out }
  const dictOf = () => { expect('{'); const out: Record<string, unknown> = {}; while (source[at] !== '}') { const k = key(); expect('='); out[k] = inner(); space(); if (source[at] !== '}') expect(',') } at++; return out }
  const values = (): unknown => {
    if (at >= source.length) return ''
    if (source[at] === '[') return listOf()
    if (source[at] === '{') return dictOf()
    const out = [first()]
    space()
    // More values follow until the next word with an equals sign.
    while (source[at] === ',') {
      const back = at
      at++
      space()
      const next = plain(/^(?:\\,|[^,[\]{}\s"'=])(?:\\,|[^,=])*/)
      space()
      if (source[at] === '=' || (at >= source.length && next === '')) { at = back; break }
      out.push(next)
    }
    return out.length === 1 ? out[0] : out
  }
  const result: Record<string, unknown> = {}
  for (;;) {
    const start = at, k = key()
    expect('=')
    if (k in result) throw new Usage(`\nError parsing parameter: Second instance of key "${k}" encountered for input:\n${source}\n${' '.repeat(start)}^\nThis is often because there is a preceding "," instead of a space.`)
    result[k] = values()
    space()
    if (at >= source.length) return result
    expect(',')
  }
}

const isList = (kind: Kind): kind is ['list', Kind] => Array.isArray(kind)
const isDict = (kind: Kind): kind is { [member: string]: Kind } => typeof kind === 'object' && !Array.isArray(kind)
/** A structure that only wraps one value, such as { "Value": true }. */
const wrapped = (kind: Kind) => isDict(kind) && Object.keys(kind).length === 1 && kind.Value === 'boolean'

/** Turns what was typed into the kinds of values the operation takes, and names what does not fit. */
function fitted(value: unknown, kind: Kind, path: string, wrong: string[]): unknown {
  if (isList(kind)) {
    const items = Array.isArray(value) ? value : [value]
    return items.map((v, i) => fitted(v, kind[1], `${path}[${i}]`, wrong))
  }
  if (isDict(kind)) {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) { wrong.push(`Invalid type for parameter ${path}, value: ${String(value)}, type: <class 'str'>, valid types: <class 'dict'>`); return value }
    return Object.fromEntries(Object.entries(value).map(([k, v]) => {
      if (!(k in kind)) { wrong.push(`Unknown parameter in ${path}: "${k}", must be one of: ${Object.keys(kind).join(', ')}`); return [k, v] }
      return [k, fitted(v, kind[k], `${path}.${k}`, wrong)]
    }))
  }
  if (kind === 'integer') { if (!/^-?\d+$/.test(String(value))) throw new Usage(`\nError parsing parameter '${path}': invalid literal for int() with base 10: '${String(value)}'`); return Number(value) }
  if (kind === 'boolean') { if (typeof value === 'boolean') return value; const said = String(value).toLowerCase(); if (said !== 'true' && said !== 'false') throw new Usage(`\nError parsing parameter '${path}': Invalid boolean value "${String(value)}": must be true or false`); return said === 'true' }
  if (typeof value === 'object') { if (Array.isArray(value)) wrong.push(`Invalid type for parameter ${path}, value: ${JSON.stringify(value)}, type: <class 'list'>, valid types: <class 'str'>`); return value }
  return String(value)
}

/** The value of a file named with file://. */
function fromFile(seat: Seat, option: string, word: string) {
  const name = /^fileb?:\/\/(.*)$/s.exec(word)?.[1]
  if (name === undefined) return word
  return seat.files[clean(name)] ?? misfile(option, word, name)
}
const misfile = (option: string, word: string, name: string): never => { throw new Usage(`\nError parsing parameter '--${option}': Unable to load paramfile ${word}: [Errno 2] No such file or directory: '${name}'`) }
export const clean = (path: string) => path.replace(/^(~|\/home\/[^/]+)\//, '').replace(/^(\.\/)+/, '')

function parsedValue(seat: Seat, option: string, kind: Kind, words: string[]): unknown {
  const values = words.map((w) => fromFile(seat, option, w))
  const asJson = (source: string) => { try { return JSON.parse(source) as unknown } catch (error) { throw new Usage(`\nError parsing parameter '--${option}': Invalid JSON: ${(error as Error).message}\nJSON received: ${source}`) } }
  const looksJson = (source: string) => /^\s*[[{]/.test(source)
  if (isList(kind)) {
    if (values.length === 1 && looksJson(values[0]) && !/^\s*\[\s*\{?\s*\w+=/.test(values[0])) { const found = asJson(values[0]); return Array.isArray(found) ? found : [found] }
    return isDict(kind[1]) ? values.map(shorthand) : values
  }
  if (values.length !== 1) return misuse(`aws: error: argument --${option}: expected one argument`)
  if (isDict(kind)) return looksJson(values[0]) ? asJson(values[0]) : wrapped(kind) && /^(true|false)$/i.test(values[0]) ? { Value: values[0] } : shorthand(values[0])
  return values[0]
}

/** The shorter options that the tool adds to some commands. Each turns what it was given into the operation's own input. */
const added: Record<string, Record<string, (words: string[], input: Input) => void>> = {}
const one = (words: string[], option: string) => (words.length === 1 ? words[0] : misuse(`aws: error: argument --${option}: expected one argument`))
type Permission = { IpProtocol?: string; FromPort?: number; ToPort?: number; IpRanges?: { CidrIp: string }[]; UserIdGroupPairs?: { GroupId: string }[] }
const permission = (input: Input) => ((input.IpPermissions ??= [{}]) as Permission[])[0]
for (const verb of ['authorize', 'revoke']) for (const side of ['ingress', 'egress']) added[`${verb}-security-group-${side}`] = {
  protocol: (words, input) => {
    const said = one(words, 'protocol')
    if (!/^(tcp|udp|icmp|all|-1|\d{1,3})$/.test(said)) throw new Usage('\nprotocol parameter should be one of: tcp|udp|icmp|all or any valid protocol number.')
    permission(input).IpProtocol = said === 'all' ? '-1' : said
  },
  port: (words, input) => {
    const said = one(words, 'port'), range = said === 'all' || said === '-1' ? ['-1', '-1'] : /^(\d+)(?:-(\d+))?$/.exec(said)?.slice(1)
    if (!range) throw new Usage('\nport parameter should be of the form <from[-to]> (e.g. 22 or 22-25)')
    permission(input).FromPort = Number(range[0])
    permission(input).ToPort = Number(range[1] ?? range[0])
  },
  cidr: (words, input) => { permission(input).IpRanges = [{ CidrIp: one(words, 'cidr') }] },
  'source-group': (words, input) => {
    const said = one(words, 'source-group')
    if (!said.startsWith('sg-')) throw new NotSimulated('A source group by name. Give its id (sg-...)')
    permission(input).UserIdGroupPairs = [{ GroupId: said }]
  },
}
// The tool's own name for the address of a subscription.
added.subscribe = { 'notification-endpoint': (words, input) => { input.Endpoint = one(words, 'notification-endpoint') } }
added['run-instances'] = {
  count: (words, input) => {
    const said = /^(\d+)(?::(\d+))?$/.exec(one(words, 'count'))
    if (!said) throw new Usage('\ncount parameter should be of form min[:max] (e.g. 1 or 1:10)')
    input.MinCount = Number(said[1])
    input.MaxCount = Number(said[2] ?? said[1])
  },
}

/** Options that every command takes. */
const everywhere = ['output', 'query', 'region', 'profile', 'color', 'cli-read-timeout', 'cli-connect-timeout', 'endpoint-url', 'ca-bundle', 'cli-binary-format', 'page-size', 'max-items', 'starting-token']
const switches = ['no-cli-pager', 'no-paginate', 'debug', 'no-verify-ssl', 'no-sign-request', 'cli-auto-prompt', 'no-cli-auto-prompt', 'dry-run', 'no-dry-run']

/** The words after each --option. A word that starts with two dashes begins the next one. */
function options(words: string[]) {
  const given: [string, string[]][] = [], loose: string[] = []
  for (let i = 0; i < words.length;) {
    const word = words[i++]
    if (!/^--[a-z]/i.test(word)) { (given.length && !given.at(-1)![1].length ? given.at(-1)![1] : loose).push(word); continue }
    const [, name, value] = /^--([^=]+)(?:=(.*))?$/s.exec(word)!, values = value === undefined ? [] : [value]
    while (value === undefined && i < words.length && !/^--[a-z]/i.test(words[i])) values.push(words[i++])
    given.push([name, values])
  }
  return { given, loose }
}

const near = (word: string, among: string[]) => {
  const pairs = (s: string) => new Set(Array.from({ length: s.length - 1 }, (_, i) => s.slice(i, i + 2))), mine = pairs(word)
  const alike = (other: string) => { const theirs = pairs(other); return (2 * [...mine].filter((p) => theirs.has(p)).length) / (mine.size + theirs.size) }
  return among.map((name) => ({ name, score: alike(name) })).filter((x) => x.score > 0.7).sort((a, b) => b.score - a.score).slice(0, 3).map((x) => x.name)
}

/** What the practice account answers, in place of the real tool's long manual. */
function help(service?: string, command?: string): string[] {
  if (service && command && commands[service]?.[command]) {
    const { params, required, op } = commands[service][command]
    const line = ([name, kind]: [string, Kind]) => {
      const option = `--${dashed(name)}`, sample = kind === 'boolean' || wrapped(kind) ? `${option} | --no-${dashed(name)}` : isList(kind) ? `${option} <${isDict(kind[1]) ? Object.keys(kind[1]).map((k) => `${k}=...`).join(',') : 'value'}> [...]` : isDict(kind) ? `${option} <${Object.keys(kind).map((k) => `${k}=...`).join(',')}>` : `${option} <value>`
      return `    ${required.includes(name) ? sample : `[${sample}]`}`
    }
    const shorter = Object.keys(added[command] ?? {}).map((name) => `    [--${name} <value>]`)
    const flags = command.endsWith('network-acl-entry') ? ['    --ingress | --egress'] : command === 'run-instances' ? ['    [--associate-public-ip-address | --no-associate-public-ip-address]'] : []
    const file = command === 'get-object' ? ['    <outfile>'] : []
    return [`aws ${service} ${command}`, `Calls ${op}. The options that are simulated here:`, '', ...Object.entries(params).filter(([n]) => n !== 'Egress' && n !== 'MinCount' && n !== 'MaxCount').map(line), ...shorter, ...flags, ...file]
  }
  if (service === 's3') return ['aws s3 commands that are simulated here:', '', '    ls [s3://bucket[/prefix]] [--recursive]', '    cp <file or s3://...> <file or s3://...>', '    rm s3://bucket/key [--recursive]', '    mb s3://bucket', '    rb s3://bucket [--force]']
  if (service && commands[service]) return [`aws ${service} commands that are simulated here:`, '', ...Object.keys(commands[service]).map((c) => `    ${c}`), ...(service === 'ec2' ? ['    wait <instance-running | nat-gateway-available | ...>'] : []), '', `aws ${service} <command> help lists its options.`]
  return ['aws <service> <command> [options]', '', 'Services that are simulated here:', '', '    ec2          networks and servers', '    iam          users, roles and policies', '    s3, s3api    storage', '    cloudfront   the content network, read only', '    cloudtrail   the record of changes', '    events       EventBridge rules', '    sns          topics that send messages', '    logs         log groups and metric filters', '    cloudwatch   alarms', '    kms          encryption keys', '    secretsmanager  secrets',
    '    sts          who you are', '', 'aws ec2 help lists the commands of a service. aws ec2 create-vpc help lists the options of one.', 'Add --query to pick values from an answer, and --output text or table to change how it is shown.']
}

function print(answer: unknown, command: string, query: string | undefined, output: string): string[] {
  let value = answer
  if (query !== undefined) {
    try { value = search(answer ?? {}, query) } catch (error) { throw new Usage(`\nBad value for --query ${query}: ${(error as Error).message}`) }
  } else if (answer === undefined) return []
  if (output === 'text') return text(value)
  if (output === 'table') return table(command.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(''), value)
  return json(value)
}

/** Runs one `aws` command. The words come after `aws`, with quotes already taken off. */
export function aws(seat: Seat, words: string[]): Printed {
  let named = ''
  try {
    const { given, loose } = options(words), option = (name: string) => given.findLast(([n]) => n === name)?.[1]
    // Options may stand before the service, as in aws --output text ec2 ...: what they took too many of is loose again.
    for (const [name, values] of given) {
      // get-object names its file without an option, so it may follow one.
      if (loose[1] === 'get-object' && values.length > 1) loose.push(...values.splice(1))
      if (switches.includes(name) || name === 'recursive' || name === 'force') loose.unshift(...values.splice(0))
      else if (everywhere.includes(name) && values.length > 1) loose.push(...values.splice(1))
      else if (everywhere.includes(name) && !values.length) misuse(`aws: error: argument --${name}: expected one argument`)
    }
    const [service, command, ...rest] = loose
    if (!service) return { out: [...usage, 'aws: error: the following arguments are required: command'], failed: true }
    if (loose.includes('help')) return { out: help(...loose.filter((w) => w !== 'help') as [string?, string?]) }
    if (service === '--version') return { out: ['aws-cli/2.33.0'] }
    if (service === 'configure') return { out: [`      Name                    Value             Type    Location`, `      ----                    -----             ----    --------`, `   profile                <not set>             None    None`, `    region                ${REGION}      config-file    ~/.aws/config`] }
    const region = option('region')?.[0], output = option('output')?.[0] ?? 'json', query = option('query')?.[0]
    const elsewhere = service === 'cloudtrail' && command === 'lookup-events' && region === GLOBAL_REGION
    if (region && region !== REGION && !elsewhere && service !== 'iam' && service !== 'cloudfront' && service !== 'sts') throw new NotSimulated(`Another region than ${REGION}`)
    if (!['json', 'text', 'table'].includes(output)) {
      if (['yaml', 'yaml-stream', 'off'].includes(output)) throw new NotSimulated(`The output ${output}`)
      misuse(`aws: error: argument --output: Invalid choice, valid choices are:\n\njson | text | table | yaml | yaml-stream | off`)
    }
    if (option('profile')) misprofile(option('profile')![0])
    if (service === 's3') return storage(seat, command, rest, Object.fromEntries(given))
    const known = commands[service]
    if (!known) {
      const real = ['rds', 'lambda', 'ecs', 'eks', 'cloudformation', 'route53', 'ssm', 'elbv2', 'autoscaling', 'dynamodb', 'sqs', 'config', 'guardduty', 'securityhub', 'ce', 'budgets', 'organizations', 's3control', 'acm', 'apigateway', 'ecr']
      if (real.includes(service)) throw new NotSimulated(`aws ${service}`)
      misuse(`aws: error: argument command: Found invalid choice '${service}'${near(service, Object.keys(commands)).length ? `, maybe you meant:\n\n  * ${near(service, Object.keys(commands)).join('\n  * ')}` : ''}`)
    }
    if (!command) misuse('aws: error: the following arguments are required: operation')
    if (command === 'wait') return waited(service, rest[0])
    const spec = known[command]
    if (!spec) {
      const maybe = near(command, Object.keys(known))
      return { out: [...usage, `aws: error: argument operation: Found invalid choice '${command}'${maybe.length ? `, maybe you meant:\n\n  * ${maybe.join('\n  * ')}` : ''}`, '', `If AWS has this command, it is not simulated here. aws ${service} help lists the ones that are.`].flatMap((l) => l.split('\n')), failed: true }
    }

    const input: Input = {}, byOption = new Map(Object.keys(spec.params).map((p) => [dashed(p), p])), more = added[command] ?? {}, wrong: string[] = []
    let lent: boolean | undefined
    for (const [name, values] of given) {
      if (everywhere.includes(name) || switches.includes(name)) continue
      if (name in more) { more[name](values, input); continue }
      if (command.endsWith('network-acl-entry') && (name === 'egress' || name === 'ingress')) { input.Egress = name === 'egress'; continue }
      if (command === 'run-instances' && /^(no-)?associate-public-ip-address$/.test(name)) { lent = !name.startsWith('no-'); continue }
      const off = name.startsWith('no-') && byOption.has(name.slice(3)), param = byOption.get(off ? name.slice(3) : name)
      if (!param) {
        if (spec.others.includes(name)) throw new NotSimulated(`The option --${name} of ${command}`)
        misuse(`Unknown options: --${[name, ...values].join(', ')}`)
      }
      const kind = spec.params[param!]
      if ((kind === 'boolean' || wrapped(kind)) && !values.length) { input[param!] = kind === 'boolean' ? !off : { Value: !off }; continue }
      if (kind === 'boolean') misuse(`Unknown options: ${values.join(', ')}`)
      if (!values.length) misuse(`aws: error: argument --${name}: expected ${isList(kind) ? 'at least one argument' : 'one argument'}`)
      // The body of an object is named by its file.
      if (param === 'Body') { input.Body = seat.files[clean(values[0])] ?? missingBody(values[0]); continue }
      input[param!] = fitted(parsedValue(seat, name, kind, values), kind, param!, wrong)
    }
    if (elsewhere) input.Region = region
    const outfile = command === 'get-object' ? rest.shift() : undefined
    if (command.endsWith('network-acl-entry') && !('Egress' in input)) wrong.push('Missing required parameter in input: "Egress"')
    const missing = spec.required.filter((p) => !(p in input) && !['MinCount', 'MaxCount', 'Egress'].includes(p)).map((p) => `--${dashed(p)}`)
    if (command === 'get-object' && !outfile) missing.push('outfile')
    if (missing.length) misuse(`aws: error: the following arguments are required: ${missing.join(', ')}`)
    if (rest.length) misuse(`Unknown options: ${rest.join(', ')}`)
    if (wrong.length) throw new Usage(['', 'Parameter validation failed:', ...wrong].join('\n'))
    if (lent !== undefined) {
      if (input.NetworkInterfaces) throw new Usage('\nMixing the --network-interfaces option with the simple, scalar options is not supported.')
      // A public address belongs to the network card, so the tool moves the card's other settings there too.
      input.NetworkInterfaces = [{ DeviceIndex: 0, AssociatePublicIpAddress: lent, SubnetId: input.SubnetId, Groups: input.SecurityGroupIds, PrivateIpAddress: input.PrivateIpAddress }]
      for (const moved of ['SubnetId', 'SecurityGroupIds', 'PrivateIpAddress']) delete input[moved]
    }
    named = spec.op
    if (option('dry-run') && service === 'ec2') {
      call(structuredClone(seat.cloud), seat.caller, 'ec2', spec.op, input)
      throw new AwsError('DryRunOperation', 'Request would have succeeded, but DryRun flag is set.')
    }
    const answer = call(seat.cloud, seat.caller, services[service] ?? service, spec.op, input)
    if (outfile && answer) { seat.files[clean(outfile)] = String(answer.Body ?? ''); delete answer.Body }
    return { out: print(answer, command, query, output) }
  } catch (error) {
    return failure(error, named)
  }
}
const missingBody = (name: string): never => { throw new Usage(`\nError parsing parameter '--body': Blob values must be a path to a file. No such file or directory: '${name}'`) }
const misprofile = (name: string): never => { throw new Usage(`\nThe config profile (${name}) could not be found`) }

/** An error as the tool prints it. What is not one of ours is a fault of this program. */
export function failure(error: unknown, operation: string): Printed {
  if (error instanceof AwsError) return { out: ['', `An error occurred (${error.code}) when calling the ${operation} operation: ${error.message}`], failed: true }
  if (error instanceof NotSimulated) return { out: [`${error.message} is not simulated here. Nothing was changed.`], failed: true }
  if (error instanceof Usage) return { out: error.message.split('\n'), failed: true }
  throw error
}

/** Everything is ready at once here, so there is never anything to wait for. */
function waited(service: string, what?: string): Printed {
  const known = service === 'ec2' ? ['instance-running', 'instance-stopped', 'instance-terminated', 'instance-status-ok', 'instance-exists', 'nat-gateway-available', 'nat-gateway-deleted', 'vpc-available', 'vpc-exists', 'subnet-available', 'security-group-exists', 'internet-gateway-exists'] : service === 's3api' ? ['bucket-exists', 'bucket-not-exists', 'object-exists', 'object-not-exists'] : service === 'iam' ? ['role-exists', 'policy-exists', 'instance-profile-exists', 'user-exists'] : service === 'cloudfront' ? ['distribution-deployed'] : []
  return what && known.includes(what) ? { out: [] } : { out: [...usage, `aws: error: argument subcommand: Invalid choice, valid choices are:`, '', ...known.map((k) => `  ${k}`)], failed: true }
}
