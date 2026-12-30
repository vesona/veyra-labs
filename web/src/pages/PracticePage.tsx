import { ArrowRight, Check } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { NeedsLabel, NeedsSelect, meets, type NeedsFilter } from '../components/Needs'
import { Port } from '../components/Ports'
import Sheet from '../components/Sheet'
import { Block, Button, Difficulty, Loading, Page, SearchField, cn } from '../components/ui'
import { hasWords } from '../components/ListFilter'
import { difficultyName } from '../lib/api'
import { useOpenItem, usePractice, type PracticeItem, type PracticeKind } from '../lib/practice'
import { usePrefs } from '../lib/prefs'
import { systems, systemName } from '../lib/systems'

/** The groups in the order they are shown: work first, reading last. */
const KINDS: { id: PracticeKind; name: string; note: string }[] = [
  { id: 'build', name: 'Build and set up', note: 'Make something work, or configure it to do what was asked.' },
  { id: 'fix', name: 'Fix what is broken', note: 'A report of trouble. Find the cause and repair it.' },
  { id: 'shift', name: 'Shifts and places', note: 'A job from start to end, in a room or at a desk.' },
  { id: 'investigate', name: 'Investigate', note: 'Work out from the records what happened.' },
  { id: 'drill', name: 'Quick drills', note: 'Short questions with new numbers every time.' },
  { id: 'read', name: 'Read about it', note: 'Lessons, for when something above is new to you.' },
]

/** What an item is, in a word or two. */
const fromName: Record<string, string> = {
  machines: 'Real machines',
  ticket: 'Ticket', task: 'RHCSA task', project: 'Project', alerts: 'Alert queue', investigation: 'Investigation', tuning: 'Rule tuning', drills: 'Networking drills', lesson: 'Lesson',
}

/** How many of a group are shown before the rest is asked for. */
const SHOWN = 6
const portOf = { new: 'off', begun: 'open', done: 'on' } as const
const begunFirst = { begun: 0, new: 1, done: 2 }

