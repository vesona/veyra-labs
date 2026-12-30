import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { post, useApi, type Attempt, type Exercise } from '../lib/api'
import type { LessonList } from '../lib/lessons'
import ConfirmButton from './ConfirmButton'
import { usePrefs } from '../lib/prefs'
import { TOPICS } from '../lib/rhcsa'
import { Chevron, Fold } from './disclosure'
import Sheet from './Sheet'
import { Block, Button, Loading, cn } from './ui'

type PlanDay = { title: string; lessons?: string[]; tasks?: string[]; exam?: string; note?: string }
type Pace = {
  left: number; available: number | null; state: '' | 'shorter' | 'short' | 'late' | 'today' | 'passed'
  starts: string | null; needs: number | null; dayHours: number
}
type Track = { days: PlanDay[]; retries: string[]; due: string[]; marks: { id: string; mark: 'help' | 'alone' | 'later' }[]; weak: string[]; pace: Pace }
/** One thing on a day's list: read, do or take. */
type Item = { id: string; kind: 'Read' | 'Do' | 'Take'; title: string; to: string; done: boolean; level?: number }

/** What the difficulty of an RHCSA task means: its step within the topic. */
const STEPS = ['Guided', 'On your own', 'Exam level', 'Beyond the exam']
const step = (level: number) => <span className="text-sm text-muted">Step {level}: {STEPS[level - 1]}</span>

const isExam = (e: Exercise) => e.id.startsWith('rhcsa-exam-')
const taskLink = (id: string) => `/problems?start=${id}`

/** A date as the learner reads it, from year-month-day. */
const dayName = (date: string) => new Date(`${date}T12:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })

/** What the learner's dates and time mean for the plan, said plainly. Nothing when there is nothing to say. */
function paceText({ left, available, state, starts, needs, dayHours }: Pace) {
  const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`
  if (state === 'passed') return 'Your exam date has passed. Change it to fit the plan to a new one.'
  if (state === 'today') return 'Your exam is today. Good luck.'
  if (state === 'late') return 'Your start date is on or after your exam date. Change one of them.'
  if (left === 0) return null
  const begin = starts ? `Your plan starts on ${dayName(starts)}. ` : ''
  // With a pace of their own, a learner's day and a plan day are not the same thing.
  const size = needs === null ? '' : `A plan day is about ${dayHours} hours of study. `
  if (available === null) return needs === null ? begin || null : `${begin}${size}At your pace, the ${days(left)} left take about ${days(needs)}.`
  const room = available === 0 ? 'less than one' : `${available}`
  if (state === 'short') return `${begin}${size}This does not fit. Even shortened, ${days(left)} of the plan are left, and before your exam you have time for ${room}. Move the exam or add study time, or you will miss topics. A mock exam now shows what to work on first.`
  if (state === 'shorter') return `${begin}${size}The plan is shortened to fit: ${days(left)} left, with extra tasks left out where needed. Every exam objective stays in.`
  return `${begin}${size}${days(left)} of the plan left. Before your exam you have time for ${room}.`
}

/** A date box. While a year is being typed it passes through years such as 0002, which are not sent on. */
function DateBox({ value, change }: { value: string; change: (date: string) => void }) {
  const [typed, setTyped] = useState(value)
  useEffect(() => setTyped(value), [value])
  return (
    <input type="date" value={typed} onChange={(e) => {
      const date = e.target.value
      setTyped(date)
      if (!date || date >= '2000') change(date)
    }} />
  )
}

