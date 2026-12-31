import type { Debrief } from '../lib/api'
import { Title } from './ui'

const when = { before: 'looked before changing anything', after: 'looked only after a change', never: 'not looked at' }

/** How the fault was narrowed down, step by step. Read from the commands run; not scored. */
export default function LayerReview({ review }: { review: NonNullable<Debrief['layers']> }) {
  return (
    <section id="layer-review" className="mt-6">
      <Title as="h3" size="sm">How you narrowed it down</Title>
      <p className="text-sm text-muted">Before your first change you had looked at {review.before} of {review.layers.length} steps. This sees your commands, not what you learned from them.</p>
      <ol className="mt-2 list-decimal space-y-1 pl-5">
        {review.layers.map((l) => (
          <li key={l.layer}>
            <span className="font-semibold">{l.layer}:</span> {when[l.when]}.{l.when === 'never' && <span className="text-muted"> {l.question} You did not rule it out.</span>}
          </li>
        ))}
      </ol>
    </section>
  )
}
