import { Link, useSearchParams } from 'react-router'
import RecordsPage from './RecordsPage'
import AnsweredQuestions from '../components/AnsweredQuestions'
import AttemptDetails from '../components/AttemptDetails'
import { byLevel, usual } from '../lib/facets'
import Filtered, { useFilters } from '../components/Filtered'
import { Port } from '../components/Ports'
import RestoreButton from '../components/RestoreButton'
import SaveControls from '../components/SaveControls'
import SectionTabs from '../components/SectionTabs'
import SessionControls from '../components/SessionControls'
import { Difficulty, Loading, Page, Section, cn, ShowMore } from '../components/ui'
import { attemptOf, statusName, useApi, type Attempt } from '../lib/api'
import { usePrefs } from '../lib/prefs'
import { useSide } from '../lib/side'
import { systemName } from '../lib/systems'
import { useRemembered } from '../lib/remember'

const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { timeStyle: 'short' })

const portOf = (a: Attempt) => ['preparing', 'active', 'paused'].includes(a.status) ? 'open' : a.debrief?.card.resolved && a.status !== 'walked' ? 'on' : 'off'

/** Midnight at the start of the day this many days before today, so "7 days" means whole days. */
const since = (days: number) => new Date().setHours(0, 0, 0, 0) - days * 86_400_000
const ranges = [{ value: '0', label: 'Today' }, { value: '6', label: 'Last 7 days' }, { value: '29', label: 'Last 30 days' }]

/** How it ended, in the words of its row. */
const resultOf = (a: Attempt) => a.debrief && a.status !== 'walked' ? a.debrief.card.resolved ? 'Resolved' : 'Unresolved' : statusName[a.status]

export default function HistoryPage() {
  const [query] = useSearchParams()
  return query.get('view') === 'records' ? <RecordsPage /> : <Attempts />
}

function Attempts() {
  const { data: every, error, reload } = useApi<Attempt[]>('/api/attempts')
  const { system } = usePrefs().prefs
  const operations = useSide() === 'operations'
  const all = every?.filter((a) => attemptOf(a, operations ? null : system))
  // A long history is drawn a page at a time: thousands of entries at once took the browser over a minute.
  const [limit, setLimit] = useRemembered('history.limit', 100)
  const filter = useFilters('history', all ?? [], [
    // The narrowest span an attempt is in counts it for the wider ones too.
    { id: 'when', name: 'When', one: true, options: ranges.map((r) => ({ id: r.value, name: r.label })), of: (a) => ranges.filter((r) => new Date(a.startedAt).getTime() >= since(Number(r.value))).map((r) => r.value) },
    { id: 'result', name: 'Result', of: resultOf },
    byLevel(),
  ], {
    sorts: [usual((entries) => [{ title: '', entries }], 'Newest first'), { id: 'oldest', name: 'Oldest first', groups: (entries) => [{ title: '', entries: entries.toReversed() }] }],
    text: (a) => `${a.title} ${a.environment} ${statusName[a.status]}`,
  })
  if (!all) return <Loading error={error} />
  const data = filter.groups[0]?.entries ?? []
  const when = filter.menus.find((m) => m.facet.id === 'when')?.choices.find((c) => c.on)?.id
  // A logbook: entries stay in the order the server sends them, gathered under their day.
  const byDay = new Map<string, Attempt[]>()
  for (const a of data) { const d = day(a.startedAt); if (!byDay.has(d)) byDay.set(d, []); byDay.get(d)!.push(a) }
  const days = [...new Set(data.slice(0, limit).map((a) => day(a.startedAt)))]
  const drawn = new Set(data.slice(0, limit))
  return (
    <Page wide title="Progress" subtitle={operations ? 'Every shift and investigation, kept on this computer.' : `Every ${systemName(system)} attempt, kept on this computer.`}>
      <SectionTabs set={operations ? 'Work' : 'Progress'} />
      {all.length === 0 && <p className="mb-8 text-muted">No attempts yet. <Link to={operations ? '/soc' : '/problems'} className="link">{operations ? 'Open the alert queue' : 'Take your first ticket'}</Link>.</p>}
      {all.length > 0 && <Filtered filters={filter} what="attempts">
      {data.length === 0 && <p className="text-muted" role="status">No attempt matches. Take a filter off.</p>}
      <div className="mt-4">
      {days.map((date) => (
        <Section key={date} title={date} fold={{
          id: `history.${date}`, defaultOpen: date === days[0],
          summary: `${byDay.get(date)!.length} attempts: ${[...new Set(byDay.get(date)!.map((a) => a.title))].slice(0, 8).join(', ')}`,
        }}>
          <ul>
            {byDay.get(date)!.filter((a) => drawn.has(a)).map((a) => (
              <li key={a.id} style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 64px' }} className="grid items-baseline gap-x-4 gap-y-1 py-3 first:pt-0 sm:grid-cols-[4.5rem_minmax(0,1fr)_auto]">
                <time dateTime={a.startedAt} className="font-mono text-sm leading-6 text-muted">{time(a.startedAt)}</time>
                <div className="min-w-0">
                  <Link to={`/attempts/${a.id}`} className="flex items-baseline gap-2.5 font-serif text-lg leading-6 font-semibold hover:underline"><Port state={portOf(a)} className="translate-y-0.5" />{a.title}</Link>
                  <p className="flex flex-wrap items-center gap-x-3 pl-6 text-sm text-muted">
                    <Difficulty level={a.difficulty} /><span>{a.environment}</span>{a.hints.length > 0 && <span>{a.hints.length} {a.hints.length === 1 ? 'hint' : 'hints'}</span>}
                  </p>
                </div>
                {/* With its buttons it needs a line of its own, until the window is wide. */}
                <div className={cn('flex flex-wrap items-baseline gap-3', portOf(a) === 'open' ? 'sm:col-span-2 sm:col-start-2 lg:col-span-1 lg:col-start-3 lg:justify-end' : 'sm:justify-end')}>
                  {a.debrief && a.status !== 'walked' ? (
                    <span className={cn('font-semibold whitespace-nowrap', a.debrief.card.resolved ? 'text-good' : 'text-warn')}>
                      {a.debrief.card.resolved ? 'Resolved' : 'Unresolved'} · <span className="tabular-nums">{a.debrief.card.score}</span>
                    </span>
                  ) : <span className={cn('whitespace-nowrap', a.status === 'failed' ? 'font-semibold text-bad' : 'text-muted')}>{statusName[a.status]}</span>}
                  {a.needsRestore && <RestoreButton attempt={a} onRestored={reload} />}
                  <SaveControls attempt={a} onChanged={reload} size="sm" />
                  <SessionControls attempt={a} onChanged={reload} size="sm" />
                </div>
                {a.status === 'failed' && (
                  <p className="text-sm sm:col-span-2 sm:col-start-2">
                    <b>Veyra Labs could not set this up.</b> {a.failure || 'The reason was not recorded.'}{' '}
                    <span className="text-muted">This does not count against your skills or XP. If it names a VM, check that VM in <Link to="/settings" className="link">Settings</Link>, then start it again.</span>
                  </p>
                )}
                <AttemptDetails attempt={a} />
              </li>
            ))}
          </ul>
        </Section>
      ))}
      <ShowMore shown={drawn.size} total={data.length} onMore={() => setLimit(limit + 200)} />
      </div>
      </Filtered>}
      {!operations && <AnsweredQuestions after={when ? since(Number(when)) : 0} />}
    </Page>
  )
}