/** The learner's own dates and study time. They are settings, shown here where they matter. */
function Dates({ saved }: { saved: () => void }) {
  const { prefs, set, saved: written } = usePrefs()
  const change = (patch: Partial<typeof prefs>) => {
    set(patch)
    // The server fits the plan, so it is asked again once the choice has reached it.
    setTimeout(() => void written().then(saved), 0)
  }
  return (
    <Fold id="study-dates" title={prefs.examDate ? `Exam on ${dayName(prefs.examDate)}` : 'Set your exam date and study time'} titleClassName="text-sm">
      <div className="flex flex-wrap gap-x-5 gap-y-2 py-2 text-sm">
        <label className="flex flex-col">Start date<DateBox value={prefs.studyStart} change={(studyStart) => change({ studyStart })} /></label>
        <label className="flex flex-col">Exam date, if you have one<DateBox value={prefs.examDate} change={(examDate) => change({ examDate })} /></label>
        <label className="flex flex-col">Hours a day<input type="number" min={0} max={16} step={0.5} className="w-24" value={prefs.studyHours || ''}
          onChange={(e) => change({ studyHours: Math.min(16, Math.max(0, Math.round(Number(e.target.value) * 2) / 2)) })} /></label>
        <label className="flex flex-col">Days a week<input type="number" min={1} max={7} step={1} className="w-24" value={prefs.studyDays}
          onChange={(e) => change({ studyDays: Math.min(7, Math.max(1, Math.round(Number(e.target.value)) || 7)) })} /></label>
      </div>
    </Fold>
  )
}

