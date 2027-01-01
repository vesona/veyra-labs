import type { ScoreCard } from '../lib/api'

/** What a score is made of, one line each. Help that took nothing off is named without a number. */
export function ScoreLines({ of, className }: { of: ScoreCard; className?: string }) {
  return (
    <dl className={className}>
      {of.breakdown.map(({ label, points }) => (
        <div key={label} className="flex justify-between gap-3 py-0.5">
          <dt className="text-muted">{label}</dt>
          <dd className="tabular-nums">{label.startsWith('Hints used') && !points ? '' : `${points > 0 ? '+' : ''}${points}`}</dd>
        </div>
      ))}
    </dl>
  )
}
