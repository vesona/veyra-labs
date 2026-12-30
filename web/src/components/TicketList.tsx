import { Check } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { carried } from '../lib/morph'
import { useRemembered } from '../lib/remember'
import { difficultyName, skillName, useApi, type Dashboard, type Exercise } from '../lib/api'
import type { LessonList, LessonSummary } from '../lib/lessons'
import { NeedsLabel } from './Needs'
import MoreDelete from './MoreDelete'
import { PatchPanel, Port, stateOf } from './Ports'
import Sheet from './Sheet'
import { Block, Button, Difficulty, cn } from './ui'

const wide = '(min-width: 1024px)'
const useWide = () => useSyncExternalStore((changed) => {
  const query = window.matchMedia(wide)
  query.addEventListener('change', changed)
  return () => query.removeEventListener('change', changed)
}, () => window.matchMedia(wide).matches)

/** One or two unsolved tickets to take next, each with why. */
function suggestions(all: Exercise[], lessons: LessonSummary[], dashboard?: Dashboard) {
  const step = dashboard?.path?.step
  const instead = dashboard?.path?.instead
  const next = dashboard?.next
  // The RHCSA study plan has an order of its own, so only its next task is suggested.
  const planned = [step, instead].find((s) => s?.kind === 'problem' && s.id.startsWith('rhcsa-'))
  const task = planned && all.find((e) => e.id === planned.id && !e.solved)
  if (planned && task) return [{ exercise: task, why: planned.why }]
  // Apart from what the path names, a problem is only suggested once a lesson behind it has been passed.
  const ready = (id: string) => {
    const behind = lessons.filter((l) => l.practice.includes(id))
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
    ...all.filter((e) => !e.solved && ready(e.id)).map((e) => ({ id: e.id, why: e.attempts ? 'You tried it and have not solved it yet.' : 'The easiest one you have not tried.' })),
  ]
  const found = new Map<string, { exercise: Exercise; why: string }>()
  for (const { id, why } of picks) {
    const exercise = all.find((e) => e.id === id && !e.solved)
    if (exercise && !found.has(id) && found.size < 2) found.set(id, { exercise, why })
  }
  return [...found.values()]
}

/**
 * The tickets as short rows, with one of them open beside the list (under its row on a narrow screen), so that
 * hundreds can be looked through and the request itself is read before it is taken.
 */
