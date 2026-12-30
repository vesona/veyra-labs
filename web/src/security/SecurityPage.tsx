/** One security job: the request, a terminal on the servers, and what happens outside. */
import { useState } from 'react'
import { Navigate, useParams } from 'react-router'
import BackToProblems from '../components/BackToProblems'
import { Choice } from '../components/settings'
import { Button, Page } from '../components/ui'
import Computer from '../places/Computer'
import { progressOf, reached } from '../places/progress'
import Editor from '../terminal/Editor'
import Request from '../terminal/Request'
import type { Finding } from './job'
import { jobs, verdict, type Job } from './jobs'
import { writeFile } from './machine'
import type { Week } from './mail'
import { manualOf } from './manual'
import { jobId, load, save, savedAt } from './saved'
import './security.css'
import { here, newSession, prompt, type as typeLine, type Session } from './shell'
import type { World } from './world'

export default function SecurityPage() {
  const { id } = useParams()
  const job = jobs.find((j) => j.id === id)
  // Keyed, so that another job starts with its own servers and window.
  return job ? <Desk key={job.id} job={job} /> : <Navigate to="/problems" replace />
}

function Desk({ job }: { job: Job }) {
  const [first] = useState(() => load(job))
  const [round, setRound] = useState(first.round)
  const [session, setSession] = useState<Session>(() => newSession(first.world))
  const [lines, setLines] = useState<string[]>(job.opening)
  // The servers as they were when the work was last checked, so that a later change asks to be checked again.
  const [checked, setChecked] = useState<World>()
  const { world } = session

  const send = (line: string) => {
    const next = typeLine(session, line), same = JSON.stringify(next.session.world) === JSON.stringify(world)
    // Looking around changes nothing, so what was checked stays checked.
    setSession(same ? { ...next.session, world } : next.session)
    if (!same) save(job, { round, world: next.session.world })
    setLines([...lines, `${prompt(session)} ${line}`, ...next.out].slice(-600))
  }
  /** A change made with the mouse. */
  const change = (work: (w: World) => void) => {
    const next = structuredClone(session)
    work(next.world)
    setSession(next)
    save(job, { round, world: next.world })
  }
  const closeEditor = (text?: string) => {
    const next = structuredClone(session), path = next.editing!, m = here(next)
    delete next.editing
    if (text !== undefined) {
      const whole = text && !text.endsWith('\n') ? `${text}\n` : text
      if (writeFile(m, path, whole)) writeFile(m, path, whole, true)
      save(job, { round, world: next.world })
    }
    setSession(next)
    setLines([...lines, text === undefined ? `${path} was not saved.` : `Saved ${path}.`])
  }
  const check = () => {
    setChecked(world)
    // Counted toward skills like a job in a 3D place: once, and kept after Start again.
    if (verdict(job, world) === 'fixed') reached(jobId(job.id), 'done')
  }
  const again = () => {
    const fresh = job.start(round + 1)
    setRound(round + 1)
    setSession(newSession(fresh))
    save(job, { round: round + 1, world: fresh })
    setLines(job.opening)
    setChecked(undefined)
  }
  const how = checked === world ? verdict(job, world) : undefined
  const begun = localStorage.getItem(savedAt(job.id)) !== null
  const port = how === 'fixed' || progressOf(jobId(job.id)) === 'done' ? 'on' : begun ? 'open' : 'off'
  const { step, findings, choices } = job, week = world.mail?.weeks.at(-1)

  return (
    <Page wide title={job.title} subtitle={`${job.about} The servers are simulated.`} back={<BackToProblems to="/operations/security" name="Security engineering" />}>
      <div className="grid items-start gap-x-8 gap-y-10 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <Request key={round} ticket={job.ticket} hints={job.hints} lesson={job.lesson} port={port} how={how} after={job.after} check={check} again={again}
          tasks={how ? job.tasks.map((t) => ({ name: t.name, done: t.ok(world), why: typeof t.why === 'string' ? t.why : t.why(world) })) : []} />
        <div className="flex min-w-0 flex-col gap-10">
          <div className="min-w-0 [&_.term]:h-[min(34rem,65vh)]">
            {session.editing === undefined
              ? <Computer key={round} book={`security-${job.id}`} more={manualOf(job)} prompt={prompt(session)} raw={session.begun !== undefined || session.ask !== undefined} lines={lines} send={send} />
              : <Editor name={session.editing} text={here(session).files[session.editing]?.text ?? ''} where={session.at ?? 'the laptop'} close={closeEditor} />}
          </div>
          <section aria-labelledby="seen">
            <h2 id="seen" className="mb-3 font-serif text-lg font-semibold">Seen from outside</h2>
            <dl className="job-sights sm:grid-cols-2">
              {job.sights(world).map((s) => <div key={s.who}><dt>{s.who}</dt><dd className="font-serif"><span aria-hidden className={s.good ? 'text-good' : 'text-warn'}>{s.good ? '✓' : '✗'}</span> {s.shows}</dd></div>)}
            </dl>
            {!findings && <p className="mt-5"><Button variant="secondary" disabled={step.until !== undefined && world.steps >= step.until} onClick={() => change(step.does)}>{step.label}</Button></p>}
            {!!world.told.length && <ul aria-live="polite" className="reading mt-5 flex flex-col gap-1.5">{world.told.slice(-6).map((t, i) => <li key={`${i} ${t}`}>{t}</li>)}</ul>}
          </section>
          {findings && <Findings findings={findings} world={world} done={how === 'fixed'} sort={(id, group) => change((w) => { w.sorted[id] = group })} scan={() => change(step.does)} label={step.label} />}
          {choices?.map((c) => (
            <section key={c.id} aria-label={c.text}>
              <Choice legend={c.text} value={world.sorted[c.id] ?? ''} options={c.options.map(([value, label]) => ({ value, label }))} onChange={(value) => change((w) => { w.sorted[c.id] = value })} />
            </section>
          ))}
          {job.reports && <Report week={week} number={world.mail!.weeks.length} />}
        </div>
      </div>
    </Page>
  )
}

