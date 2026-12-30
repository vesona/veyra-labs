/** One network job: the request, the map, a window for every device, and what works right now. */
import { useMemo, useState } from 'react'
import { Navigate, useParams } from 'react-router'
import BackToProblems from '../components/BackToProblems'
import { Page } from '../components/ui'
import Computer from '../places/Computer'
import { progressOf, reached } from '../places/progress'
import Request from '../terminal/Request'
import '../terminal/desk.css'
import { jobs, verdict, type Job } from './jobs'
import Map, { opens } from './Map'
import { cut, mend, type Node, type World } from './model'
import './networks.css'
import { jobId, load, save, savedAt } from './saved'
import { completesFor, manualFor, newSession, prompt, type as typeLine, work, type Session } from './session'

export default function NetworksPage() {
  const { id } = useParams()
  const job = jobs.find((j) => j.id === id)
  // Keyed, so that another job starts with its own network and windows.
  return job ? <Desk key={job.id} job={job} /> : <Navigate to="/problems" replace />
}

const greeting = (n: Node) => n.kind === 'host' ? [`This is ${n.name}. Try from here what it can reach. man lists the commands.`]
  : [n.look ? `You may look around on ${n.name}, but change nothing.` : `You are signed in to ${n.name} as its administrator.`, 'A question mark lists what can come next, also in the middle of a line.']

function Desk({ job }: { job: Job }) {
  const [first] = useState(() => load(job))
  const [round, setRound] = useState(first.round)
  const [session, setSession] = useState<Session>(() => newSession(first.world, job.at))
  // Every device keeps what its window has shown.
  const [lines, setLines] = useState<Record<string, string[]>>({})
  // The settings as they were when the work was last checked, so that a later change asks to be checked again.
  const [checked, setChecked] = useState<string>()
  const { world, at } = session, now = useMemo(() => work(world), [world])

  const keep = (next: World) => save(job, { round, world: next })
  const device = world.nodes[at], router = device.kind === 'router'
  const send = (line: string) => {
    const next = typeLine(session, line)
    setSession(next.session)
    if (next.session.world !== world) keep(next.session.world)
    setLines({ ...lines, [at]: [...lines[at] ?? greeting(device), `${prompt(session)} ${line}`, ...next.out].slice(-600) })
  }
  const toggle = (id: string) => {
    const next = { ...(world.wires.find((l) => l.id === id)!.cut ? mend(world, id) : cut(world, id)), trail: undefined }
    setSession({ ...session, world: next })
    keep(next)
  }
  const check = () => {
    setChecked(now)
    // Counted toward skills like a job in a 3D place: once, and kept after Start again.
    if (verdict(job, world) === 'fixed') reached(jobId(job.id), 'done')
  }
  const again = () => {
    const fresh = job.start(round + 1)
    setRound(round + 1)
    setSession(newSession(fresh, job.at))
    save(job, { round: round + 1, world: fresh })
    setLines({})
    setChecked(undefined)
  }
  const tasks = useMemo(() => (checked === now ? job.tasks.map((t) => { const done = t.ok(world); return { name: t.name, done, why: done ? '' : typeof t.why === 'string' ? t.why : t.why(world), safety: t.safety } }) : []), [checked, now, job, world])
  const left = tasks.filter((t) => !t.done), how = !tasks.length ? undefined : !left.length ? 'fixed' : left.every((t) => t.safety) ? 'unsafe' : 'broken'
  const sights = useMemo(() => job.sights(world), [job, world])
  const begun = localStorage.getItem(savedAt(job.id)) !== null
  const port = how === 'fixed' || progressOf(jobId(job.id)) === 'done' ? 'on' : begun ? 'open' : 'off'
  const down = world.wires.filter((l) => l.cut)

  return (
    <Page wide title={job.title} subtitle={`${job.about} The network is simulated.`} back={<BackToProblems to="/operations/routers" name="Routers" />}>
      <div className="grid items-start gap-x-8 gap-y-10 lg:grid-cols-[22rem_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-8">
          <Request key={round} ticket={job.ticket(world)} hints={job.hints} lesson={job.lesson} port={port} how={how} after={job.after} check={check} again={again} tasks={tasks} />
          <section aria-labelledby="given">
            <h2 id="given" className="mb-3 font-serif text-lg font-semibold">What you were given</h2>
            <dl className="net-sheet">{job.sheet(world).map(([name, value]) => <div key={name} className="contents"><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
          </section>
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <section aria-label="Map">
            <Map world={world} at={at} open={(id) => setSession({ ...session, at: id, begun: undefined })} cut={toggle} />
            <p className="mt-2 text-sm text-muted">{world.trail ? 'The thick lines are the way that the last answered packet took, there and back.' : `Choose a device to open its window.${world.wires.some((l) => l.line) ? ' Cut a line to see what happens without it.' : ''}`}{down.length > 0 && <span className="font-semibold text-warn"> {down.map((l) => l.name).join(' and ')} {down.length > 1 ? 'are' : 'is'} cut.</span>}</p>
          </section>
          <section aria-label="Window">
            <label className="mb-2 flex items-center gap-3 text-sm"><span className="shrink-0 font-semibold">Window of</span>
              <span className="w-72 min-w-0"><select value={at} onChange={(e) => setSession({ ...session, at: e.target.value, begun: undefined })}>
                {Object.entries(world.nodes).filter(([, n]) => opens(n)).map(([id, n]) => <option key={id} value={id}>{n.name}{n.kind === 'host' ? `, ${n.role}` : ', router'}</option>)}
              </select></span>
            </label>
            <div className="min-w-0 [&_.term]:h-[min(28rem,60vh)]">
              <Computer key={`${round} ${at}`} book={router ? 'networks-router' : 'networks-computer'} more={manualFor(session)} completes={completesFor(session)} prompt={prompt(session)} raw={session.begun !== undefined} lines={lines[at] ?? greeting(device)} send={send} />
            </div>
          </section>
          <section aria-labelledby="seen">
            <h2 id="seen" className="mb-3 font-serif text-lg font-semibold">What people see now</h2>
            <dl className="job-sights sm:grid-cols-2">
              {sights.map((s) => <div key={s.who}><dt>{s.who}</dt><dd className="font-serif"><span aria-hidden className={s.good ? 'text-good' : 'text-warn'}>{s.good ? '✓' : '✗'}</span> {s.shows}</dd></div>)}
            </dl>
          </section>
        </div>
      </div>
    </Page>
  )
}
