import { Check, Loader2, X } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useParams } from 'react-router'
import BackToProblems from '../components/BackToProblems'
import ConfirmButton from '../components/ConfirmButton'
import CopyButton from '../components/CopyButton'
import { NeedsLabel } from '../components/Needs'
import { Port } from '../components/Ports'
import PrivacyLink from '../components/PrivacyLink'
import VmRoom from '../components/VmRoom'
import { Alert, Button, Field, KeepOptions, Loading, Modal, Note, Page, Section } from '../components/ui'
import { get, overLimit, post, request, useApi } from '../lib/api'

type Machine = { name: string; note: string; cpus: number; memoryMb: number; disksGb: number[] }
type Exercise = {
  id: string; title: string; summary: string; machines: Machine[]
  download: { name: string; sizeMb: number; from: string } | null
  signIn: string | null
  steps: { title: string; text: string; link: string | null }[]
}
type Task = { id: string; title: string; area: string; restart: boolean; passed: boolean }
type View = {
  exercise: Exercise; tasks: Task[]
  pc: { lines: { label: string; ok: boolean; detail: string; link: string | null }[]; blocker: string; warning: string; memoryShort: boolean; diskShort: boolean }
  setup: 'none' | 'building' | 'interrupted' | 'ready'
  made: boolean; machines: string[]; address: string; vmFolder: string; systemDiscHere: boolean; keyCommand: string; workOn: string
  software: Program[]
}
type Program = { id: string; name: string; why: string; downloadMb: number; diskMb: number; memoryMb: number; from: string; install: string[] }
type Software = { lines: { program: Program; have: boolean; version: string }[]; installing: boolean; problem: string; signIn: string; off: boolean }
type Result = { text: string; checks: { label: string; passed: boolean }[]; passed: boolean }

const gb = (mb: number) => `${+(mb / 1024).toFixed(1)} GB`
const size = (mb: number) => mb < 1000 ? `${mb} MB` : gb(mb)
const sizes = (p: Program) => `download ${size(p.downloadMb)}, ${size(p.diskMb)} on disk${p.memoryMb ? `, about ${size(p.memoryMb)} of memory while it runs` : ''}`
/** How long a machine that was started may take to answer, before its silence is reported. */
const startingMs = 3 * 60_000
const disks = (m: Machine) => `${m.disksGb.length === 1 ? 'disk' : 'disks'} of ${m.disksGb.join(', ')} GB`

