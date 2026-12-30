/** One job in the practice AWS account: the request, a terminal, and a drawing of what the account holds. */
import { useState } from 'react'
import { Navigate, useParams } from 'react-router'
import BackToProblems from '../components/BackToProblems'
import { Page } from '../components/ui'
import Computer from '../places/Computer'
import { progressOf, reached } from '../places/progress'
import Editor from '../terminal/Editor'
import Request from '../terminal/Request'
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
    <Page wide title={job.title} subtitle={`${job.about} Simulated AWS account. It costs nothing and needs no sign-up.`} back={<BackToProblems to="/operations/cloud" name="Cloud" />}>
      <div className="grid items-start gap-x-8 gap-y-10 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <Request key={round} ticket={job.ticket} hints={job.hints} lesson={job.lesson} port={port} how={how} check={check} again={again}
          tasks={how ? job.tasks.map((t) => ({ name: t.name, done: t.ok(desk), why: t.why })) : []} />
        <div className="flex min-w-0 flex-col gap-10">
          <div className="min-w-0 [&_.term]:h-[min(34rem,65vh)]">
            {session.editing === undefined
              ? <Computer key={round} book="cloud" more={manual} prompt={prompt(session)} raw={session.begun !== undefined} lines={lines} send={send} />
              : <Editor name={session.editing} text={filesAt(session)[session.editing] ?? ''} where={serverAt(session)?.tags.Name ?? 'the laptop'} close={closeEditor} />}
          </div>
          <section aria-labelledby="seen">
            <h2 id="seen" className="mb-3 font-serif text-lg font-semibold">Seen from outside</h2>
            <dl className="job-sights">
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
