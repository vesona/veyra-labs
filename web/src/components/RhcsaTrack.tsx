import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { post, useApi, type Attempt, type Exercise } from '../lib/api'
import type { LessonSummary } from '../lib/lessons'
import ConfirmButton from './ConfirmButton'
import { usePrefs } from '../lib/prefs'
import { MARKS, type TaskMark } from '../lib/returns'
import { isExam, TOPICS } from '../lib/rhcsa'
import { Chevron, Fold } from './disclosure'
import type { Coming } from './TodayFrame'
import { Note, Block, Button, Section } from './ui'

export type PlanDay = { title: string; lessons?: string[]; tasks?: string[]; exam?: string; note?: string }
type Pace = {
  left: number; available: number | null; state: '' | 'shorter' | 'short' | 'late' | 'review' | 'today' | 'passed'
  starts: string | null; needs: number | null; dayHours: number; review: number; reviewDay: number; joined: number
}
type Track = { days: PlanDay[]; retries: string[]; due: string[]; marks: TaskMark[]; weak: string[]; pace: Pace }
/** What the difficulty of an RHCSA task means: its step within the topic. */
const STEPS = ['Guided', 'On your own', 'Exam level', 'Beyond the exam']
const step = (level: number) => `Step ${level}: ${STEPS[level - 1]}`

const taskLink = (id: string) => `/problems?start=${id}`

/** A date as the learner reads it, from year-month-day. */
const dayName = (date: string) => new Date(`${date}T12:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })

/** What the learner's dates and time mean for the plan, said plainly. Nothing when there is nothing to say. */
function paceText({ left, available, state, starts, needs, dayHours, review, joined }: Pace) {
  const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`
  if (state === 'passed') return 'Your exam date has passed. Change it to fit the plan to a new one.'
  if (state === 'today') return 'Your exam is today. Good luck.'
  if (state === 'late') return 'Your start date is on or after your exam date. Change one of them.'
  if (state === 'review') {
    const open = left === 0 ? '' : ` ${left === 1 ? '1 day of the plan is' : `${left} days of the plan are`} not done. Turn review days off to see ${left === 1 ? 'it' : 'them'}.`
    return `Nothing new is planned on review days.${open}`
  }
  if (left === 0) return null
  const begin = starts ? `Your plan starts on ${dayName(starts)}. ` : ''
  // With a pace of their own, a learner's day and a plan day are not the same thing.
  const size = needs === null ? '' : `A plan day is about ${dayHours} hours of study. `
  if (available === null) return needs === null ? begin || null : `${begin}${size}At your pace, the ${days(left)} left take about ${days(needs)}.`
  const room = available === 0 ? 'less than one' : `${available}`
  // With review days, the time for new work ends where they begin.
  const end = review === 0 ? 'your exam' : review === 1 ? 'your review day' : `your ${review} review days`
  const fewer = review === 0 ? 'Move' : 'Use fewer review days, move'
  if (state === 'short') return `${begin}${size}This does not fit. Even shortened, ${days(left)} of the plan are left, and before ${end} you have time for ${room}. ${fewer} the exam or add study time, or you will miss topics. A mock exam now shows what to work on first.`
  // Joined days change the total in "Day 1 of 15", so the reason is said.
  const fit = joined ? `the plan joins some of its days, which makes it ${days(joined)} shorter, and leaves out extra tasks` : 'the plan leaves out extra tasks'
  if (state === 'shorter') return `${begin}${size}To fit before ${end}, ${fit} where needed. Every exam objective stays in. Plan days left: ${left}.`
  return `${begin}${size}${days(left)} of the plan left. Before ${end} you have time for ${room}.`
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
      {/* Two to a row, so no box is left on a line of its own. One to a row where two would cut a date short. */}
      <div className="grid max-w-md grid-cols-1 items-end gap-x-4 gap-y-2 py-2 text-sm min-[360px]:grid-cols-2">
        <label className="flex min-w-0 flex-col">Start date<DateBox value={prefs.studyStart} change={(studyStart) => change({ studyStart })} /></label>
        <label className="flex min-w-0 flex-col">Exam date<DateBox value={prefs.examDate} change={(examDate) => change({ examDate })} /></label>
        <label className="flex min-w-0 flex-col">Hours a day<input type="number" min={0} max={16} step={0.5} value={prefs.studyHours || ''}
          onChange={(e) => change({ studyHours: Math.min(16, Math.max(0, Math.round(Number(e.target.value) * 2) / 2)) })} /></label>
        <label className="flex min-w-0 flex-col">Days a week<input type="number" min={1} max={7} step={1} value={prefs.studyDays}
          onChange={(e) => change({ studyDays: Math.min(7, Math.max(1, Math.round(Number(e.target.value)) || 7)) })} /></label>
      </div>
      {/* Words and the number box in plain lines of text, so that they share one baseline. */}
      <div className="flex flex-wrap items-baseline gap-x-6 gap-y-2 pb-2 text-sm">
        <label>
          <input type="checkbox" className="mr-2 align-[-0.125em]" checked={prefs.studyReview} onChange={(e) => change({ studyReview: e.target.checked })} />
          Keep review days before the exam
        </label>
        {prefs.studyReview && <label className="whitespace-nowrap">How many<input type="number" min={1} max={14} step={1} className="ml-2" style={{ width: '4.5rem' }} value={prefs.studyReviewDays}
          onChange={(e) => change({ studyReviewDays: Math.min(14, Math.max(1, Math.round(Number(e.target.value)) || 2)) })} /></label>}
        {prefs.studyReview && !prefs.examDate && <p className="text-muted">Set an exam date to use them.</p>}
      </div>
    </Fold>
  )
}

