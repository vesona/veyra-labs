import { Check, Loader2 } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { difficultyName, post, skillName, type Attempt } from '../lib/api'
import { askForLab, type AskEvent, type AskReading, type AskedLab } from '../lib/ask'
import { useModels } from '../lib/models'
import { usePrefs } from '../lib/prefs'
import { useSystemChange } from '../lib/side'
import AddProblem from './AddProblem'
import ModelPicker from './ModelPicker'
import { Task } from './Prose'
import { Alert, Button, Difficulty, Modal, Section } from './ui'
import Working from './Working'

const examples = [
  'A hard SELinux problem',
  'Something like a real Monday morning',
  'An easy one about backups',
  'A shared folder nobody can use',
  'Windows: a user cannot sign in',
]

const stages = [
  { id: 'read', label: 'Read what you asked for' },
  { id: 'write', label: 'Write the ticket' },
  { id: 'prove', label: 'Check the problem' },
] as const

type Result = { text: string; event: AskEvent }

// Kept while the app is open, so that closing the window or looking at another page does not throw the problem away.
let kept: { text: string; result?: Result; seen: string[] } = { text: '', seen: [] }

type Props = {
  /** What to fill in, from a link that asks for something in particular. */
  wish?: string
  close: () => void
  /** The list of problems has a new one. With an id, that one is opened. */
  made: (id?: string) => void
}

/** Makes a problem from the learner's own words, in a window over the list of problems: /problems?make. */
export default function NewProblem({ open, ...rest }: { open: boolean } & Props) {
  return (
    <Modal wide open={open} onClose={rest.close} title="Make me a problem"
      description="Say what you want to practice. You get a ticket and a computer with that fault: a simulated one where possible, your own lab VM otherwise.">
      <Maker {...rest} />
    </Modal>
  )
}