/** The RHCSA study track: today's plan, the blind retries that are due, how far each topic is and the mock exams. */
export default function RhcsaTrack({ exercises, attempts }: { exercises: Exercise[]; attempts: Attempt[] }) {
  const { data: track, error, reload } = useApi<Track>('/api/rhcsa')
  const { data: lessons } = useApi<LessonList>('/api/lessons')
  if (!track || !lessons) return <Loading error={error} />

  const all = exercises.filter((e) => e.category === 'RHCSA')
  const tasks = all.filter((e) => !isExam(e))
  const sat = (id: string) => attempts.filter((a) => a.exerciseId === id && a.status === 'completed')
  const openAttempt = (id: string) => attempts.find((a) => a.exerciseId === id && (a.status === 'active' || a.status === 'paused'))

  const itemsOf = (day: PlanDay): Item[] => [
    ...(day.lessons ?? []).flatMap((id): Item[] => {
      const l = lessons.lessons.find((x) => x.id === id)
      return l ? [{ id, kind: 'Read', title: l.title, to: `/learn/${id}`, done: l.completed }] : []
    }),
    // A mock exam comes before the day's tasks, while the learner is fresh.
    ...all.filter((e) => e.id === day.exam && !e.comingSoon).map((e): Item => ({ id: e.id, kind: 'Take', title: e.title, to: '#mock-exams', done: sat(e.id).length > 0 })),
    ...(day.tasks ?? []).flatMap((id): Item[] => {
      const e = tasks.find((x) => x.id === id), open = openAttempt(id)
      return e ? [{ id, kind: 'Do', title: e.title, to: open ? `/attempts/${open.id}` : taskLink(id), done: e.solved, level: e.difficulty }] : []
    }),
  ]
  // The plan goes by what is done, not by the calendar: the day is the first one with something left.
  const days = track.days.map(itemsOf)
  const at = days.findIndex((items) => items.some((i) => !i.done))
  const today = track.days[at]
  const next = days[at]?.find((i) => !i.done)
  const retries = track.retries.flatMap((id) => tasks.find((e) => e.id === id) ?? [])
  const due = track.due.flatMap((id) => tasks.find((e) => e.id === id) ?? [])
  const weak = track.weak.flatMap((id) => tasks.find((e) => e.id === id) ?? [])
  const marks = new Map(track.marks.map((m) => [m.id, m.mark]))
  const pace = paceText(track.pace)
  const taskRow = (e: Exercise) => (
    <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-1.5">
      <Link to={openAttempt(e.id) ? `/attempts/${openAttempt(e.id)!.id}` : taskLink(e.id)} className="link">{e.title}</Link>
      {step(e.difficulty)}
    </li>
  )
  // Within a step the tasks follow the plan, so a topic never offers one before its lesson's turn. Tasks outside the plan come last.
  const planned = track.days.flatMap((day) => day.tasks ?? [])
  const turn = (id: string) => planned.includes(id) ? planned.indexOf(id) : planned.length
  const topics = TOPICS.map(([area, name]) => ({ name, list: tasks.filter((e) => e.id.split('-')[1] === area)
    .sort((a, b) => a.difficulty - b.difficulty || turn(a.id) - turn(b.id)) }))
    .filter((t) => t.list.length > 0)

  return (
    <div className="space-y-12">
      <Sheet aria-labelledby="plan-title" stub={next && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button asChild size="lg"><Link to={next.to}>Do this next</Link></Button>
          <span className="min-w-0 text-sm text-muted">{next.title}</span>
        </div>
      )}>
        <p className="label text-accent">{today ? `RHCSA study plan, day ${at + 1} of ${days.length}` : 'RHCSA study plan'}</p>
        <h2 id="plan-title" className="mt-2 font-serif text-3xl leading-tight font-semibold">
          {today?.title ?? (track.days.length ? 'Every day of the plan is done' : 'The study plan is not written yet')}
        </h2>
        {pace && <p className={cn('mt-2 text-sm', track.pace.state === 'short' || track.pace.state === 'late' ? 'note [--note:var(--warn)]' : 'text-muted')} role="status">{pace}</p>}
        {today?.note && <p className="reading mt-3">{today.note}</p>}
        {!today && !track.days.length && <p className="mt-3 text-muted">All the tasks are listed by topic below.</p>}
        {today && (
          <ol className="my-4 divide-y divide-line border-y border-line">
            {days[at].map((item) => (
              <li key={item.kind + item.id} className="grid grid-cols-[1.25rem_3rem_minmax(0,1fr)] items-baseline gap-x-2 py-2 sm:grid-cols-[1.25rem_3rem_minmax(0,1fr)_auto]">
                {item.done ? <Check size={15} strokeWidth={3} aria-label="Done" className="self-center text-good" /> : <span />}
                <span className="text-sm text-muted">{item.kind}</span>
                <Link to={item.to} className={cn('link', item.done && 'text-muted')}>{item.title}</Link>
                {item.level && <span className="col-start-3 sm:col-start-4">{step(item.level)}</span>}
              </li>
            ))}
          </ol>
        )}
        <Dates saved={reload} />
      </Sheet>

      {retries.length > 0 && (
        <Block title="Try again without help">
          <p className="mb-1 text-sm text-muted">Missed last time. Solve it again from memory, man pages and --help. No AI, hints or walkthrough.</p>
          <ul>{retries.map(taskRow)}</ul>
        </Block>
      )}

      {due.length > 0 && (
        <Block title="Due again">
          <p className="mb-1 text-sm text-muted">You solved these before. Do them again without help, so they stay with you.</p>
          <ul>{due.map(taskRow)}</ul>
        </Block>
      )}

      {weak.length > 0 && (
        <Block title="Weak in your last mock exam">
          <p className="mb-1 text-sm text-muted">A task from each area you missed, three at a time. Solving one clears its area.</p>
          <ul>{weak.map(taskRow)}</ul>
        </Block>
      )}

      {topics.length > 0 && (
        <Block title="Topics">
          <p className="mb-1 text-sm text-muted">Each line has four parts: guided, on your own, exam level and beyond the exam. It fills as you solve the tasks. Open a topic to see them all.</p>
          <ul className="divide-y divide-line">
            {topics.map(({ name, list }) => <Topic key={name} name={name} list={list} marks={marks} />)}
          </ul>
        </Block>
      )}

      <Exams list={all.filter(isExam).sort((a, b) => a.id.localeCompare(b.id))} sat={sat} open={openAttempt} />
    </div>
  )
}

const MARKS = {
  help: 'Solved with help',
  alone: 'Solved alone',
  later: 'Solved alone again on a later day',
}

