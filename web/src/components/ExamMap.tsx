/** The exam as one open drawing: every topic, how far it has come, and what builds on what. */
import { Link } from 'react-router'
import { LINKS, PLACES } from '../lib/examMap'
import { topicName } from '../lib/rhcsa'
import './examMap.css'

export type TopicMarks = { id: string; total: number; alone: number; helped: number }

const x = (column: number) => 12.5 + column * 25
const y = (row: number) => 9 + row * 27

export default function ExamMap({ topics, now }: { topics: TopicMarks[]; now?: string }) {
  const begun = new Set(topics.filter((t) => t.alone + t.helped > 0).map((t) => t.id))
  return (
    <section aria-labelledby="exam-map" className="exam-map">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 id="exam-map" className="font-serif text-2xl font-semibold">The exam</h2>
        <span className="flex gap-x-4 text-sm"><Link to="/skills#exam-topics" className="link">Exam topics, step by step</Link><Link to="/skills#mock-exams" className="link">Mock exams</Link></span>
      </div>
      <p className="mt-1 text-sm text-muted"><span className="exam-key" data-kind="alone" /> solved alone <span className="exam-key" data-kind="helped" /> with help. A line runs to what builds on it.</p>
      <div className="exam-field">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          {LINKS.map(([a, b]) => {
            const [c1, r1] = PLACES[a], [c2, r2] = PLACES[b], x1 = x(c1), y1 = y(r1), x2 = x(c2), y2 = y(r2), mid = (x1 + x2) / 2
            const d = c1 === c2 ? `M${x1} ${y1}L${x2} ${y2}` : `M${x1} ${y1}C${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`
            return <path key={a + b} d={d} data-lit={begun.has(a) && begun.has(b)} />
          })}
        </svg>
        <ul>
          {topics.map((t) => {
            const [column, row] = PLACES[t.id]
            return (
              <li key={t.id} style={{ left: `${x(column)}%`, top: `${y(row)}%` }} data-now={t.id === now}>
                <Link to="/skills#exam-topics">
                  <span className="exam-name">{topicName(t.id)}</span>
                  <span aria-hidden className="exam-bar"><span data-kind="alone" style={{ flexGrow: t.alone }} /><span data-kind="helped" style={{ flexGrow: t.helped }} /><span style={{ flexGrow: t.total - t.alone - t.helped }} /></span>
                  <span className="sr-only">{t.alone} solved alone and {t.helped} with help, of {t.total} tasks{t.id === now && '. Your next step is here'}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
