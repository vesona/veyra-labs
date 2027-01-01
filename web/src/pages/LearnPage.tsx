import { Link, useLocation } from 'react-router'
import Filtered, { countOf, useFilters } from '../components/Filtered'
import ListActions from '../components/ListActions'
import ListAndSheet, { RowStatus, useWide, type Group } from '../components/ListAndSheet'
import MarkDone from '../components/MarkDone'
import Sheet from '../components/Sheet'
import { Button, Difficulty, Loading, Page, Title } from '../components/ui'
import { Task } from '../components/Prose'
import { skillName, useApi } from '../lib/api'
import { byLevel, byName, byState, easiest, hardest, usual } from '../lib/facets'
import { askPartner } from '../lib/labContext'
import type { LessonList, LessonPitfalls, LessonSummary, LessonView } from '../lib/lessons'
import { useRemembered } from '../lib/remember'
import { practiceLink } from '../lib/practice'
import { useSide } from '../lib/side'
import type { Room } from '../lib/rooms'

export default function LearnPage() {
  const operations = useSide() === 'operations'
  const { data, error, reload } = useApi<LessonList>(operations ? '/api/lessons?operations=true' : '/api/lessons')
  // A practice set gathers the work of one system, so there is none under Operations.
  const rooms = useApi<Room[]>(operations ? null : '/api/rooms').data
  const lessons = data?.lessons ?? []
  const pitfalls = useApi<LessonPitfalls[]>(operations ? null : '/api/lessons/pitfalls').data
  const filters = useFilters('learn', lessons, [
    { id: 'topic', name: 'Topic', of: (l) => l.skill, options: [...new Set(lessons.map((l) => l.skill))].map((id) => ({ id, name: skillName(id) })) },
    byLevel(), byState((l) => (l.completed ? 'done' : l.tried ? 'tried' : 'new'), 'Completed'),
  ], {
    // Topics stay in the order they are best learned in.
    sorts: [usual((all) => [...new Set(all.map((l) => l.skill))].map((skill) => ({ title: skillName(skill), entries: all.filter((l) => l.skill === skill) }))), easiest(), hardest(), byName()],
    text: (l) => `${l.title} ${l.summary} ${skillName(l.skill)}`,
  })
  const [picked, setPicked] = useRemembered<string | undefined>(`learn.sheet.${operations}`, undefined)
  const linked = useLocation().hash.slice(1)
  const beside = useWide()
  if (!data) return <Loading error={error} />

  const next = filters.active || !filters.usual ? undefined : lessons.find((l) => l.id === data.next?.id)
  const sets = (skill?: string) => (filters.active || !filters.usual ? [] : rooms?.filter((r) => r.skill === skill).sort((a, b) => a.part - b.part) ?? [])
  // A link such as /learn#networking opens that topic, until something is chosen.
  const from = filters.shown.find((l) => l.skill === linked)
  const known = (id?: string) => filters.shown.some((l) => l.id === id) || !!rooms?.some((r) => r.id === id && !filters.active)
  const selected = known(picked) ? picked : beside ? (from ?? next ?? filters.shown[0])?.id : undefined
  const typed = filters.typed.trim()

  const row = (l: LessonSummary) => ({
    id: l.id, state: l.completed ? 'on' as const : l.tried ? 'open' as const : 'off' as const, title: l.title, detail: <Difficulty level={l.difficulty} />,
    status: <RowStatus done={l.completed && (l.marked ? 'Marked done' : 'Completed')} tried={l.tried} />,
  })
  const groups: Group[] = [
    ...next ? [{ title: lessons.some((l) => l.completed) ? 'Your next lesson' : 'Start here', rows: [row(next)] }] : [],
    ...filters.groups.map(({ title, entries }) => ({
      title, aside: `${entries.filter((l) => l.completed).length} of ${entries.length} completed`, shut: filters.usual,
        rows: [
          ...entries.filter((l) => l !== next).map(row),
          ...sets(entries[0].skill).map((r) => ({
            id: r.id, state: r.done === r.tasks.length ? 'on' as const : r.done ? 'open' as const : 'off' as const,
            title: r.parts > 1 ? `Practice set ${r.part}` : 'Practice set', detail: `${r.done} of ${r.tasks.length} tasks done`,
          })),
        ],
    })).filter((g) => g.rows.length),
  ]

  return (
    <Page wide title="Learn" subtitle={operations ? 'Networks between sites, the cloud, mail and security. For when the basics of Linux and networking are familiar.' : 'From your first command to fixing real faults. No experience needed.'}
      actions={<ListActions make={!!pitfalls?.length && <Link to="/learn/pitfalls" className="link text-sm">Common pitfalls</Link>} />}>
      <Filtered filters={filters} what="lessons" example="permissions">
      <ListAndSheet name={`learn.${operations}`} all={filters.active} groups={groups} selected={selected} choose={(id) => setPicked(id === selected && !beside ? undefined : id)}
        count={countOf(filters, 'lessons')} 
        empty={typed ? (
          <>
            <p>No lesson covers that yet.</p>
            <Button variant="secondary" className="my-3" onClick={() => askPartner(`Teach me ${typed}. Take one idea at a time and check I follow before going on.`)}>Ask your lab partner to teach it</Button>
            <p className="text-sm">The lab partner uses your AI model, which can get facts wrong. The request goes in its message box for you to send.</p>
          </>
        ) : 'No lesson matches. Take a filter off.'}
        sheet={(id, titled) => {
          const lesson = lessons.find((l) => l.id === id)
          return lesson ? <LessonSheet key={id} lesson={lesson} titled={titled} why={next?.id === id ? data.next?.reason : undefined}
            // The sheet stays on this lesson, though another may now be the next one.
            changed={() => { setPicked(id); reload() }} />
            : <SetSheet key={id} room={rooms!.find((r) => r.id === id)!} titled={titled} />
        }} />
      </Filtered>
    </Page>
  )
}

