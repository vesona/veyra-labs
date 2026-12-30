/** Reads a zone file as BIND does, and says what BIND says when it cannot. */
export const DOMAIN = 'fernside.example'
/** `data` holds a TXT record's strings, or the one value of any other record. */
export type Rec = { name: string; type: string; data: string[] }
export type Zone = { serial: number; records: Rec[] } | { wrong: string; line?: string }

const types = ['A', 'AAAA', 'MX', 'NS', 'TXT', 'CNAME', 'SOA', 'CAA', 'SRV', 'PTR']

export function readZone(text: string): Zone {
  // Words, quoted strings, brackets and line ends. A semicolon outside quotes begins a comment.
  const parts: { word: string; quoted?: boolean; line: number; first?: boolean }[] = []
  let depth = 0, line = 1, fresh = true
  for (let at = 0; at < text.length;) {
    const c = text[at]
    if (c === '\n') { if (!depth) { parts.push({ word: '\n', line }); fresh = true } line++; at++ } else if (c === ';') while (at < text.length && text[at] !== '\n') at++
    else if (c === '(') { depth++; at++ } else if (c === ')') { if (!depth) return { wrong: 'unbalanced parentheses' }; depth--; at++ } else if (/\s/.test(c)) { if (fresh && !depth) { parts.push({ word: '', line, first: true }); fresh = false } at++ } else if (c === '"') {
      const found = /^"((?:\\.|[^"\\\n])*)"/.exec(text.slice(at))
      if (!found) return { wrong: 'unbalanced quotes', line: `dns_rdata_fromtext: db.${DOMAIN}:${line}: unbalanced quotes` }
      parts.push({ word: found[1].replace(/\\(.)/g, '$1'), quoted: true, line })
      fresh = false
      at += found[0].length
    } else { const word = /^[^\s;()"]+/.exec(text.slice(at))![0]; parts.push({ word, line, first: fresh && !depth }); fresh = false; at += word.length }
  }
  if (depth) return { wrong: 'unbalanced parentheses', line: `dns_rdata_fromtext: db.${DOMAIN}:${line}: near eof: unbalanced parentheses` }
  parts.push({ word: '\n', line })

  const records: Rec[] = []
  let row: typeof parts = [], origin = `${DOMAIN}.`, last = '@'
  const full = (name: string) => (name === '@' ? origin : name.endsWith('.') ? name : `${name}.${origin}`).slice(0, -1).toLowerCase()
  for (const part of parts) {
    if (part.word !== '\n' || part.quoted) { row.push(part); continue }
    const now = row
    row = []
    if (now.every((p) => p.word === '' && !p.quoted)) continue
    const [head, ...rest] = now, at = head.line
    if (head.word === '$ORIGIN') { origin = `${full(rest[0]?.word ?? '@')}.`; continue }
    if (head.word === '$TTL') continue
    if (head.word) last = head.word
    else if (!records.length) return { wrong: 'no owner', line: `db.${DOMAIN}:${at}: no current owner name` }
    // A lifetime and the class IN may stand in front of the type, each once and in either order.
    for (const form of [/^\d+[smhdw]?$/i, /^IN$/i, /^\d+[smhdw]?$/i]) if (rest[0] && !rest[0].quoted && form.test(rest[0].word)) rest.shift()
    const type = rest.shift()?.word.toUpperCase() ?? ''
    if (!types.includes(type)) return { wrong: 'unknown class/type', line: `db.${DOMAIN}:${at}: unknown RR type '${rest.length || type ? type.toLowerCase() : ''}'` }
    const bad = (wrong: string, near = '') => ({ wrong, line: `dns_rdata_fromtext: db.${DOMAIN}:${at}: ${near}${wrong}` })
    if (!rest.length) return bad('unexpected end of input', 'near eol: ')
    if (type === 'TXT' && rest.some((p) => p.word.length > 255)) return bad('syntax error')
    if (type === 'A' && !(/^\d+(\.\d+){3}$/.test(rest[0].word) && rest[0].word.split('.').every((n) => Number(n) < 256))) return bad('bad dotted quad', `near '${rest[0].word}': `)
    const most = { MX: 2, SOA: 7, CNAME: 1, NS: 1, PTR: 1, A: 1, AAAA: 1 }[type] ?? 99, numbers = type === 'MX' ? rest.slice(0, 1) : type === 'SOA' ? rest.slice(2, 7) : [], odd = numbers.find((p) => !/^\d+[smhdw]?$/i.test(p.word))
    if (odd) return bad(type === 'MX' ? 'not a valid number' : 'syntax error', `near '${odd.word}': `)
    if (type in { MX: 1, SOA: 1 } && rest.length < most) return bad('unexpected end of input', 'near eol: ')
    if (rest.length > most) return bad('extra input text', `near '${rest[most].word}': `)
    const data = type === 'TXT' ? rest.map((p) => p.word) : [rest.map((p) => p.word).map((w, i) => (['CNAME', 'NS', 'PTR'].includes(type) || (type === 'MX' && i === 1) ? full(w) : w)).join(' ')]
    records.push({ name: full(last), type, data })
  }
  const soa = records.find((r) => r.type === 'SOA' && r.name === DOMAIN)
  if (!soa) return { wrong: 'has no SOA record' }
  if (!records.some((r) => r.type === 'NS' && r.name === DOMAIN)) return { wrong: 'has no NS records' }
  const lost = records.find((r) => r.type === 'NS' && r.data[0].endsWith(`.${DOMAIN}`) && !records.some((a) => a.name === r.data[0] && (a.type === 'A' || a.type === 'AAAA')))
  if (lost) return { wrong: `NS '${lost.data[0]}' has no address records (A or AAAA)` }
  if (records.some((r) => r.type === 'CNAME' && records.some((o) => o !== r && o.name === r.name && (o.type !== 'CNAME' || o.data[0] !== r.data[0])))) return { wrong: 'CNAME and other data' }
  return { serial: Number(soa.data[0].split(' ')[2]), records }
}