/** An exercise on real tools (RealTools): what it needs, this computer against it, the setup, and its tasks. */
export default function RealPage() {
  const { id } = useParams()
  const url = `/api/real/${id}`
  const view = useApi<View>(url)
  const [busy, setBusy] = useState('')
  const [failure, setFailure] = useState('')
  const data = view.data
  if (!data) return <Loading error={view.error} />
  const { exercise, pc } = data

  const run = async (name: string, action: () => Promise<unknown>) => {
    setBusy(name)
    setFailure('')
    try {
      await action()
    } catch (e) {
      setFailure((e as Error).message)
    } finally {
      setBusy('')
      view.reload()
    }
  }

  return (
    <Page title={exercise.title} subtitle={exercise.summary} actions={<NeedsLabel needs="vm" />}
      back={<BackToProblems />}>
      {data.setup !== 'ready' && <>
        <Section title="What it needs">
          <ul className="space-y-2">
            {exercise.machines.map((m) => (
              <li key={m.name}>
                <b className="font-mono">{m.name}</b>: {m.cpus} processors, {gb(m.memoryMb)} memory, {disks(m)}.
                <span className="block text-sm text-muted">{m.note}</span>
              </li>
            ))}
            {exercise.download && <li>{exercise.download.name}, about {gb(exercise.download.sizeMb)} from {exercise.download.from}.</li>}
            {data.software.map((p) => (
              <li key={p.id}>
                <b>{p.name}</b>, inside {data.workOn}: {sizes(p)}.
                <span className="block text-sm text-muted">{p.why} From {p.from}.</span>
              </li>
            ))}
          </ul>
        </Section>

        <Section title="This computer" aside={<Button variant="ghost" size="sm" onClick={view.reload}>Check again</Button>}>
          <ul className="space-y-2">
            {pc.lines.map((line) => (
              <li key={line.label} className="flex gap-2">
                {line.ok ? <Check size={18} aria-hidden className="mt-0.5 shrink-0 text-good" /> : <X size={18} aria-hidden className="mt-0.5 shrink-0 text-warn" />}
                <span>
                  <b>{line.label}</b><span className="sr-only">{line.ok ? ', enough' : ', not enough'}</span>: {line.detail}
                  {line.link && <> <a className="link" href={line.link} target="_blank" rel="noreferrer">Get it</a></>}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      </>}

      <Alert>{failure}</Alert>
      {data.setup === 'ready'
        ? <Tasks data={data} url={url} busy={busy} run={run} />
        : <Setup data={data} url={url} busy={busy} run={run} reload={view.reload} />}
    </Page>
  )
}

type Part = { data: View; url: string; busy: string; run: (name: string, action: () => Promise<unknown>) => Promise<void> }

function Spinner({ on }: { on: boolean }) {
  return on ? <Loader2 size={16} aria-hidden className="animate-spin" /> : null
}

function Setup({ data, url, busy, run, reload }: Part & { reload: () => void }) {
  const [way, setWay] = useState<'app' | 'hand'>()
  const [ownDisc, setOwnDisc] = useState('')
  const [address, setAddress] = useState(data.address)
  const [asking, setAsking] = useState(false)
  const { exercise, pc } = data
  const one = exercise.machines.length === 1
  const them = one ? 'it' : 'them'
  const download = data.systemDiscHere || ownDisc.trim() ? 0 : exercise.download?.sizeMb ?? 0
  const memory = exercise.machines.reduce((sum, m) => sum + m.memoryMb, 0)
  const room = exercise.machines.reduce((sum, m) => sum + m.disksGb.reduce((a, b) => a + b, 0), 0)

  const create = () => {
    setAsking(false)
    // Asking is the approval: what will be downloaded and made has just been read.
    void run('create', () => post(`${url}/create`, { confirmed: true, overrideLimits: !!pc.warning, systemDisc: ownDisc.trim() || null }))
  }
  const disc = (machine: string) => run(`disc ${machine}`, async () => {
    // Fetched first, so that a failure is said here rather than shown as a broken download.
    const response = await fetch(`${url}/disc/${machine}`)
    if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? 'The disc could not be made.')
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(await response.blob()), download: `${exercise.id}-${machine}.iso` })
    link.click()
    URL.revokeObjectURL(link.href)
  })
  const connect = (event: FormEvent) => {
    event.preventDefault()
    void run('connect', () => post(`${url}/connect`, { address }))
  }

  if (data.setup === 'building' || busy === 'create') {
    return (
      <Section title="Setup">
        <p role="status" className="flex items-center gap-2"><Spinner on /> Setting up. This takes about half an hour. The activity list at the top shows the step.</p>
      </Section>
    )
  }

  return (
    <Section title="Setup">
      {data.setup === 'interrupted' && (
        <Note tone="warn" className="mb-4">
          Making the machines stopped before the end, and these are left. A finished one is used when you make them again. If
          {data.workOn} asks you to sign in, it works too: enter its address under Set {them} up yourself. Delete in VMware what you do
          not need.
          {data.machines.map((m) => <code key={m} className="block text-sm break-all">{m}</code>)}
        </Note>
      )}
      <div role="radiogroup" aria-label="How to set up" className="flex flex-wrap gap-2">
        {([['app', `Let Veyra Labs make ${them}`], ['hand', `Set ${them} up yourself`]] as const).map(([value, name]) => (
          <Button key={value} role="radio" aria-checked={way === value} variant={way === value ? 'primary' : 'secondary'} onClick={() => setWay(value)}>{name}</Button>
        ))}
      </div>

      {way === 'app' && (
        <div className="appear mt-4 space-y-3">
          <Field>Already have the Rocky disc? Give its path, or leave this empty to download it.
            <input value={ownDisc} onChange={(e) => setOwnDisc(e.target.value)} placeholder="D:\ISOs\Rocky-10-latest-x86_64-minimal.iso" />
          </Field>
          {pc.blocker && <Note tone="warn">{pc.blocker}</Note>}
          <Button disabled={!!pc.blocker || !!busy} onClick={() => setAsking(true)}>{one ? 'Make the machine' : 'Make the machines'}</Button>
        </div>
      )}

      {way === 'hand' && (
        <div className="appear mt-4">
          <ol className="list-decimal space-y-3 pl-5">
            {exercise.steps.map((step) => (
              <li key={step.title}>
                <b>{step.title}.</b> <KeepOptions text={step.text} />
                {step.link && <> <a className="link" href={step.link} target="_blank" rel="noreferrer">Download page</a></>}
              </li>
            ))}
          </ol>
          <div className="mt-4 flex flex-wrap gap-2">
            {exercise.machines.map((m) => (
              <Button key={m.name} variant="secondary" disabled={!!busy} onClick={() => void disc(m.name)}>
                <Spinner on={busy === `disc ${m.name}`} /> Download the {m.name} disc
              </Button>
            ))}
          </div>
          <form onSubmit={connect} className="mt-4 flex flex-wrap items-end gap-2">
            <Field>Address of {data.workOn}
              <input required className="w-56" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="192.168.40.128" />
            </Field>
            <Button type="submit" disabled={!!busy}><Spinner on={busy === 'connect'} /> Connect</Button>
          </form>
          {data.keyCommand && (
            <div className="mt-4 text-sm text-muted">
              <p>Machines made with an older disc do not know this app yet. Run this on this computer, with {data.workOn}'s address. The password is student.</p>
              <p className="mt-1 flex items-start gap-1">
                <code className="min-w-0 flex-1 bg-sunk p-2 break-all">{data.keyCommand}</code><CopyButton text={data.keyCommand} />
              </p>
            </div>
          )}
        </div>
      )}

      <Modal open={asking} onClose={() => setAsking(false)} title={exercise.machines.length === 1 ? 'Make this machine?' : 'Make these machines?'}
        description={`${download ? `About ${gb(download)} is downloaded from ${exercise.download?.from}. ` : ''}${exercise.machines.length === 1 ? 'One VM is' : `${exercise.machines.length} VMs are`} made in ${data.vmFolder}. ${exercise.machines.length === 1 ? 'It uses' : 'Together they use'} ${gb(memory)} of memory while running, and disk use can grow to ${room} GB.`}>
        {pc.warning && (
          <Note as="div" tone="warn" className="text-sm">
            <p>{pc.warning}</p>
            <VmRoom memory={pc.memoryShort} disk={pc.diskShort} onChanged={reload} />
          </Note>
        )}
        <PrivacyLink about="vms" className="mt-3">{one ? 'The machine can reach the internet, and its password is' : 'The machines can reach the internet, and their passwords are'} publicly known. Use {them} for practice only.</PrivacyLink>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setAsking(false)}>Cancel</Button>
          <Button variant={pc.warning ? 'danger' : 'primary'} onClick={create}>{pc.warning ? `Make ${them} anyway` : download ? 'Download and make' : `Make ${them}`}</Button>
        </div>
      </Modal>
    </Section>
  )
}

