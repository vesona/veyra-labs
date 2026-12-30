import { RotateCcw } from 'lucide-react'
import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import ConfirmButton from '../components/ConfirmButton'
import { Hint } from '../components/disclosure'
import GettingStarted from '../components/GettingStarted'
import RhcsaTrack from '../components/RhcsaTrack'
import { PatchPanel, Port } from '../components/Ports'
import Sheet from '../components/Sheet'
import { leading, stepAction, stepLink } from '../components/NextStep'
import SessionControls from '../components/SessionControls'
import { Block, Button, Difficulty, Loading, Mastery, Meter, cn } from '../components/ui'
import type { ListedJob } from '../lib/jobList'
import type { LessonList } from '../lib/lessons'
import { carried } from '../lib/morph'
import { inOrder } from '../lib/problems'
import { systemName } from '../lib/systems'
import { usePrefs } from '../lib/prefs'
import { post, skillName, statusName, useApi, when, type Attempt, type Dashboard, type Exercise, type LabState } from '../lib/api'

const outcome = (a: Attempt) =>
  a.debrief && a.status !== 'walked' ? `${a.debrief.card.resolved ? 'Resolved' : 'Unresolved'} · ${a.debrief.card.score}` : statusName[a.status]

const TodayPicture = lazy(() => import('../office2d/TodayPicture'))

/** Solved problems worth another go: after 3 days if hints were needed, otherwise after a week. */
function dueForReview(attempts: Attempt[]) {
  const latest = new Map<string, Attempt>()
  // The list is newest first, so the first resolved attempt seen for a problem is its latest.
  for (const a of attempts) if (a.status === 'completed' && a.debrief?.card.resolved && !latest.has(a.exerciseId)) latest.set(a.exerciseId, a)
  return [...latest.values()].filter((a) => Date.now() - Date.parse(a.endedAt!) > (a.hints.length ? 3 : 7) * 86_400_000)
}

/** Problems tried and never solved, newest try first. */
function unsolved(attempts: Attempt[]) {
  const solved = new Set(attempts.filter((a) => a.status === 'walked' || a.debrief?.card.resolved).map((a) => a.exerciseId))
  const latest = new Map<string, Attempt>()
  for (const a of attempts) if (a.status === 'completed' && !solved.has(a.exerciseId) && !latest.has(a.exerciseId)) latest.set(a.exerciseId, a)
  return [...latest.values()]
}

/** Jobs begun in a place, the builder or at a desk. They are kept in this browser, so the attempts do not hold them. */
function useBegunJobs(known: Set<string>) {
  const [jobs, setJobs] = useState<ListedJob[]>([])
  // Fetched after the page, which most days needs only their names.
  useEffect(() => { void import('../lib/jobList').then(({ jobList }) => setJobs(jobList().filter((j) => j.begun)), () => {}) }, [])
  return jobs.filter((j) => !known.has(j.id))
}

/** How many past problems are listed at once: a long list after a break reads as a debt. */
const REVIEWS = 3

const again = (id: string) => id === 'soc.shift' ? '/soc' : id.startsWith('veyra.') ? `/soc?view=investigations#${id}` : `/problems?start=${id}`

