/** The commands around DNS and DKIM: dig, BIND's tools and OpenDKIM's. Output as dig 9.18 and OpenDKIM 2.11 print it. */
import { bad, ok, read } from '../terminal/text'
import type { Done } from '../terminal/bash'
import { readFile, settings, writeFile, type Machine } from './machine'
import { answers, dkim, type Mail } from './mail'
import { privateKey, publicKey, publicOf } from './senders'
import { OPENDKIM, ZONE, wrongWith } from './services'
import type { Program, Work } from './work'
import { DOMAIN, readZone, type Rec } from './zone'

const types = ['A', 'AAAA', 'MX', 'NS', 'TXT', 'CNAME', 'SOA', 'PTR', 'CAA', 'ANY']
const shown = (r: Rec) => (r.type === 'TXT' ? r.data.map((d) => `"${d.replace(/["\\]/g, '\\$&')}"`).join(' ') : ['CNAME', 'NS', 'PTR', 'MX'].includes(r.type) ? `${r.data[0]}.` : r.data[0])

/** Asks the world's DNS, or with @mx1 the company's own name server, which knows a change first. */
function dig(w: Work): Done {
  const { mail, machines } = w.session.world, words = [...w.words]
  if (!mail) return bad(';; connection timed out; no servers could be reached')
  let name = '', type = 'A', at = ''
  const flags: string[] = []
  while (words.length) {
    const word = words.shift()!
    if (word.startsWith('@')) at = word.slice(1).replace(/\.$/, '')
    else if (word.startsWith('+')) flags.push(word)
    else if (word === '-x') { name = `${(words.shift() ?? '').split('.').reverse().join('.')}.in-addr.arpa`; type = 'PTR' } else if (word === '-t') type = (words.shift() ?? 'A').toUpperCase()
    else if (types.includes(word.toUpperCase())) type = word.toUpperCase()
    else if (word.toUpperCase() !== 'IN' && !word.startsWith('-')) name = word
  }
  if (!name) return bad('Name what to look up, such as dig fernside.example TXT.')
  const mx1 = machines.mx1, primary = ['mx1', 'mx1.fernside.example', 'ns1.fernside.example', mx1.ip].includes(at) || (at && w.m === mx1 && ['localhost', '127.0.0.1'].includes(at)), named = mx1.services.named
  if (primary && !named.active) return bad(`;; communications error to ${mx1.ip}#53: connection refused`, ';; no servers could be reached')
  if (at && !primary && !['ns2.dnshost.example', '192.0.2.53', '1.1.1.1', '8.8.8.8', '9.9.9.9'].includes(at)) return bad(`dig: couldn't get address for '${at}': not found`)
  const seen: Mail = primary ? { ...mail, outside: named.live[ZONE] ?? '' } : mail
  // Its own name server speaks for its own zone only, and leaves the rest of a CNAME to the asker.
  const own = (n: string) => n === DOMAIN || n.endsWith(`.${DOMAIN}`), clean = name.toLowerCase().replace(/\.$/, '')
  if (primary && !own(clean)) return flags.includes('+short') ? ok() : ok(';; ->>HEADER<<- opcode: QUERY, status: REFUSED, id: 41022', ';; WARNING: recursion requested but not available')
  if (primary && 'wrong' in readZone(seen.outside)) return flags.includes('+short') ? ok() : ok(';; ->>HEADER<<- opcode: QUERY, status: SERVFAIL, id: 41022')
  const found = answers(seen, clean, type).filter((r) => !primary || own(r.name)), rows = found.map((r) => `${`${r.name}.`.padEnd(23)} 3600    IN      ${r.type.padEnd(7)} ${shown(r)}`)
  if (flags.includes('+short')) return ok(...found.map(shown))
  if (flags.includes('+noall')) return ok(...rows)
  const known = found.length || answers(seen, clean, 'ANY').length
  return ok(`;; ->>HEADER<<- opcode: QUERY, status: ${known ? 'NOERROR' : 'NXDOMAIN'}, id: 41022`, `;; flags: qr ${primary ? 'aa ' : ''}rd${primary ? '' : ' ra'}; QUERY: 1, ANSWER: ${found.length}`, '', ';; QUESTION SECTION:', `;${clean}.${' '.repeat(Math.max(1, 22 - clean.length))} IN      ${type}`, '', ...(rows.length ? [';; ANSWER SECTION:', ...rows, ''] : []), `;; SERVER: ${primary ? `${mx1.ip}#53(${at})` : at ? `${at}#53(${at})` : '203.0.113.33#53(203.0.113.33)'}`)
}

function checkZone(w: Work): Done {
  const [name, path] = w.words.filter((x) => !x.startsWith('-'))
  if (!name || !path) return bad('usage: named-checkzone zonename filename')
  const text = readFile(w.m, w.path(path), w.root)
  if (typeof text !== 'string') return bad(`zone ${name}/IN: loading from master file ${path} failed: ${text.wrong === 'No such file or directory' ? 'file not found' : 'permission denied'}`, `zone ${name}/IN: not loaded due to errors.`)
  if (name.replace(/\.$/, '') !== DOMAIN) return bad(`zone ${name}/IN: has no NS records`, `zone ${name}/IN: not loaded due to errors.`)
  const zone = readZone(text)
  return 'wrong' in zone
    ? /^(NS|has) /.test(zone.wrong) ? bad(`zone ${DOMAIN}/IN: ${zone.wrong}`, `zone ${DOMAIN}/IN: not loaded due to errors.`) : bad(...(zone.line ? [zone.line] : []), `zone ${DOMAIN}/IN: loading from master file ${path} failed: ${zone.wrong}`, `zone ${DOMAIN}/IN: not loaded due to errors.`)
    : ok(`zone ${DOMAIN}/IN: loaded serial ${zone.serial}`, 'OK')
}

function rndc(w: Work): Done {
  if (!w.root) return bad("rndc: neither /etc/bind/rndc.conf nor /etc/bind/rndc.key was found", 'Put sudo in front of it.')
  const [what, zone] = w.words, named = w.m.services.named
  if (!['reload', 'status'].includes(what)) return bad('rndc reload loads the zone again. The rest is not simulated here.')
  if (!named.active) return bad('rndc: connect failed: 127.0.0.1#953: connection refused')
  if (what === 'status') return ok('version: BIND 9.18.39-0ubuntu0.24.04.2-Ubuntu', 'server is up and running')
  if (zone && zone.replace(/\.$/, '') !== DOMAIN) return bad(`rndc: 'reload' failed: not found`, `no matching zone '${zone}' in any view`)
  loadZone(w.m)
  return ok(zone ? 'zone reload queued' : 'server reload successful')
}
/** Loads the zone, or keeps the old one when the file is wrong. The journal says which. */
export function loadZone(m: Machine) {
  const wrong = wrongWith(m, 'named'), named = m.services.named
  if (wrong) { m.journal.push(`named[2210]: ${wrong}`, `named[2210]: zone ${DOMAIN}/IN: not loaded due to errors.`); return }
  const had = readZone(named.live[ZONE] ?? ''), text = m.files[ZONE].text, now = readZone(text)
  if ('wrong' in now) return
  if (!('wrong' in had) && text !== named.live[ZONE] && now.serial <= had.serial) m.journal.push(`named[2210]: zone ${DOMAIN}/IN: zone serial (${now.serial}) unchanged. zone may fail to transfer to secondaries.`)
  named.live[ZONE] = text
  m.journal.push(`named[2210]: zone ${DOMAIN}/IN: loaded serial ${now.serial}`)
}

function genkey(w: Work): Done {
  const { given } = read(w.words, ['-b', '-d', '-s', '-D', '-h', '-n']), bits = Number(given['-b'] ?? 2048), selector = given['-s'] ?? 'default', domain = given['-d'] ?? 'example.com', to = given['-D'] ? `${given['-D'].replace(/\/$/, '')}/` : ''
  if (!Number.isInteger(bits) || bits < 512) return bad('opendkim-genkey: invalid key size')
  const key = publicKey(bits), split = `"v=DKIM1; h=sha256; k=rsa; "\n\t  ${(`p=${key}`.match(/.{1,250}/g) ?? []).map((part) => `"${part}"`).join('\n\t  ')}`
  for (const [name, text] of [[`${selector}.private`, privateKey(key)], [`${selector}.txt`, `${selector}._domainkey\tIN\tTXT\t( ${split} )  ; ----- DKIM key ${selector} for ${domain}\n`]]) {
    const path = w.path(`${to}${name}`), wrong = writeFile(w.m, path, text, w.root)
    if (wrong) return bad(`opendkim-genkey: ${to}${name}: ${wrong}`)
    w.m.files[path].mode = '600'
  }
  return ok()
}

function testkey(w: Work): Done {
  const { given } = read(w.words, ['-d', '-k', '-s', '-x']), s = settings(w.m.files[OPENDKIM]?.text), domain = given['-d'] ?? s.domain, selector = given['-s'] ?? s.selector, path = given['-k'] ?? s.keyfile
  if (!domain || !selector) return bad('opendkim-testkey: usage: opendkim-testkey -d domain -s selector -k keyfile -vvv')
  const record = answers(w.session.world.mail!, `${selector}._domainkey.${domain}`, 'TXT').filter((r) => r.type === 'TXT')
  if (!record.length) return bad(`opendkim-testkey: '${selector}._domainkey.${domain}' record not found`)
  if (path) {
    const text = readFile(w.m, w.path(path), w.root)
    if (typeof text !== 'string') return bad(`opendkim-testkey: ${path}: open(): ${text.wrong}`)
    if (!dkim(w.session.world.mail!, { domain, selector, key: publicOf(text) })) return bad('opendkim-testkey: keys do not match')
  }
  return ok(...(w.words.some((x) => /^-v+$/.test(x)) ? ['opendkim-testkey: key not secure', 'opendkim-testkey: key OK'] : []))
}

const has = (service: string) => (m: Machine) => !!m.services[service]
export const dnsPrograms: Record<string, Program> = {
  dig: { run: dig }, host: { run: (w) => dig({ ...w, words: [...w.words, '+noall', '+answer'] }) },
  'named-checkzone': { run: checkZone, only: has('named') }, rndc: { run: rndc, only: has('named') },
}
export const dkimPrograms: Record<string, Program> = { 'opendkim-genkey': { run: genkey, only: has('opendkim') }, 'opendkim-testkey': { run: testkey, only: has('opendkim') } }
