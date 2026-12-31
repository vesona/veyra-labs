import { Fragment, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import { formatted } from './Debrief'
import { Button, Note, cn } from './ui'

/*
 * The blocks a lesson is made of besides its text: command, output, question, drawing and model. Each comes from here,
 * so they share one width and one spacing and no lesson can differ. The look is in lesson.css.
 */

/** A block of code or output, with its name and what can be done with it in a bar. */
export function Code({ name, actions, children }: { name: string; actions?: ReactNode; children: ReactNode }) {
  return (
    <div className="code">
      <div className="code-bar"><span>{name}</span><span className="flex min-w-0 items-center gap-1">{actions}</span></div>
      {children}
    </div>
  )
}

/** The moment to guess, before what a command does is shown. */
export function Ask({ question, show, onShow }: { question: string; show: string; onShow: () => void }) {
  return (
    <p className="code-ask">
      <span>{question}</span>
      <Button size="sm" variant="secondary" onClick={onShow}>{show}</Button>
    </p>
  )
}

/** How a hint ends when it names where to look: "Part 3." or "Parts 2 and 4." */
const WHERE = /\s*\bParts? (\d+(?:(?:, | and | and part )\d+)*)\.$/

/** The numbers of the lesson parts a hint ends by naming. */
export const partsOf = (hint: string) => hint.match(WHERE)?.[1].match(/\d+/g) ?? []

/** A question's hint, shut until it is asked for. The parts of the lesson it names are links to them. */
export function Hint({ text }: { text: string }) {
  const [shown, setShown] = useState(false)
  const { state } = useLocation()
  const parts = partsOf(text)
  return shown ? (
    <Note tone="accent" className="appear reading mt-2" role="status">
      {formatted(text.replace(WHERE, ''))}
      {parts.map((n, i) => <Fragment key={n}>{i ? ' and ' : ' See '}<Link to={`#part-${n}`} replace state={state} className="link">part {n}</Link></Fragment>)}
      {parts.length > 0 && '.'}
    </Note>
  )
    : <Button type="button" size="sm" variant="ghost" className="mt-1" onClick={() => setShown(true)}>Show a hint</Button>
}

/** What a drawing or a model stands in: as wide as a command block, and as far from what is around it. */
export function LessonBlock({ as: Tag = 'div', className, children }: { as?: 'div' | 'figure'; className?: string; children: ReactNode }) {
  return <Tag className={cn('lesson-block', className)}>{children}</Tag>
}