export default function DashboardPage() {
  const { prefs } = usePrefs()
  const { data, error } = useApi<Dashboard>('/api/dashboard')
  const { data: attempts, reload } = useApi<Attempt[]>('/api/attempts')
  const { data: labs, reload: reloadLabs } = useApi<LabState[]>('/api/labs/status')
  const { data: exercises } = useApi<Exercise[]>('/api/exercises')
  const lessons = useApi<LessonList>('/api/lessons').data?.lessons
  const navigate = useNavigate()
  const [every, setEvery] = useState(false)
  // A job in a place that is also a problem has an attempt of its own.
  const begun = useBegunJobs(new Set(attempts?.map((a) => a.exerciseId)))
  if (!data) return <Loading error={error} />

  // What has been earned, and the next two to aim for. The rest are one press away.
  const next = data.achievements.filter((a) => !a.earned).slice(0, 2)
  const achievements = every ? data.achievements : data.achievements.filter((a) => a.earned || next.includes(a))

  const open = attempts?.filter((a) => a.status === 'active' || a.status === 'paused') ?? []
  const active = open[0]
  // With Rocky Linux chosen the day's work comes from the RHCSA study plan, not the general path.
  const studying = prefs.system === 'rocky'
  const { step, instead, both } = leading(data.path, data.completed > 0)
  // The next step and anything open already have their place above.
  const shown = new Set([...open.map((a) => a.exerciseId), ...(!active && step ? [step.id] : [])])
  const review = [...unsolved(attempts ?? []), ...dueForReview(attempts ?? [])].filter((a) => !shown.has(a.exerciseId))
  const exercise = exercises?.find((e) => e.id === (active?.exerciseId ?? (step?.kind === 'problem' ? step.id : undefined)))
  const record = [
    ['Problems solved', data.resolved],
    ['Days practiced', data.daysPracticed],
    ['Minutes practiced', data.minutesPracticed],
  ]

  const about = active ? undefined : step?.kind === 'problem' ? step.id : undefined
  const ordered = inOrder(exercises ?? [], lessons)
  const title = active?.title ?? step?.title ?? (data.completed ? 'You have solved everything here' : 'No problems available')
  const ticket = active?.ticket ?? exercise?.ticket

  return (
    <main id="main" className="appear pb-20">
      {/* The office stands behind the sheet, so the day starts in a place and not at a form. It is always night there. */}
      <div className="relative bleed h-[clamp(13rem,min(42vh,62vw),24rem)] overflow-hidden border-b border-line bg-[#0a0f19]">
        <Suspense fallback={null}>
          <TodayPicture key={prefs.system} attempts={attempts ?? []} next={about} sheet={!studying} />
        </Suspense>
        <header className="pointer-events-none absolute inset-x-0 top-0 z-10 pt-1.5 text-[#e8e6dd]">
          <div className="mx-auto flex w-full max-w-5xl flex-wrap items-baseline gap-x-4 px-5 sm:px-8 2xl:max-w-6xl">
            <h1 className="font-serif text-xl leading-tight font-semibold">Today</h1>
            <p className="text-sm text-[#b9c4cf]">{studying ? 'Today’s study for the Red Hat Certified System Administrator (RHCSA) exam.' : data.completed === 0 && !active ? 'Welcome. No experience needed: start with the step below.' : 'Where you are, and what to work on next.'}</p>
          </div>
        </header>
      </div>
      <div className="mx-auto w-full max-w-5xl px-5 sm:px-8 2xl:max-w-6xl">
      <div className={cn('grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_16rem]', studying && 'pt-10')}>
        <div className="min-w-0 space-y-12">
          {studying ? <RhcsaTrack exercises={exercises ?? []} attempts={attempts ?? []} /> : (
          <Sheet aria-labelledby="next-title" port={active ? 'open' : 'off'} className="z-10 -mt-15 max-sm:-mt-8" stub={
            <>
              <div className="flex flex-wrap items-center gap-2">
                <Button asChild size="lg">
                  <Link to={active ? `/attempts/${active.id}` : step ? stepLink(step) : '/problems'} onClick={(e) => { if (active) carried(e, () => navigate(`/attempts/${active.id}`)) }}>{active ? active.environment === 'Investigation' ? 'Resume the investigation' : 'Resume your work' : step ? stepAction(step) : 'Open problems'}</Link>
                </Button>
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
              {exercise && <span className="flex items-center gap-x-4 text-sm text-muted"><span>{exercise.category}</span><Difficulty level={exercise.difficulty} /></span>}
            </p>
            <h2 id="next-title" className="mt-2 font-serif text-3xl leading-tight font-semibold">{title}</h2>
            {ticket && <p className="reading mt-3">{ticket}</p>}
            {active?.hypothesis && <p className="reading mt-3"><span className="font-semibold">You suspected:</span> {active.hypothesis}</p>}
            <p className="mt-3 text-muted">{!active ? step?.why ?? 'Run any problem again to keep it fresh.'
              : `Started ${when(active.startedAt)}. ${active.status === 'paused' ? 'Open it to load it back onto the VM.' : active.investigation ? 'Your answers are as you left them.' : 'Your server is as you left it.'}`}</p>
          </Sheet>
          )}

          {prefs.system === 'windows' && !labs?.length && (
            <p className="note text-sm [--note:var(--warn)]">
              Most Windows Server problems need your own Windows Server VM. Some jobs under <Link to="/problems" className="link">Problems</Link> are simulated.{prefs.tabPlaces && <> You can also practice in{' '}
              <Link to="/places#clinic" className="link">the clinic</Link>, a simulated office.</>}
            </p>
          )}

          {!studying && ordered.length > 0 && (
            <Block title="Your panel" aside={<Link to="/practice" className="link text-sm">Find practice by topic and difficulty</Link>}>
              <p className="mb-4 text-sm text-muted">Every {systemName(prefs.system)} problem is a port. It lights when you solve it.</p>
              <PatchPanel problems={ordered} number={(e) => ordered.indexOf(e) + 1} current={active?.exerciseId ?? about} choose={(e) => navigate(`/problems?ticket=${e.id}`)} />
            </Block>
          )}

          {!studying && prefs.todayChoices && (data.daysPracticed > 0 || open.length > 0) && (data.time?.short || data.time?.long) && (
            <Block title="Something short or long">
              <ul>
                {[data.time.short, data.time.long].map((choice, i) => choice && (
                  <li key={choice.kind + choice.id} className="grid gap-x-4 py-2 sm:grid-cols-[6.5rem_minmax(0,1fr)]">
                    <span className="text-sm text-muted">{i === 0 ? 'Shorter' : 'Longer'}</span>
                    <span>
                      <Link to={stepLink(choice)} className="link">{choice.title}</Link>
                      <span className="block text-sm text-muted">{choice.why}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Block>
          )}

          {(open.length > (studying ? 0 : 1) || begun.length > 0) && (
            <Block title={studying || !active ? 'Open now' : 'Also open'}>
              <ul>
                {open.slice(studying ? 0 : 1).map((a) => (
                  <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
                    <Link to={`/attempts/${a.id}`} className="link">{a.title}</Link>
                    <span className="text-sm text-muted">{a.environment} · {outcome(a)}</span>
                  </li>
                ))}
                {begun.map((j) => (
                  <li key={j.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
                    <Link to={j.to} className="link">{j.title}</Link>
                    <span className="text-sm text-muted">{j.where} · In progress</span>
                  </li>
                ))}
              </ul>
            </Block>
          )}

          {/* The study plan lists its own blind retries. */}
          {!studying && prefs.todayReview && review.length > 0 && (
            <Block title="Worth another look" aside={review.length > REVIEWS ? <Link to="/history" className="link text-sm">{review.length - REVIEWS} more in History</Link> : undefined}>
              <ul>
                {review.slice(0, REVIEWS).map((a) => (
                  <li key={a.exerciseId} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
                    <Link to={again(a.exerciseId)} className="link">{a.title}</Link>
                    <span className="text-sm text-muted">{a.debrief?.card.resolved ? 'last solved' : 'not solved yet, tried'} {when(a.endedAt!)}</span>
                  </li>
                ))}
              </ul>
            </Block>
          )}

          {!studying && <GettingStarted solved={data.resolved > 0} />}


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

          {!!attempts?.length && (
            <Block title="Recent work" aside={<Link to="/history" className="link text-sm">All history</Link>}>
              <ul>
                {attempts.slice(0, 5).map((a) => (
                  <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 py-2">
                    <Link to={`/attempts/${a.id}`} className="link">{a.title}</Link>
                    <span className="text-sm font-semibold">{outcome(a)}</span>
                    <span className="text-sm text-muted">{when(a.startedAt)} · {a.environment}</span>
                  </li>
                ))}
              </ul>
            </Block>
          )}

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
        </div>

        <aside aria-label="Your record" className="space-y-10 lg:pt-8">
          <section>
            <p className="label">Your record</p>
            <p className="mt-2 flex items-baseline justify-between">
              <span className="font-serif text-2xl font-semibold">Level {data.level}</span>
              <span className="text-muted tabular-nums">{data.xp} XP<Hint about="XP">Experience points. Solve problems to earn them. Harder problems and fewer hints earn more.</Hint></span>
            </p>
            <Meter value={(data.xpIntoLevel / data.xpForLevel) * 100} className="mt-2" label={`Progress to level ${data.level + 1}`} />
            <p className="mt-1 text-sm text-muted">{data.xpForLevel - data.xpIntoLevel} XP to level {data.level + 1}</p>
            <dl className="mt-4">
              {record.map(([label, value]) => (
                <div key={label} className="flex justify-between py-1">
                  <dt className="text-muted">{label}</dt><dd className="font-semibold tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section>
            <h2 className="label">Achievements</h2>
            <ul className="mt-3 space-y-3">
              {achievements.map((a) => (
                <li key={a.id} className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-2.5">
                  <Port state={a.earned ? 'on' : 'off'} size={18} className="mt-0.5" />
                  <span>
                    <span className={cn('block leading-snug font-semibold', !a.earned && 'text-muted')}>{a.title}<span className="sr-only">{a.earned ? ' (earned)' : ' (locked)'}</span></span>
                    <span className="block text-sm leading-snug text-muted">{a.description}</span>
                  </span>
                </li>
              ))}
            </ul>
            {data.achievements.length > achievements.length || every ? (
              <Button variant="ghost" size="sm" className="mt-2 -ml-3" aria-expanded={every} onClick={() => setEvery(!every)}>
                {every ? 'Show fewer' : `All ${data.achievements.length} achievements`}
              </Button>
            ) : null}
          </section>
        </aside>
      </div>
      </div>
    </main>
  )
}
