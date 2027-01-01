import { ChevronDown, ChevronRight } from 'lucide-react'
import { Fragment, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import type { DoStep, Exercise } from '../lib/lessons'
import { useRemembered } from '../lib/remember'
import CopyButton from './CopyButton'
import { formatted } from './Debrief'
import { TryIt } from './PracticeDrawer'
import { Article } from './Prose'
import { atPrompt, partsOf, WHERE } from '../lib/prose'
import { Button, Note, Unbroken, cn } from './ui'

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

/** What a part shows before it asks: examples, or, where there are keys to press as in an editor, a numbered
 * procedure with nothing hidden. */
export function DoSteps({ id, steps, prompt, type }: { /** Under which what has been opened is kept. */ id: string; steps: DoStep[]; prompt: string
  /** Puts a line in the practice terminal. */ type?: (line: string) => void }) {
  if (!steps.some((step) => step.do)) return <Examples id={id} steps={steps} prompt={prompt} type={type} />
  return (
    <ol className="do-steps task-steps" aria-label="Do it">
      {steps.map((step, i) => (
        <li key={i}>
          {step.do && <p className="reading-face">{formatted(step.do)}</p>}
          {step.type && (
            <Code name="Example" actions={<>{type && <TryIt line={step.type} type={type} />}<CopyButton label text={step.type} /></>}>
              <div className="code-body"><code tabIndex={0}><span className="code-mark">{prompt} </span>{step.type}</code></div>
            </Code>
          )}
          <Result step={step} />
        </li>
      ))}
    </ol>
  )
}

/** What a line prints, what that shows and what its pieces are called. */
function Result({ step }: { step: DoStep }) {
  return (
    <>
      {step.output && <Code name="Output"><pre tabIndex={0} className="code-body">{step.output}</pre></Code>}
      {step.see && <p className="code-note reading-face">{formatted(step.see)}</p>}
      {step.then && <div className="mt-2"><Article text={step.then} /></div>}
    </>
  )
}

/** One row for each command, opened to see what it prints and what that shows. The first that prints something is open. A file typed at the
 * prompt is one example, with its lines together. */
function Examples({ id, steps, prompt, type }: { id: string; steps: DoStep[]; prompt: string; type?: (line: string) => void }) {
  const typed = atPrompt(steps.map((step) => step.type ?? ''))
  const examples = steps.reduce<DoStep[][]>((all, step, i) => (typed[i] ? [...all, [step]] : [...all.slice(0, -1), [...all[all.length - 1], step]]), [])
  // Making a file or going to a folder prints nothing, so the first that shows something is the one to start from.
  const telling = examples.findIndex((lines) => lines.some((l) => l.output))
  const [open, setOpen] = useRemembered<number[]>(`examples.${id}`, [Math.max(0, telling)])
  return (
    <ul className="examples" aria-label="Examples">
      {examples.map((lines, i) => {
        // An example to read has a name and a record in place of a line to type.
        const shown = open.includes(i), { type: first, name } = lines[0]
        return (
          <li key={i} className="shown">
            <div className="code">
              <div className="code-bar example-bar">
                <button type="button" className="example-line" aria-expanded={shown} onClick={() => setOpen((now) => (shown ? now.filter((n) => n !== i) : [...now, i]))}>
                  {shown ? <ChevronDown size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
                  {name ? <span>{name}</span> : prompt ? <code><span className="code-mark">{prompt} </span><Unbroken text={first!} /></code> : <code>{first}</code>}
                </button>
                {name ? <CopyButton label what="record" text={lines[0].output!} />
                  : lines.length === 1 && type ? <TryIt line={first!} type={type} /> : <CopyButton label text={lines.map((l) => l.type).join('\n')} />}
              </div>
              {shown && lines.length > 1 && (
                <pre tabIndex={0} className="code-body">{lines.slice(1).map((l, n) => <Fragment key={n}><span className="code-mark">&gt; </span>{l.type}{'\n'}</Fragment>)}</pre>
              )}
              {shown && lines.map((l) => l.output && <pre key={l.type} tabIndex={0} aria-label={name ? 'Record' : 'Output'} className="code-body example-output">{l.output}</pre>)}
            </div>
            {shown && lines.map((l, n) => <Fragment key={n}><Result step={{ ...l, output: null }} /></Fragment>)}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * A small goal after a part, for the learner to type without a command to copy. Nothing checks it: one way to do it is
 * there when asked for, to compare. `open` pulls out the practice terminal, where there is one that is shut.
 */
export function YourTurn({ id, exercise, prompt, open, ownPc, server }: { /** Under which what has been shown is kept. */ id: string; exercise: Exercise; prompt: string; open?: () => void; ownPc?: OwnPcNote; server?: boolean }) {
  const [shown, setShown] = useRemembered(`exercise.${id}`, false)
  return (
    <Note as="section" aria-label="Your turn" tone="accent" className="your-turn">
      <h3>Your turn</h3>
      {ownPc && <OwnPc note={ownPc} server={server} />}
      <p className="reading">{formatted(exercise.task)}</p>
      <p className="mt-2 flex flex-wrap items-center gap-2">
        {open && <Button type="button" size="sm" variant="secondary" onClick={open}>Open the terminal</Button>}
        {!shown && <Button type="button" size="sm" variant="ghost" onClick={() => setShown(true)}>Show one way</Button>}
      </p>
      {shown && (
        <div className="appear">
          <OneWay command={exercise.command!} prompt={prompt} />
          {exercise.output && <Code name="Output"><pre tabIndex={0} className="code-body">{exercise.output}</pre></Code>}
          {exercise.note && <p className="code-note reading-face">{formatted(exercise.note)}</p>}
        </div>
      )}
    </Note>
  )
}

/** One goal. What it should print and one way to get there are shut away, each until it is asked for. */
function Goal({ id, goal: first, prompt }: { id: string; goal: Exercise; prompt: string }) {
  const [result, setResult] = useRemembered(`goal.result.${id}`, false)
  const [way, setWay] = useRemembered(`goal.way.${id}`, false)
  // "Try another" goes round the versions of the goal: the same thing to do, with other names and numbers.
  const [turn, setTurn] = useRemembered(`goal.turn.${id}`, 0)
  const versions = [first, ...(first.others ?? [])]
  const goal = versions[turn % versions.length]
  const next = () => { setTurn(turn + 1); setResult(false); setWay(false) }
  const judged = !!goal.answer
  return (
    <li data-goal-version={turn % versions.length ? `${id}=${turn % versions.length}` : undefined}>
      {/* A task may end in a list, such as steps to put in order. */}
      <div className="reading" aria-live="polite">{goal.task.includes('\n- ') ? <Article text={[goal.task]} /> : formatted(goal.task)}</div>
      {goal.record && <Code name="Record" actions={<CopyButton label what="record" text={goal.record} />}><pre tabIndex={0} className="code-body goal-record">{goal.record}</pre></Code>}
      <p className="mt-1 flex flex-wrap items-center gap-2">
        {goal.output && !result && <Button type="button" size="sm" variant="ghost" onClick={() => setResult(true)}>Show the expected result</Button>}
        {!way && <Button type="button" size="sm" variant="ghost" onClick={() => setWay(true)}>{judged ? 'Show the answer' : 'Show one way'}</Button>}
        {versions.length > 1 && <Button type="button" size="sm" variant="ghost" onClick={next}>Try another</Button>}
      </p>
      {goal.output && result && <div className="appear"><Code name="Expected result"><pre tabIndex={0} className="code-body">{goal.output}</pre></Code></div>}
      {way && (
        <div className="appear">
          {judged ? <div className="mt-2"><p className="font-semibold">Answer</p><Article text={[goal.answer!]} /></div> : <OneWay command={goal.command!} prompt={prompt} />}
          {goal.working && <div className="mt-2"><p className="font-semibold">Working</p><Article text={goal.working} /></div>}
          {goal.note && <p className="code-note reading-face">{formatted(goal.note)}</p>}
        </div>
      )}
    </li>
  )
}

/** What the learner works out alone after a part: what to reach, never what to type. */
export function Goals({ id, goals, prompt, open, ownPc, server }: { id: string; goals: Exercise[]; prompt: string; open?: () => void; ownPc?: OwnPcNote; server?: boolean }) {
  // Goals that are only judged need nothing to type in.
  const typed = goals.some((goal) => goal.command)
  return (
    <Note as="section" aria-label="Your turn" tone="accent" className="your-turn">
      <h3>Your turn</h3>
      {ownPc && typed && <OwnPc note={ownPc} server={server} />}
      {open && typed && <p className="mt-2"><Button type="button" size="sm" variant="secondary" onClick={open}>Open the terminal</Button></p>}
      <ol className="goals task-steps">{goals.map((goal, i) => <Goal key={goal.task} id={`${id}.${i}`} goal={goal} prompt={prompt} />)}</ol>
    </Note>
  )
}

/** Where to type the commands of a lesson that only reads: the whole note once in a lesson, then its first words. */
type OwnPcNote = 'whole' | 'short'
function OwnPc({ note, server }: { note: OwnPcNote; server?: boolean }) {
  return (
    <p className="text-sm text-muted">
      {server ? 'Use the practice terminal, or PowerShell on your own Windows PC.' : 'Use PowerShell on your own Windows PC.'}
      {note === 'whole' && ' These commands change no settings. Any files they make stay in the lesson’s own practice folder.'}
    </p>
  )
}

function OneWay({ command, prompt }: { command: string; prompt: string }) {
  const lines = command.split('\n'), typed = atPrompt(lines)
  if (!prompt) return <Code name="One way"><pre tabIndex={0} className="code-body">{command}</pre></Code>
  return (
    <Code name="One way">
      <pre tabIndex={0} className="code-body">{lines.map((line, i) => <Fragment key={i}><span className="code-mark">{typed[i] ? prompt : '>'} </span><Unbroken text={line} />{'\n'}</Fragment>)}</pre>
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