function Maker({ wish, made }: Props) {
  const { prefs } = usePrefs()
  const change = useSystemChange()
  const models = useModels()
  const navigate = useNavigate()
  const [text, setText] = useState(wish ?? kept.text)
  const [result, setResult] = useState(kept.result)
  const [steps, setSteps] = useState<AskEvent[]>()
  const [failure, setFailure] = useState('')
  const [starting, setStarting] = useState(false)
  const running = useRef<AbortController>(null)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => () => running.current?.abort(), [])
  useEffect(() => { kept = { ...kept, text, result } }, [text, result])

  const busy = !!steps
  // With no model ready there is nothing to ask, so the problem is matched from the words at once.
  const ask = async (words: string, useModel = models?.ready !== false) => {
    const asked = words.trim()
    if (!asked || busy) return
    setText(asked)
    setFailure('')
    setResult(undefined)
    setSteps([])
    running.current = new AbortController()
    try {
      await askForLab({ text: asked, useModel, seen: kept.seen }, (event) => {
        if (event.step === 'read' || event.step === 'write' || event.step === 'prove') {
          setSteps((all) => [...(all ?? []), event])
          return
        }
        setSteps(undefined)
        if (event.step === 'failed') return setFailure(event.message)
        if (event.lab) kept = { ...kept, seen: [...kept.seen, event.lab.key].slice(-12) }
        setResult({ text: asked, event })
        requestAnimationFrame(() => heading.current?.focus())
      }, running.current.signal)
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setFailure((e as Error).message)
      setSteps(undefined)
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void ask(text)
  }
  const enter = (e: KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) submit(e)
  }

  const start = async (lab: AskedLab) => {
    setStarting(true)
    setFailure('')
    try {
      await post(`/api/ask/${lab.exerciseId}/keep`)
      if (lab.simulated) {
        const attempt = await post<Attempt>('/api/attempts', { exerciseId: lab.exerciseId, labId: null, confirmed: false, seed: lab.seed })
        navigate(`/attempts/${attempt.id}`)
        return
      }
      // A real VM is chosen and approved on the Problems page, which shows one system at a time.
      if (prefs.system !== lab.system) {
        await change(lab.system, `/problems?start=${encodeURIComponent(lab.exerciseId)}`)
        return
      }
      made(lab.exerciseId)
    } catch (e) {
      setFailure((e as Error).message)
      setStarting(false)
    }
  }

  const event = result?.event
  const lab = event?.lab
  return (
    <div className="*:last:mb-0 [&>.appear>section]:mb-0">
      <form onSubmit={submit} className="pb-7">
        <label htmlFor="wish" className="block font-semibold">What do you want to practice?</label>
        <p className="text-sm text-muted">Use your own words, or press an example.</p>
        <textarea id="wish" autoFocus rows={2} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={enter}
          placeholder="A hard one where users cannot reach the server after a restart" className="mt-2 w-full resize-none font-serif text-xl leading-snug" />
        {!busy && !result && (
          <ul aria-label="Examples" className="mt-2 flex flex-wrap gap-x-6 gap-y-1.5 text-sm">
            {examples.map((example) => (
              <li key={example}><button type="button" onClick={() => void ask(example)} className="link cursor-pointer text-left">{example}</button></li>
            ))}
          </ul>
        )}
        <div className="mt-5">
          <p className="text-sm text-muted">
            {models && !models.ready
              ? 'Without AI, the app matches your words to tested faults and writes the ticket itself.'
              : 'Your AI model reads your words. The app picks a tested problem, or builds one from tested faults and has the model write the ticket. The model never chooses how it is checked.'}
          </p>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <ModelPicker />
            <Button type="submit" size="lg" disabled={busy || !text.trim()}>
              {busy ? 'Making it…' : 'Make my problem'}
            </Button>
          </div>
        </div>
        {models && !models.ready && models.reason && <p className="mt-2 text-sm text-warn">{models.reason}</p>}
      </form>

      {!busy && !result && (
        <Section title="Other ways">
          <ul>
            <li className="flex flex-wrap items-center justify-between gap-3 pb-4">
              <p className="min-w-0 flex-1 basis-72"><b>Chat about it.</b> Ask your AI model for changes until the problem is how you want it. Linux only, and needs AI set up in <Link to="/settings" className="link">Settings</Link>.</p>
              <Button asChild variant="secondary" size="sm"><Link to="/create">Make a problem by chat</Link></Button>
            </li>
            <li className="flex flex-wrap items-center justify-between gap-3 pt-4">
              <p className="min-w-0 flex-1 basis-72"><b>Choose the faults yourself.</b> Tick what should go wrong and write what the user reports. No AI needed.</p>
              <AddProblem added={() => made()} />
            </li>
          </ul>
        </Section>
      )}

      {busy && <Progress steps={steps} />}
      <Alert>{failure}</Alert>

      {event?.step === 'no-model' && (
        <Section title="No model ready" aside="Nothing was made yet.">
          <p ref={heading} tabIndex={-1} className="note [--note:var(--warn)]">
            {event.message} You can still have a problem: the app matches your words to tested faults and writes the ticket itself.
          </p>
          <Button className="mt-4" variant="secondary" onClick={() => void ask(result!.text, false)}>Make it without AI</Button>
        </Section>
      )}

      {event?.step === 'refused' && (
        <Section title="It cannot be made as asked">
          <p ref={heading} tabIndex={-1} className="reading">{event.message}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {event.choices?.map((c) => <Button key={c.label} variant="secondary" onClick={() => void ask(c.text)}>{c.label}</Button>)}
          </div>
        </Section>
      )}

      {lab && (
        <div className="appear">
          <Section title="Your problem" aside={event!.reading && <Understood reading={event!.reading} />}>
            {event!.note && <p className="note mb-4 text-sm [--note:var(--warn)]">{event!.note}</p>}
            <h3 ref={heading} tabIndex={-1} className="font-serif text-2xl leading-snug font-semibold">{lab.title}</h3>
            <p className="mt-1 flex flex-wrap items-center gap-x-4 text-sm text-muted">
              <span>{lab.systemName}</span>
              <Difficulty level={lab.difficulty} />
            </p>
            <Task text={lab.ticket} className="mt-4" />
            <p className="mt-2 text-sm text-muted">{lab.ticketBy ? `Ticket written by ${lab.ticketBy} just now.` : 'Ticket written by Veyra Labs.'}</p>
            {lab.skills.length > 0 && <p className="mt-4 text-sm text-muted"><span className="font-semibold">Skills:</span> {lab.skills.map(skillName).join(', ')}</p>}
            <p className="mt-4 flex gap-2 text-sm">
              {lab.simulated && <Check size={16} strokeWidth={3} className="mt-0.5 shrink-0 text-good" aria-hidden />}
              <span>{lab.proof}</span>
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button size="lg" onClick={() => void start(lab)} disabled={starting}>
                {starting ? <><Loader2 size={18} className="animate-spin" /> Setting it up…</> : lab.simulated ? 'Start on the simulated server' : 'Choose a VM and start'}
              </Button>
              <Button size="lg" variant="secondary" onClick={() => void ask(result!.text)} disabled={starting}>Make a different one</Button>
            </div>
          </Section>
        </div>
      )}
    </div>
  )
}

function Understood({ reading }: { reading: AskReading }) {
  const parts = [
    reading.system,
    reading.difficulty ? difficultyName(reading.difficulty) : '',
    ...reading.subjects,
    reading.several ? 'Several things at once' : '',
  ].filter(Boolean)
  return (
    <>
      <p>{reading.by ? 'The model understood:' : 'Matched from your words:'}</p>
      <ul>{(parts.length ? parts : ['Anything']).map((p) => <li key={p} className="text-ink">{p}</li>)}</ul>
    </>
  )
}

/** What is being done now, and what is done. A step the app skips is never ticked. */
function Progress({ steps }: { steps: AskEvent[] }) {
  const current = steps.at(-1) ?? { step: 'read', message: 'Reading what you asked for' }
  return (
    <Section title="Making your problem" aside="Usually under a minute.">
      <ol className="space-y-2" aria-live="polite">
        {stages.map((stage) => {
          const seen = steps.find((s) => s.step === stage.id)
          const now = current?.step === stage.id
          const passed = !now && !!seen
          return (
            <li key={stage.id} className={now ? 'flex items-center gap-3 font-semibold' : 'flex items-center gap-3 text-muted'}>
              <span className="grid w-5 place-items-center">
                {now ? <span className="flex text-accent"><Working /></span> : passed ? <Check size={16} strokeWidth={3} className="text-good" aria-label="Done" /> : <span aria-hidden className="h-1.5 w-1.5 border border-rule" />}
              </span>
              {now ? current.message : stage.label}
            </li>
          )
        })}
      </ol>
    </Section>
  )
}