const groups = [{ value: 'now', label: 'Tonight' }, { value: 'later', label: 'Sunday' }, { value: 'none', label: 'No weakness here' }]
const day = (iso: string) => new Date(`${iso}T12:00`).toLocaleDateString(undefined, { dateStyle: 'medium' })

function Findings({ findings, world, done, sort, scan, label }: { findings: Finding[]; world: World; done: boolean; sort: (id: string, group: string) => void; scan: () => void; label: string }) {
  const left = findings.filter((f) => !world.sorted[f.id]).length
  return (
    <section aria-labelledby="found">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="found" className="font-serif text-lg font-semibold">What the scanner found</h2>
          <p className="text-sm text-muted">{left ? `${left} of ${findings.length} still to sort.` : 'All sorted.'} The number is the CVSS score, from 0 to 10.</p>
        </div>
        <Button variant="secondary" onClick={scan}>{label}</Button>
      </div>
      <ol className="findings">
        {findings.map((f) => (
          <li key={f.id} className="finding">
            <p className="finding-score">{f.score?.toFixed(1) ?? <span aria-label="No score">–</span>}<small>{f.host}</small></p>
            <h3>{f.name}</h3>
            <p className="text-sm text-muted">{f.saw}{f.used && ` On CISA’s list of weaknesses used in attacks since ${day(f.used)}.`}</p>
            {world.steps > 0 && <p className={world.found.includes(f.id) ? 'text-sm' : 'text-sm font-semibold text-good'}>{world.found.includes(f.id) ? 'The last scan still found it.' : 'The last scan did not find it any more.'}</p>}
            <Choice legend={`When to deal with: ${f.name}`} value={world.sorted[f.id] ?? ''} options={groups} onChange={(value) => sort(f.id, value)} />
            {done && <p className="mt-2 text-sm">{f.because}</p>}
          </li>
        ))}
      </ol>
    </section>
  )
}

const fate = { inbox: 'Delivered', junk: 'To junk', rejected: 'Turned away' }
/** The week's DMARC report as a table. The XML itself is on the laptop. */
function Report({ week, number }: { week?: Week; number: number }) {
  return (
    <section aria-labelledby="report">
      <h2 id="report" className="font-serif text-lg font-semibold">DMARC report</h2>
      {!week ? <p className="text-sm text-muted">None yet. Reports come once a week has passed, if your DMARC record asks for them.</p>
        : !week.reported ? <p className="text-sm text-muted">None came for week {number}. Your DMARC record asks nobody to send one, or not to an address of yours.</p> : <>
          <p className="mb-4 text-sm text-muted">Week {number}, from one large mail provider. The rule was p={week.policy}. The file is in the folder reports on the laptop.</p>
          <table className="report">
            <thead><tr><th scope="col">Sent from</th><th scope="col">Messages</th><th scope="col">SPF, judged for</th><th scope="col">DKIM, signed as</th><th scope="col">DMARC</th></tr></thead>
            <tbody>
              {week.rows.map((r) => {
                const ok = r.aligned.spf || r.aligned.dkim
                return (
                  <tr key={r.flow}>
                    <td data-name="Sent from"><div className="num">{r.ip}<span>as {r.from}</span></div></td>
                    <td data-name="Messages"><div className="num">{r.count}</div></td>
                    <td data-name="SPF"><div>{r.spf}<span>{r.envelope}</span></div></td>
                    <td data-name="DKIM"><div>{r.dkim.length ? r.dkim.map((d) => <div key={d.selector}>{d.ok ? 'pass' : 'fail'}<span>{d.domain}, {d.selector}</span></div>) : 'not signed'}</div></td>
                    <td data-name="DMARC"><div className={ok ? '' : 'font-semibold text-warn'}>{ok ? 'pass' : 'fail'}<span className="font-normal">{fate[r.verdict]}</span></div></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </>}
    </section>
  )
}