export default function TicketList({ all, groups, number, suggest, take, remove }: {
  all: Exercise[]; groups: { title: string; entries: Exercise[] }[]
  /** A problem keeps its number however the list is filtered. */
  number: (exercise: Exercise) => number
  suggest: boolean
  take: (exercise: Exercise) => void; remove: (id: string) => Promise<void>
}) {
  const beside = useWide()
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
  const selected = shown.find((e) => e.id === picked) ?? (beside ? shown.find((e) => e.id === next[0]?.exercise.id) ?? shown[0] : undefined)

  // A suggested problem is listed once, at the top, and keeps its number there.
  const suggested = new Set(next.map(({ exercise }) => exercise.id))
  const rest = groups.map((g) => ({ ...g, listed: g.entries.filter((e) => !suggested.has(e.id)) })).filter((g) => g.listed.length)

  const choose = (id: string) => {
    setPicked(id === selected?.id && !beside ? undefined : id)
    if (linked) setSearch({}, { replace: true, preventScrollReset: true })
    requestAnimationFrame(() => document.getElementById(beside ? 'ticket' : `row-${id}`)?.scrollIntoView({ block: 'nearest' }))
  }

  const mixed = all.some((e) => e.needs) && all.some((e) => !e.needs)
  const row = (exercise: Exercise, detail: string) => {
    const open = exercise.id === selected?.id
    return (
      <li key={exercise.id} id={`row-${exercise.id}`} className="[content-visibility:auto] [contain-intrinsic-size:auto_3.75rem]">
        <button type="button" aria-expanded={beside ? undefined : open} aria-current={open || undefined} onClick={() => choose(exercise.id)}
          className={cn('grid w-full cursor-pointer grid-cols-[1.125rem_minmax(0,1fr)_auto] items-baseline gap-x-3 rounded-[3px] px-3 py-2.5 text-left',
            open ? 'bg-surface shadow-[inset_3px_0_0_var(--accent)]' : 'hover:bg-sunk')}>
          <Port state={stateOf(exercise)} className="translate-y-0.5" />
          <span>
            <span className="block font-serif leading-snug font-semibold">{exercise.title}</span>
            <span className="block text-sm text-muted"><span className="tabular-nums">No. {number(exercise)}</span> · {detail}</span>
            {/* Said on the row only where some of the list can do without. */}
            {mixed && <NeedsLabel needs={exercise.needs} className="mt-1" />}
          </span>
          <span className="text-sm text-muted">
            {exercise.openAttemptId ? <span className="font-semibold text-warn">In progress</span> : exercise.solved ? <span className="inline-flex items-center gap-1 font-semibold text-good"><Check size={14} strokeWidth={3} aria-hidden /> Solved</span> : exercise.attempts ? 'Tried' : ''}
          </span>
        </button>
        {!beside && open && <Ticket exercise={exercise} take={take} remove={remove} />}
      </li>
    )
  }

  // From the panel the list is brought along, so the row and its neighbours are seen too.
  const plugged = (exercise: Exercise) => {
    choose(exercise.id)
    requestAnimationFrame(() => document.getElementById(`row-${exercise.id}`)?.scrollIntoView({ block: 'nearest' }))
  }

  return (
    <div className="grid gap-x-10 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-8">
        {next.length > 0 && (
          <Block title="Suggested next">
            <ol>{next.map(({ exercise, why }) => row(exercise, why))}</ol>
          </Block>
        )}
        {rest.map(({ title, entries, listed }) => (
          <Block key={title} title={title} aside={<span className="text-sm text-muted">{entries.filter((e) => e.solved).length} of {entries.length} solved</span>}>
            <ol>{listed.map((exercise) => row(exercise, `${exercise.category}${exercise.custom ? ' · made by you' : ''}`))}</ol>
          </Block>
        ))}
      </div>
      {beside && selected && (
        <div className="min-w-0">
          <div className="sticky top-4 max-h-[calc(100vh-2rem)] space-y-8 overflow-y-auto" data-lenis-prevent>
            <Ticket key={selected.id} exercise={selected} take={take} remove={remove} heading />
            {shown.length > 1 && (
              <Block title="All of them" label="Panel">
                <PatchPanel problems={shown} number={number} current={selected.id} choose={plugged} />
              </Block>
            )}
          </div>
        </div>
      )}
    </div>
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
      {heading && <h2 className="font-serif text-2xl leading-snug font-semibold">{exercise.title}</h2>}
      <p className="mt-1 flex flex-wrap items-center gap-x-4 text-sm text-muted">
        <span>{exercise.category}</span>
        <Difficulty level={exercise.difficulty} />
        <span className="sr-only">{difficultyName(exercise.difficulty)}</span>
        <NeedsLabel needs={exercise.needs} />
        {exercise.solved && <span className="font-semibold text-good">Solved · best {exercise.bestScore}</span>}
      </p>
      <p className="label mt-6 mb-1.5">{exercise.category === 'RHCSA' ? 'The task' : 'The ticket'}</p>
      <p className="reading">{exercise.ticket}</p>
      <dl className="mt-5 space-y-1 text-sm text-muted">
        <div><dt className="inline font-semibold">You will practice: </dt><dd className="inline">{exercise.skills.map(skillName).join(', ')}</dd></div>
        {exercise.prerequisites.length > 0 && <div><dt className="inline font-semibold">You should know: </dt><dd className="inline">{exercise.prerequisites.join(', ')}</dd></div>}
      </dl>
    </Sheet>
  )
}
