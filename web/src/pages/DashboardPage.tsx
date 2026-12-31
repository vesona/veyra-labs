import ExamMap from '../components/ExamMap'
import { RotateCcw } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import ConfirmButton from '../components/ConfirmButton'
import GettingStarted from '../components/GettingStarted'
import { NeedsLabel } from '../components/Needs'
import { leading, stepAction, stepLink } from '../components/NextStep'
import { Exams, PlanPace, useRhcsa } from '../components/RhcsaTrack'
import SessionControls from '../components/SessionControls'
import TodayFrame, { AnotherLook, ComingUp, DayCable, DayList, Lead, OpenWork, ShortOrLong, TodayTown, lookAgain, openOf, useJobs, worthAnotherLook, type Coming } from '../components/TodayFrame'
import Town from '../components/Town'
import { Block, Button, Difficulty, Loading } from '../components/ui'
import { attemptOf, difficultyName, post, useApi, when, type Attempt, type Dashboard, type Exercise, type Lab, type LabState, type PathStep } from '../lib/api'
import type { LessonList, LessonSummary } from '../lib/lessons'
import { realMachines, suits } from '../night/rackList'
import { placesOf } from '../places/list'
import { carried } from '../lib/morph'
import { usePractice } from '../lib/practice'
import { usePrefs } from '../lib/prefs'
import { requests } from '../lib/requests'
import { useTopics } from '../lib/topics'

/** How many things are listed after the next one. */
const AHEAD = 5

/** The room each system's day starts in. */
const ROOMS = {
  linux: { id: 'office', about: 'The Operations Room. Go to its jobs', to: '/places#office' },
  windows: { id: 'clinic', about: 'The clinic. Go to its jobs', to: '/places#clinic' },
  rocky: { id: 'basement', about: 'Wren House Lower Ground. Go to its jobs', to: '/places#basement' },
} as const

/** The first sentences of a ticket, whole ones, as many as stay short. */
function opening(ticket: string) {
  const [first, ...more] = ticket.split(/(?<=[.!?])\s+/)
  let shown = first
  for (const sentence of more) {
    if (shown.length + sentence.length > 240) break
    shown += ` ${sentence}`
  }
  return shown
}

/** What the lessons lead to in their order: a lesson that is not passed, then a problem that uses it. */
function ahead(lessons: LessonSummary[], exercises: Exercise[], shown: Set<string>): Coming[] {
  const list: Coming[] = []
  for (const l of lessons.toSorted((a, b) => a.difficulty - b.difficulty)) {
    if (list.length >= AHEAD) break
    if (!l.completed && !shown.has(l.id)) list.push({ id: l.id, kind: 'Read', title: l.title, to: `/learn/${l.id}`, note: 'Lesson' })
    const practice = l.practice.flatMap((id) => exercises.find((e) => e.id === id) ?? [])
    const next = practice.find((e) => !e.solved && !e.comingSoon)
    if (next && !practice.some((e) => e.solved) && !shown.has(next.id) && !list.some((i) => i.id === next.id))
      list.push({ id: next.id, kind: 'Do', title: next.title, to: next.openAttemptId ? `/attempts/${next.openAttemptId}` : `/problems?start=${next.id}`, note: next.needs ? <NeedsLabel needs={next.needs} /> : difficultyName(next.difficulty) })
  }
  return list.slice(0, AHEAD)
}

