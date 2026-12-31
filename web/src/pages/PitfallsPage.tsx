import { Link } from 'react-router'
import Pitfalls from '../components/Pitfalls'
import { Loading } from '../components/ui'
import { useApi } from '../lib/api'
import type { LessonPitfalls } from '../lib/lessons'
import { useWhere } from '../lib/useWhere'
import '../components/lesson.css'

/** The lesson on exam habits. Its own pitfalls are the habits at the top, so they are not listed a second time. */
const habitsLesson = 'rhcsa-exam-habits'

/** Advice for the day of a practical exam, in the order it is needed. */
const habits = [
  'First, check that you can reach every machine you have to work on.',
  'Read the whole task before you type, and note which machine it is for. The prompt shows where you are.',
  'Do only what is asked. Something extra can break another task.',
  'Do changes to disks, the network and the boot early, and restart right after them.',
  'Keep time at the end for one restart and a check of every task.',
]

/** The pitfalls of every lesson in one place, laid out as a lesson is: the topics at the side, the text beside them. */
export default function PitfallsPage() {
  const { data, error } = useApi<LessonPitfalls[]>('/api/lessons/pitfalls')
  const lessons = data?.filter((l) => l.id !== habitsLesson) ?? []
  const exam = !!data && lessons.length < data.length
  const places = [...(exam ? [{ id: 'exam-habits', title: 'Exam habits' }] : []), ...lessons.map(({ id, title }) => ({ id, title }))]
  const at = useWhere(places.map((p) => p.id))
  if (!data) return <Loading error={error} />

  const list = (
    <ol className="lesson-parts">
      {places.map((place, i) => (
        <li key={place.id} data-read={i <= at || undefined}>
          <Link to={`#${place.id}`} replace aria-current={i === at ? 'location' : undefined}><span /><span>{place.title}</span></Link>
        </li>
      ))}
    </ol>
  )

  return (
    <main id="main" className="lesson-room appear">
      <div className="lesson-desk">
        <aside className="lesson-side">
          <nav aria-label="On this page" className="max-lg:hidden">
            <p className="label mb-2">On this page</p>
            {list}
          </nav>
        </aside>
        <article className="lesson-article">
          <header className="lesson-head">
            <p className="crumbs"><Link to="/learn" className="link">All lessons</Link></p>
            <h1>Common pitfalls</h1>
            <p className="mt-1.5 text-muted">What often goes wrong, how you notice it and how to avoid it.</p>
          </header>
          {places.length > 0 && (
            // A small window has no room beside the text. Choosing a topic shuts the list again.
            <details className="mt-4 lg:hidden" onClick={(e) => { if ((e.target as Element).closest('a')) e.currentTarget.open = false }}>
              <summary className="cursor-pointer font-semibold">On this page</summary>
              <nav aria-label="Topics" className="mt-2 text-sm">{list}</nav>
            </details>
          )}
          {data.length === 0 && <p className="mt-6">No lesson of this system lists pitfalls yet.</p>}
          {exam && (
            <section id="exam-habits" aria-label="Exam habits" className="lesson-part">
              <h2>Exam habits</h2>
              <ul className="reading-face list-disc space-y-2 pl-5 marker:text-muted">{habits.map((habit) => <li key={habit}>{habit}</li>)}</ul>
              <p className="mt-4"><Link to={`/learn/${habitsLesson}`} className="link">The lesson on exam habits</Link></p>
            </section>
          )}
          {lessons.map((lesson) => (
            <section key={lesson.id} id={lesson.id} aria-label={lesson.title} className="lesson-part">
              <h2><Link to={`/learn/${lesson.id}`} className="hover:underline">{lesson.title}</Link></h2>
              <Pitfalls pitfalls={lesson.pitfalls} practice={lesson.practice} />
            </section>
          ))}
        </article>
      </div>
    </main>
  )
}
