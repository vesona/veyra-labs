/**
 * Reads an nginx site and says what it does with a request: which location takes it, and whether that lets it through.
 * It knows server, location, allow, deny, return and proxy_pass. Anything else is taken as it is, or refused by name.
 */
export type Directive = { name: string; words: string[]; inside?: Directive[] }

const known = ['server', 'location', 'listen', 'server_name', 'allow', 'deny', 'return', 'proxy_pass', 'proxy_set_header', 'proxy_http_version', 'root', 'index', 'access_log', 'error_log',
  'ssl_certificate', 'ssl_certificate_key', 'client_max_body_size', 'satisfy', 'default_type', 'server_tokens', 'add_header']
const takesBlock = ['server', 'location']

export function readNginx(text: string): Directive[] {
  const words = text.replace(/(^|\s)#.*$/gm, '$1').match(/"[^"]*"|'[^']*'|[{};]|[^\s{};]+/g) ?? []
  let at = 0
  const block = (top: boolean): Directive[] => {
    const all: Directive[] = []
    let now: string[] = []
    for (; at < words.length; at++) {
      const word = words[at]
      if (word === ';' || word === '{') {
        const [name, ...rest] = now
        if (name === undefined) throw new Error(`unexpected "${word}"`)
        if (!known.includes(name)) throw new Error(`unknown directive "${name}"`)
        if (takesBlock.includes(name) !== (word === '{')) throw new Error(word === '{' ? `directive "${name}" is not terminated by ";"` : `directive "${name}" has no opening "{"`)
        const found: Directive = { name, words: rest.map((w) => w.replace(/^(["'])(.*)\1$/, '$2')) }
        if (word === '{') { at++; found.inside = block(false) }
        all.push(found)
        now = []
      } else if (word === '}') {
        if (now.length) throw new Error(`directive "${now[0]}" is not terminated by ";"`)
        if (top) throw new Error('unexpected "}"')
        return all
      } else now.push(word)
    }
    if (now.length || !top) throw new Error('unexpected end of file, expecting ";" or "}"')
    return all
  }
  return block(true)
}

/** What `nginx -t` would complain about. */
export function nginxWrong(text: string): string | undefined {
  try {
    const all = readNginx(text), site = all.find((d) => d.name === 'server')
    if (!site) return 'nginx: [emerg] this site has no server block'
    const check = (inside: Directive[]) => { for (const d of inside) {
      if ((d.name === 'allow' || d.name === 'deny') && !/^(all|\d+(\.\d+){3}(\/\d+)?|[\da-f:]+(\/\d+)?)$/i.test(d.words[0] ?? '')) throw new Error(`invalid parameter "${d.words[0] ?? ''}"`)
      if (d.inside) check(d.inside)
    } }
    check(site.inside!)
    const places = site.inside!.filter((d) => d.name === 'location').map((d) => d.words.join(' ')), twice = places.find((p, i) => places.indexOf(p) !== i)
    if (twice) return `nginx: [emerg] duplicate location "${twice}" in /etc/nginx/sites-enabled/track`
    return undefined
  } catch (error) { return `nginx: [emerg] ${(error as Error).message} in /etc/nginx/sites-enabled/track` }
}

/** The location that takes a path: an exact one, else the longest beginning, unless an expression fits and is allowed to win. */
function locationFor(inside: Directive[], path: string) {
  const all = inside.filter((d) => d.name === 'location').map((d) => ({ d, sign: d.words.length > 1 ? d.words[0] : '', what: d.words.at(-1)! }))
  const exact = all.find((l) => l.sign === '=' && l.what === path)
  if (exact) return exact.d
  // /admin is sent on to /admin/ when only that one is there and passes its requests to a program.
  if (!all.some((l) => l.sign[0] !== '~' && l.what === path) && all.some((l) => l.sign[0] !== '~' && l.what === `${path}/` && l.d.inside!.some((d) => d.name === 'proxy_pass'))) return 'slash'
  const start = all.filter((l) => (l.sign === '' || l.sign === '^~') && path.startsWith(l.what)).sort((a, b) => b.what.length - a.what.length)[0]
  if (start?.sign === '^~') return start.d
  const fits = all.find((l) => (l.sign === '~' && new RegExp(l.what).test(path)) || (l.sign === '~*' && new RegExp(l.what, 'i').test(path)))
  return (fits ?? start)?.d
}

/** A status nginx answers with itself, or the port of the program that the request goes on to. */
export function nginxSays(text: string, from: string, path: string, fits: (ip: string, range: string) => boolean): number | { port: number } {
  const site = readNginx(text).find((d) => d.name === 'server')!.inside!
  // nginx makes one slash of several, and works out . and .. before it looks for a location.
  const steps: string[] = []
  let plain = path.replace(/\?.*$/, '')
  try { plain = decodeURIComponent(plain) } catch { return 400 }
  for (const part of plain.split('/')) if (part === '..') steps.pop(); else if (part && part !== '.') steps.push(part)
  const tidy = `/${steps.join('/')}${plain.endsWith('/') && steps.length ? '/' : ''}`
  const found = locationFor(site, tidy), here = typeof found === 'object' ? found.inside : undefined, stop = [site, here ?? []].flatMap((level) => level.filter((d) => d.name === 'return'))[0]
  if (stop) return Number(stop.words[0]) || 302
  if (found === 'slash') return 301
  // Allow and deny lines are taken from around the location only when it has none of its own. The first that fits decides.
  const rules = [here ?? [], site].map((level) => level.filter((d) => d.name === 'allow' || d.name === 'deny')).find((r) => r.length) ?? []
  if (rules.find((r) => fits(from, r.words[0]))?.name === 'deny') return 403
  const behind = here?.find((d) => d.name === 'proxy_pass')
  return behind ? { port: Number(/:(\d+)/.exec(behind.words[0]?.replace(/^\w+:/, '') ?? '')?.[1] ?? 80) } : tidy === '/' ? 403 : 404
}
