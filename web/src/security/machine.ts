/**
 * The simulated Ubuntu servers of the security jobs. A server is plain data: files with their owners and modes,
 * packages, and services. A service keeps the settings it was started with, so changing a file alone changes nothing
 * until it is started again.
 */
export type File = { text: string; owner: string; mode: string }
/** `newest` is what the package source offers. `changes` is the top of the package's change log. */
export type Pack = { version: string; newest: string; held?: boolean; service?: string; changes?: string[] }
export type Service = {
  about: string
  active: boolean
  enabled: boolean
  /** The settings it was last started or reloaded with, by file. */
  live: Record<string, string>
  /** Why it stopped, when it did not start. */
  trouble?: string
}
/** A rule of ufw. The first one that fits decides. */
export type Rule = { action: 'ALLOW' | 'DENY'; port?: number; proto?: string; from: string }
export type Machine = {
  name: string
  ip: string
  files: Record<string, File>
  packs: Record<string, Pack>
  services: Record<string, Service>
  /** The kernel that runs, and the one that starts after a reboot. */
  kernel: { runs: string; next: string }
  ufw: { on: boolean; incoming: 'allow' | 'deny'; rules: Rule[] }
  journal: string[]
}

export const USER = 'you'
export const HOME = `/home/${USER}`
/** The office, where the learner's laptop is. */
export const OFFICE = '203.0.113.40'
/** People on the internet, one of them in the network beside the office. */
export const STRANGERS = ['192.0.2.55', '203.0.113.41']

export const file = (text: string, owner = 'root', mode = '644'): File => ({ text: text && !text.endsWith('\n') ? `${text}\n` : text, owner, mode })
export const service = (about: string, more: Partial<Service> = {}): Service => ({ about, active: true, enabled: true, live: {}, ...more })
export const pack = (version: string, newest = version, more: Partial<Pack> = {}): Pack => ({ version, newest, ...more })

export function machine(name: string, ip: string, parts: Partial<Machine> = {}): Machine {
  return {
    name, ip, packs: {}, services: {}, kernel: { runs: '6.8.0-163-generic', next: '6.8.0-163-generic' },
    ufw: { on: false, incoming: 'deny', rules: [] }, journal: [], ...parts,
    files: { '/etc/hostname': file(name), ...parts.files },
  }
}

/** A path as typed, made whole. */
export function whole(cwd: string, typed: string): string {
  const path = typed.replace(/^~(?=\/|$)/, HOME), parts: string[] = []
  for (const part of (path.startsWith('/') ? path : `${cwd}/${path}`).split('/')) {
    if (part === '..') parts.pop()
    else if (part && part !== '.') parts.push(part)
  }
  return `/${parts.join('/')}`
}
/** Folders are not kept on their own, only as a file that ends in a slash when one is made empty. */
export const isFolder = (m: Machine, path: string) => path === '/' || [HOME, '/etc', '/tmp', '/var', '/var/log'].includes(path) || Object.keys(m.files).some((f) => f.startsWith(`${path}/`))
export const parentOf = (path: string) => path.replace(/\/[^/]*$/, '') || '/'

/** The digit of a mode that counts for the learner's own account, and what it lets it do. */
function may(f: File, bit: 4 | 2, root: boolean) {
  return root || !!(Number(f.mode.at(f.owner === USER ? -3 : -1)) & bit)
}
export function readFile(m: Machine, path: string, root = false): string | { wrong: string } {
  const found = m.files[path]
  if (!found) return { wrong: isFolder(m, path) ? 'Is a directory' : 'No such file or directory' }
  return may(found, 4, root) ? found.text : { wrong: 'Permission denied' }
}
/** Puts text in a file, or says why not. Outside the home folder and /tmp only root makes files. */
export function writeFile(m: Machine, path: string, text: string, root = false): string | undefined {
  const found = m.files[path]
  if (isFolder(m, path)) return 'Is a directory'
  if (!isFolder(m, parentOf(path))) return 'No such file or directory'
  if (found ? !may(found, 2, root) : !root && !path.startsWith(`${HOME}/`) && !path.startsWith('/tmp/')) return 'Permission denied'
  if (found) found.text = text
  else m.files[path] = { text, owner: root ? 'root' : USER, mode: root ? '644' : '664' }
  return undefined
}

/** `key value`, `key = value` or `key=value` lines, without comments. The last one of a key counts. */
export function settings(text = ''): Record<string, string> {
  const found: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const parts = /^\s*([\w.-]+)(?:\s*[=:]\s*|\s+)(.*?)\s*$/.exec(line)
    if (parts && !line.trim().startsWith('#')) found[parts[1].toLowerCase()] = parts[2].replace(/^(["'])(.*)\1$/, '$2')
  }
  return found
}

const number = (ip: string) => ip.split('.').reduce((n, part) => n * 256 + Number(part), 0)
export const isAddress = (ip: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(ip) && ip.split('.').every((p) => Number(p) < 256)
/** Whether an address is in a range such as 10.8.0.0/24. A plain address is a range of one. */
export function within(ip: string, range: string): boolean {
  if (range === 'any' || range === 'all') return true
  const [base, bits = '32'] = range.split('/'), size = 2 ** (32 - Number(bits))
  return isAddress(base) && isAddress(ip) && Math.floor(number(ip) / size) === Math.floor(number(base) / size)
}

/** Whether the server's own firewall lets a connection in. What comes from the server itself is never stopped. */
export function letsIn(m: Machine, from: string, port: number, proto = 'tcp'): boolean {
  if (!m.ufw.on || from === '127.0.0.1' || from === m.ip) return true
  const rule = m.ufw.rules.find((r) => (r.port === undefined || r.port === port) && (!r.proto || r.proto === proto) && within(from, r.from))
  return rule ? rule.action === 'ALLOW' : m.ufw.incoming === 'allow'
}
