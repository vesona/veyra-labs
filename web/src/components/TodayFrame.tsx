/**
 * Today, the same for every system and for Operations: what to do next, large, on the room it belongs to; then the
 * map of the work and today's list; then what is under way and done. Only the content differs. Each part is here.
 */
import { Check } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { attemptOf, statusName, when, type Attempt, type Dashboard } from '../lib/api'
import type { ListedJob } from '../lib/jobList'
import { useOpenItem } from '../lib/practice'
import { systemName } from '../lib/systems'
import { Hint } from './disclosure'
import type { Request } from '../lib/requests'
import { Port, RunStop } from './Ports'
import RoomPicture, { type Alert, type Room } from './RoomPicture'
import { Block, Button, Meter, cn } from './ui'
import './today.css'

export default function TodayFrame({ subtitle, room, alerts, lead, strip, map, list, children }: {
  subtitle: string
  /** The place the day starts in, and where pressing it goes. */ room: { id: Room; about: string; to: string }
  alerts?: Alert[]
  /** What to do next. It leads the page. */ lead: ReactNode; strip?: ReactNode; map?: ReactNode; list?: ReactNode; children: ReactNode
}) {
  const column = 'mx-auto w-full max-w-6xl px-5 sm:px-8'
  return (
    <main id="main" className="appear pb-20">
      <div className="today-scene">
        <div className="today-picture">
          <RoomPicture room={room.id} alerts={alerts} />
          <Link to={room.to} aria-label={room.about} className="absolute inset-0 z-[1] focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-accent" />
        </div>
        <div className={cn(column, 'today-lead pointer-events-none py-8 lg:py-12')}>
          <div className="pointer-events-auto lg:max-w-[30rem]">
            <h1 className="font-serif text-2xl font-semibold">Today</h1>
            <p className="text-sm text-muted">{subtitle}</p>
            {lead}
          </div>
        </div>
      </div>
      <div className={cn(column, 'space-y-14')}>
        {strip}
        {(map || list) && <div className="grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_20rem]"><div className="today-rest min-w-0">{map}</div><div className="today-rest min-w-0">{list}</div></div>}
        <div className="today-rest space-y-8">{children}</div>
      </div>
    </main>
  )
}

/** The next step, standing free on the room: who asks, what it is, and the button that starts it. */
export function Lead({ label, meta, title, from, children, actions }: {
  label: string; meta?: ReactNode; title: string; from?: Request; children?: ReactNode; actions: ReactNode
}) {
  return (
    <section aria-labelledby="next-title" className="mt-7">
      {from && (
        <figure className="mb-7">
          <blockquote className="reading-face text-xl leading-snug">“{from.says}”</blockquote>
          <figcaption className="mt-2 text-sm text-muted"><b className="text-ink">{from.from}</b>, {from.role}</figcaption>
        </figure>
      )}
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="label text-accent">{label}</span>
        {meta && <span className="flex flex-wrap items-center gap-x-4 text-sm text-muted">{meta}</span>}
      </p>
      <h2 id="next-title" className="mt-2 font-serif text-4xl leading-[1.1] font-semibold text-balance">{title}</h2>
      {children}
      <div className="mt-5 flex flex-wrap items-center gap-2">{actions}</div>
    </section>
  )
}

export type Coming = { id: string; kind: 'Read' | 'Do' | 'Take'; title: string; to: string; done?: boolean; note?: ReactNode }

