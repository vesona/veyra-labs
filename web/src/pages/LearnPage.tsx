import { type FormEvent } from 'react'
import { Link } from 'react-router'
import { hasWords } from '../components/ListFilter'
import { RunStop } from '../components/Ports'
import Sheet from '../components/Sheet'
import { Block, Button, Difficulty, Loading, Page, SearchField } from '../components/ui'
import { skillName, useApi } from '../lib/api'
import { askPartner } from '../lib/labContext'
import type { LessonList } from '../lib/lessons'
import { useRemembered } from '../lib/remember'
import { practiceLink } from '../lib/practice'
import { useSide } from '../lib/side'
import type { Room } from '../lib/rooms'

export default function LearnPage() {
  const operations = useSide() === 'operations'
  const { data, error } = useApi<LessonList>(operations ? '/api/lessons?operations=true' : '/api/lessons')
  const [wanted, setWanted] = useRemembered('learn.find', '')
  // A practice set gathers the work of one system, so there is none under Operations.
  const rooms = useApi<Room[]>(operations ? null : '/api/rooms').data
  if (!data) return <Loading error={error} />

  const shown = data.lessons.filter((l) => hasWords(`${l.title} ${l.summary} ${skillName(l.skill)}`, wanted.trim()))
  const skills = [...new Set(shown.map((l) => l.skill))]
  const teach = (event: FormEvent) => {
    event.preventDefault()
    if (wanted.trim()) askPartner(`Teach me ${wanted.trim()}. Take one idea at a time and check I follow before going on.`)
  }

  const done = (skill: string) => data.lessons.filter((l) => l.skill === skill && l.completed).length
  const total = (skill: string) => data.lessons.filter((l) => l.skill === skill).length

  return (
    <Page title="Learn" subtitle={operations ? 'Networks between sites, the cloud, mail and security. For when the basics of Linux and networking are familiar.' : 'From your first command to fixing real faults. No experience needed.'}
      actions={<Link to="/practice" className="link text-sm">Skip to the practice</Link>}>
      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label="Lessons by topic" className="hidden lg:block">
          <ul className="sticky top-4 max-h-[calc(100vh-2rem)] overflow-y-auto text-[0.9375rem]" data-lenis-prevent>
            {skills.map((skill) => (
              <li key={skill}>
                <a href={`#${skill}`} className="flex items-baseline justify-between gap-3 rounded-[3px] px-3 py-1.5 text-muted hover:bg-sunk hover:text-ink">
                  {skillName(skill)}<span className="text-sm tabular-nums"><span className="sr-only">, </span>{done(skill)}<span aria-hidden>/</span><span className="sr-only"> of </span>{total(skill)}<span className="sr-only"> completed</span></span>
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0">
          {data.next && !wanted.trim() && (
            <section aria-label="Start here" className="mb-8">
              <Sheet port="off" stub={<Button asChild><Link to={`/learn/${data.next.id}`}>Read the lesson</Link></Button>}>
                <p className="label text-accent">{data.lessons.some((l) => l.completed) ? 'Your next lesson' : 'Start here'}</p>
                <h2 className="mt-1 font-serif text-2xl leading-snug font-semibold">{data.next.title}</h2>
                <p className="mt-1 text-muted">{data.next.reason}</p>
                <p className="mt-3 text-sm text-muted">Read a lesson, pass its short check, then fix something broken that uses it.</p>
              </Sheet>
            </section>
          )}

          <form onSubmit={teach} className="flex flex-wrap gap-2">
            <SearchField className="min-w-0 flex-1 basis-60" value={wanted} onChange={(e) => setWanted(e.target.value)} maxLength={200}
              placeholder={`Search ${data.lessons.length} lessons, such as: permissions`} aria-label="What do you want to learn?" />
            {/* Asked for once there is something to teach. Its answers come from the model, so that is said with it. */}
            {wanted.trim() && <Button type="submit" variant="secondary">Ask your lab partner to teach it</Button>}
          </form>
          {wanted.trim() && <p className="appear mt-2 text-sm text-muted">The lab partner teaches it with your AI model, which can get facts wrong. The request goes in its message box for you to send.</p>}

          {shown.length === 0 && <p className="py-6 text-muted" role="status">No lesson covers that yet. Ask your lab partner with the button above, or clear the box to see every lesson.</p>}
          <div className="mt-8 space-y-8">
            {skills.map((skill) => {
              const lessons = shown.filter((l) => l.skill === skill)
              const sets = rooms?.filter((r) => r.skill === skill).sort((a, b) => a.part - b.part) ?? []
              return (
                <Block key={skill} id={skill} title={skillName(skill)}
                  aside={<span className="flex gap-x-4 text-sm text-muted"><span>{lessons.filter((l) => l.completed).length} of {lessons.length} completed</span><Link to={practiceLink(skill)} className="link">Practice this topic</Link></span>}>
                  {/* One cable through the lessons, and the practice at the end of it. */}
                  <ol>
                    {lessons.map((l, i) => (
                      <RunStop key={l.id} state={l.completed ? 'on' : l.tried ? 'open' : 'off'} last={i === lessons.length - 1 && !sets.length}>
                        <h3 className="font-serif text-lg leading-snug font-semibold"><Link to={`/learn/${l.id}`} className="hover:text-accent hover:underline">{l.title}</Link></h3>
                        <p className="mt-0.5 text-muted">{l.summary.replaceAll('`', '')}</p>
                        <p className="mt-1 flex flex-wrap items-center gap-x-4 text-sm text-muted">
                          <Difficulty level={l.difficulty} />
                          {l.completed && <span className="font-semibold text-good">Completed</span>}
                          {!l.completed && l.tried && <span className="font-semibold text-warn">Check not passed yet</span>}
                        </p>
                      </RunStop>
                    ))}
                    {sets.map((r, i) => (
                      <RunStop key={r.id} state={r.done === r.tasks.length ? 'on' : r.done ? 'open' : 'off'} last={i === sets.length - 1}>
                        <p className="flex flex-wrap items-baseline gap-x-4"><Link to={`/rooms/${r.id}`} className="link font-semibold">{r.parts > 1 ? `Practice set ${r.part}` : 'Practice set'}</Link>
                          <span className="text-sm text-muted">{r.done} of {r.tasks.length} tasks done</span></p>
                      </RunStop>
                    ))}
                  </ol>
                </Block>
              )
            })}
          </div>
        </div>
      </div>
    </Page>
  )
}
