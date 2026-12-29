import { Check } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { post, useApi, type Attempt, type Exercise } from '../lib/api'
import type { LessonList } from '../lib/lessons'
import ConfirmButton from './ConfirmButton'
import { Block, Button, Loading, cn } from './ui'

type PlanDay = { title: string; lessons?: string[]; tasks?: string[]; exam?: string; note?: string }
type Track = { days: PlanDay[]; retries: string[] }
/** One thing on a day's list: read, do or sit. */
type Item = { id: string; kind: 'Read' | 'Do' | 'Sit'; title: string; to: string; done: boolean; level?: number }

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

/** The RHCSA study track: today's plan, the blind retries that are due, how far each topic is and the mock exams. */
export default function RhcsaTrack({ exercises, attempts }: { exercises: Exercise[]; attempts: Attempt[] }) {
  const { data: track, error } = useApi<Track>('/api/rhcsa')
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
    ...all.filter((e) => e.id === day.exam).map((e): Item => ({ id: e.id, kind: 'Sit', title: e.title, to: '#mock-exams', done: sat(e.id).length > 0 })),
  ]
  // The plan goes by what is done, not by the calendar: the day is the first one with something left.
  const days = track.days.map(itemsOf)
  const at = days.findIndex((items) => items.some((i) => !i.done))
  const today = track.days[at]
  const next = days[at]?.find((i) => !i.done)
  const retries = track.retries.flatMap((id) => tasks.find((e) => e.id === id) ?? [])
  const topics = TOPICS.map(([area, name]) => ({ name, list: tasks.filter((e) => e.id.split('-')[1] === area).sort((a, b) => a.difficulty - b.difficulty) }))
    .filter((t) => t.list.length > 0)

  return (
    <div className="space-y-12">
      <article aria-labelledby="plan-title">
        <p className="label text-accent">{today ? `RHCSA study plan, day ${at + 1} of ${days.length}` : 'RHCSA study plan'}</p>
        <h2 id="plan-title" className="mt-2 font-serif text-3xl leading-tight font-semibold">
          {today?.title ?? (track.days.length ? 'Every day of the plan is done' : 'The study plan is not written yet')}
        </h2>
        {today?.note && <p className="reading mt-3">{today.note}</p>}
        {!today && !track.days.length && <p className="mt-3 text-muted">The topics below have the tasks there are.</p>}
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
        <Block title="Blind retry due">
          <p className="mb-1 text-sm text-muted">Missed last time. Solve it again from memory, man pages and --help. No AI, hints or walkthrough.</p>
          <ul>
            {retries.map((e) => (
              <li key={e.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-1.5">
                <Link to={openAttempt(e.id) ? `/attempts/${openAttempt(e.id)!.id}` : taskLink(e.id)} className="link">{e.title}</Link>
                {step(e.difficulty)}
              </li>
            ))}
          </ul>
        </Block>
      )}

      {topics.length > 0 && (
        <Block title="Topics">
          <p className="mb-1 text-sm text-muted">Each square is a task, numbered by its step: 1 guided, 2 on your own, 3 exam level, 4 beyond the exam.</p>
          <ul className="divide-y divide-line">
            {topics.map(({ name, list }) => <Topic key={name} name={name} list={list} />)}
          </ul>
        </Block>
      )}

      <Exams list={all.filter(isExam)} sat={sat} open={openAttempt} />
    </div>
  )
}

/** A topic's tasks by step, from guided to beyond the exam. It opens to its next task. */
function Topic({ name, list }: { name: string; list: Exercise[] }) {
  const solved = list.filter((e) => e.solved).length
  const next = list.find((e) => !e.solved)
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1.5 py-3">
      <span>
        <b>{name}</b>
        {next && <span className="block text-sm text-muted">Next: <Link to={taskLink(next.id)} className="link">{next.title}</Link></span>}
      </span>
      <span className="order-last col-span-2 flex flex-wrap gap-1" role="list" aria-label={`${name}, tasks by step`}>
        {list.map((e) => (
          <Link key={e.id} role="listitem" to={taskLink(e.id)} title={`Step ${e.difficulty} of 4: ${e.title}${e.solved ? ', solved' : ''}`}
            aria-label={`Step ${e.difficulty}: ${e.title}, ${e.solved ? 'solved' : 'not solved'}`}
            className={cn('grid h-6 w-6 place-items-center border text-xs', e.solved ? 'border-good bg-good/15 text-good' : 'border-rule text-muted')}>
            {e.difficulty}
          </Link>
        ))}
      </span>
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
  /** The most tasks passed in one sitting. */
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
                  <span className="block text-sm text-muted">{running ? 'In progress, the clock is running' : result ? `Best: ${result.passed} of ${result.of} tasks` : 'Not sat yet'}</span>
                </span>
                {running ? <Button asChild size="sm"><Link to={`/attempts/${running.id}`}>Go back to it</Link></Button> : (
                  <ConfirmButton size="sm" title={`Start ${e.title}?`} description="The clock starts at once and does not stop. There are no hints and no AI until it ends."
                    confirm="Start the clock" action={() => start(e.id)}>{result ? 'Sit it again' : 'Start'}</ConfirmButton>
                )}
              </li>
            )
          })}
        </ul>
      </Block>
    </div>
  )
}
