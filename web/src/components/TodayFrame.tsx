/**
 * Today, the same for every system and for Operations: what to do next on a sheet with its picture beside it, what
 * comes after it, the town, and then what is under way and done. Only the content differs. Each part of it is here.
 */
import { CalendarDays, Clock, Wrench } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { attemptOf, statusName, when, type Attempt, type Dashboard } from '../lib/api'
import type { ListedJob } from '../lib/jobList'
import { useOpenItem } from '../lib/practice'
import { cue } from '../lib/sounds'
import { systemName } from '../lib/systems'
import { Hint } from './disclosure'
import { RunStop } from './Ports'
import Trophy from './Trophy'
import { Block, Button, Meter, Page, Title, cn } from './ui'
import './today.css'

export default function TodayFrame({ subtitle, picture, caption: [place, note], children, side }: {
  subtitle: string; picture: ReactNode; /** The place in the picture, and why it is there. */ caption: readonly [place: string, note: string]; children: ReactNode; side: ReactNode
}) {
  return (
    <Page title="Today" subtitle={subtitle}>
      <div className="today grid gap-x-12 lg:grid-cols-[minmax(0,1fr)_24rem] lg:grid-rows-[auto_1fr]">
        {/* The place stands beside the sheet, so the day starts somewhere and the work is still the first thing read. */}
        <figure className="lg:col-start-2 lg:self-start">
          <div className="relative aspect-video border border-rule bg-[#0a0f19] sm:aspect-auto sm:h-52 lg:aspect-video lg:h-auto">{picture}</div>
          <figcaption className="mt-2"><b className="font-serif text-lg">{place}</b><span className="block text-sm text-muted">{note}</span></figcaption>
        </figure>
        <div className="min-w-0 space-y-8 max-lg:mt-4 lg:col-start-1 lg:row-span-2 lg:row-start-1">{children}</div>
        <aside aria-label="Your record" className="mt-8 space-y-8 lg:col-start-2">{side}</aside>
      </div>
    </Page>
  )
}

export type Coming = { id: string; kind: 'Read' | 'Do' | 'Take'; title: string; to: string; done?: boolean; /** Done by the learner's word, with no check passed. */ marked?: boolean; note?: ReactNode }

/** How many are listed before the rest is asked for. */
const SHOWN = 5
/** Where the browser keeps which items were already seen as done, so that only a new one is plugged in. */
const SEEN = 'veyralabs.today.done'

/** The items done since Today was last looked at. */
function useNewlyDone(items: Coming[]) {
  const done = items.filter((i) => i.done).map((i) => i.id).join()
  const [fresh] = useState(() => {
    const seen = localStorage.getItem(SEEN)?.split(',')
    return seen ? done.split(',').filter((id) => id && !seen.includes(id)) : []
  })
  useEffect(() => { localStorage.setItem(SEEN, done) }, [done])
  useEffect(() => { if (fresh.length) cue('plug') }, [fresh])
  return fresh
}

/** The next few things after the one on the sheet, each a stop on the cable that comes down from it. */
export function ComingUp({ items, aside, foot, unit = 'day' }: { items: Coming[]; aside?: ReactNode; foot?: ReactNode; /** What the list is of. */ unit?: 'day' | 'step' }) {
  const [all, setAll] = useState(false)
  const fresh = useNewlyDone(items)
  if (!items.length && !foot) return null
  // A long day opens at the first thing left, with what was just done above it.
  const first = Math.max(0, items.findIndex((i) => !i.done))
  const from = Math.max(0, Math.min(first - 1, items.length - SHOWN))
  const shown = all || items.length <= SHOWN ? items : items.slice(from, from + SHOWN)
  const done = items.filter((i) => i.done).length
  return (
    <section aria-label="Coming up" className="panel today-run">
      <div className="panel-head">
        <Title size="sm">Coming up</Title>
        {aside}
      </div>
      <div className="panel-body">
        <ol>
          {shown.map((item, i) => (
            <RunStop key={item.kind + item.id} fresh={fresh.includes(item.id)} state={item.done ? 'on' : items.indexOf(item) === first ? 'open' : 'off'} last={i === shown.length - 1}>
              {/* Every row is laid out the same, however long its title: the note in its own column, or below on a phone. */}
              <span className="grid items-baseline gap-x-4 sm:grid-cols-[minmax(0,1fr)_auto]">
                <Link to={item.to} className={cn('link', item.done && 'text-muted')}>{item.title}</Link>
                <span className="text-sm text-muted">{item.done ? (item.marked ? 'Marked done' : 'Done') : <>{item.kind}{item.note && <> · {item.note}</>}</>}</span>
              </span>
            </RunStop>
          ))}
        </ol>
        {shown.length < items.length && <Button variant="ghost" size="sm" className="mt-2" onClick={() => setAll(true)}>All {items.length} of the {unit}{done > 0 && `, ${done} done`}</Button>}
        {foot}
      </div>
    </section>
  )
}