function Tasks({ data, url, busy, run }: Part) {
  const [open, setOpen] = useState('')
  const [text, setText] = useState<Record<string, string>>({})
  const [results, setResults] = useState<Record<string, Result>>({})
  const [overLimits, setOverLimits] = useState('')
  // Null until the machine has answered. An exercise that needs no programs is ready at once.
  const [software, setSoftware] = useState<Software | null>(null)
  const ready = !data.software.length || (!!software && !software.off && software.lines.every((l) => l.have))
  // From a start until the machine answers.
  const [starting, setStarting] = useState(false)
  useEffect(() => {
    if (!starting) return
    const enough = setTimeout(() => setStarting(false), startingMs)
    return () => clearTimeout(enough)
  }, [starting])
  const found = useCallback((report: Software) => {
    setSoftware(report)
    if (!report.off) setStarting(false)
  }, [])
  const areas = [...new Set(data.tasks.map((t) => t.area))]
  const done = data.tasks.filter((t) => t.passed).length
  const one = data.exercise.machines.length === 1
  const them = one ? 'it' : 'them'

  const power = (overrideLimits: boolean) => run('power', async () => {
    setOverLimits('')
    await post(`${url}/power`, { overrideLimits }).then(() => setStarting(true), (e: Error) => {
      if (e.cause !== overLimit) throw e
      setOverLimits(e.message)
    })
  })
  const startButton = (
    <Button variant="secondary" disabled={!!busy} onClick={() => void power(false)}><Spinner on={busy === 'power'} /> {one ? 'Start the machine' : 'Start the machines'}</Button>
  )
  const start = (task: Task) => run(`start ${task.id}`, async () => {
    const started = await post<Result>(`${url}/tasks/${task.id}/start`)
    setText((t) => ({ ...t, [task.id]: started.text }))
    setResults((r) => Object.fromEntries(Object.entries(r).filter(([id]) => id !== task.id)))
  })
  const check = (task: Task) => run(`check ${task.id}`, async () => {
    const result = await post<Result>(`${url}/tasks/${task.id}/check`)
    setResults((r) => ({ ...r, [task.id]: result }))
  })

  return (
    <>
      <Section title={one ? 'Your machine' : 'Your machines'}>
        <p className="text-muted">
          {data.made ? `Work on the console of ${data.workOn}. In VMware, open the file below to see it.` : `Work on the console of ${data.workOn}, at ${data.address}.`}
        </p>
        {data.made && data.machines.map((m) => <code key={m} className="mt-1 block text-sm break-all text-muted">{m}</code>)}
        {data.exercise.signIn && <p className="mt-1 text-sm text-muted">{data.exercise.signIn}</p>}
        {software && !software.off && (
          <div className="mt-2 text-sm text-muted">
            <p>Or sign in from a terminal on this computer, where you can copy and paste:</p>
            <p className="mt-1 flex items-start gap-1">
              <code className="min-w-0 flex-1 bg-sunk p-2 break-all">{software.signIn}</code><CopyButton text={software.signIn} />
            </p>
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {data.made && startButton}
          {data.tasks.some((t) => t.restart) && !software?.off && (
            <ConfirmButton title={`Restart ${data.workOn}?`} confirm="Restart" description="Work that is not saved on it is lost, as with any restart."
              action={() => run('restart', () => post(`${url}/restart`))}>Restart {data.workOn}</ConfirmButton>
          )}
          <ConfirmButton variant="ghost" title={one ? 'Forget this machine?' : 'Forget these machines?'} confirm={`Forget ${them}`}
            description={`Veyra Labs stops using ${them}. Nothing is deleted: remove ${them} in VMware if you no longer want ${them}.`}
            action={() => run('forget', () => request(url, 'DELETE'))}>{one ? 'Forget the machine' : 'Forget the machines'}</ConfirmButton>
        </div>
        <Modal open={!!overLimits} onClose={() => setOverLimits('')} title={`Start ${them} anyway?`} description={overLimits}>
          <div className="text-sm"><VmRoom memory disk={false} onChanged={() => setOverLimits('')} /></div>
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setOverLimits('')}>Cancel</Button>
            <Button variant="danger" onClick={() => void power(true)}>Start {them} anyway</Button>
          </div>
        </Modal>
      </Section>

      {data.software.length > 0 && <Programs data={data} url={url} busy={busy} run={run} software={software} found={found} starting={starting} startButton={startButton} />}

      <Section title="Tasks" aside={<p>{done} of {data.tasks.length} passed</p>}>
        <p className="mb-3 text-muted">Do one at a time. Starting a task clears what earlier ones built.</p>
        {areas.map((area) => (
          <div key={area} className="mb-4">
            <h3 className="font-serif font-semibold capitalize">{area}</h3>
            <ul>
              {data.tasks.filter((t) => t.area === area).map((task) => (
                <li key={task.id}>
                  <button type="button" aria-expanded={open === task.id} onClick={() => setOpen(open === task.id ? '' : task.id)}
                    className="flex w-full cursor-pointer items-center gap-2 py-1.5 text-left hover:text-accent">
                    <Port state={task.passed ? 'on' : text[task.id] || results[task.id] ? 'open' : 'off'} />
                    <span className="flex-1">{task.title}</span>
                    {task.passed && <span className="text-sm whitespace-nowrap text-muted">Passed</span>}
                  </button>
                  {open === task.id && (
                    <div className="appear mb-3 ml-6 space-y-3">
                      <div className="flex flex-wrap gap-2">
                        <ConfirmButton size="sm" variant="primary" disabled={!ready} title={`Start "${task.title}"?`} confirm="Start"
                          description="The machine is prepared, which clears what earlier tasks built on it." action={() => start(task)}>
                          {text[task.id] ? 'Start again' : 'Start'}
                        </ConfirmButton>
                        <Button size="sm" variant="secondary" disabled={!!busy || !ready} onClick={() => void check(task)}><Spinner on={busy === `check ${task.id}`} /> Check my work</Button>
                      </div>
                      {!ready && <p className="text-sm text-muted">{software?.off ? `Start ${data.workOn} first.` : `First the software above has to be on ${data.workOn}.`}</p>}
                      {task.restart && <p className="text-sm text-muted">This one must survive a restart. Restart {data.workOn} before you check it.</p>}
                      {text[task.id] && <pre className="overflow-x-auto bg-sunk p-3 font-mono text-sm whitespace-pre-wrap">{text[task.id]}</pre>}
                      {results[task.id] && <Outcome result={results[task.id]} />}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Section>
    </>
  )
}

/** What the machine to work on must have: what it has, what is missing and what that costs, and both ways to add it. */
function Programs({ data, url, busy, run, software, found, starting, startButton }: Part & {
  software: Software | null; found: (report: Software) => void; starting: boolean; startButton: ReactNode
}) {
  const [asking, setAsking] = useState(false)
  const [trouble, setTrouble] = useState('')
  const look = useCallback(() => get<Software>(`${url}/software`).then(
    (report) => { setTrouble(''); found(report) },
    (e: Error) => setTrouble(e.message)), [url, found])
  useEffect(() => { void look() }, [look])
  // While it starts or installs, ask again every few seconds, also when no answer came: the machine may be restarting.
  const waiting = starting || !!software?.installing
  useEffect(() => {
    if (!waiting) return
    const timer = setInterval(() => void look(), 5000)
    return () => clearInterval(timer)
  }, [waiting, look])

  const missing = software?.lines.filter((l) => !l.have).map((l) => l.program) ?? []
  const total = (field: 'downloadMb' | 'diskMb' | 'memoryMb') => missing.reduce((sum, p) => sum + p[field], 0)
  const install = () => {
    setAsking(false)
    void run('install', async () => found(await post<Software>(`${url}/software`, { confirmed: true })))
  }

  return (
    <Section title={`Software on ${data.workOn}`} aside={<Button variant="ghost" size="sm" onClick={() => void look()}>Check again</Button>}>
      {starting && <p role="status" className="flex items-center gap-2 text-muted"><Spinner on /> {data.workOn} is starting.</p>}
      {software?.off && !starting && (
        <div className="flex flex-wrap items-center gap-3">
          <p>{data.workOn} is off. Start it to see its software.</p>{startButton}
        </div>
      )}
      {trouble && !starting && <Note tone="warn">{software?.installing ? `${data.workOn} does not answer just now. It may be restarting. ` : ''}{trouble}</Note>}
      {!software && !trouble && !starting && <p role="status" className="flex items-center gap-2 text-muted"><Spinner on /> Asking {data.workOn}.</p>}
      <ul className="space-y-2">
        {software?.lines.map(({ program, have, version }) => (
          <li key={program.id} className="flex gap-2">
            {have ? <Check size={18} aria-hidden className="mt-0.5 shrink-0 text-good" /> : <X size={18} aria-hidden className="mt-0.5 shrink-0 text-warn" />}
            <span>
              <b>{program.name}</b><span className="sr-only">{have ? ', there' : ', missing'}</span>: {have ? `version ${version}.` : `missing. ${program.why}`}
              {!have && <span className="block text-sm text-muted">{capital(sizes(program))}. From {program.from}.</span>}
            </span>
          </li>
        ))}
      </ul>
      {software?.problem && <Note tone="warn" className="mt-3">The installation stopped. The machine said:
        <pre className="mt-1 text-sm whitespace-pre-wrap">{software.problem}</pre></Note>}
      {software?.installing && <p role="status" className="mt-3 flex items-center gap-2"><Spinner on /> Installing on {data.workOn}. This takes a few minutes, longer on a slow connection.</p>}
      {!!missing.length && !software?.installing && <>
        <Button className="mt-3" disabled={!!busy} onClick={() => setAsking(true)}><Spinner on={busy === 'install'} /> Install what is missing</Button>
        <details className="mt-3">
          <summary className="cursor-pointer">Do it yourself</summary>
          <p className="mt-2 text-sm text-muted">On {data.workOn}, become root with <code>sudo -i</code>, run these in order, then choose Check again. If the machine restarts on the way, sign in and run them again.</p>
          <p className="mt-2 flex items-start gap-1">
            <code className="min-w-0 flex-1 bg-sunk p-2 text-sm break-all whitespace-pre-wrap">{missing.flatMap((p) => p.install).join('\n')}</code>
            <CopyButton text={missing.flatMap((p) => p.install).join('\n')} />
          </p>
        </details>
      </>}
      <Modal open={asking} onClose={() => setAsking(false)} title={`Install on ${data.workOn}?`}
        description={`${missing.map((p) => p.name).join(', ')}. About ${size(total('downloadMb'))} is downloaded, ${size(total('diskMb'))} of disk is used, and about ${size(total('memoryMb'))} of the machine's memory while it runs. Its system packages may be updated too, and it may restart once. Nothing else on this computer is changed.`}>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setAsking(false)}>Cancel</Button>
          <Button onClick={install}>Download and install</Button>
        </div>
      </Modal>
    </Section>
  )
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

function Outcome({ result }: { result: Result }) {
  return (
    <Note as="div" role="status" tone={result.passed ? 'good' : 'warn'} className="appear">
      <ul>
        {result.checks.map((c) => (
          <li key={c.label} className="flex gap-2">
            {c.passed ? <Check size={16} aria-hidden className="mt-1 shrink-0 text-good" /> : <X size={16} aria-hidden className="mt-1 shrink-0 text-bad" />}
            <span><span className="sr-only">{c.passed ? 'Met: ' : 'Not met: '}</span>{c.label}</span>
          </li>
        ))}
      </ul>
      {result.text && <p className="mt-2 whitespace-pre-wrap">{result.text}</p>}
    </Note>
  )
}