/** A topic as one line in four parts, a part for each step and as long as its number of tasks. It opens to the tasks. */
function Topic({ name, list, marks }: { name: string; list: Exercise[]; marks: Map<string, keyof typeof MARKS> }) {
  const solved = list.filter((e) => e.solved).length
  const next = list.find((e) => !e.solved)
  const steps = STEPS.map((says, i) => ({ says, tasks: list.filter((e) => e.difficulty === i + 1) })).filter((s) => s.tasks.length)
  return (
    <li className="py-3">
      <details className="group/fold peer">
        <summary className="grid cursor-pointer list-none grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 py-1 hover:text-accent sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,14rem)_4.5rem] [&::-webkit-details-marker]:hidden">
          <Chevron />
          <b>{name}</b>
          <span aria-hidden className="step-line max-sm:order-last max-sm:col-span-full">
            {steps.map(({ says, tasks }) => (
              <span key={says} style={{ flexGrow: tasks.length }}><span style={{ width: `${(tasks.filter((e) => e.solved).length / tasks.length) * 100}%` }} /></span>
            ))}
          </span>
          <span className="text-right text-sm text-muted tabular-nums">{solved} of {list.length}<span className="sr-only"> solved</span></span>
        </summary>
        <div className="space-y-4 pt-2 pb-3 pl-6">
          {steps.map(({ says, tasks }) => (
            <section key={says} aria-label={`${name}: ${says}`}>
              <p className="label">{says}</p>
              <ul>
                {tasks.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-1">
                    <Link to={taskLink(e.id)} className="link">{e.title}</Link>
                    {e.solved && <span className="inline-flex items-center gap-1 text-sm text-good"><Check size={14} strokeWidth={3} aria-hidden />{MARKS[marks.get(e.id) ?? 'help']}</span>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </details>
      {next && <p className="pl-6 text-sm text-muted peer-open:hidden">Next: <Link to={taskLink(next.id)} className="link">{next.title}</Link></p>}
    </li>
  )
}

/** The mock exams. Starting one starts its clock at once, so it asks first. */
function Exams({ list, sat, open }: { list: Exercise[]; sat: (id: string) => Attempt[]; open: (id: string) => Attempt | undefined }) {
  const navigate = useNavigate()
  const start = async (id: string) => {
    const attempt = await post<Attempt>('/api/attempts', { exerciseId: id })
    navigate(`/attempts/${attempt.id}`)
  }
  /** The most tasks passed in one go. */
  const best = (id: string) => sat(id).flatMap((a) => a.exam ? [{ passed: a.exam.tasks.filter((t) => t.passed).length, of: a.exam.tasks.length }] : [])
    .sort((a, b) => b.passed - a.passed)[0]
  return (
    <div id="mock-exams">
      <Block title="Mock exams">
        {list.length === 0 && <p className="text-muted">No mock exam yet.</p>}
        <ul>
          {list.map((e) => {
            const running = open(e.id), result = best(e.id)
            return (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2">
                <span>
                  <b>{e.title}</b>
                  <span className="block text-sm text-muted">{running ? 'In progress, the clock is running' : result ? `Best: ${result.passed} of ${result.of} tasks` : e.comingSoon ? 'Coming soon. Its tasks are still being checked.' : 'Not taken yet'}</span>
                </span>
                {running ? <Button asChild size="sm"><Link to={`/attempts/${running.id}`}>Go back to it</Link></Button> : !e.comingSoon && (
                  <ConfirmButton size="sm" title={`Start ${e.title}?`} description={`You have ${e.estimatedMinutes} minutes. The clock starts at once and does not stop. There are no hints and no AI until it ends.`}
                    confirm="Start the clock" action={() => start(e.id)}>{result ? 'Take it again' : 'Start'}</ConfirmButton>
                )}
              </li>
            )
          })}
        </ul>
      </Block>
    </div>
  )
}
