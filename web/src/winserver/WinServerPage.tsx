/** One job on the practice Windows Server: the request beside its PowerShell window, graded on the server it leaves. */
import { useState } from 'react'
import { Navigate, useParams } from 'react-router'
import BackToProblems from '../components/BackToProblems'
import { Page } from '../components/ui'
import Computer from '../places/Computer'
import { progressOf, reached } from '../places/progress'
import { useSystemOf } from '../lib/side'
import { JobDesk, Machine } from '../terminal/JobDesk'
import Request from '../terminal/Request'
import { all } from './cmdlets'
import { jobs, verdict, type Job } from './jobs'
import { begun, jobId, load, save } from './saved'
import { prompt, run, type Shell } from './shell'

export default function WinServerPage() {
  const { id } = useParams()
  useSystemOf('windows')
  const job = jobs.find((j) => j.id === id)
  // Keyed, so that another job starts with its own server and window.
  return job ? <Desk key={job.id} job={job} /> : <Navigate to="/problems" replace />
}

const opening = ['Windows PowerShell', 'You are signed in on DC01 as CORP\\Administrator. Type man for the commands.', '']

function Desk({ job }: { job: Job }) {
  const [server, setServer] = useState(() => load(job))
  const [terminal, setTerminal] = useState<{ lines: string[]; pending?: Shell['pending']; vars: Shell['vars'] }>({ lines: opening, vars: {} })
  // The server as it was when the work was last checked, so that a later change asks to be checked again.
  const [checked, setChecked] = useState<typeof server>()
  const shownPrompt = terminal.pending ? 'Password:' : prompt

  const send = (line: string) => {
    const next = run(server, line, terminal.pending, terminal.vars)
    setServer(next.server)
    save(job, next.server)
    setTerminal({ pending: next.pending, vars: next.vars, lines: [...terminal.lines, `${shownPrompt} ${terminal.pending ? '********' : line}`, ...next.out].slice(-400) })
  }
  const check = () => {
    setChecked(server)
    // Counted toward skills like a job in a 3D place: once, and kept after Start again.
    if (verdict(job, server) === 'fixed') reached(jobId(job), 'done')
  }
  const again = () => {
    const fresh = job.start()
    setServer(fresh)
    save(job, fresh)
    setTerminal({ lines: opening, vars: {} })
    setChecked(undefined)
  }
  const how = checked === server ? verdict(job, server) : undefined
  const port = how === 'fixed' || progressOf(jobId(job)) === 'done' ? 'on' : begun(job) ? 'open' : 'off'

  return (
    <Page wide title={job.title} subtitle={`${job.about} Simulated Windows Server.`} back={<BackToProblems />}>
      <JobDesk request={<Request ticket={job.ticket} hints={job.hints} reading={job.reading} port={port} how={how} check={check} again={again}
        tasks={how ? job.tasks.map((t) => ({ name: t.name, done: t.ok(server), why: t.why })) : []} />}>
        <Machine name="DC01, the domain controller">
          <Computer book="winserver" more={all().map((c) => ({ use: c.use, does: c.does }))} prompt={shownPrompt} secret={!!terminal.pending} lines={terminal.lines} send={send} />
        </Machine>
      </JobDesk>
    </Page>
  )
}
