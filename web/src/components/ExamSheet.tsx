import { Task } from './Prose'
import { Check, Flag, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { type Attempt, type ExamTask } from '../lib/api'
import { useRemembered } from '../lib/remember'
import { TOPICS, topicName } from '../lib/rhcsa'
import ConfirmButton from './ConfirmButton'
import { Menu, menuRow } from './NavMenu'
import { Fold } from './disclosure'
import { Alert, Button, KeepOptions, RuledLabel, Title, cn } from './ui'

/** The worksheet of a timed mock exam: the clock and the tasks while it runs, then what passed. */
export default function ExamSheet({ attempt, busy, failure, handIn, again }:
  { attempt: Attempt; busy: boolean; failure: string; handIn: () => Promise<void>; again: () => void }) {
  const exam = attempt.exam!
  const running = attempt.status === 'active'
  // Handing in happens at the foot of a long list, and the result is at the top.
  const top = useRef<HTMLHeadingElement>(null)
  const ran = useRef(running)
  useEffect(() => {
    if (running) return
    top.current?.scrollIntoView({ block: 'nearest' })
    // The button that handed it in is gone, so the keyboard starts again at the result.
    if (ran.current) top.current?.focus({ preventScroll: true })
    ran.current = false
  }, [running])
  return (
    <>
      <Title as="h1" ref={top} tabIndex={-1} size="lg" className="outline-none! leading-tight">{attempt.title}</Title>
      <Task text={attempt.ticket} className="mt-3 border-y border-ink py-4" />
      {running ? <Running attempt={attempt} busy={busy} handIn={handIn} />
        : attempt.debrief ? <Results tasks={exam.tasks} used={minutesUsed(attempt)} minutes={exam.minutes} />
        : <p className="mt-4 text-muted">This exam has ended without being handed in.</p>}
      <div className="mt-6 space-y-3 empty:hidden">
        <Alert>{failure}</Alert>
        {!running && (
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={again}>Take it again</Button>
            <Button asChild variant="ghost"><Link to="/">Back to the study plan</Link></Button>
          </div>
        )}
      </div>
    </>
  )
}

/** Minutes left at which a screen reader is told about the clock, which it would not hear otherwise. */
const TOLD = [1, 5, 10, 30]

function Running({ attempt, busy, handIn }: { attempt: Attempt; busy: boolean; handIn: () => Promise<void> }) {
  const { tasks, endsAt, minutes } = attempt.exam!
  // Which tasks the learner has ticked off. It is their own note and is not graded.
  const [done, setDone] = useRemembered<string[]>(`exam.${attempt.id}.done`, [])
  // Tasks to come back to, as one flags them in the real exam.
  const [marked, setMarked] = useRemembered<string[]>(`exam.${attempt.id}.marked`, [])
  const mark = (id: string) => setMarked(marked.includes(id) ? marked.filter((m) => m !== id) : [...marked, id])
  const rows = useRef<(HTMLLIElement | null)[]>([])
  const goTo = (i: number) => {
    rows.current[i]?.scrollIntoView({ block: 'start' })
    rows.current[i]?.querySelector('input')?.focus({ preventScroll: true })
  }
  const left = useSecondsLeft(endsAt)
  const under = TOLD.find((m) => left <= m * 60)
  // When the time is up it hands itself in, once. The terminal has already stopped taking input.
  const sent = useRef(false)
  useEffect(() => {
    if (left > 0 || sent.current) return
    sent.current = true
    void handIn()
  }, [left, handIn])

  return (
    // The lab partner stays away while this is on the page.
    <div data-exam-running>
      <div className="exam-clock sticky z-10 flex flex-wrap items-baseline justify-between gap-x-4 border-b border-ink bg-surface py-2">
        <p className={cn('font-mono text-2xl tabular-nums', left <= 600 && 'text-warn')}><span className="sr-only">Time left </span>{clock(left)}</p>
        <p role="status" className="sr-only">{under && `Less than ${under} ${under === 1 ? 'minute' : 'minutes'} left.`}</p>
        <div className="flex items-baseline gap-3 text-sm">
          <p className="text-muted">{done.length} of {tasks.length} ticked{marked.length > 0 && `, ${marked.length} marked`}</p>
          <Menu name="Tasks" label="Tasks" className="inline-flex items-center gap-1 rounded-[3px] border border-(--edge) px-2 py-1 font-semibold hover:border-rule hover:bg-sunk"
            panelClass="task-panel">
            {(close) => (
              <ol aria-label="Go to a task">
                {tasks.map((task, i) => (
                  <li key={task.id} className="flex items-center border-b border-line last:border-b-0">
                    <button type="button" className={cn(menuRow, 'flex min-w-0 flex-1 cursor-pointer items-center gap-2 border-l-transparent hover:bg-sunk')}
                      onClick={() => { close(); goTo(i) }}>
                      <span className="w-5 shrink-0 text-right font-semibold tabular-nums">{i + 1}</span>
                      {/* One line of the task, enough to know it by. Choosing it shows the whole. */}
                      <span data-layout="free" className="min-w-0 flex-1 truncate text-muted">{task.text}</span>
                      {done.includes(task.id) && <Check size={16} strokeWidth={3} aria-label="Ticked" className="shrink-0" />}
                    </button>
                    <MarkButton number={i + 1} marked={marked.includes(task.id)} toggle={() => mark(task.id)} />
                  </li>
                ))}
              </ol>
            )}
          </Menu>
        </div>
      </div>
      <ul className="mt-3 list-disc pl-5 text-sm text-muted">
        <li>{minutes} minutes. The clock keeps running if you close the app.</li>
        <li>No hints, no lab partner, no lessons. Use the built-in manuals: <code>man</code> and <code>/usr/share/doc</code>.</li>
        <li>The server is restarted before it is graded. Anything that does not survive that is lost.</li>
        <li>A task counts only when all of it is right.</li>
      </ul>
      <ol className="mt-5">
        {tasks.map((task, i) => (
          // Room above for the clock when the task is jumped to.
          <li key={task.id} ref={(row) => { rows.current[i] = row }} className="grid scroll-mt-16 grid-cols-[2rem_minmax(0,1fr)] gap-x-3 border-t border-line py-3">
            <input type="checkbox" className="mt-1.5 scroll-mt-16 justify-self-center" aria-label={`Task ${i + 1} is done`} checked={done.includes(task.id)}
              onChange={(e) => setDone(e.target.checked ? [...done, task.id] : done.filter((id) => id !== task.id))} />
            <div className="min-w-0">
              <div className="flex items-center justify-between gap-2">
                <p className="label">Task {i + 1}</p>
                <MarkButton number={i + 1} marked={marked.includes(task.id)} toggle={() => mark(task.id)} />
              </div>
              <p className="reading whitespace-pre-line">{task.text}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-4">
        <ConfirmButton variant="primary" title="Hand the exam in?" description="The server restarts and every task is graded. You cannot go back to it."
          confirm="Hand in" action={handIn}>{busy ? 'Grading…' : 'Hand in'}</ConfirmButton>
      </div>
    </div>
  )
}

function MarkButton({ number, marked, toggle }: { number: number; marked: boolean; toggle: () => void }) {
  return (
    <button type="button" aria-pressed={marked} aria-label={`Come back to task ${number}`} title="Come back to this task" onClick={toggle}
      className={cn('shrink-0 cursor-pointer rounded-[3px] p-1.5 hover:bg-sunk', marked ? 'text-warn' : 'text-muted')}>
      <Flag size={16} aria-hidden fill={marked ? 'currentColor' : 'none'} />
    </button>
  )
}

/** Whole minutes from the start to handing in. An exam handed in late, after the app was shut, used all of its time. */
function minutesUsed({ startedAt, endedAt, exam }: Attempt) {
  return endedAt ? Math.min(exam!.minutes, Math.max(1, Math.round((Date.parse(endedAt) - Date.parse(startedAt)) / 60_000))) : null
}

function Results({ tasks, used, minutes }: { tasks: ExamTask[]; used: number | null; minutes: number }) {
  const passed = tasks.filter((t) => t.passed).length
  const byArea = TOPICS.map(([area, name]) => ({ area, name, all: tasks.filter((t) => t.area === area) })).filter((a) => a.all.length > 0)
  return (
    <div className="fade-in">
      <h2 className={cn('mt-6 font-serif text-xl font-semibold', passed === tasks.length ? 'text-good' : 'text-warn')}>
        {passed} of {tasks.length} tasks passed
      </h2>
      {used !== null && <p>Time used: {used} of {minutes} minutes.</p>}
      <p className="text-muted">Graded after a restart. These are practice tasks, so this is not an exam score.</p>

      <RuledLabel as="h3" className="mt-6">By area</RuledLabel>
      <ul>
        {byArea.map(({ area, name, all }) => {
          const good = all.filter((t) => t.passed).length
          return (
            <li key={area} className="flex justify-between gap-3 border-b border-line py-1.5">
              <span>{name}</span><span className={cn('tabular-nums', good < all.length && 'text-bad')}>{good} of {all.length}</span>
            </li>
          )
        })}
      </ul>

      <RuledLabel as="h3" className="mt-6">Task by task</RuledLabel>
      <ol>
        {tasks.map((task, i) => (
          <li key={task.id} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 border-b border-line py-3">
            {task.passed ? <Check size={18} strokeWidth={3} aria-label="Passed" className="mt-0.5 text-good" /> : <X size={18} strokeWidth={3} aria-label="Failed" className="mt-0.5 text-bad" />}
            <div className="min-w-0">
              <p className="label">Task {i + 1} · {topicName(task.area)}</p>
              <p className="reading whitespace-pre-line">{task.text}</p>
              {task.failed.length > 0 && (
                <div className="mt-1 text-sm text-bad">
                  <p>Not true after the restart:</p>
                  <ul className="list-disc pl-5">{task.failed.map((label) => <li key={label}>{label}</li>)}</ul>
                </div>
              )}
              {!task.passed && task.lessons.length > 0 && (
                <p className="mt-1 text-sm"><span className="font-semibold">Read again:</span>{' '}
                  {task.lessons.map((l, n) => <span key={l.id}>{n > 0 && ', '}<Link to={`/learn/${l.id}`} className="link">{l.title}</Link></span>)}
                </p>
              )}
              <Fold id={`exam.solution.${task.id}`} title="One way to do it" titleClassName="text-sm">
                <pre className="overflow-x-auto bg-sunk p-2 font-mono text-sm whitespace-pre-wrap">{task.solution.join('\n')}</pre>
                {task.answerNote && <p className="mt-2 text-sm"><KeepOptions text={task.answerNote} /></p>}
              </Fold>
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** Seconds until then, counting down. Nothing when there is no end. */
export function useSecondsLeft(endsAt: string): number
export function useSecondsLeft(endsAt: string | null): number | null
export function useSecondsLeft(endsAt: string | null) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return endsAt === null ? null : Math.max(0, Math.round((Date.parse(endsAt) - now) / 1000))
}

export function clock(seconds: number) {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${Math.floor(seconds / 3600)}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`
}