/** A line of a list: a link, and what is to be said of it at the other end. */
export const TodayRow = ({ to, title, children }: { to: string; title: string; children: ReactNode }) => (
  <li className="pairs py-2">
    <span className="paired">
      <Link to={to} className="link justify-self-start">{title}</Link>
      <span className="text-sm text-muted">{children}</span>
    </span>
  </li>
)

/** The jobs in the places, the builder and at the desks. They are kept in this browser, so the attempts do not hold them. */
export function useJobs() {
  const [jobs, setJobs] = useState<ListedJob[]>([])
  // Fetched after the page, which most days needs only their names.
  useEffect(() => { void import('../lib/jobList').then(({ jobList }) => setJobs(jobList()), () => {}) }, [])
  return jobs
}

const isOpen = (a: Attempt) => a.status === 'active' || a.status === 'paused'
export const openOf = (attempts: Attempt[] | undefined, os: string | null) => attempts?.filter((a) => isOpen(a) && attemptOf(a, os)) ?? []

/** What is under way here, and one line for what is open under another system, so that nothing is lost by changing. */
export function OpenWork({ attempts, jobs, os, after }: { attempts: Attempt[]; jobs: ListedJob[]; os: string | null; /** The one already on the sheet. */ after?: string }) {
  const go = useOpenItem()
  const here = openOf(attempts, os).filter((a) => a.id !== after)
  // A job in a place that is also a problem has an attempt of its own.
  const known = new Set(attempts.map((a) => a.exerciseId))
  const started = jobs.filter((j) => j.begun && !known.has(j.id))
  const begun = started.filter((j) => j.os === os)
  const away = [
    ...attempts.filter((a) => isOpen(a) && !attemptOf(a, os)).map((a) => ({ id: a.id, title: a.title, to: `/attempts/${a.id}`, os: a.os ?? null })),
    ...started.filter((j) => j.os !== os),
  ]
  return (
    <>
    {here.length + begun.length > 0 && <Block title={after ? 'Also open' : 'Open now'}>
      <ul>
        {here.map((a) => <TodayRow key={a.id} to={`/attempts/${a.id}`} title={a.title}>{a.environment} · {statusName[a.status]}</TodayRow>)}
        {begun.map((j) => <TodayRow key={j.id} to={j.to} title={j.title}>{j.where} · In progress</TodayRow>)}
      </ul>
    </Block>}
    {/* Of another system, so it is only mentioned. */}
    {away.length > 0 && (
      <p className="px-(--inset) text-sm text-muted">Left open elsewhere: {away.map((j, i) => (
        <span key={j.id}>{i > 0 && ', '}<a href={j.to} className="underline underline-offset-2 hover:text-ink" onClick={(e) => void go(j, e)}>{j.title}</a> ({j.os ? systemName(j.os) : 'Operations'})</span>
      ))}</p>
    )}
    </>
  )
}

export const outcome = (a: Attempt) =>
  a.debrief && a.status !== 'walked' ? `${a.debrief.card.resolved ? 'Resolved' : 'Unresolved'} · ${a.debrief.card.score}` : statusName[a.status]

export function RecentWork({ attempts, all }: { attempts: Attempt[]; all: string }) {
  if (!attempts.length) return null
  return (
    <Block title="Recent work" aside={<Link to={all} className="link text-sm">All history</Link>}>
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
  )
}

