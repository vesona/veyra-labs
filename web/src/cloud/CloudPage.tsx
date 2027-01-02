/** One job in the practice AWS account: the request, a terminal, and a drawing of what the account holds. */
import { useState } from 'react'
import { Navigate, useParams } from 'react-router'
import BackToProblems from '../components/BackToProblems'
import { Block, Page } from '../components/ui'
import Computer from '../places/Computer'
import { progressOf, reached } from '../places/progress'
import Editor from '../terminal/Editor'
import { JobDesk, Machine, Sights } from '../terminal/JobDesk'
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
      <JobDesk request={<Request key={round} ticket={job.ticket} hints={job.hints} lesson={job.lesson} port={port} how={how} check={check} again={again}
          tasks={how ? job.tasks.map((t) => ({ name: t.name, done: t.ok(desk), why: t.why })) : []} />}>
          <Machine name="The office laptop">
            {session.editing === undefined
              ? <Computer key={round} book="cloud" history={`cloud-${job.id}`} more={manual} prompt={prompt(session)} raw={session.begun !== undefined} lines={lines} send={send} />
              : <Editor name={session.editing} text={filesAt(session)[session.editing] ?? ''} where={serverAt(session)?.tags.Name ?? 'the laptop'} close={closeEditor} />}
          </Machine>
          <Sights title="Seen from outside" list={job.sights(desk).map((s) => ({ who: <>{s.from} opens <b>{s.address}</b></>, shows: s.shows }))} />
          <Block title="What the account holds">
            <p className="mb-4 text-sm text-muted">Routes, rules and policies are not drawn. Look those up in the terminal.</p>
            <Account cloud={desk.cloud} />
          </Block>
      </JobDesk>
    </Page>
  )
}
