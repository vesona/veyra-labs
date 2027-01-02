/** One security job: the request, a terminal on the servers, and what happens outside. */
import { useState } from 'react'
import { Navigate, useParams } from 'react-router'
import BackToProblems from '../components/BackToProblems'
import { QueryEditor, type LogList } from '../components/LogSearch'
import { Choice } from '../components/settings'
import { Block, Button, Loading, Page } from '../components/ui'
import { useApi } from '../lib/api'
import Computer from '../places/Computer'
import { progressOf, reached } from '../places/progress'
import Editor from '../terminal/Editor'
import { JobDesk, Machine, Sights } from '../terminal/JobDesk'
import Request from '../terminal/Request'
import { RULE } from './guessing'
import type { Finding } from './job'
import { jobs, verdict, type Job } from './jobs'
import { writeFile } from './machine'
import type { Week } from './mail'
import { manualOf } from './manual'
import { jobId, load, save, savedAt } from './saved'
import './security.css'
import { serverOf, sshLines } from './sshd'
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
    // A password is not shown, as on a real terminal.
    setLines([...lines, session.login ? prompt(session) : `${prompt(session)} ${line}`, ...next.out].slice(-600))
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
      <JobDesk request={<Request key={round} ticket={job.ticket} hints={job.hints} lesson={job.lesson} port={port} how={how} after={job.after} check={check} again={again}
          tasks={how ? job.tasks.map((t) => ({ name: t.name, done: t.ok(world), why: typeof t.why === 'string' ? t.why : t.why(world) })) : []} />}>
          <Machine name="The office laptop">
            {session.editing === undefined
              ? <Computer key={round} book={`security-${job.id}`} more={manualOf(job)} prompt={prompt(session)} raw={session.begun !== undefined || session.ask !== undefined || session.login !== undefined} lines={lines} send={send} />
              : <Editor name={session.editing} text={here(session).files[session.editing]?.text ?? ''} where={session.at ?? 'the laptop'} close={closeEditor} />}
          </Machine>
          <Sights title="Seen from outside" list={job.sights(world)}>
            {(!findings || world.told.length > 0) && <>
            {!findings && <p><Button variant="secondary" disabled={step.until !== undefined && world.steps >= step.until} onClick={() => change(step.does)}>{step.label}</Button></p>}
            {!!world.told.length && <ul aria-live="polite" className="reading flex flex-col gap-1.5 not-first:mt-4">{world.told.slice(-6).map((t, i) => <li key={`${i} ${t}`}>{t}</li>)}</ul>}
            </>}
          </Sights>
          {job.alertRule && <AlertRule key={round} rule={job.alertRule} server={serverOf(world).name} lines={sshLines(serverOf(world))} passed={() => change((w) => { if (!w.past.includes(RULE)) w.past.push(RULE) })} />}
          {findings && <Findings findings={findings} world={world} done={how === 'fixed'} sort={(id, group) => change((w) => { w.sorted[id] = group })} scan={() => change(step.does)} label={step.label} />}
          {choices?.map((c) => (
            <Block key={c.id} title="Your decision">
              <Choice legend={c.text} value={world.sorted[c.id] ?? ''} options={c.options.map(([value, label]) => ({ value, label }))} onChange={(value) => change((w) => { w.sorted[c.id] = value })} />
            </Block>
          ))}
          {job.reports && <Report week={week} number={world.mail!.weeks.length} />}
      </JobDesk>
    </Page>
  )
}

/** The rule is written against the server's own records, and judged on weeks of them too. */
function AlertRule({ rule, server, lines, passed }: { rule: string; server: string; lines: SshLine[]; passed: () => void }) {
  const { data, error } = useApi<LogList>('/api/soc/logs')
  if (!data) return <Loading error={error} />
  return (
    <section aria-label="Alert rule" className="min-w-0">
      <p className="reading mb-3 text-sm text-muted">The records of {server} are in the table <code>Syslog</code>, the way Microsoft Sentinel keeps Linux records.</p>
      <QueryEditor task={data.servers.find((t) => t.id === rule)!} table="Syslog" columns={data.syslogColumns} lines={lines} record={passed} available />
    </section>
  )
}

const groups = [{ value: 'now', label: 'Tonight' }, { value: 'later', label: 'Sunday' }, { value: 'none', label: 'No weakness here' }]
type SshLine = ReturnType<typeof sshLines>[number]
const day = (iso: string) => new Date(`${iso}T12:00`).toLocaleDateString(undefined, { dateStyle: 'medium' })

function Findings({ findings, world, done, sort, scan, label }: { findings: Finding[]; world: World; done: boolean; sort: (id: string, group: string) => void; scan: () => void; label: string }) {
  const left = findings.filter((f) => !world.sorted[f.id]).length
  return (
    <Block title="What the scanner found" aside={<Button size="sm" variant="secondary" onClick={scan}>{label}</Button>}>
      <p className="mb-3 text-sm text-muted">{left ? `${left} of ${findings.length} still to sort.` : 'All sorted.'} The number is the CVSS score, from 0 to 10.</p>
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
    </Block>
  )
}

const fate = { inbox: 'Delivered', junk: 'To junk', rejected: 'Turned away' }
/** The week's DMARC report as a table. The XML itself is on the laptop. */
function Report({ week, number }: { week?: Week; number: number }) {
  return (
    <Block title="DMARC report">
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
    </Block>
  )
}
