import type { ReactNode } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { carried } from '../lib/morph'
import { useRemembered } from '../lib/remember'
import { difficultyName, skillName, useApi, type Dashboard, type Exercise } from '../lib/api'
import type { LessonList, LessonSummary } from '../lib/lessons'
import { jobList, type ListedJob } from '../lib/jobList'
import { ROW_MARKS, useMarks } from '../lib/returns'
import { jobs as serverJobs } from '../winserver/jobs'
import { jobId } from '../winserver/saved'
import { NeedsLabel } from './Needs'
import MoreDelete from './MoreDelete'
import ListAndSheet, { RowStatus, useWide, type Row } from './ListAndSheet'
import { stateOf } from './Ports'
import Sheet from './Sheet'
import AtHand from './AtHand'
import { Task } from './Prose'
import { isRhcsa, topicName } from '../lib/rhcsa'
import { Button, Difficulty, Title } from './ui'

/** What a problem is about. Every RHCSA task is in one category, so there the exam topic says more. */
export const about = (e: Exercise) => isRhcsa(e.id) ? topicName(e.id.split('-')[1]) : e.category

/** One or two unsolved tickets to take next, each with why. */
function suggestions(all: Exercise[], lessons: LessonSummary[], dashboard?: Dashboard) {
  const step = dashboard?.path?.step
  const instead = dashboard?.path?.instead
  const next = dashboard?.next
  // The RHCSA study plan has an order of its own, so only its next task is suggested.
  const planned = [step, instead].find((s) => s?.kind === 'problem' && s.id.startsWith('rhcsa-'))
  const task = planned && all.find((e) => e.id === planned.id && !e.solved)
  if (planned && task) return [{ exercise: task, why: planned.why }]
  const lessonsFor = (id: string) => lessons.filter((l) => l.practice.includes(id))
  // Apart from what the path names, a problem is only suggested once a lesson behind it has been passed.
  const ready = (id: string) => {
    const behind = lessonsFor(id)
    return !behind.length || behind.some((l) => l.completed) || !!all.find((e) => e.id === id)?.attempts
  }
  // The first lesson not yet passed that has a problem here: the one to read for a next ticket.
  const lesson = lessons.find((l) => !l.completed && l.practice.some((id) => all.some((e) => e.id === id && !e.solved)))
  // Before anything is solved, the lesson to read is the very first one, as on Today.
  const start = lessons[0]
  const unread = start && !start.completed && !all.some((e) => e.solved)
  const picks = [
    ...step?.kind === 'problem' ? [{ id: step.id, why: step.why }] : [],
    ...instead?.kind === 'problem' ? [{ id: instead.id, why: step?.kind === 'lesson' ? `It practices "${step.title}", the lesson Today suggests next.` : 'It practices the lesson Today suggests next.' }] : [],
    ...next && ready(next.exerciseId) ? [{ id: next.exerciseId, why: next.reason }] : [],
    ...lesson?.practice.map((id) => ({ id, why: unread ? `A good first problem. New to commands? Read "${start.title}" first.` : `It practices the lesson "${lesson.title}". Read that first if it is new to you.` })) ?? [],
    ...all.filter((e) => !e.solved && ready(e.id)).map((e) => ({ id: e.id, why: e.attempts ? 'You tried it and have not solved it yet.' : lessonsFor(e.id).length ? 'You have passed its lesson.' : 'No lesson is needed first.' })),
  ]
  const found = new Map<string, { exercise: Exercise; why: string }>()
  for (const { id, why } of picks) {
    const exercise = all.find((e) => e.id === id && !e.solved)
    if (exercise && !found.has(id) && found.size < 2) found.set(id, { exercise, why })
  }
  return [...found.values()]
}

