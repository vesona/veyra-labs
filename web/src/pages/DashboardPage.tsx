import { RotateCcw } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import ConfirmButton from '../components/ConfirmButton'
import GettingStarted from '../components/GettingStarted'
import { NeedsLabel } from '../components/Needs'
import { leading, stepAction, stepLink } from '../components/NextStep'
import { Exams, PlanPace, useRhcsa } from '../components/RhcsaTrack'
import PersonLine from '../components/PersonLine'
import RoomPicture from '../components/RoomPicture'
import SessionControls from '../components/SessionControls'
import Sheet from '../components/Sheet'
import TodayFrame, { AnotherLook, ComingUp, OpenWork, RecentWork, ShortOrLong, TodayTown, YourRecord, lookAgain, openOf, triedNotSolved, useJobs, type Coming } from '../components/TodayFrame'
import Town from '../components/Town'
import { Block, Button, Difficulty, Loading, Mastery } from '../components/ui'
import { attemptOf, difficultyName, post, skillName, useApi, when, type Attempt, type Dashboard, type Exercise, type LabState } from '../lib/api'
import type { LessonList, LessonSummary } from '../lib/lessons'
import { realMachines, suits } from '../night/rackList'
import { anyRequest, requests } from '../lib/requests'
import { carried } from '../lib/morph'
import { usePractice } from '../lib/practice'
import { useReturn } from '../lib/returns'
import { useLinuxPlan } from '../lib/linuxPlan'
import { usePrefs } from '../lib/prefs'
import { useTopics } from '../lib/topics'

/** The place each system's work starts in. */
const ROOMS = {
  linux: { room: 'office', about: 'The Operations Room. Go to its jobs', to: '/places#office', caption: ['Wren House Operations Room', 'Your Linux servers. The racks light up as you pass lessons.'] },
  rocky: { room: 'basement', about: 'The basement server room. Go to its jobs', to: '/places#basement', caption: ['Wren House Lower Ground', 'Your Rocky Linux server room. Its lamps come on as you finish today’s list.'] },
  windows: { room: 'clinic', about: 'The clinic. Go to its jobs', to: '/places#clinic', caption: ['The clinic', 'Your Windows Server work. The lamps come on as you pass lessons.'] },
} as const

