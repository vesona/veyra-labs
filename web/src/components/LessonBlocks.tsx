import { Fragment, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import type { DoStep, Exercise } from '../lib/lessons'
import { useRemembered } from '../lib/remember'
import { formatted } from './Debrief'
import { Article } from './Prose'
import { atPrompt, partsOf, WHERE } from '../lib/prose'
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

/** What the learner does, one numbered step at a time, each with what it brings up. Nothing is hidden: this is the teaching. */
export function DoSteps({ steps }: { steps: DoStep[] }) {
  return (
    <ol className="do-steps task-steps reading-face" aria-label="Do it">
      {steps.map((step, i) => (
        <li key={i}>
          <p>
            {step.type ? <>Type <code className="literal">{step.type}</code> and press Enter.</> : formatted(step.do!)}
            {step.see && <> {formatted(step.see)}</>}
          </p>
          {step.output && <div className="mt-2"><Code name="Output"><pre tabIndex={0} className="code-body">{step.output}</pre></Code></div>}
          {step.then && <div className="mt-2"><Article text={step.then} /></div>}
        </li>
      ))}
    </ol>
  )
}

/**
 * A small goal after a part, for the learner to type without a command to copy. Nothing checks it: one way to do it is
 * there when asked for, to compare. `open` pulls out the practice terminal, where there is one that is shut.
 */
export function YourTurn({ id, exercise, prompt, open }: { /** Under which what has been shown is kept. */ id: string; exercise: Exercise; prompt: string; open?: () => void }) {
  const [shown, setShown] = useRemembered(`exercise.${id}`, false)
  const lines = exercise.command.split('\n'), typed = atPrompt(lines)
  return (
    <Note as="section" aria-label="Your turn" tone="accent" className="your-turn">
      <h3>Your turn</h3>
      <p className="reading">{formatted(exercise.task)}</p>
      <p className="mt-2 flex flex-wrap items-center gap-2">
        {open && <Button type="button" size="sm" variant="secondary" onClick={open}>Open the terminal</Button>}
        {!shown && <Button type="button" size="sm" variant="ghost" onClick={() => setShown(true)}>Show one way</Button>}
      </p>
      {shown && (
        <div className="appear">
          <Code name="One way">
            <pre tabIndex={0} className="code-body">{lines.map((line, i) => <Fragment key={i}><span className="code-mark">{typed[i] ? prompt : '>'} </span>{line}{'\n'}</Fragment>)}</pre>
          </Code>
          {exercise.output && <Code name="Output"><pre tabIndex={0} className="code-body">{exercise.output}</pre></Code>}
          {exercise.note && <p className="code-note reading-face">{formatted(exercise.note)}</p>}
        </div>
      )}
    </Note>
  )
}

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