/** The tickets of one system: what to take next first, then all of them by difficulty. */
export default function TicketList({ all, count, empty, narrowed, groups, number, suggest, jobs, take, remove }: {
  /** Something is chosen or typed. */ narrowed: boolean; count: string; empty: ReactNode
  all: Exercise[]; groups: { title: string; entries: Exercise[] }[]
  /** A problem keeps its number however the list is filtered. */
  number: (exercise: Exercise) => number
  suggest: boolean
  /** Whether the practice Windows Server's jobs are listed too. They need no VM, so they come before the tickets. */
  jobs?: boolean
  take: (exercise: Exercise) => void; remove: (id: string) => Promise<void>
}) {
  const beside = useWide()
  const marks = useMarks()
  const { data: dashboard } = useApi<Dashboard>('/api/dashboard')
  const lessons = useApi<LessonList>('/api/lessons').data?.lessons
  const [kept, setPicked] = useRemembered<string | undefined>('problems.ticket', undefined)
  // A link can name the ticket to show, as the panel on Today does. It counts until another one is chosen.
  const [search, setSearch] = useSearchParams()
  const linked = search.get('ticket')
  const picked = linked ?? kept
  const next = suggest && lessons ? suggestions(all, lessons, dashboard) : []
  const shown = groups.flatMap((g) => g.entries)
  // Beside the list something is always open; under a row only what was asked for.
  const served = jobs ? jobList().filter((j) => j.id.startsWith('winserver-')) : []
  const selected = shown.find((e) => e.id === picked) ?? served.find((j) => j.id === picked) ?? (beside ? shown.find((e) => e.id === next[0]?.exercise.id) ?? shown[0] : undefined)

  // A suggested problem is listed once, at the top, and keeps its number there.
  const suggested = new Set(next.map(({ exercise }) => exercise.id))
  const rest = groups.map((g) => ({ ...g, listed: g.entries.filter((e) => !suggested.has(e.id)) })).filter((g) => g.listed.length)

  const choose = (id: string) => {
    setPicked(id === selected?.id && !beside ? undefined : id)
    if (linked) setSearch({}, { replace: true, preventScrollReset: true })
    requestAnimationFrame(() => document.getElementById(beside ? 'ticket' : `row-${id}`)?.scrollIntoView({ block: 'nearest' }))
  }

  const mixed = all.some((e) => e.needs) && all.some((e) => !e.needs)
  const row = (exercise: Exercise, detail: string): Row => ({
    id: exercise.id, state: stateOf(exercise), title: exercise.title,
    detail: <>
      <span className="tabular-nums">No. {number(exercise)}</span> · {detail}
      {/* Said on the row only where some of the list can do without. */}
      {mixed && exercise.needs && <span className="block pt-1"><NeedsLabel needs={exercise.needs} /></span>}
    </>,
    status: <RowStatus open={!!exercise.openAttemptId} done={exercise.solved && (marks.has(exercise.id) ? ROW_MARKS[marks.get(exercise.id)!] : 'Solved')} tried={exercise.attempts > 0} />,
  })

  return (
    <ListAndSheet name="problems" count={count} empty={empty} all={narrowed} selected={selected?.id} choose={choose}
      groups={[
        ...next.length ? [{ title: 'Suggested next', rows: next.map(({ exercise, why }) => row(exercise, why)) }] : [],
        ...served.length ? [{
          title: 'Practice Windows Server', aside: `${served.filter((j) => j.done).length} of ${served.length} done`,
          rows: served.map((j): Row => ({
            id: j.id, title: j.title, detail: 'Simulated · no VM needed', state: j.begun ? 'open' : j.done ? 'on' : 'off',
            status: <RowStatus open={j.begun} done={j.done && 'Done'} />,
          })),
        }] : [],
        ...rest.map(({ title, entries, listed }) => ({
          title, aside: `${entries.filter((e) => e.solved).length} of ${entries.length} solved`,
          rows: listed.map((e) => row(e, `${about(e)}${e.custom ? ' · made by you' : ''}`)),
        })),
      ]}
      sheet={(id, titled) => served.some((j) => j.id === id) ? <ServerJob key={id} job={served.find((j) => j.id === id)!} heading={titled} /> : <Ticket key={id} exercise={shown.find((e) => e.id === id)!} take={take} remove={remove} heading={titled} />} />
  )
}

/** A job on the practice Windows Server. */
function ServerJob({ job, heading }: { job: ListedJob; heading?: boolean }) {
  return (
    <Sheet id="ticket" aria-label={job.title} className="appear" stub={<Button asChild><Link to={job.to}>{job.begun ? 'Continue' : job.done ? 'Do it again' : 'Start'}</Link></Button>}>
      {heading && <Title size="lg">{job.title}</Title>}
      <p className="mt-1 text-sm text-muted">{job.where}</p>
      <p className="label mt-6 mb-1.5">The job</p>
      <p className="reading">{serverJobs.find((j) => jobId(j) === job.id)?.about}</p>
    </Sheet>
  )
}

function Ticket({ exercise, take, remove, heading }: { exercise: Exercise; take: (e: Exercise) => void; remove: (id: string) => Promise<void>; heading?: boolean }) {
  const navigate = useNavigate()
  return (
    <Sheet id="ticket" aria-label={exercise.title} className="appear" stub={
      <div className="flex items-center justify-between gap-3">
        {exercise.openAttemptId ? (
          <span className="flex flex-wrap items-center gap-2">
            <Button asChild><Link to={`/attempts/${exercise.openAttemptId}`} onClick={(e) => carried(e, () => navigate(`/attempts/${exercise.openAttemptId}`))}>Resume your work</Link></Button>
            <Button variant="ghost" onClick={() => take(exercise)}>Start another</Button>
          </span>
        ) : <Button onClick={() => take(exercise)}>{exercise.attempts ? 'Try again' : exercise.category === 'RHCSA' ? 'Take this task' : 'Take this ticket'}</Button>}
        <MoreDelete title={exercise.title} action={() => remove(exercise.id)} />
      </div>
    }>
      {heading && <Title size="lg">{exercise.title}</Title>}
      <p className="mt-1 flex flex-wrap items-center gap-x-4 text-sm text-muted">
        <span>{exercise.category === 'RHCSA' ? `RHCSA · ${about(exercise)}` : exercise.category}</span>
        <Difficulty level={exercise.difficulty} />
        <span className="sr-only">{difficultyName(exercise.difficulty)}</span>
        <NeedsLabel needs={exercise.needs} />
        {exercise.solved && <span className="font-semibold text-good">Solved · best {exercise.bestScore}</span>}
      </p>
      <p className="label mt-6 mb-1.5">{exercise.category === 'RHCSA' ? 'The task' : 'The ticket'}</p>
      <Task text={exercise.ticket} />
      <dl className="mt-5 space-y-1 text-sm text-muted">
        <div><dt className="inline font-semibold">You will practice: </dt><dd className="inline">{exercise.skills.map(skillName).join(', ')}</dd></div>
        {exercise.prerequisites.length > 0 && <div><dt className="inline font-semibold">You should know: </dt><dd className="inline">{exercise.prerequisites.join(', ')}</dd></div>}
      </dl>
      <AtHand exercise={exercise.id} skills={exercise.skills} className="mt-5" />
    </Sheet>
  )
}
