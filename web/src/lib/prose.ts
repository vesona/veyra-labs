/**
 * Breaks written text into pieces the eye can hold, without changing a word: lessons and tickets are written as plain
 * paragraphs and laid out here, so that every one of them, also a new one, is laid out the same.
 */

/** Bold words that stress a point. Any other short bold word is a term, and names the row it is explained in. */
const STRESS = new Set(`a after also and any before both broken either every first for from how into is last least long most must never new no not now off old on
once one only or other others own repeatedly same some that the then until way what when who why without your all contains costs deny keeps link reads sends
first last changed default made replace primary login adds joins listens moved copied offers replaces requests see set signs skips use wait write writes miss drops conflict depend direct
copy customizable deprecated empty enter esc nobody non-destructively programs real reserved silence space test users
2 3 4 5 8 0 1`.split(/\s+/))
const isTerm = (bold: string) => bold.length > 2 && bold.length <= 30 && !/[.:?`/(]|^\d+$/.test(bold) && !/^(as|which|no|your|every|that|for|locks|keeps|empties|remember|get|how|what|writes|new|one|open|forgotten) /i.test(bold) && !/ (is|are|you|that|means|read|skips) /.test(bold) && !STRESS.has(bold.toLowerCase())

/** Code between backticks holds dots and spaces of its own, so it is set aside while the sentences are found. */
export function sentences(text: string) {
  const kept: string[] = []
  const plain = text.replace(/`[^`]+`/g, (code) => `\u0001${kept.push(code) - 1}\u0002`)
  return plain.split(/(?<=[.!?][)"”’*]{0,3})(?<!\b(?:e\.g|i\.e|etc|vs|No|St|Mr|Ms|Dr|approx|[A-Z])\.)\s+/)
    .map((s) => s.replace(/\u0001(\d+)\u0002/g, (_, i: string) => kept[Number(i)]))
}

/** The text before a list, which is empty when the list comes first, and then each of its points. */
export function withList(text: string) {
  const [prose, ...list] = `\n${text}`.split('\n- ')
  return [prose.slice(1), ...list]
}
const listAfter = (prose: string, list: string[]) => [prose, ...list].join('\n- ').trimStart()

/** Only the lists of a text, each as a paragraph of its own. */
export const listsOf = (paragraphs: string[]) => paragraphs.map((p) => listAfter('', withList(p).slice(1))).filter(Boolean)

/** How long a piece may grow before the next sentence starts a new one. About two and a half lines. */
const ROOM = 170

export type PointRow = { /** What this row explains, for the margin. */ terms: string[]; pieces: string[] }

/** The text of one part of a lesson, as rows: each new term starts one, and long paragraphs are cut between sentences. */
export function rowsOf(paragraphs: string[]) {
  const rows: PointRow[] = [], seen = new Set<string>()
  for (const paragraph of paragraphs) {
    // What a new paragraph says is not about the last term any more.
    if (rows.at(-1)?.terms.length) rows.push({ terms: [], pieces: [] })
    let piece = ''
    // A list belongs whole to the sentence before it.
    const [prose, ...list] = withList(paragraph)
    const flush = () => {
      if (!piece) return
      if (!rows.length) rows.push({ terms: [], pieces: [] })
      rows.at(-1)!.pieces.push(piece)
      piece = ''
    }
    for (const sentence of sentences(prose)) {
      const terms = [...sentence.matchAll(/\*\*([^*]+)\*\*/g)].map((m) => m[1]).filter((t) => isTerm(t) && !seen.has(t.toLowerCase()))
      terms.forEach((t) => seen.add(t.toLowerCase()))
      if (terms.length) { flush(); rows.push({ terms: terms.slice(0, 3), pieces: [] }) }
      else if (piece && piece.length + sentence.length > ROOM && sentence.length > 60) flush()
      piece += (piece && ' ') + sentence
    }
    if (list.length) piece = listAfter(piece, list)
    flush()
  }
  return rows.filter((r) => r.pieces.length)
}

/** The paragraphs as written, the long ones cut between sentences. A list stays with the sentence before it. */
export function paragraphsOf(paragraphs: string[]) {
  return paragraphs.flatMap((paragraph) => {
    const [prose, ...list] = withList(paragraph)
    const pieces = ['']
    for (const sentence of sentences(prose)) {
      const piece = pieces.at(-1)!
      if (piece && piece.length + sentence.length > 2 * ROOM) pieces.push(sentence)
      else pieces[pieces.length - 1] = piece ? `${piece} ${sentence}` : sentence
    }
    if (list.length) pieces.push(listAfter(pieces.pop()!, list))
    return pieces
  })
}

/** The terms a text teaches: its short bold words. In a list, only those a point starts with. */
export function wordsOf(paragraphs: string[]) {
  const text = paragraphs.join(' ')
  const taught = paragraphs.flatMap((paragraph) => {
    const [prose, ...list] = withList(paragraph)
    return [prose, ...list.filter((point) => point.startsWith('**'))]
  })
  // One that only has its capital for starting a sentence gets its small letter back. A name such as DNS keeps its own.
  return [...new Set(rowsOf(taught).flatMap((r) => r.terms).map((term) => {
    const small = term[0].toLowerCase() + term.slice(1)
    return small === term.toLowerCase() && new RegExp(`\\b${small.replace(/[^\w ]/g, '.')}\\b`).test(text) ? small : term
  }))]
}

/** Whether each line is typed at the prompt. The lines of a here document, from `<<EOF` to `EOF`, go into a file. */
export function atPrompt(lines: string[]) {
  let end = ''
  return lines.map((line) => {
    if (end) {
      if (line === end) end = ''
      return false
    }
    end = /(?<!<)<<-?\s*['"]?(\w+)/.exec(line)?.[1] ?? ''
    return true
  })
}

/** The name of the program a command line runs, or nothing when it is not a plain one. */
export function commandOf(line: string) {
  // The account after -u or -U, and the group after -g, are not the program. With options alone the program is sudo.
  const rest = line.replace(/^sudo(\s+-[uUg] \S+|\s+-\S+)*(\s+|$)/, '').trim()
  const name = rest.split(/\s+/)[0] || (rest === line ? '' : 'sudo')
  return /^(?:[a-z][a-z0-9._+-]*|[A-Z][a-z]+-[A-Za-z]+)$/.test(name) && !/^(for|while|if|case)$|\.sh$/.test(name) ? name : ''
}

export type Task = { /** What to know before starting. */ intro: string[]; steps: string[]; /** Whether the order counts: "1: ... 2: ...". */ numbered: boolean; after: string[] }

/** A request, taken apart into what is told and what is asked. Only marks the writer used count: "1: ", or a colon and semicolons. */
export function taskOf(ticket: string): Task {
  const short = (text: string) => rowsOf(text.split('\n').filter(Boolean)).flatMap((r) => r.pieces)
  const numbered = ticket.split(/(?:^|\s)(?:Step )?\d: (?=\S)/)
  if (numbered.length > 2) {
    // What the work is good for closes the request. It is not a part of the last step.
    const [last, good] = numbered.pop()!.split(/\s(?=This practices )/)
    return { intro: short(numbered[0]), steps: [...numbered.slice(1), last].map((s) => s[0].toUpperCase() + s.slice(1)), numbered: true, after: good ? [good] : [] }
  }
  // "Make sure that: this; that; and that. What follows."
  const all = sentences(ticket), at = all.findIndex((s) => /: .+; .+/.test(s))
  if (at < 0) return { intro: short(ticket), steps: [], numbered: false, after: [] }
  const cut = all[at].indexOf(': ') + 1
  return {
    intro: short([...all.slice(0, at), all[at].slice(0, cut)].join(' ')), numbered: false,
    steps: all[at].slice(cut).split(';').map((s) => s.trim().replace(/^and /, '')), after: short(all.slice(at + 1).join(' ')),
  }
}

/** Paths, addresses and file names in a request, which are typed exactly as they stand. */
export const LITERAL = /(`[^`]+`|(?<![\w/])(?:~|\/[\w.@{}-]+)(?:\/[\w.@{}+-]*[\w}])*\/?(?![\w/])|\bhttps?:\/\/[^\s,;)]*[\w/]|\b\d{1,3}(?:\.\d{1,3}){3}(?:\/\d+)?\b)/

/** How a question's hint ends when it names where to look: "Part 3." or "Parts 2 and 4." */
export const WHERE = /\s*\bParts? (\d+(?:(?:, | and | and part )\d+)*)\.$/
/** The numbers of the lesson parts a hint ends by naming. */
export const partsOf = (hint: string) => hint.match(WHERE)?.[1].match(/\d+/g) ?? []
