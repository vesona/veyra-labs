/** The left side of a job with a terminal: the request, what a check found and the hints. */
import { useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Task } from '../components/Prose'
import Sheet from '../components/Sheet'
import { Block, Button, cn, KeepOptions } from '../components/ui'
import type { PortState } from '../components/Ports'
import { CheckList, says, type Outcome } from '../places/Checks'

export default function Request({ ticket, hints, lesson, reading, port, how, tasks, after = [], next, check, again }: {
  ticket: string[]; hints: string[]; /** Its id. */ lesson?: string; /** Commands to look up, where there is no lesson. */ reading?: string[]; port: PortState
  /** The last check, unless something has changed since. */ how?: Outcome; tasks: { name: string; done: boolean; why: string }[]
  /** Read once it is done. */ after?: string[]; /** Where to go once it is done. */ next?: ReactNode; check: () => void; again: () => void
}) {
  const [shown, setShown] = useState(0)
  const found = useRef<HTMLDivElement>(null)
  // A long request pushes what the check found out of sight, so it is brought up.
  const look = () => { check(); requestAnimationFrame(() => found.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })) }
  return (
    <>
      <Sheet tight port={port} cable="right" aria-label="The request" className="job-sheet" stub={<div className="flex flex-wrap items-center gap-2">
        <Button onClick={look}>Check my work</Button>
        {shown < hints.length && <Button variant="secondary" onClick={() => setShown(shown + 1)}>Hint</Button>}
        <Button variant="ghost" onClick={again}>Start again</Button>
      </div>}>
        <p className="label mb-2 text-accent">The request</p>
        <div className="flex flex-col gap-3">{ticket.map((line) => <Task key={line} text={line} />)}</div>
        <p className="mt-4 text-sm text-muted">{lesson && <>New to this? <Link to={`/learn/${lesson}`} className="link">Read the lesson</Link> first. It stays open to you while you work.</>}{reading && <>Worth reading with man: {reading.join(', ')}.</>}</p>
      </Sheet>
      {how && (
        <div ref={found} role="status" className="scroll-my-24">
          <Block title={says[how]} label="What the check found" aside={<span className={cn('text-sm font-semibold', how === 'fixed' ? 'text-good' : 'text-warn')}>{tasks.filter((t) => t.done).length} of {tasks.length}</span>} flush>
            <CheckList list={tasks.map((t) => ({ name: t.name, ok: t.done, detail: t.done ? undefined : t.why }))} className="divide-y divide-line" row="px-(--inset) py-2.5 text-sm" />
            {how === 'fixed' && after.length > 0 && <div className="space-y-2 border-t border-line px-(--inset) py-3 text-sm">{after.map((line) => <p key={line}><KeepOptions text={line} /></p>)}</div>}
          </Block>
          {how === 'fixed' && next}
        </div>
      )}
      {shown > 0 && <Block title="Hints" aside={<span className="text-sm text-muted">{shown} of {hints.length}</span>}><ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">{hints.slice(0, shown).map((h) => <li key={h}><KeepOptions text={h} /></li>)}</ol></Block>}
    </>
  )
}
