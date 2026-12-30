/** One job in the practice AWS account: the request, a terminal, and a drawing of what the account holds. */
import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import Sheet from '../components/Sheet'
import { Button, cn, KeepOptions, Page } from '../components/ui'
import Computer from '../places/Computer'
import { progressOf, reached } from '../places/progress'
import Account from './Account'
import './cloud.css'
import { jobs, verdict, type Job } from './jobs'
import { manual } from './manual'
import { jobId, load, save, savedAt, type Saved } from './saved'
import { filesAt, newSession, prompt, serverAt, type as typeLine, type Session } from './shell'

export default function CloudPage() {
  const { id } = useParams()
  const job = jobs.find((j) => j.id === id)
  // Keyed, so that another job starts with its own account and window.
  return job ? <Desk key={job.id} job={job} /> : <Navigate to="/problems" replace />
}

const opening = ['The office laptop. You are signed in to AWS as an administrator, in eu-west-2.', 'Type man for the commands, or aws help.', '']

function Desk({ job }: { job: Job }) {
  const [round, setRound] = useState(() => load(job).round)
  const [session, setSession] = useState<Session>(() => newSession(load(job).desk))
  const [lines, setLines] = useState<string[]>(opening)
  const [hints, setHints] = useState(0)
  // The account as it was when the work was last checked, so that a later change asks to be checked again.
  const [checked, setChecked] = useState<Session['desk']>()
  const { desk } = session
  const keep = (saved: Saved) => save(job, saved)

  const send = (line: string) => {
    const next = typeLine(session, line), same = JSON.stringify(next.session.desk) === JSON.stringify(desk)
    // Looking around changes nothing, so what was checked stays checked.
    setSession(same ? { ...next.session, desk } : next.session)
    if (!same) keep({ round, desk: next.session.desk })
    setLines([...lines, `${prompt(session)} ${line}`, ...next.out].slice(-600))
  }
  const closeEditor = (text?: string) => {
    const next = structuredClone(session), name = next.editing!
    delete next.editing
    if (text !== undefined) { filesAt(next)[name] = text && !text.endsWith('\n') ? `${text}\n` : text; keep({ round, desk: next.desk }) }
    setSession(next)
    setLines([...lines, text === undefined ? `${name} was not saved.` : `Saved ${name}.`])
  }
  const check = () => {
    setChecked(desk)
    // Counted toward skills like a job in a 3D place: once, and kept after Start again.
    if (verdict(job, desk) === 'fixed') reached(jobId(job.id), 'done')
  }
  const again = () => {
    const fresh = job.start(round + 1)
    setRound(round + 1)
    setSession(newSession(fresh))
    keep({ round: round + 1, desk: fresh })
    setLines(opening)
    setChecked(undefined)
  }
  const how = checked === desk ? verdict(job, desk) : undefined
  const begun = localStorage.getItem(savedAt(job.id)) !== null
  const port = how === 'fixed' || progressOf(jobId(job.id)) === 'done' ? 'on' : begun ? 'open' : 'off'

  return (
    <Page wide title={job.title} subtitle={`${job.about} Simulated AWS account. It costs nothing and needs no sign-up.`} back={<p className="mb-3 text-sm"><Link to="/problems" className="link">Problems</Link></p>}>
      <div className="grid items-start gap-x-8 gap-y-10 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="flex flex-col gap-5">
          <Sheet tight port={port} aria-label="The request" stub={<div className="flex flex-wrap gap-2">
            <Button onClick={check}>Check my work</Button>
            {hints < job.hints.length && <Button variant="secondary" onClick={() => setHints(hints + 1)}>Hint</Button>}
            <Button variant="ghost" onClick={again}>Start again</Button>
          </div>}>
            <div className="reading flex flex-col gap-3">{job.ticket.map((line) => <p key={line}><KeepOptions text={line} /></p>)}</div>
          </Sheet>
          {how && (
            <div role="status" className="flex flex-col gap-2 text-sm">
              <p className={cn('font-semibold', how === 'fixed' ? 'text-good' : 'text-warn')}>
                {how === 'fixed' ? 'Done. It works, and it is safe.' : how === 'unsafe' ? 'It works, but it is not safe yet.' : 'Not done yet.'}
              </p>
              <ul className="flex flex-col gap-1.5">
                {job.tasks.map((t) => {
                  const ok = t.ok(desk)
                  return <li key={t.name} className={ok ? 'text-muted' : 'text-warn'}><span aria-hidden>{ok ? '✓' : '✗'}</span><span className="sr-only">{ok ? 'Done:' : 'Not done:'}</span> {t.name}{!ok && <span className="block pl-4 text-muted">{t.why}</span>}</li>
                })}
              </ul>
            </div>
          )}
          {hints > 0 && <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">{job.hints.slice(0, hints).map((h) => <li key={h}><KeepOptions text={h} /></li>)}</ol>}
          <p className="text-sm text-muted">New to this? <Link to={`/learn/${job.lesson}`} className="link">Read the lesson</Link> first. It stays open to you while you work.</p>
        </div>
        <div className="flex min-w-0 flex-col gap-10">
          <div className="min-w-0 [&_.term]:h-[min(34rem,65vh)]">
            {session.editing === undefined
              ? <Computer key={round} book="cloud" more={manual} prompt={prompt(session)} raw={session.begun !== undefined} lines={lines} send={send} />
              : <Editor name={session.editing} text={filesAt(session)[session.editing] ?? ''} where={serverAt(session)?.tags.Name ?? 'the laptop'} close={closeEditor} />}
          </div>
          <section aria-labelledby="seen">
            <h2 id="seen" className="mb-3 font-serif text-lg font-semibold">Seen from outside</h2>
            <dl className="cloud-sights">
              {job.sights(desk).map((s) => <div key={s.address}><dt>{s.from} opens <b>{s.address}</b></dt><dd className="font-serif">{s.shows}</dd></div>)}
            </dl>
          </section>
          <section aria-labelledby="holds">
            <h2 id="holds" className="font-serif text-lg font-semibold">What the account holds</h2>
            <p className="mb-4 text-sm text-muted">Routes, rules and policies are not drawn. Look those up in the terminal.</p>
            <Account cloud={desk.cloud} />
          </section>
        </div>
      </div>
    </Page>
  )
}

/** A plain editor in the terminal's place, for files that are too long for one line. */
function Editor({ name, text, where, close }: { name: string; text: string; where: string; close: (text?: string) => void }) {
  const [draft, setDraft] = useState(text)
  return (
    <div className="desk-term term term-appliance cloud-editor text-sm">
      <div className="term-main">
        <div className="term-tools">
          <span>{name} on {where}</span>
          <button type="button" data-main onClick={() => close(draft)}>Save and close</button>
          <button type="button" onClick={() => close()}>Close without saving</button>
        </div>
        <textarea autoFocus aria-label={name} value={draft} spellCheck={false} onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && ['s', 'x'].includes(e.key.toLowerCase()) && (e.key.toLowerCase() === 's' || e.currentTarget.selectionStart === e.currentTarget.selectionEnd)) { e.preventDefault(); close(draft) } }} />
      </div>
    </div>
  )
}
