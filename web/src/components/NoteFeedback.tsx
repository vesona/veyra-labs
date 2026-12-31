import type { Debrief } from '../lib/api'
import { Title } from './ui'

/** What the ticket note may be missing, and which telling questions were not asked. No score, and no model. */
export default function NoteFeedback({ note }: { note: NonNullable<Debrief['note']> }) {
  return (
    <section id="note-feedback" className="mt-6">
      <Title as="h3" size="sm">Your ticket note</Title>
      <p className="text-sm text-muted">This only looks for words, so read your note yourself too. Not scored.</p>
      <ul className="mt-2 space-y-2">
        {note.points.map((p) => (
          <li key={p.label}>
            <span className="font-semibold">{p.label}:</span> {p.found ? 'it looks like your note says this.' : <>could not spot this in your note. <span className="text-muted">{p.tip}</span></>}
          </li>
        ))}
      </ul>
      {note.missed.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer">Questions worth asking next time ({note.missed.length})</summary>
          <dl>
            {note.missed.map((q) => (
              <div key={q.id} className="mt-2"><dt className="font-semibold">{q.text}</dt><dd className="text-muted">{q.learned}</dd></div>
            ))}
          </dl>
        </details>
      )}
      <details className="mt-2">
        <summary className="cursor-pointer">A note that would do the job</summary>
        <blockquote className="reading mt-1 border-l-3 border-line pl-4 text-muted">{note.example}</blockquote>
      </details>
    </section>
  )
}
