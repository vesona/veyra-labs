import { Fragment, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import type { DoStep, Exercise } from '../lib/lessons'
import { useRemembered } from '../lib/remember'
import CopyButton from './CopyButton'
import { formatted } from './Debrief'
import { TryIt } from './PracticeDrawer'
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

/** The examples of a part: a line, what it prints and what that shows. Nothing is hidden and nothing is an order: the
 * learner runs what they want to see. Where there are keys to press, as in an editor, it is a numbered procedure. */
export function DoSteps({ steps, prompt, type }: { steps: DoStep[]; prompt: string; /** Puts a line in the practice terminal. */ type?: (line: string) => void }) {
  const procedure = steps.some((step) => step.do)
  // A line that goes on with what the line above began, as in a file typed at the prompt, is not typed at the prompt.
  const typed = atPrompt(steps.map((step) => step.type ?? ''))
  const blocks = steps.map((step, i) => (
    <li key={i}>
      {step.do && <p className="reading-face">{formatted(step.do)}</p>}
      {step.type && (
        <Code name="Example" actions={<>{type && <TryIt line={step.type} type={type} />}<CopyButton label text={step.type} /></>}>
          <div className="code-body"><code tabIndex={0}><span className="code-mark">{typed[i] ? prompt : '>'} </span>{step.type}</code></div>
        </Code>
      )}
      {step.output && <Code name="Output"><pre tabIndex={0} className="code-body">{step.output}</pre></Code>}
      {step.see && <p className="code-note reading-face">{formatted(step.see)}</p>}
      {step.then && <div className="mt-2"><Article text={step.then} /></div>}
    </li>
  ))
  return procedure
    ? <ol className="do-steps task-steps" aria-label="Do it">{blocks}</ol>
    : <ul className="do-steps" aria-label="Examples">{blocks}</ul>
}

/**
 * A small goal after a part, for the learner to type without a command to copy. Nothing checks it: one way to do it is
 * there when asked for, to compare. `open` pulls out the practice terminal, where there is one that is shut.
 */
export function YourTurn({ id, exercise, prompt, open }: { /** Under which what has been shown is kept. */ id: string; exercise: Exercise; prompt: string; open?: () => void }) {
  const [shown, setShown] = useRemembered(`exercise.${id}`, false)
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
          <OneWay command={exercise.command} prompt={prompt} />
          {exercise.output && <Code name="Output"><pre tabIndex={0} className="code-body">{exercise.output}</pre></Code>}
          {exercise.note && <p className="code-note reading-face">{formatted(exercise.note)}</p>}
        </div>
      )}
    </Note>
  )
}

/** One goal. What it should print and one way to get there are shut away, each until it is asked for. */
function Goal({ id, goal, prompt }: { id: string; goal: Exercise; prompt: string }) {
  const [result, setResult] = useRemembered(`goal.result.${id}`, false)
  const [way, setWay] = useRemembered(`goal.way.${id}`, false)
  return (
    <li>
      <p className="reading">{formatted(goal.task)}</p>
      <p className="mt-1 flex flex-wrap items-center gap-2">
        {goal.output && !result && <Button type="button" size="sm" variant="ghost" onClick={() => setResult(true)}>Show the expected result</Button>}
        {!way && <Button type="button" size="sm" variant="ghost" onClick={() => setWay(true)}>Show one way</Button>}
      </p>
      {goal.output && result && <div className="appear"><Code name="Expected result"><pre tabIndex={0} className="code-body">{goal.output}</pre></Code></div>}
      {way && (
        <div className="appear">
          <OneWay command={goal.command} prompt={prompt} />
          {goal.note && <p className="code-note reading-face">{formatted(goal.note)}</p>}
        </div>
      )}
    </li>
  )
}

/** What the learner works out alone after a part: what to reach, never what to type. */
export function Goals({ id, goals, prompt, open }: { id: string; goals: Exercise[]; prompt: string; open?: () => void }) {
  return (
    <Note as="section" aria-label="Your turn" tone="accent" className="your-turn">
      <h3>Your turn</h3>
      {open && <p className="mt-2"><Button type="button" size="sm" variant="secondary" onClick={open}>Open the terminal</Button></p>}
      <ol className="goals task-steps">{goals.map((goal, i) => <Goal key={goal.task} id={`${id}.${i}`} goal={goal} prompt={prompt} />)}</ol>
    </Note>
  )
}

function OneWay({ command, prompt }: { command: string; prompt: string }) {
  const lines = command.split('\n'), typed = atPrompt(lines)
  return (
    <Code name="One way">
      <pre tabIndex={0} className="code-body">{lines.map((line, i) => <Fragment key={i}><span className="code-mark">{typed[i] ? prompt : '>'} </span>{line}{'\n'}</Fragment>)}</pre>
    </Code>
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