/** The column beside the work: level, a few numbers and the achievements. They are of the whole app. */
export function YourRecord({ data, numbers }: { data: Dashboard; numbers: [string, ReactNode][] }) {
  const [every, setEvery] = useState(false)
  // What has been earned, and the next two to aim for. The rest are one press away.
  const next = data.achievements.filter((a) => !a.earned).slice(0, 2)
  const achievements = every ? data.achievements : data.achievements.filter((a) => a.earned || next.includes(a))
  return (
    <>
      <Block title="Your record">
        <p className="flex items-baseline justify-between">
          <span className="font-serif text-2xl font-semibold">Level {data.level}</span>
          <span className="flex items-center text-muted tabular-nums">{data.xp} XP<Hint about="XP">Experience points. Solve problems to earn them. Harder problems and fewer hints earn more.</Hint></span>
        </p>
        <Meter value={(data.xpIntoLevel / data.xpForLevel) * 100} className="mt-2" label={`Progress to level ${data.level + 1}`} />
        <p className="mt-1 text-sm text-muted">{data.xpForLevel - data.xpIntoLevel} XP to level {data.level + 1}</p>
        <dl className="mt-4">
          {numbers.map(([label, value], i) => {
            const Icon = [Wrench, CalendarDays, Clock][i] ?? Wrench
            return (
            <div key={label} className="flex justify-between py-1">
              <dt className="flex items-center gap-2 text-muted"><Icon size={16} aria-hidden className="text-accent" />{label}</dt><dd className="font-semibold tabular-nums">{value}</dd>
            </div>
          )})}
        </dl>
      </Block>
      <Block title="Achievements">
        <ul className="space-y-3 pt-1">
          {achievements.map((a) => (
            <li key={a.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3">
              <Trophy id={a.id} earned={a.earned} />
              <span>
                <span className={cn('block leading-snug font-semibold', !a.earned && 'text-muted')}>{a.title}<span className="sr-only">{a.earned ? ' (earned)' : ' (locked)'}</span></span>
                <span className="block text-sm leading-snug text-muted">{a.description}</span>
              </span>
            </li>
          ))}
        </ul>
        {data.achievements.length > achievements.length || every ? (
          <Button variant="ghost" size="sm" className="mt-2" aria-expanded={every} onClick={() => setEvery(!every)}>
            {every ? 'Show fewer' : `All ${data.achievements.length} achievements`}
          </Button>
        ) : null}
      </Block>
    </>
  )
}

// The list is newest first, so the first one seen for a problem is its latest.
const latest = (list: Attempt[]) => {
  const found = new Map<string, Attempt>()
  for (const a of list) if (!found.has(a.exerciseId)) found.set(a.exerciseId, a)
  return [...found.values()]
}

/** Problems tried and never solved, newest try first. */
export function triedNotSolved(attempts: Attempt[]) {
  const solved = new Set(attempts.filter((a) => a.status === 'walked' || a.debrief?.card.resolved).map((a) => a.exerciseId))
  return latest(attempts.filter((a) => a.status === 'completed' && !solved.has(a.exerciseId)))
}

/** For Operations: the unsolved ones, then solved ones after 3 days if hints were needed, otherwise after a week. A system's problems come back through useReturn. */
export function worthAnotherLook(attempts: Attempt[]) {
  return [
    ...triedNotSolved(attempts),
    ...latest(attempts.filter((a) => a.status === 'completed' && a.debrief?.card.resolved))
      .filter((a) => Date.now() - Date.parse(a.endedAt!) > (a.hints.length ? 3 : 7) * 86_400_000),
  ]
}

const again = (id: string) => id === 'soc.shift' ? '/soc' : id.startsWith('veyra.') ? `/soc?view=investigations#${id}` : `/problems?start=${id}`
export const lookAgain = (a: Attempt) => ({ id: a.exerciseId, title: a.title, to: again(a.exerciseId), why: `${a.debrief?.card.resolved ? 'last solved' : 'not solved yet, tried'} ${when(a.endedAt!)}` })

/** How many past problems are listed at once: a long list after a break reads as a debt. */
const REVIEWS = 3
export type Look = { id: string; title: string; to: string; why: string; skip?: () => void }
export function AnotherLook({ items, all }: { items: Look[]; all: string }) {
  if (!items.length) return null
  return (
    <Block title="Worth another look" aside={items.length > REVIEWS ? <Link to={all} className="link text-sm">{items.length - REVIEWS} more in History</Link> : undefined}>
      <ul>{items.slice(0, REVIEWS).map((i) => (
        <TodayRow key={i.id} to={i.to} title={i.title}>
          {i.why}
          {i.skip && <Button variant="ghost" size="sm" className="ml-2" aria-label={`Not now: ${i.title}`} onClick={i.skip}>Not now</Button>}
        </TodayRow>
      ))}</ul>
    </Block>
  )
}

/** One thing for a few minutes and one for an evening. */
export function ShortOrLong({ choices }: { choices: ({ title: string; why: string; to: string } | null | undefined)[] }) {
  if (!choices.some(Boolean)) return null
  return (
    <Block title="Something short or long">
      <ul>
        {choices.map((choice, i) => choice && (
          <li key={choice.to} className="grid gap-x-4 py-2 sm:grid-cols-[6.5rem_minmax(0,1fr)]">
            <span className="text-sm text-muted">{i === 0 ? 'Shorter' : 'Longer'}</span>
            <span>
              <Link to={choice.to} className="link">{choice.title}</Link>
              <span className="block text-sm text-muted">{choice.why}</span>
            </span>
          </li>
        ))}
      </ul>
    </Block>
  )
}

export const TodayTown = ({ children, aside }: { children: ReactNode; aside?: ReactNode }) => (
  <Block title="Your town" aside={aside ?? <Link to="/practice" className="link text-sm">Find practice by topic</Link>}>
    <p className="mb-3 text-sm text-muted">Every topic is a building. Its lights come on as you finish its work.</p>
    {children}
  </Block>
)
