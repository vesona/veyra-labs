/** What a check of the work found. Every place that grades a job shows it with these. */
import { cn } from '../components/ui'

/** `detail` says why, for what is not right yet. */
export type Check = { name: string; ok: boolean; detail?: string }

export type Outcome = 'fixed' | 'unsafe' | 'broken'
export const says: Record<Outcome, string> = { fixed: 'Done. It works, and it is safe.', unsafe: 'It works, but it is not safe yet.', broken: 'Not done yet.' }

/** One line for each check. What is still wrong comes first, so it is in sight where the rest has to be scrolled to. */
export function CheckList({ list, className = 'flex flex-col gap-1', row }: { list: Check[]; className?: string; /** For each line. */ row?: string }) {
  return (
    <ul aria-label="The job now" className={className}>
      {[...list].sort((a, b) => Number(a.ok) - Number(b.ok)).map((c) => (
        <li key={c.name} className={cn('grid grid-cols-[1rem_minmax(0,1fr)] gap-x-2', row)}>
          <span aria-hidden className={c.ok ? 'text-good' : 'text-warn'}>{c.ok ? '✓' : '✗'}</span>
          <div>
            <span className="sr-only">{c.ok ? 'Done:' : 'Not done:'} </span>
            <span className={c.ok ? 'text-muted' : 'font-semibold'}>{c.name}</span>
            {c.detail && <p className="text-muted">{c.detail}</p>}
          </div>
        </li>
      ))}
    </ul>
  )
}

/** The list under a line that counts it, such as "Not done yet. 1 of 5 checks passed." */
export function Checks({ list, outcome, what = 'checks passed' }: { list: Check[]; outcome?: Outcome; /** What is counted. */ what?: string }) {
  const passed = list.filter((c) => c.ok).length
  return (
    <div className="flex flex-col gap-1.5">
      <p className={cn('font-semibold', passed === list.length ? 'text-good' : 'text-warn')}>{outcome && `${says[outcome]} `}{passed} of {list.length} {what}.</p>
      <CheckList list={list} />
    </div>
  )
}
