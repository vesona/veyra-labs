/** The commands of the simulated terminals that work on text alone: grep, sort, head and the rest. */
import type { Done } from './bash'

export const ok = (...out: string[]): Done => ({ out })
export const bad = (...out: string[]): Done => ({ out, failed: true })
export const lines = (text: string) => (text ? text.replace(/\n$/, '').split('\n') : [])

/** Splits options that take a value from what stands alone. */
export function read(words: string[], withValue: string[]) {
  const given: Record<string, string> = {}, loose: string[] = []
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    if (!w.startsWith('-') || w === '-') loose.push(w)
    else if (withValue.includes(w)) given[w] = words[++i] ?? ''
    else if (w.startsWith('--') || w.length === 2) given[w] = ''
    // -zv is -z and -v, and -w3 is -w 3.
    else if (withValue.includes(w.slice(0, 2))) given[w.slice(0, 2)] = w.slice(2)
    else for (const c of w.slice(1, -1)) given[`-${c}`] = ''
    if (!w.startsWith('--') && w.startsWith('-') && w.length > 2 && !withValue.includes(w.slice(0, 2))) { const last = `-${w.at(-1)}`; given[last] = withValue.includes(last) ? words[++i] ?? '' : '' }
  }
  return { given, loose }
}

/** The text commands for one kind of terminal. `open` gives a file's text, or says what is wrong with the path. */
export function textPrograms<J extends { words: string[]; input?: string }>(open: (j: J, path: string) => string | { wrong: string }): Record<string, (j: J) => Done> {
  /** The text a filter works on: its files, or what the pipe handed over. */
  function given(j: J, name: string, paths: string[]): { text: string } | { wrong: Done } {
    if (!paths.length) return { text: j.input ?? '' }
    const found = paths.map((p) => open(j, p)), at = found.findIndex((f) => typeof f !== 'string')
    return at < 0 ? { text: found.join('') } : { wrong: bad(`${name}: ${paths[at]}: ${(found[at] as { wrong: string }).wrong}`) }
  }
  const filter = (name: string, withValue: string[], loose: number, work: (all: string[], options: Record<string, string>, first: string[]) => string[] | Done) => (j: J): Done => {
    const { given: options, loose: rest } = read(j.words, withValue), found = given(j, name, rest.slice(loose))
    if ('wrong' in found) return found.wrong
    const out = work(lines(found.text), options, rest.slice(0, loose))
    return Array.isArray(out) ? { out } : out
  }

  return {
    echo: ({ words }) => { const flat = words[0] === '-e' || words[0] === '-n' ? words.slice(1) : words; return ok(...(words[0] === '-e' ? flat.join(' ').replaceAll('\\n', '\n') : flat.join(' ')).split('\n')) },
    printf: ({ words: [format = '', ...rest] }) => ok(...lines(format.replaceAll('\\n', '\n').replace(/%[sd]/g, () => rest.shift() ?? ''))),
    cat: filter('cat', [], 0, (all) => all),
    grep: (j) => {
      const { given: o, loose } = read(j.words, ['-e', '-A', '-B', '-C']), pattern = o['-e'] ?? loose.shift()
      if (pattern === undefined) return bad('Usage: grep [OPTION]... PATTERNS [FILE]...')
      const found = given(j, 'grep', loose)
      if ('wrong' in found) return found.wrong
      let rule: RegExp
      try { rule = new RegExp('-F' in o ? pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '-E' in o ? pattern : pattern.replace(/\\([|()+?{}])/g, '\0$1').replace(/(?<!\0)[|()+?{}]/g, '\\$&').replaceAll('\0', ''), '-i' in o ? 'i' : '') } catch { return bad('grep: Invalid regular expression') }
      const all = lines(found.text), after = Number(o['-A'] ?? o['-C'] ?? 0), before = Number(o['-B'] ?? o['-C'] ?? 0), hits = all.map((l) => rule.test(l) !== '-v' in o)
      const out = '-o' in o ? all.flatMap((l) => l.match(new RegExp(rule.source, `g${rule.flags}`)) ?? []) : all.map((l, i) => ('-n' in o ? `${i + 1}${hits[i] ? ':' : '-'}${l}` : l)).filter((_, i) => hits.some((hit, n) => hit && i >= n - before && i <= n + after))
      return { out: '-q' in o ? [] : '-c' in o ? [String(hits.filter(Boolean).length)] : out, failed: !hits.some(Boolean) }
    },
    head: filter('head', ['-n'], 0, (all, o) => all.slice(0, Number(o['-n'] ?? 10))),
    tail: filter('tail', ['-n'], 0, (all, o) => { const n = o['-n'] ?? '10'; return n.startsWith('+') ? all.slice(Number(n) - 1) : all.slice(-Number(n)) }),
    sort: filter('sort', ['-k', '-t'], 0, (all, o) => {
      // -k2 sorts by the text from the second field on.
      const from = Number.parseInt(o['-k'] ?? '1', 10) - 1, key = (l: string) => (from > 0 ? l.trim().split(o['-t'] || /\s+/).slice(from).join(' ') : l)
      const sorted = [...all].sort((a, b) => ('-n' in o ? (Number.parseFloat(key(a)) || 0) - (Number.parseFloat(key(b)) || 0) : key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0))
      const once = '-u' in o ? [...new Set(sorted)] : sorted
      return '-r' in o ? once.reverse() : once
    }),
    uniq: filter('uniq', [], 0, (all, o) => {
      const runs: { line: string; count: number }[] = []
      for (const line of all) { const last = runs.at(-1); if (last?.line === line) last.count++; else runs.push({ line, count: 1 }) }
      return runs.map((r) => ('-c' in o ? `${String(r.count).padStart(7)} ${r.line}` : r.line))
    }),
    // awk is a language of its own. Printing fields is what it is used for most, so that is what works here.
    awk: filter('awk', ['-F'], 1, (all, o, [program = '']) => {
      const found = /^\s*(?:\/(.*)\/)?\s*\{\s*print\s*([^}]*?)\s*\}\s*$/.exec(program), parts = found?.[2].split(/\s*,\s*/) ?? []
      if (!found || parts.some((p) => !/^(\$\d+|\$NF|"[^"]*"|)$/.test(p))) return bad("awk here only prints fields, such as awk '{print $1, $7}' or awk '/text/ {print $1}'.")
      const rule = new RegExp(found[1] ?? '')
      return all.filter((l) => rule.test(l)).map((l) => {
        const fields = o['-F'] ? l.split(o['-F']) : l.trim().split(/\s+/)
        return parts.map((p) => (p === '' || p === '$0' ? l : p === '$NF' ? fields.at(-1) : p.startsWith('$') ? fields[Number(p.slice(1)) - 1] ?? '' : p.slice(1, -1))).join(' ')
      })
    }),
    wc: (j) => { const { given: o, loose } = read(j.words, []), found = given(j, 'wc', loose); if ('wrong' in found) return found.wrong; const counts = { '-l': found.text.split('\n').length - 1, '-w': found.text.split(/\s+/).filter(Boolean).length, '-c': found.text.length }, asked = (Object.keys(counts) as (keyof typeof counts)[]).filter((k) => !Object.keys(o).length || k in o); return ok([...asked.map((k) => String(counts[k])), ...loose].join(' ')) },
    cut: filter('cut', ['-d', '-f'], 0, (all, o) => all.map((l) => { const parts = l.split(o['-d'] || '\t'), wanted = (o['-f'] ?? '1').split(',').map(Number); return wanted.map((n) => parts[n - 1]).filter((p) => p !== undefined).join(o['-d'] || '\t') })),
    less: filter('less', [], 0, (all) => all),
    set: () => ok(), true: () => ok(), false: () => bad(), sleep: () => ok(),
  }
}