/** Today for the chosen system. Its layout is TodayFrame's, the same for each. */
export default function DashboardPage() {
  const { prefs } = usePrefs()
  const os = prefs.system
  const { data, error } = useApi<Dashboard>('/api/dashboard')
  const { data: attempts, reload } = useApi<Attempt[]>('/api/attempts')
  const { data: labs, reload: reloadLabs } = useApi<LabState[]>('/api/labs/status')
  const { data: exercises } = useApi<Exercise[]>('/api/exercises')
  const lessons = useApi<LessonList>('/api/lessons').data?.lessons
  const topics = useTopics(usePractice(os).data)
  const jobs = useJobs()
  const machines = useApi<Lab[]>('/api/labs').data
  const navigate = useNavigate()
  // With Rocky Linux chosen the day's work comes from the RHCSA study plan, not the general path.
  const studying = os === 'rocky'
  const plan = useRhcsa(studying, exercises, attempts, lessons)
  if (!data || (studying && !plan)) return <Loading error={error} />

  const mine = attempts?.filter((a) => attemptOf(a, os)) ?? []
  const open = openOf(attempts, os)
  const active = open.find((a) => a.status === 'active') ?? open[0]
  // A ticket that needs a VM is not offered first to somebody without one: something that runs on this computer is.
  const blocked = (step?: PathStep | null) => step?.needs === 'vm' && !!machines && !machines.some((m) => m.os === os)
  const led = leading(data.path, data.completed > 0)
  const unread = lessons?.toSorted((a, b) => a.difficulty - b.difficulty).find((l) => !l.completed)
  const room = placesOf(os).flatMap((p) => p.jobs).find((j) => j.vm !== 'needed' && !jobs.some((x) => x.id === j.id && x.done))
  const path = !blocked(led.step) ? led : {
    both: false,
    step: led.instead && !blocked(led.instead) ? led.instead
      : unread ? { kind: 'lesson' as const, id: unread.id, title: unread.title, why: 'Reading needs nothing but this app. The ticket after it needs your own VM.', minutes: unread.minutes }
        : led.step,
    instead: led.step,
  }
  // With no lesson left to read, a job in the place of this system runs on this computer too.
  const elsewhere = blocked(path.step) ? room : undefined
  const { instead, both } = plan?.next ? { instead: undefined, both: false } : path
  const next = active ? { id: active.exerciseId, title: active.title, to: `/attempts/${active.id}`, go: 'Resume your work' }
    : plan?.next ? { ...plan.next, go: plan.next.kind === 'Read' ? 'Read the lesson' : plan.next.kind === 'Take' ? 'See the mock exams' : 'Take this task' }
      : elsewhere ? { id: elsewhere.id, title: elsewhere.title, to: elsewhere.to, go: 'Take this job' }
      : path.step ? { id: path.step.id, title: path.step.title, to: stepLink(path.step), go: stepAction(path.step) }
        : { id: '', title: data.completed ? 'You have solved everything here' : 'No problems available', to: '/problems', go: 'Open problems' }
  const exercise = exercises?.find((e) => e.id === next.id)
  const ticket = active?.ticket ?? exercise?.ticket
  // What already has its place above is not named again.
  const shown = new Set([...open.map((a) => a.exerciseId), next.id, ...(instead ? [instead.id] : [])])
  const review = plan ? plan.again : prefs.todayReview ? worthAnotherLook(mine).map(lookAgain) : []
  const why = active ? `Started ${when(active.startedAt)}. ${active.status === 'paused' ? 'Open it to load it back onto the VM.' : 'Your server is as you left it.'}`
    : plan?.next ? `Day ${plan.number} of ${plan.of} in your RHCSA study plan: ${plan.day?.title}.` : path.step?.why ?? 'Run any problem again to keep it fresh.'

  // The topic of the step on top: a task says it in its id, a lesson in the tasks it leads to.
  const asked = studying && !active ? plan?.next : undefined
  const topic = asked && (asked.kind === 'Read' ? lessons?.find((l) => l.id === asked.id)?.practice.find((id) => id.startsWith('rhcsa-')) : asked.id)?.split('-')[1]

  return (
    <TodayFrame subtitle={data.completed === 0 && !active && !lessons?.some((l) => l.completed) ? 'Welcome. No experience needed: start with the step below.' : 'Where you are, and what to work on next.'}
      room={ROOMS[(os ?? 'linux') as keyof typeof ROOMS]}
      // In the Operations Room, a server with a problem open on it is lit, one problem to a server.
      alerts={os === 'linux' ? realMachines.flatMap((machine) => {
        const attempt = open.find((a) => suits(machine, a.exerciseId))
        return attempt ? [{ server: machine.name, to: `/attempts/${attempt.id}`, label: `Resume ${attempt.title} at ${machine.name}` }] : []
      }) : undefined}
      lead={
        <>
          <Lead label={active ? 'Where you left off' : 'Your next step'} title={next.title} from={topic ? requests[topic] : undefined}
            meta={exercise && <><span>{exercise.category}</span><Difficulty level={exercise.difficulty} />{!active && <NeedsLabel needs={exercise.needs} />}</>}
            actions={<>
              <Button asChild size="lg"><Link to={next.to} onClick={(e) => { if (active) carried(e, () => navigate(next.to)) }}>{next.go}</Link></Button>
              {!active && instead && both && <Button asChild size="lg" variant="secondary"><Link to={stepLink(instead)}>{instead.kind === 'lesson' ? 'Read the lesson first' : 'Try a ticket instead'}</Link></Button>}
              {active && <SessionControls size="sm" attempt={active} onChanged={() => { reload(); reloadLabs() }} />}
            </>}>
            {/* Only the opening of the ticket: the whole of it is with the task, and the page is not to be a wall of text. */}
            {ticket && <p className="reading mt-3">{opening(ticket)}</p>}
            {active?.hypothesis && <p className="reading mt-3"><span className="font-semibold">You suspected:</span> {active.hypothesis}</p>}
            <p className="mt-3 text-muted">{why}</p>
          </Lead>
          {!active && instead && !both && (
            <p className="mt-3 text-sm text-muted">{instead.why} <Link to={stepLink(instead)} className="link">{instead.title}</Link></p>
          )}
        </>
      }
      strip={plan?.day && <DayCable number={plan.number} of={plan.of} title={plan.day.title}><PlanPace note={plan.day.note} pace={plan.pace} saved={plan.reload} /></DayCable>}
      map={plan ? <ExamMap topics={plan.topics} now={topic} />
        : topics && <TodayTown><Town topics={topics} /></TodayTown>}
      list={plan ? <DayList items={plan.items} />
        : lessons && exercises && <ComingUp items={ahead(lessons, exercises, shown)} aside={<Link to="/learn" className="link text-sm">All lessons</Link>} />}>
      {/* A mock exam stands here on its own day. The rest of the time it is on Progress. */}
      {plan?.day?.exam && <Exams list={plan.exams} sat={plan.sat} open={plan.openAttempt} />}
      {!plan && prefs.todayChoices && (data.daysPracticed > 0 || open.length > 0) && <ShortOrLong choices={[data.time?.short, data.time?.long].map((c) => c && { ...c, to: stepLink(c) })} />}

      <OpenWork attempts={attempts ?? []} jobs={jobs} os={os} after={active?.id} />
      <AnotherLook items={review.filter((r) => !shown.has(r.id))} all="/history" />
      {/* For the first days only. */}
      {data.daysPracticed <= 3 && <GettingStarted solved={mine.some((a) => a.debrief?.card.resolved)} jobs={jobs} lessons={lessons} />}

      {!!labs?.length && (
            <Block title="Lab VMs">
              <ul>
                {labs.map((lab) => {
                  const here = open.filter((a) => a.labId === lab.id && a.status === 'active')
                  const held = here.find((a) => !a.boxed)
                  const boxed = here.filter((a) => a.boxed).length
                  return (
                    <li key={lab.id} className="flex flex-wrap items-center gap-3 py-2">
                      <div className="min-w-0 flex-1">
                        <b>{lab.name}</b>
                        <p className="text-sm text-muted">
                          {lab.problem || `${lab.running ? 'Running' : 'Off'} · ${lab.baseline ? 'baseline saved' : 'no baseline yet'}${held ? ` · working on ${held.title}` : ''}${boxed ? ` · ${boxed} in containers` : ''}`}
                        </p>
                      </div>
                      {lab.baseline && (
                        <ConfirmButton size="sm" variant="danger" title={`Restore ${lab.name}?`} confirm="Revert the VM"
                          description={`The VM goes back to its baseline snapshot, its saved clean state. You lose every change made since then.${held && !held.savedAt ? ` "${held.title}" has no saved copy, so it ends here.` : held ? ` Changes to "${held.title}" since its last save are lost.` : ''}${boxed ? ` Open container problems on this VM (${boxed}) are removed with it and end.` : ''}`}
                          action={async () => { await post(`/api/labs/${lab.id}/restore`, { confirmed: true }); reload(); reloadLabs() }}>
                          <RotateCcw size={14} /> Restore
                        </ConfirmButton>
                      )}
                    </li>
                  )
                })}
              </ul>
            </Block>
          )}


    </TodayFrame>
  )
}
