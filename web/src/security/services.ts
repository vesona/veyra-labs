/** What the servers' services do with their settings: which files they read, when these are refused, and where they listen. */
import { settings, type Machine, type Service } from './machine'
import { nginxWrong } from './nginx'
import { configFiles, readConfig } from './sshd'
import { readZone } from './zone'

type Kind = {
  /** The files read at the start. */
  reads: string[] | ((m: Machine) => string[])
  /** What is wrong with the files, in the service's own words. Then it does not start. */
  wrong?: (files: Record<string, string>, m: Machine) => string | undefined
  /** It can read its files again without stopping. */
  reloads?: boolean
  /** It runs even when a file is wrong, without what that file holds. */
  starts?: boolean
  listens?: (live: Record<string, string>) => { port: number; on: string[] }[]
}

const everywhere = ['0.0.0.0', '::']
const REDIS = '/etc/redis/redis.conf', PARCELINE = '/etc/parceline/parceline.conf'
export const NGINX = '/etc/nginx/sites-enabled/track', OPENDKIM = '/etc/opendkim.conf', ZONE = '/etc/bind/db.fernside.example'

export const kinds: Record<string, Kind> = {
  ssh: { reads: configFiles, wrong: (files) => readConfig(files).error, reloads: true, listens: () => [{ port: 22, on: everywhere }] },
  apache2: { reads: [], reloads: true, listens: () => [{ port: 80, on: everywhere }, { port: 443, on: everywhere }] },
  postgresql: { reads: [], reloads: true, listens: () => [{ port: 5432, on: ['0.0.0.0'] }] },
  'photo-sorter': { reads: [] },
  'redis-server': {
    reads: [REDIS],
    wrong: ({ [REDIS]: text }) => {
      const known = ['bind', 'protected-mode', 'port', 'requirepass', 'maxmemory', 'maxmemory-policy', 'supervised', 'dir', 'logfile', 'appendonly', 'save', 'daemonize', 'user', 'aclfile', 'rename-command']
      const odd = text.split('\n').findIndex((l) => l.trim() && !l.trim().startsWith('#') && !known.includes(l.trim().split(/\s+/)[0].toLowerCase()))
      return odd < 0 ? undefined : `*** FATAL CONFIG FILE ERROR (Redis 7.0.15) *** Reading the configuration file, at line ${odd + 1}`
    },
    listens: ({ [REDIS]: text }) => {
      const s = settings(text)
      return [{ port: Number(s.port ?? 6379), on: (s.bind ?? '0.0.0.0 ::').split(/\s+/).map((a) => a.replace(/^-/, '')).map((a) => (a === '*' ? '0.0.0.0' : a)) }]
    },
  },
  nginx: { reads: [NGINX], reloads: true, wrong: ({ [NGINX]: text }) => nginxWrong(text), listens: () => [{ port: 80, on: everywhere }, { port: 443, on: everywhere }] },
  parceline: {
    reads: [PARCELINE],
    wrong: ({ [PARCELINE]: text }) => (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(settings(text).listen ?? '') ? undefined : 'parceline.conf: listen must be an address and a port, such as 0.0.0.0:8080'),
    listens: ({ [PARCELINE]: text }) => { const [on, port] = settings(text).listen.split(':'); return [{ port: Number(port), on: [on] }] },
  },
  postfix: { reads: [], reloads: true, listens: () => [{ port: 25, on: everywhere }] },
  named: { reads: [ZONE], reloads: true, starts: true, wrong: ({ [ZONE]: text }) => { const zone = readZone(text); return 'wrong' in zone ? `zone fernside.example/IN: loading from master file db.fernside.example failed: ${zone.wrong}` : undefined }, listens: () => [{ port: 53, on: everywhere }] },
  opendkim: {
    reads: [OPENDKIM],
    wrong: ({ [OPENDKIM]: text }, m) => {
      const s = settings(text), key = s.keyfile
      if (!key) return s.domain ? 'opendkim: /etc/opendkim.conf: KeyFile not set' : undefined
      const found = m.files[key]
      if (!found) return `opendkim: /etc/opendkim.conf: ${key}: stat(): No such file or directory`
      if (Number(found.mode.at(-1)) & 6 && !/^(no|false|0)$/i.test(s.requiresafekeys ?? 'yes')) return `opendkim: /etc/opendkim.conf: ${key} can be read or written by other users`
      return found.text.includes('PRIVATE KEY') ? undefined : `opendkim: ${key}: PEM_read_bio_PrivateKey() failed`
    },
    listens: () => [],
  },
}

const readsOf = (m: Machine, name: string) => { const reads = kinds[name]?.reads ?? []; return typeof reads === 'function' ? reads(m) : reads }
const readAll = (m: Machine, name: string) => Object.fromEntries(readsOf(m, name).map((path) => [path, m.files[path]?.text ?? '']))

/** What is wrong with a service's files, or nothing. */
export const wrongWith = (m: Machine, name: string) => {
  const kind = kinds[name], gone = readsOf(m, name).find((path) => !m.files[path])
  return gone ? `${gone}: No such file or directory` : kind?.wrong?.(readAll(m, name), m)
}

/** Starts a service with what its files say now. When they are wrong it stays down and says why. */
export function begin(m: Machine, name: string): boolean {
  const s = m.services[name], wrong = wrongWith(m, name)
  s.active = !wrong || !!kinds[name]?.starts
  if (wrong && s.active) m.journal.push(`${name}[2210]: ${wrong}`, `${name}[2210]: zone fernside.example/IN: not loaded due to errors.`)
  else if (wrong) { s.trouble = wrong; m.journal.push(`${name}[2210]: ${wrong}`, `systemd[1]: ${name}.service: Failed with result 'exit-code'.`); return false }
  delete s.trouble
  s.live = readAll(m, name)
  // OpenDKIM reads its key once, at the start.
  if (name === 'opendkim') { const key = settings(s.live[OPENDKIM]).keyfile; if (key) s.live[key] = m.files[key].text }
  m.journal.push(`systemd[1]: Started ${name}.service - ${s.about}.`)
  return true
}

/** After a reboot: what starts by itself runs with what the files say, and nothing else runs. */
export function reboot(m: Machine) {
  m.kernel.runs = m.kernel.next
  m.journal.push('-- Boot --')
  for (const [name, s] of Object.entries(m.services)) { if (s.enabled) begin(m, name); else s.active = false }
}

export type Listener = { service: string; port: number; on: string[] }
export const listeners = (m: Machine): Listener[] =>
  Object.entries(m.services).filter(([, s]: [string, Service]) => s.active).flatMap(([name, s]) => (kinds[name]?.listens?.(s.live) ?? []).map((l) => ({ service: name, ...l })))
/** The service that answers on a port, for somebody who comes in on the server's address, or on 127.0.0.1 from inside. */
export const answersOn = (m: Machine, port: number, inside = false) =>
  listeners(m).find((l) => l.port === port && l.on.some((a) => a === '0.0.0.0' || a === m.ip || (inside && a === '127.0.0.1')))?.service
