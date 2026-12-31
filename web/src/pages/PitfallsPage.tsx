import { Link } from 'react-router'
import Pitfalls from '../components/Pitfalls'
import { Loading, Page } from '../components/ui'
import { useApi } from '../lib/api'
import type { LessonPitfalls } from '../lib/lessons'

/** The pitfalls of every lesson in one place, to read through before an exam. */
export default function PitfallsPage() {
  const { data, error } = useApi<LessonPitfalls[]>('/api/lessons/pitfalls')
  if (!data) return <Loading error={error} />
  return (
    <Page title="Common pitfalls" subtitle="What often goes wrong, how you notice it and how to avoid it."
      back={<p className="mb-4 text-sm"><Link to="/learn" className="link">All lessons</Link></p>}>
      {data.length === 0 && <p>No lesson of this system lists pitfalls yet.</p>}
      {data.map((lesson) => (
        <section key={lesson.id} aria-label={lesson.title} className="mb-10 max-w-3xl">
          <h2 className="mb-4 border-b border-line pb-2 font-serif text-2xl font-semibold">
            <Link to={`/learn/${lesson.id}#pitfalls`} className="hover:underline">{lesson.title}</Link>
          </h2>
          <Pitfalls pitfalls={lesson.pitfalls} practice={lesson.practice} />
        </section>
      ))}
    </Page>
  )
}
