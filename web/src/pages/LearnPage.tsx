import { Check } from 'lucide-react'
import { type FormEvent } from 'react'
import { Link } from 'react-router'
import { hasWords } from '../components/ListFilter'
import { Button, Difficulty, Loading, Page, Section } from '../components/ui'
import { skillName, useApi } from '../lib/api'
import { askPartner } from '../lib/labContext'
import type { LessonList } from '../lib/lessons'
import { useRemembered } from '../lib/remember'
import { practiceLink } from '../lib/practice'
import type { Room } from '../lib/rooms'

export default function LearnPage() {
  const { data, error } = useApi<LessonList>('/api/lessons')
  const [wanted, setWanted] = useRemembered('learn.find', '')
  const rooms = useApi<Room[]>('/api/rooms').data
  if (!data) return <Loading error={error} />

  const shown = data.lessons.filter((l) => hasWords(`${l.title} ${l.summary} ${skillName(l.skill)}`, wanted.trim()))
  const skills = [...new Set(shown.map((l) => l.skill))]
  const teach = (event: FormEvent) => {
    event.preventDefault()
    if (wanted.trim()) askPartner(`Teach me ${wanted.trim()}. Take one idea at a time and check I follow before going on.`)
  }

  return (
    <Page title="Learn" subtitle="From your first command to fixing real faults. No experience needed."
      actions={<Link to="/practice" className="link text-sm">Skip to the practice</Link>}>
      {data.next && (
        <Section title="Start here">
          <p className="font-serif text-xl font-semibold"><Link to={`/learn/${data.next.id}`} className="hover:text-accent">{data.next.title}</Link></p>
          <p className="mt-1 text-muted">{data.next.reason}</p>
          <Button asChild className="mt-3"><Link to={`/learn/${data.next.id}`}>Read the lesson</Link></Button>
        </Section>
      )}

      {!wanted.trim() && (
        <Section title="What you will learn" aside={`${data.lessons.length} short lessons`}>
          <ul className="flex flex-wrap gap-x-6 gap-y-2">
            {skills.map((skill) => <li key={skill}><a href={`#${skill}`} className="link">{skillName(skill)}</a></li>)}
          </ul>
          <p className="mt-3 text-sm text-muted">Read a lesson, pass its short check, then fix something broken that uses it.</p>
        </Section>
      )}

      <Section title="Find a topic">
        <form onSubmit={teach} className="flex flex-wrap gap-2">
          <input className="min-w-0 flex-1 basis-60" value={wanted} onChange={(e) => setWanted(e.target.value)} maxLength={200}
            placeholder="For example: permissions, or backups" aria-label="What do you want to learn?" />
          <Button type="submit" variant="secondary" disabled={!wanted.trim()}>Ask your lab partner to teach it</Button>
        </form>
        <p className="mt-2 text-sm text-muted">
          Typing narrows the lessons below. For anything they do not cover, the lab partner can teach it with your AI model, which can get facts wrong.
          The request goes in its message box for you to send.
        </p>
      </Section>

      {shown.length === 0 && <p className="py-6 text-muted" role="status">No lesson covers that yet. Ask your lab partner with the button above, or clear the box to see every lesson.</p>}
      {skills.map((skill) => {
        const lessons = shown.filter((l) => l.skill === skill)
        return (
          <Section key={skill} id={skill} title={skillName(skill)} aside={<>
            <p>{lessons.filter((l) => l.completed).length} of {lessons.length} completed</p>
            <p className="mt-1"><Link to={practiceLink(skill)} className="link">Practice this topic</Link></p>
            {rooms?.filter((r) => r.skill === skill).sort((a, b) => a.part - b.part).map((r) => (
              <p key={r.id} className="mt-1"><Link to={`/rooms/${r.id}`} className="link">{r.parts > 1 ? `Practice set ${r.part}` : 'Practice set'}</Link>
                <span className="block">{r.done} of {r.tasks.length} tasks done</span></p>
            ))}
          </>}>
            <ul>
              {lessons.map((l) => (
                <li key={l.id} className="py-4 first:pt-0 last:pb-0">
                  <h3 className="font-serif text-lg leading-snug font-semibold"><Link to={`/learn/${l.id}`} className="link">{l.title}</Link></h3>
                  <p className="mt-1">{l.summary.replaceAll('`', '')}</p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-4 text-sm text-muted">
                    <Difficulty level={l.difficulty} />
                    {l.completed && <span className="inline-flex items-center gap-1 font-semibold text-good"><Check size={14} strokeWidth={3} aria-hidden /> Completed</span>}
                    {!l.completed && l.tried && <span className="font-semibold">Check not passed yet</span>}
                  </p>
                </li>
              ))}
            </ul>
          </Section>
        )
      })}
    </Page>
  )
}
