import { ArrowRight } from 'lucide-react'
import Filtered, { countOf, useFilters } from '../components/Filtered'
import ListAndSheet, { RowStatus, useWide, type Group } from '../components/ListAndSheet'
import { AiNeeded, NeedsLabel } from '../components/Needs'
import Sheet from '../components/Sheet'
import { Button, Difficulty, Loading, Page, Title } from '../components/ui'
import { Task } from '../components/Prose'
import { byLevel, byName, byNeeds, byState, easiest, hardest, usual } from '../lib/facets'
import { KINDS, useOpenItem, usePractice, type PracticeItem } from '../lib/practice'
import { usePrefs } from '../lib/prefs'
import { useRemembered } from '../lib/remember'
import { useSide } from '../lib/side'
import { systems, systemName } from '../lib/systems'

/** What an item is, in a word or two. */
const fromName: Record<string, string> = {
  machines: 'Real machines',
  ticket: 'Ticket', task: 'RHCSA task', project: 'Project', alerts: 'Alert queue', investigation: 'Investigation', tuning: 'Rule tuning', logs: 'Log search', drills: 'Networking drills', lesson: 'Lesson',
}
const portOf = { new: 'off', begun: 'open', done: 'on' } as const
const begunFirst = { begun: 0, new: 1, done: 2 }
const about = (item: PracticeItem) => [item.where ?? (item.from === 'task' && !item.id.startsWith('rhcsa-') ? 'Task' : fromName[item.from]), item.os ? systemName(item.os) : 'Operations'].filter(Boolean).join(' · ')

export default function PracticePage() {
  const { data, error } = usePractice()
  const { prefs } = usePrefs()
  const side = useSide()
  const beside = useWide()
  const [picked, setPicked] = useRemembered<string | undefined>('practice.sheet', undefined)
  const topics = data?.topics ?? []
  // A lesson and a ticket may share a name, so the part of the app is in the id here.
  const items = data?.items.map((item) => ({ ...item, id: `${item.from}.${item.id}` })) ?? []
  const filters = useFilters('practice', items, [
    { id: 'topic', name: 'Topic', of: (i) => i.areas, options: topics, read: (t) => topics.find((x) => x.id === t || x.names.includes(t))?.id ?? t },
    byLevel(),
    { id: 'kind', name: 'Kind', of: (i) => i.kind, options: KINDS },
    { id: 'system', name: 'System', of: (i) => i.os ?? 'operations', options: [...systems.map((s) => ({ id: s.id, name: s.name })), { id: 'operations', name: 'Operations' }] },
    byState((i) => (i.state === 'begun' ? 'open' : i.state), 'Done'),
    byNeeds(),
  ], { text: (i) => `${i.title} ${i.where ?? ''} ${i.about ?? ''}`, start: { system: [side === 'operations' ? 'operations' : prefs.system] }, links: true,
    sorts: [usual((all) => KINDS.map((k) => ({ title: k.name, entries: all.filter((i) => i.kind === k.id) }))), easiest(), hardest(), byName()] })
  if (!data) return <Loading error={error} />

  const topic = filters.menus.find((m) => m.facet.id === 'topic')?.choices.filter((c) => c.on).map((c) => c.id) ?? []
  // Something under way comes first, then what is mainly about the topic, then the easier.
  const first = (a: PracticeItem, b: PracticeItem) => begunFirst[a.state] - begunFirst[b.state]
    || Number(topic.includes(b.areas[0])) - Number(topic.includes(a.areas[0])) || a.difficulty - b.difficulty
  const shown = filters.shown.toSorted(first)
  // One thing to do now, so that a long list does not have to be read before starting.
  const now = !filters.usual ? undefined : shown.find((i) => i.state === 'begun' && i.kind !== 'read')
    ?? KINDS.map((k) => shown.find((i) => i.kind === k.id && i.state === 'new' && !i.needs)).find((i) => i && i.kind !== 'read')
  const selected = shown.find((i) => i.id === picked)?.id ?? (beside ? (now ?? shown[0])?.id : undefined)
  const row = (i: PracticeItem) => ({
    id: i.id, state: portOf[i.state], title: i.title, status: <RowStatus open={i.state === 'begun'} done={i.state === 'done' && 'Done'} />,
    detail: <span className="pairs"><span className="paired"><span>{about(i)}</span><span className="flex flex-wrap items-center gap-x-4">{i.kind !== 'drill' && <Difficulty level={i.difficulty} />}<NeedsLabel needs={i.needs} /></span></span></span>,
  })
  const groups: Group[] = [
    ...now ? [{ title: now.state === 'begun' ? 'Carry on with' : 'A good one to do now', rows: [row(now)] }] : [],
    ...filters.groups.map(({ title, entries }) => ({
      title, aside: entries[0].kind === 'drill' && filters.usual ? '' : `${entries.filter((i) => i.state === 'done').length} of ${entries.length} done`,
      rows: (filters.usual ? entries.toSorted(first) : entries).filter((i) => i !== now).map(row),
    })).filter((g) => g.rows.length),
  ]

  return (
    <Page wide title="Find practice" subtitle="Everything there is to do, in one list. Take the system off to see the work of every system.">
      <Filtered filters={filters} what="practice" example="firewall">
      <ListAndSheet name="practice" groups={groups} selected={selected} choose={(id) => setPicked(id === selected && !beside ? undefined : id)}
        count={countOf(filters, 'to choose from')} empty="Nothing matches all of these. Take a filter off."
        sheet={(id, titled) => <ItemSheet key={id} item={shown.find((i) => i.id === id)!} titled={titled} />} />
      </Filtered>
    </Page>
  )
}

function ItemSheet({ item, titled }: { item: PracticeItem; titled: boolean }) {
  const open = useOpenItem()
  const kind = KINDS.find((k) => k.id === item.kind)!
  return (
    <Sheet aria-label={item.title} className="appear"
      stub={<Button onClick={() => void open(item)}>{item.state === 'begun' ? 'Continue' : item.kind === 'read' ? 'Read the lesson' : item.state === 'done' ? 'Do it again' : 'Start'} <ArrowRight size={16} aria-hidden /></Button>}>
      {titled && <Title size="lg">{item.title}</Title>}
      <p className="mt-1 flex flex-wrap items-center gap-x-4 text-sm text-muted"><span>{about(item)}</span>{item.kind !== 'drill' && <Difficulty level={item.difficulty} />}<NeedsLabel needs={item.needs} /></p>
      <div className="mt-4">{item.about ? <Task text={item.about} /> : <p>{kind.note}</p>}</div>
      <AiNeeded needs={item.needs} />
    </Sheet>
  )
}
