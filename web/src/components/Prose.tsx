/** Text from lessons and tickets, laid out by lib/prose.ts. */
import { Fragment } from 'react'
import { LITERAL, paragraphsOf, taskOf, withList } from '../lib/prose'
import { formatted } from './Debrief'
import { cn, KeepOptions } from './ui'
import './prose.css'

/**
 * Each line is a thing and what it means where written as "thing: meaning", and a plain point otherwise. A list that is
 * mostly such pairs keeps its two columns, and a plain line in it runs across both.
 */
function List({ items }: { items: string[] }) {
  const pairs = items.map((item) => /^((?:`[^`]+`|[^:`]){1,48}): (.+)$/.exec(item))
  const paired = pairs.filter(Boolean).length
  if (paired < pairs.length && (paired < 2 || paired * 3 < pairs.length * 2))
    return <ul className="points">{items.map((item) => <li key={item}>{formatted(item)}</li>)}</ul>
  return (
    <dl className="meanings">
      {pairs.map((pair, i) => pair
        ? <div key={items[i]}><dt>{formatted(pair[1])}</dt><dd>{formatted(pair[2])}</dd></div>
        : <div key={items[i]} className="across"><dt className="sr-only">Note</dt><dd>{formatted(items[i])}</dd></div>)}
    </dl>
  )
}

function Piece({ text }: { text: string }) {
  const [prose, ...list] = withList(text)
  return <>{prose && <p>{formatted(prose)}</p>}{list.length > 0 && <List items={list} />}</>
}

/** The text of one part of a lesson, as the paragraphs of an article. */
export function Article({ text }: { text: string[] }) {
  return <div className="prose reading-face">{paragraphsOf(text).map((piece) => <Piece key={piece} text={piece} />)}</div>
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
