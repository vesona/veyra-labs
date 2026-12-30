/** Text from lessons and tickets, laid out by lib/prose.ts. */
import { Fragment } from 'react'
import { LITERAL, rowsOf, taskOf } from '../lib/prose'
import { formatted } from './Debrief'
import { cn, KeepOptions } from './ui'
import './prose.css'

/** Each line is a thing and what it means when all are written as "thing: meaning", and a plain point otherwise. */
function List({ items }: { items: string[] }) {
  const pairs = items.map((item) => /^((?:`[^`]+`|[^:`]){1,48}): (.+)$/.exec(item))
  if (!pairs.every(Boolean)) return <ul className="points">{items.map((item) => <li key={item}>{formatted(item)}</li>)}</ul>
  return (
    <dl className="meanings">
      {pairs.map((pair) => <div key={pair![1]}><dt>{formatted(pair![1])}</dt><dd>{formatted(pair![2])}</dd></div>)}
    </dl>
  )
}

function Piece({ text }: { text: string }) {
  const [prose, ...list] = text.split('\n- ')
  return <>{prose && <p>{formatted(prose)}</p>}{list.length > 0 && <List items={list} />}</>
}

/** The text of one part of a lesson. A term stands in the margin beside the row that explains it. */
export function Points({ text }: { text: string[] }) {
  const rows = rowsOf(text)
  return (
    <div className="points-of reading-face" data-terms={rows.some((r) => r.terms.length) || undefined}>
      {rows.map((row, i) => (
        <div key={i} className="point">
          {/* The same words are bold in the text, so they are not read out twice. */}
          <p aria-hidden className="point-term">{row.terms.map((t) => <span key={t}>{t}</span>)}</p>
          <div className="point-text">{row.pieces.map((piece) => <Piece key={piece} text={piece} />)}</div>
        </div>
      ))}
    </div>
  )
}

/** Paths and addresses are set as what is typed. A press selects one whole, ready to copy. */
const literal = (text: string) => {
  const parts = text.split(LITERAL)
  return parts.map((part, i) => {
    if (i % 2 === 0) {
      // What touches a path is drawn with it, below.
      const own = part.slice(i > 0 ? CLOSES.exec(part)![0].length : 0)
      return <KeepOptions key={i} text={i < parts.length - 1 ? own.replace(OPENS, '') : own} />
    }
    const before = OPENS.exec(i > 1 ? parts[i - 1].replace(CLOSES, '') : parts[i - 1])![0]
    return (
      <span key={i} className="sm:whitespace-nowrap">
        {before}
        <code className="literal">{part.replaceAll('`', '').split(/(?<=\/)/).map((bit, n) => <Fragment key={n}>{n > 0 && <wbr />}{bit}</Fragment>)}</code>
        {CLOSES.exec(parts[i + 1])![0]}
      </span>
    )
  })
}

/** Punctuation before and after a path, which never stands alone at the end or the start of a line. */
const OPENS = /[^\s\w]*$/, CLOSES = /^[^\s\w]*/

/** A request as it is read before and during the work: what to know, then each thing asked for on a line of its own. */
export function Task({ text, className }: { text: string; className?: string }) {
  const { intro, steps, numbered, after } = taskOf(text)
  const Steps = numbered ? 'ol' : 'ul'
  return (
    <div className={cn('task reading-face', className)}>
      {intro.map((p) => <p key={p}>{literal(p)}</p>)}
      {steps.length > 0 && <Steps className={numbered ? 'task-steps' : 'points'}>{steps.map((s) => <li key={s}><span className="min-w-0">{literal(s)}</span></li>)}</Steps>}
      {after.map((p) => <p key={p}>{literal(p)}</p>)}
    </div>
  )
}
