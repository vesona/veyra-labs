/**
 * A Linux server as far as working through a vulnerability scan needs it: firewalld with its runtime and permanent
 * settings, a few services and packages, and the shell that reads and changes them. Plain data, and every change gives
 * a new host.
 */

export type Zone = { sources: string[]; ports: string[]; services: string[]; rich: string[] }
export type Zones = Record<string, Zone>
/** `old` is a program that has not been restarted since a library it uses was updated. */
export type Program = { ports: number[]; process: string; running: boolean; old?: boolean; since: string }
export type Package = { name: string; version: string; installed: string; log: string[]; advisory?: { cve: string; id: string } }
export type Host = { name: string; about: string; now: Zones; saved: Zones; programs: Record<string, Program>; packages: Package[] }

const empty = (): Zone => ({ sources: [], ports: [], services: [], rich: [] })
/** The zones every firewalld comes with. `public` has the network card. */
export const zones = (open: Partial<Zone>): Zones => ({
  drop: empty(), internal: { ...empty(), services: ['ssh'] }, public: { ...empty(), services: ['ssh'], ...open }, trusted: empty(), work: { ...empty(), services: ['ssh'] },
})
const services: Record<string, number> = { ssh: 22, http: 80, https: 443, postgresql: 5432 }

const number = (ip: string) => ip.split('.').reduce((sum, part) => sum * 256 + Number(part), 0)
const isRange = (text: string) => /^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?$/.test(text) && text.split(/[./]/).slice(0, 4).every((n) => Number(n) < 256) && Number(text.split('/')[1] ?? 32) <= 32
const within = (ip: string, range: string) => {
  const [base, bits = '32'] = range.split('/'), size = 2 ** (32 - Number(bits))
  return Math.floor(number(ip) / size) === Math.floor(number(base) / size)
}

type Rich = { source?: string; not: boolean; port?: number; does: 'accept' | 'drop' | 'reject' }
/** Reads a rich rule, or gives nothing when it is not one this server plays. */
export function readRich(text: string): Rich | undefined {
  const said = /^rule(?: family="?ipv4"?)?(?: source( not)? address="?([\d./]+)"?)?(?: (?:port port="?(\d+)"? protocol="?tcp"?|service name="?(\w+)"?))? (accept|drop|reject)$/i.exec(text.replace(/\s+/g, ' ').trim())
  if (!said) return
  const [, not, source, port, service, does] = said
  if (source && !isRange(source) || service && !services[service] || !source && !port && !service) return
  return { source, not: !!not, port: port ? Number(port) : service ? services[service] : undefined, does: does as Rich['does'] }
}

/** Whether these settings let an address reach a port. A zone chosen by address comes before the network card's own. */
export function admits(set: Zones, from: string, port: number): boolean {
  const name = Object.keys(set).sort().find((z) => set[z].sources.some((s) => within(from, s))) ?? 'public', zone = set[name]
  if (name === 'trusted') return true
  const rules = zone.rich.flatMap((r) => readRich(r) ?? []).filter((r) => (!r.source || within(from, r.source) !== r.not) && (!r.port || r.port === port))
  if (rules.some((r) => r.does !== 'accept')) return false
  return rules.length > 0 || zone.ports.includes(`${port}/tcp`) || zone.services.some((s) => services[s] === port)
}

/** Whether something on the server answers that address on that port, now or after a restart. */
export const answers = (host: Host, from: string, port: number, after = false) =>
  Object.values(host.programs).some((p) => (after || p.running) && p.ports.includes(port)) && admits(after ? host.saved : host.now, from, port)

/** After a restart only the permanent rules are there, and every program has the newest libraries. */
export const reboot = (host: Host): Host => ({
  ...host, now: structuredClone(host.saved), programs: Object.fromEntries(Object.entries(host.programs).map(([n, p]) => [n, { ...p, running: true, old: false, since: 'just now' }])),
})