/** What one day or step of a plan holds: its lessons, then perhaps a mock exam, then its tasks. */
export function dayItems(day: PlanDay, lessons: LessonSummary[], tasks: Exercise[], linkOf: (id: string) => string,
  note: (task: Exercise) => Coming['note'], exams: Exercise[] = [], sat: (id: string) => Attempt[] = () => []): Coming[] {
  return [
    ...(day.lessons ?? []).flatMap((id): Coming[] => {
      const l = lessons.find((x) => x.id === id)
      return l ? [{ id, kind: 'Read', title: l.title, to: `/learn/${id}`, done: l.completed, marked: l.marked, note: 'Lesson' }] : []
    }),
    // A mock exam comes before the day's tasks, while the learner is fresh.
    ...exams.map((e): Coming => ({ id: e.id, kind: 'Take', title: e.title, to: '#mock-exams', done: sat(e.id).length > 0 })),
    ...(day.tasks ?? []).flatMap((id): Coming[] => {
      const e = tasks.find((x) => x.id === id)
      return e ? [{ id, kind: 'Do', title: e.title, to: linkOf(id), done: e.solved, note: note(e) }] : []
    }),
  ]
}

/** The study plan put in order: today's list, the next thing on it, and what is to be done again. */
export function useRhcsa(on: boolean, exercises: Exercise[] | undefined, attempts: Attempt[] | undefined, lessons: LessonSummary[] | undefined) {
  const { data: track, reload } = useApi<Track>(on ? '/api/rhcsa' : null)
  if (!track || !exercises || !attempts || !lessons) return undefined
  const all = exercises.filter((e) => e.category === 'RHCSA')
  const tasks = all.filter((e) => !isExam(e.id))
  const sat = (id: string) => attempts.filter((a) => a.exerciseId === id && a.status === 'completed')
  const openAttempt = (id: string) => attempts.find((a) => a.exerciseId === id && (a.status === 'active' || a.status === 'paused'))
  const linkOf = (id: string) => openAttempt(id) ? `/attempts/${openAttempt(id)!.id}` : taskLink(id)

  const itemsOf = (day: PlanDay) => dayItems(day, lessons, tasks, linkOf, (e) => step(e.difficulty), all.filter((e) => e.id === day.exam && !e.comingSoon), sat)
  // The plan goes by what is done, not by the calendar: the day is the first one with something left.
  const days = track.days.map(itemsOf)
  const at = days.findIndex((items) => items.some((i) => !i.done))
  const reviewing = track.pace.reviewDay > 0
  // The short reason is for the day's list, where each row has little room.
  const again = (ids: string[], why: string, short: string) => ids.flatMap((id) => {
    const e = tasks.find((x) => x.id === id)
    return e ? [{ id, title: e.title, to: linkOf(id), why, short }] : []
  })
  // One task is asked for once, for its first reason.
  const redo = [
    ...again(track.retries, 'missed last time', 'missed last time'),
    ...again(track.due, 'solved before, due again', 'solved before'),
    ...again(track.weak, 'weak in your last mock exam', 'weak area'),
  ].filter((e, i, list) => list.findIndex((x) => x.id === e.id) === i)
  // A review day has no plan day: its list is what is to be done again.
  const items: Coming[] = reviewing ? redo.map((e) => ({ id: e.id, kind: 'Do', title: e.title, to: e.to, note: e.short })) : days[at] ?? []
  return {
    day: reviewing ? undefined : track.days[at] as PlanDay | undefined, number: at + 1, of: days.length, items, next: items.find((i) => !i.done), pace: track.pace, reload,
    reviewing, again: reviewing ? [] : redo,
    exams: all.filter((e) => isExam(e.id)).sort((a, b) => a.id.localeCompare(b.id)), sat, openAttempt,
  }
}

