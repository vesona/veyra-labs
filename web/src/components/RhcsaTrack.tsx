import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { post, useApi, type Attempt, type Exercise } from '../lib/api'
import type { LessonList } from '../lib/lessons'
import ConfirmButton from './ConfirmButton'
import { usePrefs } from '../lib/prefs'
import { Fold } from './disclosure'
import { Block, Button, Loading, cn } from './ui'

type PlanDay = { title: string; lessons?: string[]; tasks?: string[]; exam?: string; note?: string }
type Pace = { left: number; available: number | null; state: '' | 'shorter' | 'short' | 'passed'; starts: string | null }
type Track = { days: PlanDay[]; retries: string[]; due: string[]; marks: { id: string; mark: 'help' | 'alone' | 'later' }[]; weak: string[]; pace: Pace }
/** One thing on a day's list: read, do or take. */
type Item = { id: string; kind: 'Read' | 'Do' | 'Take'; title: string; to: string; done: boolean; level?: number }

/** The topics of the track, in the order of the exam objectives. The second part of a task's id names its topic. */
const TOPICS: [string, string][] = [
  ['tools', 'Essential tools'], ['docs', 'Documentation'], ['scripts', 'Shell scripts'], ['systems', 'Running systems and boot'], ['storage', 'Storage'],
  ['files', 'File systems'], ['software', 'Software'], ['deploy', 'Deploy and maintain'], ['network', 'Networking'],
  ['users', 'Users and groups'], ['security', 'Security and SELinux'],
]

/** What the difficulty of an RHCSA task means: its step within the topic. */
const STEPS = ['Guided', 'On your own', 'Exam level', 'Beyond the exam']
const step = (level: number) => <span className="text-sm text-muted">Step {level}: {STEPS[level - 1]}</span>

const isExam = (e: Exercise) => e.id.startsWith('rhcsa-exam-')
const taskLink = (id: string) => `/problems?start=${id}`