/** How many are listed before the rest is asked for. */
const SHOWN = 5
/** The next few things after the one on the sheet. */
export function ComingUp({ items, aside, foot }: { items: Coming[]; aside?: ReactNode; foot?: ReactNode }) {
  const [all, setAll] = useState(false)
  if (!items.length) return null
  // A long day opens at the first thing left, so that the list never pushes the rest of the page out of sight.
  const first = Math.max(0, items.findIndex((i) => !i.done))
  const shown = all || items.length <= SHOWN ? items : items.slice(first, first + SHOWN)
  const ticks = shown.some((i) => i.done)
  return (
    <Block title="Coming up" aside={aside}>
      <ol>
        {shown.map((item) => (
          <li key={item.kind + item.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-2 py-2 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
            <span className="flex items-center text-sm text-muted">{ticks && <span className="w-6">{item.done && <Check size={15} strokeWidth={3} aria-label="Done" className="text-good" />}</span>}<span className="w-12">{item.kind}</span></span>
            <Link to={item.to} className={cn('link', item.done && 'text-muted')}>{item.title}</Link>
            {item.note && <span className="col-start-2 text-sm text-muted sm:col-start-3">{item.note}</span>}
          </li>
        ))}
      </ol>
      {shown.length < items.length && <Button variant="ghost" size="sm" className="-ml-3" onClick={() => setAll(true)}>All {items.length} of the day{first > 0 && `, ${items.filter((i) => i.done).length} done`}</Button>}
      {foot}
    </Block>
  )
}

/** How far the study plan has come, a port for each of its days. */
export function DayCable({ number, of, title, children }: { number: number; of: number; title?: string; children?: ReactNode }) {
  return (
    <section aria-label="Your study plan">
      <p className="flex flex-wrap items-baseline gap-x-4"><b className="font-serif text-2xl font-semibold">Day {number} of {of}</b><span className="text-muted">{title}</span></p>
      <ol aria-hidden className="day-cable mt-3">
        {Array.from({ length: of }, (_, i) => <li key={i} data-on={i < number}><Port state={i < number - 1 ? 'on' : i === number - 1 ? 'open' : 'off'} size={20} /></li>)}
      </ol>
      {children}
    </section>
  )
}

/** Today's part of the plan, as a light list down the side. */
export function DayList({ items }: { items: Coming[] }) {
  const [all, setAll] = useState(false)
  const first = Math.max(0, items.findIndex((i) => !i.done))
  // What was just done stays in sight above what is next.
  const from = Math.max(0, Math.min(first - 2, items.length - SHOWN))
  const shown = all ? items : items.slice(from, from + SHOWN)
  const done = items.filter((i) => i.done).length
  return (
    <section aria-labelledby="day-list">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="day-list" className="font-serif text-2xl font-semibold">Today’s list</h2>
        <span className="text-sm text-muted">{done} of {items.length} done</span>
      </div>
      <ol className="mt-4">
        {shown.map((item, i) => (
          <RunStop key={item.kind + item.id} state={item.done ? 'on' : items.indexOf(item) === first ? 'open' : 'off'} last={i === shown.length - 1}>
            <Link to={item.to} className={cn('link', item.done && 'text-muted')}>{item.title}</Link>
            <span className="block text-sm text-muted">{item.kind}{item.done && ' · Done'}</span>
          </RunStop>
        ))}
      </ol>
      {shown.length < items.length && <Button variant="ghost" size="sm" className="mt-2 -ml-3" onClick={() => setAll(true)}>All {items.length} of the day</Button>}
    </section>
  )
}

/** A line of a list: a link, and what is to be said of it at the other end. */
export const TodayRow = ({ to, title, children }: { to: string; title: string; children: ReactNode }) => (
  <li className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
    <Link to={to} className="link">{title}</Link>
    <span className="text-sm text-muted">{children}</span>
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
      <p className="px-[1.125rem] text-sm text-muted">Left open elsewhere: {away.map((j, i) => (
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
          <span className="text-muted tabular-nums">{data.xp} XP<Hint about="XP">Experience points. Solve problems to earn them. Harder problems and fewer hints earn more.</Hint></span>
        </p>
        <Meter value={(data.xpIntoLevel / data.xpForLevel) * 100} className="mt-2" label={`Progress to level ${data.level + 1}`} />
        <p className="mt-1 text-sm text-muted">{data.xpForLevel - data.xpIntoLevel} XP to level {data.level + 1}</p>
        <dl className="mt-4">
          {numbers.map(([label, value]) => (
            <div key={label} className="flex justify-between py-1">
              <dt className="text-muted">{label}</dt><dd className="font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      </Block>
      <Block title="Achievements">
        <ul className="space-y-3 pt-1">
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
      </Block>
    </>
  )
}

/** Problems tried and never solved, newest try first, then solved ones worth another go: after 3 days if hints were needed, otherwise after a week. */
export function worthAnotherLook(attempts: Attempt[]) {
  const latest = (list: Attempt[]) => {
    const found = new Map<string, Attempt>()
    // The list is newest first, so the first one seen for a problem is its latest.
    for (const a of list) if (!found.has(a.exerciseId)) found.set(a.exerciseId, a)
    return [...found.values()]
  }
  const done = attempts.filter((a) => a.status === 'completed')
  const solved = new Set(attempts.filter((a) => a.status === 'walked' || a.debrief?.card.resolved).map((a) => a.exerciseId))
  return [
    ...latest(done.filter((a) => !solved.has(a.exerciseId))),
    ...latest(done.filter((a) => a.debrief?.card.resolved)).filter((a) => Date.now() - Date.parse(a.endedAt!) > (a.hints.length ? 3 : 7) * 86_400_000),
  ]
}

const again = (id: string) => id === 'soc.shift' ? '/soc' : id.startsWith('veyra.') ? `/soc?view=investigations#${id}` : `/problems?start=${id}`
export const lookAgain = (a: Attempt) => ({ id: a.exerciseId, title: a.title, to: again(a.exerciseId), why: `${a.debrief?.card.resolved ? 'last solved' : 'not solved yet, tried'} ${when(a.endedAt!)}` })

/** How many past problems are listed at once: a long list after a break reads as a debt. */
const REVIEWS = 3
export function AnotherLook({ items, all }: { items: { id: string; title: string; to: string; why: string }[]; all: string }) {
  if (!items.length) return null
  return (
    <Block title="Worth another look" aside={items.length > REVIEWS ? <Link to={all} className="link text-sm">{items.length - REVIEWS} more in History</Link> : undefined}>
      <ul>{items.slice(0, REVIEWS).map((i) => <TodayRow key={i.id} to={i.to} title={i.title}>{i.why}</TodayRow>)}</ul>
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