/** What a lesson is about, before it is opened: its parts, and the work it prepares for. */
function LessonSheet({ lesson, titled, why, changed }: { lesson: LessonSummary; titled: boolean; why?: string; changed: () => void }) {
  const whole = useApi<LessonView>(`/api/lessons/${encodeURIComponent(lesson.id)}`).data
  return (
    <Sheet aria-label={lesson.title} className="appear"
      stub={<div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Button asChild><Link to={`/learn/${lesson.id}`}>{lesson.completed ? 'Read it again' : 'Read the lesson'}</Link></Button>
        <Link to={practiceLink(lesson.skill)} className="link text-sm">Practice {skillName(lesson.skill)}</Link>
        {(!lesson.completed || lesson.marked) && <MarkDone id={lesson.id} marked={lesson.marked} changed={changed} />}
      </div>}>
      {why && <p className="label text-accent">Your next lesson</p>}
      {titled && <Title size="lg" className="mt-1">{lesson.title}</Title>}
      <p className="mt-1 flex flex-wrap items-center gap-x-4 text-sm text-muted"><span>{skillName(lesson.skill)}</span><Difficulty level={lesson.difficulty} /></p>
      <div className="mt-3"><Task text={lesson.summary} /></div>
      {whole && (
        <div className="appear mt-5 grid gap-x-10 gap-y-5 sm:grid-cols-2">
          <div>
            <h3 className="label">In this lesson</h3>
            <ol className="mt-1.5 list-decimal space-y-1 pl-5 marker:text-muted">{whole.parts.map((p) => <li key={p.title}>{p.title.replaceAll('`', '')}</li>)}</ol>
          </div>
          {whole.practice.length > 0 && (
            <div>
              <h3 className="label">Work that uses it</h3>
              <ul className="mt-1.5 space-y-1">{whole.practice.slice(0, 6).map((p) => <li key={p.id}>{p.title}</li>)}</ul>
              {whole.practice.length > 6 && <p className="mt-1 text-sm text-muted">and {whole.practice.length - 6} more</p>}
            </div>
          )}
        </div>
      )}
    </Sheet>
  )
}

function SetSheet({ room, titled }: { room: Room; titled: boolean }) {
  return (
    <Sheet aria-label={skillName(room.skill)} className="appear" stub={<Button asChild><Link to={`/rooms/${room.id}`}>Open the practice set</Link></Button>}>
      {titled && <Title size="lg">{skillName(room.skill)}: {room.parts > 1 ? `practice set ${room.part}` : 'practice set'}</Title>}
      <p className="mt-1 text-sm text-muted">{room.done} of {room.tasks.length} tasks done</p>
      <ol className="mt-4 list-decimal space-y-1 pl-5 marker:text-muted">{room.tasks.map((t) => <li key={`${t.kind} ${t.id}`} className={t.done ? 'text-muted line-through' : undefined}>{t.title}</li>)}</ol>
    </Sheet>
  )
}
