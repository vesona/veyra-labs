/** How the AWS command line prints an answer: as JSON, as plain text for scripts, or as a table. It follows the real tool's own rules. */
type Value = string | number | boolean | null | undefined | Value[] | { [key: string]: Value }
type Dict = { [key: string]: Value }

const isDict = (v: Value): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v)
const scalar = (v: Value) => typeof v !== 'object' || v === null
const said = (v: Value) => (v === null || v === undefined ? 'None' : v === true ? 'True' : v === false ? 'False' : String(v))

export const json = (value: unknown) => JSON.stringify(value ?? null, null, 4).split('\n')

/** One line for each thing, its values apart by tabs and in the order of their names. */
export function text(value: unknown): string[] {
  const out: string[] = []
  const dict = (item: Dict, name?: string, keys?: string[]) => {
    const own = Object.keys(item).sort(), flat = keys ?? own.filter((k) => scalar(item[k]))
    const cells = flat.map((k) => (k in item ? said(item[k]) : ''))
    if (cells.length) out.push([...(name ? [name.toUpperCase()] : []), ...cells].join('\t'))
    for (const k of own.filter((x) => !flat.includes(x))) write(item[k], k)
  }
  const write = (item: Value, name?: string, keys?: string[]) => {
    if (isDict(item)) dict(item, name, keys)
    else if (Array.isArray(item)) {
      if (item.some(isDict)) {
        const shared = [...new Set(item.filter(isDict).flatMap((x) => Object.keys(x).filter((k) => scalar(x[k]))))].sort()
        for (const x of item) write(x, name, shared)
      } else {
        const flat = item.filter(scalar)
        if (flat.length) { if (name) out.push(...flat.map((x) => `${name.toUpperCase()}\t${said(x)}`)); else out.push(flat.map(said).join('\t')) }
        for (const x of item.filter((y) => !scalar(y))) write(x, name)
      }
    } else out.push(said(item))
  }
  write(value as Value)
  return out
}

type Part = { title: string; indent: number; headers: string[]; rows: string[][] }
const WIDE = 100
/** Rounds a half to the even number, as the real tool's Python does. */
const even = (n: number) => (n % 1 === 0.5 ? 2 * Math.round(n / 2) : Math.round(n))

/** Titles in the middle, one ruled part for each list. A part too wide for the window is turned on its side. */
export function table(name: string, value: unknown): string[] {
  let parts: Part[] = []
  const start = (title: string, indent: number) => { parts.push({ title, indent, headers: [], rows: [] }) }
  const add = (row: Value[]) => { parts.at(-1)!.rows.push(row.map(said)) }
  const split = (item: Dict) => { const keys = Object.keys(item).sort(); return [keys.filter((k) => scalar(item[k])), keys.filter((k) => !scalar(item[k]))] }
  const build = (title: string | undefined, item: Value, indent: number) => {
    if (!item || (Array.isArray(item) && !item.length) || (isDict(item) && !Object.keys(item).length)) return
    if (title !== undefined) start(title, indent)
    if (Array.isArray(item)) {
      if (isDict(item[0])) {
        const all = item.filter(isDict), flat = [...new Set(all.flatMap((x) => split(x)[0]))].sort(), more = [...new Set(all.flatMap((x) => split(x)[1]))].sort()
        parts.at(-1)!.headers = flat
        all.forEach((x, i) => {
          if (i && more.length) { start(title ?? '', indent); parts.at(-1)!.headers = flat }
          add(flat.map((k) => (k in x ? x[k] : '')))
          for (const k of more) if (k in x) build(k, x[k], indent + 1)
        })
      } else for (const x of item) { if (scalar(x)) add([x]); else if (Array.isArray(x) && x.every(scalar)) add(x); else build(undefined, x, 0) }
    } else if (isDict(item)) {
      const [flat, more] = split(item)
      if (flat.length === 1) add([flat[0], item[flat[0]]])
      else if (flat.length) { parts.at(-1)!.headers = flat; add(flat.map((k) => item[k])) }
      for (const k of more) build(k, item[k], indent + 1)
    }
    // A single value has no table: the real tool prints the title alone.
  }
  build(name, value as Value, 0)
  if (!parts.length) return []
  const columns = (p: Part) => (p.headers.length ? p.headers : p.rows[0] ?? []).map((h, i) => Math.max(p.headers.length ? h.length : 0, ...p.rows.map((r) => (r[i] ?? '').length)))
  const width = () => Math.max(...parts.map((p) => Math.max(p.title.length + 2, columns(p).reduce((sum, w) => sum + w + 4, 0) + 2) + p.indent * 2))
  if (width() > WIDE) parts = parts.map((p) => (p.rows.length === 1 && p.headers.length ? { ...p, headers: [], rows: p.headers.map((h, i) => [h, p.rows[0][i]]) } : p))
  const wide = width(), out = ['-'.repeat(wide)]
  for (const p of parts) {
    const room = wide - p.indent * 2, edge = '|'.repeat(p.indent), line = (s: string) => out.push(edge + s + edge)
    const middle = (s: string, length: number, left: string) => {
      const start = left + ' '.repeat(Math.max(0, Math.floor(length / 2) - Math.floor(s.length / 2) - 1)) + s
      return `${start.padEnd(length - 1)}|`
    }
    if (p.title) { line(middle(p.title, room, '|')); if (!p.headers.length && !p.rows.length) line(`+${'-'.repeat(room - 2)}+`) }
    const need = columns(p).map((w) => w + 4), scale = room / need.reduce((a, b) => a + b, 0), widths = need.map((w) => even(w * scale))
    for (let off = widths.reduce((a, b) => a + b, 0) - room; off !== 0 && widths.length;) for (const i of off > 0 ? widths.keys() : [...widths.keys()].reverse()) { if (!off) break; widths[i] -= Math.sign(off); off -= Math.sign(off) }
    const rule = widths.map((w, i) => (i ? '-'.repeat(w - 1) : `+${'-'.repeat(w - 2)}`) + '+').join('')
    if (p.headers.length) { line(rule); line(p.headers.map((h, i) => middle(h, widths[i], i ? '' : '|')).join('')) }
    if (p.rows.length) {
      line(rule)
      for (const r of p.rows) line(r.map((c, i) => { const left = i ? '' : '|', body = `${left}  ${c}`; return `${body}${' '.repeat(Math.max(0, widths[i] - body.length - 1))}|` }).join(''))
      line(rule)
    }
  }
  return out
}
