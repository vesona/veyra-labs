import { Check, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useApi, type Attempt, type ExamTask } from '../lib/api'
import { useRemembered } from '../lib/remember'
import type { LessonList } from '../lib/lessons'
import ConfirmButton from './ConfirmButton'
import { Fold } from './disclosure'
import { Alert, Button, cn } from './ui'

// The ten headings Red Hat lists the EX200 objectives under, in its order.
const areas: Record<string, string> = {
  tools: 'Essential tools', docs: 'Documentation', software: 'Software', scripts: 'Shell scripts', systems: 'Running systems', storage: 'Local storage',
  files: 'File systems', deploy: 'Deploy and maintain', network: 'Networking', users: 'Users and groups', security: 'Security',
}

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
      <h1 ref={top} tabIndex={-1} className="outline-none! font-serif text-2xl leading-tight font-semibold">{attempt.title}</h1>
      <p className="reading mt-3 border-y border-ink py-4">{attempt.ticket}</p>
      {running ? <Running attempt={attempt} busy={busy} handIn={handIn} />
        : attempt.debrief ? <Results tasks={exam.tasks} />
        : <p className="mt-4 text-muted">This exam has ended without being handed in.</p>}
      <div className="mt-6 space-y-3 empty:hidden">
        <Alert>{failure}</Alert>
        {!running && (
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={again}>Take it again</Button>
            <Button asChild variant="ghost"><Link to="/problems">Back to problems</Link></Button>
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
      <div className="sticky top-0 z-10 lg:-top-6 flex flex-wrap items-baseline justify-between gap-x-4 border-b border-ink bg-surface py-2">
        <p className={cn('font-mono text-2xl tabular-nums', left <= 600 && 'text-warn')}><span className="sr-only">Time left </span>{clock(left)}</p>
        <p role="status" className="sr-only">{under && `Less than ${under} ${under === 1 ? 'minute' : 'minutes'} left.`}</p>
        <p className="text-sm text-muted">{done.length} of {tasks.length} ticked</p>
      </div>
      <ul className="mt-3 list-disc pl-5 text-sm text-muted">
        <li>{minutes} minutes. The clock keeps running if you close the app.</li>
        <li>No hints, no lab partner, no lessons. Use the built-in manuals: <code>man</code> and <code>/usr/share/doc</code>.</li>
        <li>The server is restarted before it is graded. Anything that does not survive that is lost.</li>
        <li>A task counts only when all of it is right.</li>
      </ul>
      <ol className="mt-5">
        {tasks.map((task, i) => (
          <li key={task.id} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 border-t border-line py-3">
            <input type="checkbox" className="mt-1.5 scroll-mt-16 justify-self-center" aria-label={`Task ${i + 1} is done`} checked={done.includes(task.id)}
              onChange={(e) => setDone(e.target.checked ? [...done, task.id] : done.filter((id) => id !== task.id))} />
            <div className="min-w-0">
              <p className="label">Task {i + 1}</p>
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

function Results({ tasks }: { tasks: ExamTask[] }) {
  const lessons = useApi<LessonList>('/api/lessons').data?.lessons ?? []
  const passed = tasks.filter((t) => t.passed).length
  const byArea = Object.keys(areas).map((area) => ({ area, all: tasks.filter((t) => t.area === area) })).filter((a) => a.all.length > 0)
  return (
    <div className="fade-in">
      <h2 className={cn('mt-6 font-serif text-xl font-semibold', passed === tasks.length ? 'text-good' : 'text-warn')}>
        {passed} of {tasks.length} tasks passed
      </h2>
      <p className="text-muted">Graded after a restart. These are practice tasks, so this is not an exam score.</p>

      <h3 className="label mt-6 border-b border-line pb-1">By area</h3>
      <ul>
        {byArea.map(({ area, all }) => {
          const good = all.filter((t) => t.passed).length
          return (
            <li key={area} className="flex justify-between gap-3 border-b border-line py-1.5">
              <span>{areas[area]}</span><span className={cn('tabular-nums', good < all.length && 'text-bad')}>{good} of {all.length}</span>
            </li>
          )
        })}
      </ul>

      <h3 className="label mt-6 border-b border-line pb-1">Task by task</h3>
      <ol>
        {tasks.map((task, i) => (
          <li key={task.id} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 border-b border-line py-3">
            {task.passed ? <Check size={18} strokeWidth={3} aria-label="Passed" className="mt-0.5 text-good" /> : <X size={18} strokeWidth={3} aria-label="Failed" className="mt-0.5 text-bad" />}
            <div className="min-w-0">
              <p className="label">Task {i + 1} · {areas[task.area]}</p>
              <p className="reading whitespace-pre-line">{task.text}</p>
              {task.failed.length > 0 && <ul className="mt-1 list-disc pl-5 text-sm text-bad">{task.failed.map((label) => <li key={label}>{label}</li>)}</ul>}
              {!task.passed && task.lessons.length > 0 && (
                <p className="mt-1 text-sm"><span className="font-semibold">Read again:</span>{' '}
                  {lessons.filter((l) => task.lessons.includes(l.id)).map((l, n) => <span key={l.id}>{n > 0 && ', '}<Link to={`/learn/${l.id}`} className="link">{l.title}</Link></span>)}
                </p>
              )}
              <Fold id={`exam.solution.${task.id}`} title="One way to do it" titleClassName="text-sm">
                <pre className="overflow-x-auto bg-sunk p-2 font-mono text-sm whitespace-pre-wrap">{task.solution.join('\n')}</pre>
              </Fold>
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}

function useSecondsLeft(endsAt: string) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return Math.max(0, Math.round((Date.parse(endsAt) - now) / 1000))
}

function clock(seconds: number) {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${Math.floor(seconds / 3600)}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`
}