/** How many things are listed after the next one. */
const AHEAD = 5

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
/** 1164 minutes as 19 h 24 min. */
const practiced = (minutes: number) => minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`

export default function DashboardPage() {
  const { prefs, set, saved } = usePrefs()
  const os = prefs.system
  const { data, error, reload: reloadData } = useApi<Dashboard>('/api/dashboard')
  const { data: attempts, reload } = useApi<Attempt[]>('/api/attempts')
  const { data: labs, reload: reloadLabs } = useApi<LabState[]>('/api/labs/status')
  const { data: exercises } = useApi<Exercise[]>('/api/exercises')
  const lessons = useApi<LessonList>('/api/lessons').data?.lessons
  const topics = useTopics(usePractice(os).data)
  const jobs = useJobs()
  const navigate = useNavigate()
  // With Rocky Linux chosen the day's work comes from the RHCSA study plan, not the general path.
  const studying = os === 'rocky'
  const plan = useRhcsa(studying, exercises, attempts, lessons)
  const fromZero = useLinuxPlan(os === 'linux' && prefs.linuxPlan, exercises, attempts, lessons)
  const back = useReturn(exercises)
  if (!data || (studying && !plan)) return <Loading error={error} />
  // The server names the next step too, so it is asked again once the choice has reached it.
  const follow = (linuxPlan: boolean) => { set({ linuxPlan }); setTimeout(() => void saved().then(reloadData), 0) }
  const planned = plan?.next ?? fromZero?.next

  const mine = attempts?.filter((a) => attemptOf(a, os)) ?? []
  const open = openOf(attempts, os)
  // A running mixed test is one thing to go back to, not several.
  const testing = open.some((a) => a.test)
  const active = testing ? undefined : open.find((a) => a.status === 'active') ?? open[0]
  const path = leading(data.path, data.completed > 0)
  const reviewing = plan?.reviewing ?? false
  const { instead, both } = planned || reviewing ? { instead: undefined, both: false } : path
  const next = testing ? { id: '', title: 'Your mixed test', to: '/test', go: 'Back to the test' }
    : active ? { id: active.exerciseId, title: active.title, to: `/attempts/${active.id}`, go: 'Resume your work' }
    : planned ? { ...planned, go: planned.kind === 'Read' ? 'Read the lesson' : planned.kind === 'Take' ? 'See the mock exams' : studying ? 'Take this task' : 'Take this ticket' }
      : reviewing ? { id: '', title: 'Nothing to review today', to: '#mock-exams', go: 'See the mock exams' }
      : path.step ? { id: path.step.id, title: path.step.title, to: stepLink(path.step), go: stepAction(path.step) }
        : { id: '', title: data.completed ? 'You have solved everything here' : 'No problems available', to: '/problems', go: 'Open problems' }
  const exercise = exercises?.find((e) => e.id === next.id)
  // What already has its place above is not named again.
  const shown = new Set([...open.map((a) => a.exerciseId), next.id, ...(!active && instead ? [instead.id] : [])])
  // A solved problem that is due comes first, so that a long list of other things does not hide it.
  const returned = prefs.todayReview && back ? [back] : []
  const review = plan ? [...returned, ...plan.again] : prefs.todayReview ? [...returned, ...triedNotSolved(mine).map(lookAgain)] : []
  const why = testing ? 'It is still running.'
    : active ? `Started ${when(active.startedAt)}. ${active.status === 'paused' ? 'Open it to load it back onto the VM.' : 'Your server is as you left it.'}`
    : reviewing ? `Review day ${plan!.pace.reviewDay} of ${plan!.pace.review} before your exam. Nothing new is planned.`
    : plan?.next ? `Day ${plan.number} of ${plan.of} in your RHCSA study plan: ${plan.day?.title}.`
    : fromZero ? `Step ${fromZero.number} of ${fromZero.of} in the Linux plan from zero: ${fromZero.step.title}.` : path.step?.why ?? 'Run any problem again to keep it fresh.'

  const place = ROOMS[(os ?? 'linux') as keyof typeof ROOMS]
  // The room lights up with the day's items; without a study plan, with the lessons passed.
  const parts = plan?.items.length ? plan.items.map((i) => !!i.done) : lessons?.map((l) => l.completed) ?? []
  const lit = parts.length ? parts.filter(Boolean).length / parts.length : 0
  // The topic of the step on top: a task says it in its id, a lesson in the tasks it leads to.
  const asked = studying && !active ? plan?.next : undefined
  const topic = asked && (asked.kind === 'Read' ? lessons?.find((l) => l.id === asked.id)?.practice.find((id) => id.startsWith('rhcsa-')) : asked.id)?.split('-')[1]
  const from = (topic ? requests[topic] : undefined) ?? anyRequest[os ?? 'linux']

  return (
    <TodayFrame subtitle={data.completed === 0 && !active ? `Welcome. No experience needed: start with the step below.${os === 'linux' ? ' The RHCSA plan is under Rocky Linux, at the top.' : ''}` : 'Where you are, and what to work on next.'}
      caption={place.caption}
      picture={<RoomPicture room={place.room} about={place.about} to={place.to} lit={lit}
        // In the Operations Room, a server with a problem open on it is marked, one problem to a server.
        alerts={os === 'linux' ? realMachines.flatMap((machine) => {
          const attempt = open.find((a) => suits(machine, a.exerciseId))
          return attempt ? [{ server: machine.name, to: `/attempts/${attempt.id}`, label: `Resume ${attempt.title} at ${machine.name}` }] : []
        }) : undefined} />}
      side={<YourRecord data={data} numbers={[['Problems solved', data.resolved], ['Days practiced', data.daysPracticed], ['Time practiced', practiced(data.minutesPracticed)]]} />}>
      <Sheet aria-labelledby="next-title" stub={
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild size="lg"><Link to={next.to} onClick={(e) => { if (active) carried(e, () => navigate(next.to)) }}>{next.go}</Link></Button>
            {!active && instead && both && <Button asChild size="lg" variant="secondary"><Link to={stepLink(instead)}>{instead.kind === 'lesson' ? 'Read the lesson first' : 'Try a ticket instead'}</Link></Button>}
            {active && <span className="flex flex-wrap gap-2 sm:ml-auto"><SessionControls size="sm" attempt={active} onChanged={() => { reload(); reloadLabs() }} /></span>}
          </div>
          {!active && instead && !both && (
            <p className="mt-3 text-sm text-muted">{instead.why} <Link to={stepLink(instead)} className="link">{instead.title}</Link></p>
          )}
        </>
      }>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="label text-accent">{active ? 'Where you left off' : 'Your next step'}</span>
          {exercise && <span className="flex flex-wrap items-center gap-x-4 text-sm text-muted"><span>{exercise.category}</span><Difficulty level={exercise.difficulty} />{!active && <NeedsLabel needs={exercise.needs} />}</span>}
        </p>
        <h2 id="next-title" className="job-name mt-2">{next.title}</h2>
        {/* Nobody is waiting on a review day with nothing on it. */}
        {(!reviewing || plan?.next) && <PersonLine from={from} />}
        {active?.hypothesis && <p className="reading mt-3"><span className="font-semibold">You suspected:</span> {active.hypothesis}</p>}
        <p className="mt-3 text-muted">{why}</p>
      </Sheet>

      {plan ? <ComingUp items={plan.items} aside={reviewing ? <span className="text-sm text-muted">Review day {plan.pace.reviewDay} of {plan.pace.review}</span>
          : plan.day && <span className="text-sm text-muted">Day {plan.number} of {plan.of}: {plan.day.title}</span>}
        foot={<PlanPace note={plan.day?.note} pace={plan.pace} saved={plan.reload} />} />
        : fromZero ? <ComingUp unit="step" items={fromZero.items} aside={<span className="text-sm text-muted">Step {fromZero.number} of {fromZero.of}: {fromZero.step.title}</span>}
          foot={<>
            {fromZero.step.note && <p className="reading mt-3">{fromZero.step.note}</p>}
            {fromZero.items.some((i) => i.kind === 'Read' && !i.done) && <p className="mt-2 text-sm text-muted">A lesson is ticked once you pass “Check yourself” at its end.</p>}
            <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <Link to="/learn" className="link">All lessons</Link>
              <Button variant="ghost" size="sm" onClick={() => follow(false)}>Stop following the plan</Button>
            </p>
          </>} />
        : lessons && exercises && <ComingUp items={ahead(lessons, exercises, shown)} aside={<Link to="/learn" className="link text-sm">All lessons</Link>}
          foot={os === 'linux' && !prefs.linuxPlan && <Button variant="ghost" size="sm" className="mt-2" onClick={() => follow(true)}>Follow the plan from zero</Button>} />}

      {topics && <TodayTown aside={studying ? <Link to="/skills#exam-topics" className="link text-sm">Exam topics, step by step</Link> : undefined}><Town topics={topics} /></TodayTown>}

      {plan ? <Exams list={plan.exams} sat={plan.sat} open={plan.openAttempt} />
        : prefs.todayChoices && (data.daysPracticed > 0 || open.length > 0) && <ShortOrLong choices={[data.time?.short, data.time?.long].map((c) => c && { ...c, to: stepLink(c) })} />}

      <OpenWork attempts={attempts?.filter((a) => !a.test) ?? []} jobs={jobs} os={os} after={active?.id} />
      <AnotherLook items={review.filter((r) => !shown.has(r.id))} all="/history" />
      <GettingStarted solved={mine.some((a) => a.debrief?.card.resolved)} jobs={jobs} lessons={lessons} />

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


      <RecentWork attempts={mine} all="/history" />

          <Block title="Skills in progress" aside={data.skills.length > 0 ? <Link to="/skills" className="link text-sm">All skills</Link> : undefined}>
            {data.skills.length === 0 && <p className="text-muted">Skills appear after you check your first problem.</p>}
            <ul>
              {data.skills.slice(0, 5).map((s) => (
                <li key={s.skill} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_3rem] items-center gap-4 py-2">
                  <span>{skillName(s.skill)}</span>
                  <Mastery value={s.proficiency} label={skillName(s.skill)} />
                  <span className="text-right text-muted tabular-nums">{s.proficiency}</span>
                </li>
              ))}
            </ul>
          </Block>
    </TodayFrame>
  )
}