/** A date as the learner reads it, from year-month-day. */
const dayName = (date: string) => new Date(`${date}T12:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })

/** What the learner's dates and hours mean for the plan, said plainly. Nothing when there is nothing to say. */
function paceText({ left, available, state, starts }: Pace) {
  const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`
  if (state === 'passed') return 'Your exam date has passed. Change it to fit the plan to a new one.'
  const begin = starts ? `Your plan starts on ${dayName(starts)}. ` : ''
  if (available === null) return begin || null
  if (state === 'short') return `${begin}There is not enough time. The shortened plan still needs ${days(left)}, and you have time for ${available} before the exam. Move the exam, study more hours a day, or expect to miss topics.`
  if (state === 'shorter') return `${begin}The plan is shortened to fit: ${days(left)} left, with some extra tasks left out. Every exam objective stays in.`
  return `${begin}The plan fits. It needs ${days(left)}, and you have time for ${available} before the exam.`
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

/** The learner's own dates and hours. They are settings, shown here where they matter. */
function Dates({ saved }: { saved: () => void }) {
  const { prefs, set, saved: written } = usePrefs()
  const change = (patch: Partial<typeof prefs>) => {
    set(patch)
    // The server fits the plan, so it is asked again once the choice has reached it.
    setTimeout(() => void written().then(saved), 0)
  }
  return (
    <Fold id="study-dates" title={prefs.examDate ? `Exam on ${dayName(prefs.examDate)}` : 'Set your exam date and hours'} titleClassName="text-sm">
      <div className="flex flex-wrap gap-x-5 gap-y-2 py-2 text-sm">
        <label className="flex flex-col">Start date<DateBox value={prefs.studyStart} change={(studyStart) => change({ studyStart })} /></label>
        <label className="flex flex-col">Exam date, if you have one<DateBox value={prefs.examDate} change={(examDate) => change({ examDate })} /></label>
        <label className="flex flex-col">Hours a day<input type="number" min={0} max={16} step={0.5} className="w-24" value={prefs.studyHours || ''}
          onChange={(e) => change({ studyHours: Math.min(16, Math.max(0, Math.round(Number(e.target.value) * 2) / 2)) })} /></label>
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
    ...(day.tasks ?? []).flatMap((id): Item[] => {
      const e = tasks.find((x) => x.id === id), open = openAttempt(id)
      return e ? [{ id, kind: 'Do', title: e.title, to: open ? `/attempts/${open.id}` : taskLink(id), done: e.solved, level: e.difficulty }] : []
    }),
    ...all.filter((e) => e.id === day.exam).map((e): Item => ({ id: e.id, kind: 'Take', title: e.title, to: '#mock-exams', done: sat(e.id).length > 0 })),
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
  const topics = TOPICS.map(([area, name]) => ({ name, list: tasks.filter((e) => e.id.split('-')[1] === area).sort((a, b) => a.difficulty - b.difficulty) }))
    .filter((t) => t.list.length > 0)

  return (
    <div className="space-y-12">
      <article aria-labelledby="plan-title">
        <p className="label text-accent">{today ? `RHCSA study plan, day ${at + 1} of ${days.length}` : 'RHCSA study plan'}</p>
        <h2 id="plan-title" className="mt-2 font-serif text-3xl leading-tight font-semibold">
          {today?.title ?? (track.days.length ? 'Every day of the plan is done' : 'The study plan is not written yet')}
        </h2>
        {pace && <p className={cn('mt-2 text-sm', track.pace.state === 'short' ? 'note [--note:var(--warn)]' : 'text-muted')} role="status">{pace}</p>}
        <div className="mt-1"><Dates saved={reload} /></div>
        {today?.note && <p className="reading mt-3">{today.note}</p>}
        {!today && !track.days.length && <p className="mt-3 text-muted">All the tasks are listed by topic below.</p>}
        {today && (
          <ol className="mt-4 divide-y divide-line border-y border-line">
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
        {next && <Button asChild size="lg" className="mt-4"><Link to={next.to}>Do this next</Link></Button>}
      </article>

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
          <p className="mb-1 text-sm text-muted">Each square is a task, numbered by its step: 1 guided, 2 on your own, 3 exam level, 4 beyond the exam. A dashed green square was solved with help, a solid one alone, and a filled one alone again on a later day.</p>
          <ul className="divide-y divide-line">
            {topics.map(({ name, list }) => <Topic key={name} name={name} list={list} marks={marks} />)}
          </ul>
        </Block>
      )}

      <Exams list={all.filter(isExam)} sat={sat} open={openAttempt} />
    </div>
  )
}

const SQUARES = {
  help: { says: 'solved with help', look: 'border-dashed border-good text-good' },
  alone: { says: 'solved alone', look: 'border-good text-good' },
  later: { says: 'solved alone again on a later day', look: 'border-good bg-good font-semibold text-surface' },
}

/** A topic's tasks by step, from guided to beyond the exam. It opens to its next task. */
function Topic({ name, list, marks }: { name: string; list: Exercise[]; marks: Map<string, keyof typeof SQUARES> }) {
  const solved = list.filter((e) => e.solved).length
  const next = list.find((e) => !e.solved)
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1.5 py-3">
      <span>
        <b>{name}</b>
        {next && <span className="block text-sm text-muted">Next: <Link to={taskLink(next.id)} className="link">{next.title}</Link></span>}
      </span>
      <ul className="order-last col-span-2 flex flex-wrap gap-1" aria-label={`${name}, tasks by step`}>
        {list.map((e) => {
          const mark = marks.get(e.id) ?? (e.solved ? 'help' : undefined)
          const state = mark ? SQUARES[mark].says : 'not solved'
          return (
            <li key={e.id}>
              <Link to={taskLink(e.id)} title={`Step ${e.difficulty} of 4: ${e.title}, ${state}`}
                aria-label={`Step ${e.difficulty}: ${e.title}, ${state}`}
                className={cn('grid h-6 w-6 place-items-center border text-xs', mark ? SQUARES[mark].look : 'border-rule text-muted')}>
                {e.difficulty}
              </Link>
            </li>
          )
        })}
      </ul>
      <span className="text-right text-sm text-muted tabular-nums">{solved} of {list.length}</span>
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
                  <span className="block text-sm text-muted">{running ? 'In progress, the clock is running' : result ? `Best: ${result.passed} of ${result.of} tasks` : 'Not taken yet'}</span>
                </span>
                {running ? <Button asChild size="sm"><Link to={`/attempts/${running.id}`}>Go back to it</Link></Button> : (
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
