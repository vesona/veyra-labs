/** What the router's and the switch's command lines share: filters after `|`, and what is said about a line that cannot be read. */
import type { Reading } from './grammar'

/** An interface can be written with a space before its number. */
export const joinNumber = (line: string) => line.replace(/^((?!\s*desc).*\b(?:int\w*(?:\s+range)?|source|passive-interface|update-source)\s+(?:gi?|gig[a-z]*|tu?|tun[a-z]*|lo|loop[a-z]*))\s+(\d)/i, '$1$2')

export function split(line: string) {
  const [typed, ...pipes] = line.split('|'), words = typed.trim().split(/\s+/).filter(Boolean), first = words[0]?.toLowerCase()
  // "a|b" in a path pattern is not a filter, and only show commands have those.
  const filterable = !!first && (first.startsWith('sh') || first.startsWith('do'))
  return { first, said: filterable || !pipes.length ? words : line.trim().split(/\s+/), pipes: filterable ? pipes : [] }
}

/** The mark under the word that is wrong. */
export function caret(line: string, said: string[], prompt: string, at: number) {
  let from = 0
  const text = line.trimStart()
  for (let i = 0; i < at; i++) from = text.indexOf(said[i], from) + said[i].length
  return [`${' '.repeat(prompt.length + 1 + Math.max(from, text.indexOf(said[at] ?? '', from)))}^`, "% Invalid input detected at '^' marker."]
}

export const unread = (found: Extract<Reading<never>, { ok: false }>, line: string, said: string[], prompt: string) =>
  found.wrong === 'invalid' ? caret(line, said, prompt, found.at) : [found.wrong === 'incomplete' ? '% Incomplete command.' : `% Ambiguous command:  "${line.trim()}"`]

/** What is left of the output after each filter, or a complaint about a filter. */
export function piped(out: string[], pipes: string[]): { out: string[] } | { wrong: string } {
  for (const pipe of pipes) {
    const [how = '', ...rest] = pipe.trim().split(/\s+/), text = rest.join(' ')
    let want: RegExp
    try { want = new RegExp(text) } catch { return { wrong: '% Malformed regular expression' } }
    if ('include'.startsWith(how)) out = out.filter((l) => want.test(l))
    else if ('exclude'.startsWith(how) && how.length > 1) out = out.filter((l) => !want.test(l))
    else if ('begin'.startsWith(how)) out = out.slice(out.findIndex((l) => want.test(l)) >>> 0)
    else if ('section'.startsWith(how)) { let inside = false; out = out.filter((l) => { if (!l.startsWith(' ')) inside = want.test(l); return inside }) }
    else return { wrong: '% Use | include, exclude, begin or section, and a text.' }
  }
  return { out }
}
