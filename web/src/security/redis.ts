/** Redis as the practice servers run it: who it answers, with which password, and redis-cli to ask it. */
import { bad, lines, ok, read } from '../terminal/text'
import { settings, writeFile, type Machine } from './machine'
import { addressOf, type Program, type Work } from './work'
import { connect, serverAt, type World } from './world'

export const CONF = '/etc/redis/redis.conf'

/** What Redis says to somebody who comes in from an address with this password. */
export type Answer = 'ok' | 'no-password' | 'wrong-password' | 'protected' | 'refused' | 'late'
export function redisAnswers(w: World, m: Machine, from: string, password?: string): Answer {
  const way = connect(w, from, m, Number(settings(m.services['redis-server']?.live[CONF]).port ?? 6379))
  if (typeof way !== 'object') return way
  if (way.service !== 'redis-server') return 'refused'
  const live = settings(m.services['redis-server'].live[CONF]), inside = from === m.ip || from === '127.0.0.1'
  // Protected mode: without a password, only programs on the server itself are answered.
  if (!live.requirepass && live['protected-mode'] !== 'no' && !(inside && from === '127.0.0.1')) return 'protected'
  if (!live.requirepass) return password ? 'wrong-password' : 'ok'
  return password === live.requirepass ? 'ok' : password ? 'wrong-password' : 'no-password'
}

const DENIED = '(error) DENIED Redis is running in protected mode because protected mode is enabled and no password is set for the default user. In this mode connections are only accepted from the loopback interface.'
function cli(w: Work): ReturnType<Program['run']> {
  const { given, loose: [what = 'ping', ...rest] } = read(w.words, ['-h', '-p', '-a', '-n', '--pass']), name = given['-h'] ?? '127.0.0.1', local = ['127.0.0.1', 'localhost'].includes(name)
  const m = local ? w.m : serverAt(w.session.world, name), port = given['-p'] ?? '6379'
  if (!m) return bad(`Could not connect to Redis at ${name}:${port}: Name or service not known`)
  const password = given['-a'] ?? given['--pass'], warned = password ? ['Warning: Using a password with \'-a\' or \'-u\' option on the command line interface may not be safe.'] : []
  const answer = redisAnswers(w.session.world, m, local ? '127.0.0.1' : addressOf(w.m), password)
  if (answer === 'late' || answer === 'refused') return bad(`Could not connect to Redis at ${name}:${port}: Connection ${answer === 'late' ? 'timed out' : 'refused'}`)
  if (answer === 'protected') return bad(DENIED)
  if (answer === 'wrong-password') return bad(...warned, 'AUTH failed: WRONGPASS invalid username-password pair or user is disabled.')
  if (answer === 'no-password') return bad('(error) NOAUTH Authentication required.')
  const s = m.services['redis-server'], live = settings(s.live[CONF]), asked = what.toLowerCase()
  if (asked === 'ping') return ok(...warned, 'PONG')
  if (asked === 'dbsize') return ok(...warned, '(integer) 3')
  if (asked === 'keys') return ok(...warned, '1) "basket:71204"', '2) "basket:71219"', '3) "session:9f3c"')
  if (asked === 'info') return ok(...warned, '# Server', 'redis_version:7.0.15', `tcp_port:${live.port ?? 6379}`)
  if (asked === 'config') {
    const [verb = '', key = '', value] = rest, k = key.toLowerCase()
    if (verb.toLowerCase() === 'get') return ok(...warned, ...(k in live ? [`1) "${k}"`, `2) "${live[k]}"`] : k === 'requirepass' ? ['1) "requirepass"', '2) ""'] : ['(empty array)']))
    // It counts at once, and is gone after a restart unless CONFIG REWRITE puts it in the file.
    if (verb.toLowerCase() === 'set' && value !== undefined) { s.live[CONF] = [...lines(s.live[CONF]).filter((l) => !l.trim().toLowerCase().startsWith(`${k} `)), ...(value ? [`${k} ${value}`] : [])].join('\n'); return ok(...warned, 'OK') }
    if (verb.toLowerCase() === 'rewrite') { writeFile(m, CONF, `${s.live[CONF]}\n`, true); return ok(...warned, 'OK') }
  }
  return bad(`redis-cli here answers ping, info, dbsize, keys, config get, config set and config rewrite.`)
}
export const redisPrograms: Record<string, Program> = { 'redis-cli': { run: cli } }