/** Splits a line as Bash does: words with quotes round them stay whole. */
const split = (line: string) => [...line.matchAll(/(?:[^\s'"]|'[^']*'|"[^"]*")+/g)].map(([w]) => w.replace(/'([^']*)'|"([^"]*)"/g, (_, one?: string, two?: string) => one ?? two ?? ''))

type Answer = { out: string[]; host: Host }
export const linuxHelp = [
  'ss -tlnp                       what listens, and on which port', 'systemctl status <service>     also restart, stop, start', 'needs-restarting -s            services that still use files from before an update',
  'rpm -q <package>               also --changelog and --last', 'dnf updateinfo list --installed --cve <CVE>', 'firewall-cmd --list-all        also --zone, --permanent, --reload',
  'firewall-cmd --add-port, --remove-port, --add-rich-rule, --add-source and their --remove forms', 'reboot',
]

const listed = (name: string, z: Zone) => [
  `${name}${name === 'public' || z.sources.length ? ' (active)' : ''}`, `  target: ${name === 'trusted' ? 'ACCEPT' : name === 'drop' ? 'DROP' : 'default'}`, `  interfaces: ${name === 'public' ? 'eth0' : ''}`,
  `  sources: ${z.sources.join(' ')}`, `  services: ${z.services.join(' ')}`, `  ports: ${z.ports.join(' ')}`, '  rich rules:', ...z.rich.map((r) => `\t${r}`),
]

function firewall(host: Host, words: string[]): Answer {
  const same = (...out: string[]) => ({ out, host })
  const options = words.flatMap((w, i) => {
    if (!w.startsWith('--')) return []
    const at = w.indexOf('='), next = words[i + 1]
    return [{ name: at < 0 ? w.slice(2) : w.slice(2, at), value: at >= 0 ? w.slice(at + 1) : next && !next.startsWith('--') ? next : '' }]
  })
  const permanent = options.some((o) => o.name === 'permanent')
  const side = permanent ? 'saved' as const : 'now' as const
  const zone = options.find((o) => o.name === 'zone')?.value || 'public'
  const work = options.filter((o) => o.name !== 'permanent' && o.name !== 'zone')
  if (!work.length) return same('usage: firewall-cmd [OPTIONS...]', "No option specified.")
  let next = host
  const out: string[] = []
  for (const { name, value } of work) {
    const set = next[side]
    if (name === 'state') { out.push('running'); continue }
    if (name === 'get-default-zone') { out.push('public'); continue }
    if (name === 'reload') { next = { ...next, now: structuredClone(next.saved) }; out.push('success'); continue }
    if (name === 'runtime-to-permanent') { next = { ...next, saved: structuredClone(next.now) }; out.push('success'); continue }
    if (name === 'get-zones') { out.push(Object.keys(set).sort().join(' ')); continue }
    if (name === 'list-all-zones') { out.push(...Object.keys(set).sort().flatMap((z) => [...listed(z, set[z]), ''])); continue }
    if (name === 'get-active-zones') { for (const z of Object.keys(set).sort()) if (z === 'public' || set[z].sources.length) out.push(z, ...(z === 'public' ? ['  interfaces: eth0'] : []), ...(set[z].sources.length ? [`  sources: ${set[z].sources.join(' ')}`] : [])); continue }
    if (name === 'new-zone') {
      if (!permanent) return same("Option --new-zone needs --permanent.")
      if (set[value]) return same(`Error: NAME_CONFLICT: new_zone(): '${value}'`)
      if (!/^[\w-]{1,17}$/.test(value)) return same(`Error: INVALID_NAME: ${value}`)
      next = { ...next, saved: { ...set, [value]: empty() } }; out.push('success'); continue
    }
    const here = set[zone]
    if (!here) return same(`Error: INVALID_ZONE: ${zone}`)
    if (name === 'list-all') { out.push(...listed(zone, here)); continue }
    const reads: Record<string, string[]> = { 'list-ports': [here.ports.join(' ')], 'list-services': [here.services.join(' ')], 'list-sources': [here.sources.join(' ')], 'list-rich-rules': here.rich }
    if (reads[name]) { out.push(...reads[name]); continue }
    const change = /^(add|remove)-(port|service|source|rich-rule)$/.exec(name)
    if (!change) return same(`firewall-cmd --${name} is not simulated on this server. Type help for what is.`)
    const [, how, what] = change, key = ({ port: 'ports', service: 'services', source: 'sources', 'rich-rule': 'rich' } as const)[what as 'port']
    if (what === 'port' && !/^\d+\/tcp$/.test(value)) return same(/^\d+$/.test(value) ? 'Error: INVALID_PORT: bad port (most likely missing protocol), correct syntax is portid[-portid]/protocol' : `Error: INVALID_PORT: ${value} (single tcp ports are simulated here)`)
    if (what === 'service' && !services[value]) return same(`Error: INVALID_SERVICE: ${value}`)
    if (what === 'source' && !isRange(value)) return same(`Error: INVALID_ADDR: ${value}`)
    if (what === 'rich-rule' && !readRich(value)) return same(value.startsWith('rule') ? 'This rich rule is wrong, or of a kind that is not simulated here. Example:' : `Error: INVALID_RULE: ${value}`, `  rule family="ipv4" source address="192.0.2.0/24" port port="22" protocol="tcp" accept`)
    const plain = (text: string) => JSON.stringify(what === 'rich-rule' ? readRich(text) : text)
    const has = here[key].some((x) => plain(x) === plain(value))
    if (how === 'add' && !has && what === 'source') {
      const taken = Object.keys(set).find((z) => set[z].sources.includes(value))
      if (taken) return same(`Error: ZONE_CONFLICT: '${value}' already bound to '${taken}'`)
    }
    if (has === (how === 'add')) out.push(`Warning: ${has ? 'ALREADY_ENABLED' : 'NOT_ENABLED'}: ${value.replace('/', ':')}`)
    else next = { ...next, [side]: { ...set, [zone]: { ...here, [key]: how === 'add' ? [...here[key], value] : here[key].filter((x) => plain(x) !== plain(value)) } } }
    out.push('success')
  }
  return { out, host: next }
}

function one(host: Host, words: string[]): Answer {
  const same = (...out: string[]) => ({ out, host })
  const [name, ...rest] = words
  const flags = rest.filter((w) => w.startsWith('-')), loose = rest.filter((w) => !w.startsWith('-'))
  if (name === 'help') return same(...linuxHelp)
  if (name === 'hostname') return same(host.name)
  if (name === 'whoami') return same('root')
  if (name === 'cat' && rest[0] === '/etc/redhat-release') return same('Red Hat Enterprise Linux release 9.4 (Plow)')
  if (name === 'reboot' || name === 'systemctl' && rest[0] === 'reboot' || name === 'shutdown' && flags.includes('-r')) return { out: [`${host.name} restarted, and is back.`], host: reboot(host) }
  if (name === 'ss' || name === 'netstat')
    return same('State   Local Address:Port   Process', ...Object.values(host.programs).filter((p) => p.running).flatMap((p) => p.ports.map((n) => `LISTEN  ${`0.0.0.0:${n}`.padEnd(20)} users:(("${p.process}"))`)))
  if (name === 'needs-restarting' || name === 'dnf' && rest[0] === 'needs-restarting') {
    const old = Object.entries(host.programs).filter(([, p]) => p.old && p.running)
    if (flags.some((f) => f !== '-s' && f !== '--services')) return same('Only needs-restarting and needs-restarting -s are simulated here.')
    return same(...old.map(([n, p]) => (flags.length ? `${n}.service` : `1184 : ${p.process}: master process`)))
  }
  if (name === 'systemctl') {
    const [verb, given = ''] = loose, unit = given.replace(/\.service$/, ''), p = host.programs[unit]
    if (!verb || verb === 'list-units') return same(...Object.entries(host.programs).map(([n, x]) => `${`${n}.service`.padEnd(22)} loaded ${x.running ? 'active running' : 'inactive dead'}`))
    if (!p) return same(`Unit ${unit || '(none)'}.service could not be found.`)
    const put = (change: Partial<Program>) => ({ out: [], host: { ...host, programs: { ...host.programs, [unit]: { ...p, ...change } } } })
    if (verb === 'status') return same(`● ${unit}.service`, `     Active: ${p.running ? `active (running) since ${p.since}` : 'inactive (dead)'}`, `   Main PID: ${p.running ? `1184 (${p.process})` : 'none'}`)
    if (verb === 'is-active') return same(p.running ? 'active' : 'inactive')
    if (verb === 'restart' || verb === 'start' && !p.running) return put({ running: true, old: false, since: 'just now' })
    if (verb === 'stop') return put({ running: false })
    // A reload reads the settings again. The program itself, with the library it has loaded, goes on.
    if (verb === 'reload' || verb === 'start' || verb === 'enable') return same()
    return same(`systemctl ${verb} is not simulated on this server. Type help for what is.`)
  }
  if (name === 'rpm') {
    if (!flags.some((f) => /^-q/.test(f))) return same('Only rpm -q is simulated here.')
    if (flags.includes('-qa')) return same(...host.packages.map((p) => `${p.name}-${p.version}.x86_64`))
    if (!loose.length) return same('rpm: no arguments given for query')
    return same(...loose.flatMap((n) => {
      const p = host.packages.find((x) => x.name === n || `${x.name}-${x.version}` === n)
      if (!p) return [`package ${n} is not installed`]
      if (flags.includes('--changelog')) return p.log
      return [flags.includes('--last') ? `${`${p.name}-${p.version}.x86_64`.padEnd(48)}${p.installed}` : `${p.name}-${p.version}.x86_64`]
    }))
  }
  if (name === 'dnf' || name === 'yum') {
    if (loose[0] === 'updateinfo') {
      const cve = /CVE-\d+-\d+/i.exec(rest.join(' '))?.[0].toUpperCase(), done = flags.includes('--installed')
      return same(...(done ? host.packages.filter((p) => p.advisory && (!cve || p.advisory.cve === cve)).map((p) => `${p.advisory!.id} Important/Sec. ${p.name}-${p.version}.x86_64`) : []))
    }
    if (loose[0] === 'check-update') return same()
    if (/^(update|upgrade)$/.test(loose[0] ?? '')) return same('Dependencies resolved.', 'Nothing to do.', 'Complete!')
    return same(`dnf ${loose[0] ?? ''} is not simulated on this server.`)
  }
  if (name === 'firewall-cmd') return firewall(host, rest)
  if (name === 'sudo') return rest.length ? one(host, rest) : same('usage: sudo <command>')
  return same(`bash: ${name}: command not found`, 'If Linux has this command, it is not simulated here. Type help for the ones that are.')
}

/** One typed line: commands joined by ; or &&, and what they print narrowed with grep, head or tail. */
export function shell(host: Host, line: string): Answer {
  const out: string[] = []
  let next = host
  for (const part of line.split(/;|&&/).map((x) => x.trim()).filter(Boolean)) {
    const [first, ...pipes] = part.split('|').map((x) => split(x.trim()))
    if (!first?.length) return { out: ['bash: syntax error near unexpected token `|’'], host: next }
    const said = one(next, first)
    next = said.host
    let lines = said.out
    for (const [tool, ...rest] of pipes) {
      const word = rest.filter((w) => !w.startsWith('-') && !/^\d+$/.test(w))[0] ?? '', flags = rest.filter((w) => w.startsWith('-')).join('')
      const many = Number(/\d+/.exec(rest.join(' '))?.[0] ?? 10)
      if (tool === 'grep') lines = lines.filter((l) => (/i/.test(flags) ? l.toLowerCase().includes(word.toLowerCase()) : l.includes(word)) !== /v/.test(flags))
      else if (tool === 'head') lines = lines.slice(0, many)
      else if (tool === 'tail') lines = lines.slice(-many)
      else if (tool !== 'less' && tool !== 'more') return { out: [`${tool ?? ''} after | is not simulated here. grep, head and tail are.`], host: next }
    }
    out.push(...lines)
  }
  return { out, host: next }
}