/** What the plan says of the day and of the time left, with the dates it goes by. */
export function PlanPace({ note, pace, saved }: { note?: string; pace: Pace; saved: () => void }) {
  const text = paceText(pace)
  return (
    <div className="mt-3">
      {note && <p className="reading">{note}</p>}
      {text && (pace.state === 'short' || pace.state === 'late'
        ? <Note role="status" tone="warn" className="mt-2 text-sm">{text}</Note>
        : <p role="status" className="mt-2 text-sm text-muted">{text}</p>)}
      <Dates saved={saved} />
    </div>
  )
}

/** Every topic of the exam with its tasks, step by step. On Progress. */
export function RhcsaTopics() {
  const { data: track } = useApi<Track>('/api/rhcsa')
  const { data: exercises } = useApi<Exercise[]>('/api/exercises')
  if (!track || !exercises) return null
  const tasks = exercises.filter((e) => e.category === 'RHCSA' && !isExam(e.id))
  const marks = new Map(track.marks.map((m) => [m.id, m.mark]))
  // Within a step the tasks follow the plan, so a topic never offers one before its lesson's turn. Tasks outside the plan come last.
  const planned = track.days.flatMap((day) => day.tasks ?? [])
  const turn = (id: string) => planned.includes(id) ? planned.indexOf(id) : planned.length
  const topics = TOPICS.map(([area, name]) => ({ name, list: tasks.filter((e) => e.id.split('-')[1] === area)
    .sort((a, b) => a.difficulty - b.difficulty || turn(a.id) - turn(b.id)) }))
    .filter((t) => t.list.length > 0)
  return (
    <Section id="exam-topics" title="RHCSA exam topics" aside="Each line has four parts: guided, on your own, exam level and beyond the exam.">
      <ul className="divide-y divide-line">
        {topics.map(({ name, list }) => <Topic key={name} name={name} list={list} marks={marks} />)}
      </ul>
    </Section>
  )
}

/** A topic as one line in four parts, a part for each step and as long as its number of tasks. It opens to the tasks. */
function Topic({ name, list, marks }: { name: string; list: Exercise[]; marks: Map<string, TaskMark['mark']> }) {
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
                  <li key={e.id} className="pairs py-1">
                    <span className="paired">
                      <Link to={taskLink(e.id)} className="link justify-self-start">{e.title}</Link>
                      {e.solved && <span className="inline-flex items-center gap-1 text-sm text-good"><Check size={14} strokeWidth={3} aria-hidden />{MARKS[marks.get(e.id) ?? 'help']}</span>}
                    </span>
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
export function Exams({ list, sat, open }: { list: Exercise[]; sat: (id: string) => Attempt[]; open: (id: string) => Attempt | undefined }) {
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
              <li key={e.id} className="flex items-center justify-between gap-x-4 py-2">
                <span className="min-w-0">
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