export default function PracticePage() {
  const { data, error } = usePractice()
  const { prefs } = usePrefs()
  // The choices are in the address, so Back returns to them and a link can carry them.
  const [search, setSearch] = useSearchParams()
  const [typed, setTyped] = useState('')
  if (!data) return <Loading error={error} />

  const set = (name: string, value: string) => {
    // From the address itself: two quick choices come before the page is drawn again, and both must count.
    const next = new URLSearchParams(window.location.search)
    if (value) next.set(name, value)
    else next.delete(name)
    setSearch(next, { replace: true, preventScrollReset: true })
  }
  const wanted = search.get('topic') ?? ''
  const topic = data.topics.find((t) => t.id === wanted) ?? data.topics.find((t) => t.names.includes(wanted))
  const level = Number(search.get('level')) || 0
  const kind = KINDS.find((k) => k.id === search.get('kind'))
  const system = systems.find((s) => s.id === search.get('system'))
  const needs = (search.get('needs') ?? '') as NeedsFilter

  // The topics keep counting what the other choices allow, so none is picked only to find it empty.
  const allowed = data.items.filter((i) => (!level || i.difficulty === level) && (!kind || i.kind === kind.id)
    && (!system || !i.os || i.os === system.id) && meets(i, needs) && (!typed.trim() || hasWords(i.title, typed.trim())))
  const practice = (items: PracticeItem[]) => items.filter((i) => i.kind !== 'read').length
  const inTopic = (id: string) => allowed.filter((i) => i.areas.includes(id))
  // Something under way comes first, then what is mainly about the topic, then the easier, then the system picked at the top.
  const shown = (topic ? inTopic(topic.id) : allowed).toSorted((a, b) => begunFirst[a.state] - begunFirst[b.state]
    || Number(b.areas[0] === topic?.id) - Number(a.areas[0] === topic?.id) || a.difficulty - b.difficulty || Number(b.os === prefs.system) - Number(a.os === prefs.system))
  const next = topic && (shown.find((i) => i.state === 'begun' && i.kind !== 'read')
    ?? KINDS.map((k) => shown.find((i) => i.kind === k.id && i.state === 'new' && !i.needs)).find((i) => i && i.kind !== 'read'))
  const chosen = !!(topic || level || kind || system || needs || typed)

  return (
    <Page title="Find practice" subtitle="Everything you can do here, for every system. Pick a topic and how hard it should be.">
      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label="Topics" className="hidden lg:block">
          <ul className="sticky top-4 text-[0.9375rem]">
            {[{ id: '', name: 'All topics' }, ...data.topics].map((t) => {
              const count = practice(t.id ? inTopic(t.id) : allowed)
              const here = t.id === (topic?.id ?? '')
              return (
                <li key={t.id}>
                  <button type="button" aria-current={here || undefined} onClick={() => set('topic', t.id)}
                    className={cn('flex w-full cursor-pointer items-baseline justify-between gap-3 rounded-[3px] px-3 py-1.5 text-left', here ? 'bg-surface font-semibold shadow-[inset_3px_0_0_var(--accent)]' : 'text-muted hover:bg-sunk hover:text-ink')}>
                    {t.name}<span className="text-sm text-muted tabular-nums"><span className="sr-only">, </span>{count}<span className="sr-only"> to practice</span></span>
                  </button>
                </li>
              )
            })}
          </ul>
        </nav>

        <div className="min-w-0">
          <div role="group" aria-label="Narrow the list" className="grid grid-cols-2 gap-x-3 gap-y-3 text-sm font-semibold text-muted sm:flex [&>label]:min-w-0 [&>label]:flex-1 [&>label]:flex-col [&>label]:items-stretch [&>label]:gap-1 [&_select]:w-full">
            <label className="flex items-center gap-2 max-sm:col-span-2 lg:hidden">
              Topic
              <select className="w-52" value={topic?.id ?? ''} onChange={(e) => set('topic', e.target.value)}>
                <option value="">All topics</option>
                {data.topics.map((t) => <option key={t.id} value={t.id}>{t.name} ({practice(inTopic(t.id))})</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2">
              Difficulty
              <select className="w-36" value={level} onChange={(e) => set('level', e.target.value === '0' ? '' : e.target.value)}>
                <option value={0}>Any</option>
                {[1, 2, 3, 4].map((l) => <option key={l} value={l}>{difficultyName(l)}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2">
              Kind
              <select className="w-44" value={kind?.id ?? ''} onChange={(e) => set('kind', e.target.value)}>
                <option value="">Any</option>
                {KINDS.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
              </select>
            </label>
            <label className="flex items-center gap-2">
              System
              <select className="w-40" value={system?.id ?? ''} onChange={(e) => set('system', e.target.value)}>
                <option value="">Any</option>
                {systems.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            <NeedsSelect entries={data.items} value={needs} change={(n) => set('needs', n)} />
          </div>
          <div className="mt-3 flex items-center gap-2">
            <SearchField className="flex-1" aria-label="Search by title" placeholder="Search by title" value={typed} onChange={(e) => setTyped(e.target.value)} />
            {chosen && <Button variant="ghost" size="sm" onClick={() => { setTyped(''); setSearch({}, { replace: true }) }}>Clear all</Button>}
          </div>
          <p className="sr-only" role="status">{`${practice(shown)} to practice`}</p>

          <div className="mt-8 space-y-10">
            {next && <Start item={next} />}
            {shown.length === 0 && <p className="text-muted">Nothing matches all of these. Set one of them back to Any.</p>}
            {KINDS.map((k) => <Group key={`${k.id} ${search}`} kind={k} items={shown.filter((i) => i.kind === k.id)} whole={!!kind} />)}
          </div>
        </div>
      </div>
    </Page>
  )
}

const about = (item: PracticeItem) => [item.where ?? fromName[item.from], item.os && systemName(item.os)].filter(Boolean).join(' · ')

/** One thing to do now, so that a long list does not have to be read before starting. */
function Start({ item }: { item: PracticeItem }) {
  const open = useOpenItem()
  return (
    <section aria-label="Start here">
    <Sheet tight port={item.state === 'begun' ? 'open' : 'off'}>
      <p className="label text-accent">{item.state === 'begun' ? 'Carry on with' : 'A good one to do now'}</p>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-60">
          <p className="font-serif text-xl leading-snug font-semibold">{item.title}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-4 text-sm text-muted"><span>{about(item)}</span><Difficulty level={item.difficulty} /></p>
        </div>
        <Button onClick={() => void open(item)}>{item.state === 'begun' ? 'Continue' : 'Start'} <ArrowRight size={16} aria-hidden /></Button>
      </div>
    </Sheet>
    </section>
  )
}

function Group({ kind, items, whole }: { kind: (typeof KINDS)[number]; items: PracticeItem[]; whole: boolean }) {
  const [all, setAll] = useState(false)
  const open = useOpenItem()
  if (!items.length) return null
  const shown = all || whole ? items : items.slice(0, SHOWN)
  const done = items.filter((i) => i.state === 'done').length
  return (
    <Block title={kind.name} aside={<span className="text-sm whitespace-nowrap text-muted">{kind.id === 'drill' ? '' : `${done} of ${items.length} done`}</span>}>
      <p className="mb-1 text-sm text-muted">{kind.note}</p>
      <ul>
        {shown.map((item) => (
          <li key={`${item.from} ${item.id}`} className="[content-visibility:auto] [contain-intrinsic-size:auto_3.5rem]">
            <a href={item.to} onClick={(e) => void open(item, e)} className="group -mx-3 grid grid-cols-[1.125rem_minmax(0,1fr)_auto] items-baseline gap-x-3 rounded-[3px] px-3 py-2 hover:bg-sunk">
              <Port state={portOf[item.state]} className="translate-y-0.5" />
              <span className="font-serif leading-snug font-semibold group-hover:underline">{item.title}</span>
              <span className="text-sm text-muted">
                {item.state === 'done' ? <span className="inline-flex items-center gap-1 font-semibold text-good"><Check size={14} strokeWidth={3} aria-hidden /> Done</span> : item.state === 'begun' ? <span className="font-semibold text-accent">In progress</span> : ''}
              </span>
              <span className="col-span-2 col-start-2 flex flex-wrap items-center gap-x-4 text-sm text-muted">
                <span>{about(item)}</span>
                {item.kind !== 'drill' && <Difficulty level={item.difficulty} />}
                <NeedsLabel needs={item.needs} />
              </span>
            </a>
          </li>
        ))}
      </ul>
      {shown.length < items.length && <Button variant="secondary" size="sm" className="mt-2" onClick={() => setAll(true)}>Show all {items.length}</Button>}
    </Block>
  )
}
