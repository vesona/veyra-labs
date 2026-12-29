/** One job on the practice Windows Server: the request beside its PowerShell window, graded on the server it leaves. */
import { useState } from 'react'
import { Link, Navigate, useParams } from 'react-router'
import { Button, cn, KeepOptions, Page } from '../components/ui'
import Computer from '../places/Computer'
import { reached } from '../places/progress'
import { all } from './cmdlets'
import { jobs, verdict, type Job } from './jobs'
import { jobId, load, save } from './saved'
import { prompt, run, type Shell } from './shell'

export default function WinServerPage() {
  const { id } = useParams()
  const job = jobs.find((j) => j.id === id)
  // Keyed, so that another job starts with its own server and window.
  return job ? <Desk key={job.id} job={job} /> : <Navigate to="/problems" replace />
}

const opening = ['Windows PowerShell', 'You are signed in on DC01 as CORP\\Administrator. Type man for the commands.', '']

function Desk({ job }: { job: Job }) {
  const [server, setServer] = useState(() => load(job))
  const [terminal, setTerminal] = useState<{ lines: string[]; pending?: Shell['pending']; vars: Shell['vars'] }>({ lines: opening, vars: {} })
  const [hints, setHints] = useState(0)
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

  return (
    <Page title={job.title} subtitle={`${job.about} Simulated Windows Server.`} back={<p className="mb-3 text-sm"><Link to="/problems" className="link">Problems</Link></p>}>
      <div className="grid gap-8 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <div className="flex flex-col gap-5">
          <section aria-label="The request" className="reading flex flex-col gap-3">
            {job.ticket.map((line) => <p key={line}><KeepOptions text={line} /></p>)}
          </section>
          <p className="text-sm text-muted">Worth reading with man: {job.reading.join(', ')}.</p>
          {hints > 0 && <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">{job.hints.slice(0, hints).map((h) => <li key={h}><KeepOptions text={h} /></li>)}</ol>}
          <div className="flex flex-wrap gap-2">
            <Button onClick={check}>Check my work</Button>
            {hints < job.hints.length && <Button variant="secondary" onClick={() => setHints(hints + 1)}>Hint</Button>}
            <Button variant="ghost" onClick={again}>Start again</Button>
          </div>
          {how && (
            <div role="status" className="flex flex-col gap-2 text-sm">
              <p className={cn('font-semibold', how === 'fixed' ? 'text-good' : 'text-warn')}>
                {how === 'fixed' ? 'Done. It works, and it is safe.' : how === 'unsafe' ? 'It works, but it is not safe yet.' : 'Not done yet.'}
              </p>
              <ul className="flex flex-col gap-1">
                {job.tasks.map((t) => {
                  const ok = t.ok(server)
                  return <li key={t.name} className={ok ? 'text-muted' : 'text-warn'}><span aria-hidden>{ok ? '✓' : '✗'}</span><span className="sr-only">{ok ? 'Done:' : 'Not done:'}</span> {t.name}{!ok && <span className="block pl-4 text-muted">{t.why}</span>}</li>
                })}
              </ul>
            </div>
          )}
        </div>
        <div className="winserver-console min-w-0 [&_.term]:h-[min(36rem,70vh)]">
          <Computer book="winserver" more={all().map((c) => ({ use: c.use, does: c.does }))} prompt={shownPrompt} secret={!!terminal.pending} lines={terminal.lines} send={send} />
        </div>
      </div>
    </Page>
  )
}
