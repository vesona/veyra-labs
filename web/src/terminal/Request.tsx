/** The left side of a job with a terminal: the request, what a check found, hints and the lesson. */
import { useState } from 'react'
import { Link } from 'react-router'
import Sheet from '../components/Sheet'
import { Button, cn, KeepOptions } from '../components/ui'
import type { PortState } from '../components/Ports'

export type Outcome = 'fixed' | 'unsafe' | 'broken'
const says: Record<Outcome, string> = { fixed: 'Done. It works, and it is safe.', unsafe: 'It works, but it is not safe yet.', broken: 'Not done yet.' }

export default function Request({ ticket, hints, lesson, port, how, tasks, after = [], check, again }: {
  ticket: string[]; hints: string[]; /** Its id. */ lesson: string; port: PortState
  /** The last check, unless something has changed since. */ how?: Outcome; tasks: { name: string; done: boolean; why: string }[]
  /** Read once it is done. */ after?: string[]; check: () => void; again: () => void
}) {
  const [shown, setShown] = useState(0)
  return (
    <div className="flex flex-col gap-5">
      <Sheet tight port={port} aria-label="The request" stub={<div className="flex flex-wrap gap-2">
        <Button onClick={check}>Check my work</Button>
        {shown < hints.length && <Button variant="secondary" onClick={() => setShown(shown + 1)}>Hint</Button>}
        <Button variant="ghost" onClick={again}>Start again</Button>
      </div>}>
        <div className="reading flex flex-col gap-3">{ticket.map((line) => <p key={line}><KeepOptions text={line} /></p>)}</div>
      </Sheet>
      {how && (
        <div role="status" className="flex flex-col gap-2 text-sm">
          <p className={cn('font-semibold', how === 'fixed' ? 'text-good' : 'text-warn')}>{says[how]}</p>
          <ul className="flex flex-col gap-1.5">
            {tasks.map((t) => <li key={t.name} className={t.done ? 'text-muted' : 'text-warn'}><span aria-hidden>{t.done ? '✓' : '✗'}</span><span className="sr-only">{t.done ? 'Done:' : 'Not done:'}</span> {t.name}{!t.done && <span className="block pl-4 text-muted">{t.why}</span>}</li>)}
          </ul>
          {how === 'fixed' && after.map((line) => <p key={line} className="mt-1"><KeepOptions text={line} /></p>)}
        </div>
      )}
      {shown > 0 && <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">{hints.slice(0, shown).map((h) => <li key={h}><KeepOptions text={h} /></li>)}</ol>}
      <p className="text-sm text-muted">New to this? <Link to={`/learn/${lesson}`} className="link">Read the lesson</Link> first. It stays open to you while you work.</p>
    </div>
  )
}
