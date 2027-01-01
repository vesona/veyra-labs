import { Check, Loader2, Minus, X } from 'lucide-react'
import { useCallback, useState } from 'react'
import { Link } from 'react-router'
import ConfirmButton from '../components/ConfirmButton'
import TestClock from '../components/TestClock'
import { Alert, Button, Choice, Loading, Page, RuledLabel, Tick, cn } from '../components/ui'
import { Task } from '../components/Prose'
import { post, useApi } from '../lib/api'
import type { MixedTask, MixedTest } from '../lib/mixedTest'

const LIMITS = [[30, '30 minutes'], [60, '60 minutes'], [90, '90 minutes'], [0, 'No time limit']] as const

/** An unseen mix of problems from the areas already practiced: set it up, work through it, see what stuck. */
export default function TestPage() {
  const { data, error, setData } = useApi<MixedTest>('/api/test')
  const [busy, setBusy] = useState('')
  const [failure, setFailure] = useState('')
  const [again, setAgain] = useState(false)
  const act = useCallback(async (name: string, url: string, body: unknown = {}) => {
    setBusy(name)
    setFailure('')
    try {
      setData(await post<MixedTest>(url, body))
      setAgain(false)
    } catch (e) {
      setFailure((e as Error).message)
    } finally {
      setBusy('')
    }
  }, [setData])
  const handIn = useCallback(() => act('hand-in', '/api/test/hand-in'), [act])
  if (!data) return <Loading error={error} />

  return (
    <Page title="Mixed test" subtitle="Problems you have not opened, from areas you have practiced. It shows what has stuck.">
      <Alert>{failure}</Alert>
      {data.running ? <Running test={data} busy={busy} handIn={handIn} allowHelp={() => act('help', '/api/test/help')} />
        : data.tasks.length > 0 && !again ? <Results test={data} again={() => setAgain(true)} />
        : <Setup test={data} busy={!!busy} start={(minutes, help) => act('start', '/api/test', { minutes, help })} />}
    </Page>
  )
}

function Setup({ test, busy, start }: { test: MixedTest; busy: boolean; start: (minutes: number, help: boolean) => void }) {
  const [minutes, setMinutes] = useState(60)
  const [help, setHelp] = useState(false)
  if (test.ready < test.needed) return (
    <p className="reading">
      A test needs {test.needed} areas where you have checked a problem and still have one you have not opened. You have {test.ready}.{' '}
      <Link to="/problems" className="link">Solve problems in more areas</Link> first.
    </p>
  )
  return (
    <div className="max-w-xl">
      <p className="reading">One problem each from up to five areas. This one would draw from: {test.areas.slice(0, 5).join(', ')}.</p>
      <fieldset className="mt-6">
        <legend className="label mb-2">Time limit</legend>
        {LIMITS.map(([value, name]) => <Choice key={value} name="limit" checked={minutes === value} onChoose={() => setMinutes(value)}>{name}</Choice>)}
      </fieldset>
      <Tick className="mt-4" checked={help} onChange={(e) => setHelp(e.target.checked)}>Allow hints, lessons and the lab partner</Tick>
      <Button className="mt-6" disabled={busy} onClick={() => start(minutes, help)}>
        {busy ? <><Loader2 size={16} className="animate-spin" /> Setting up the servers…</> : 'Start the test'}
      </Button>
    </div>
  )
}

function Running({ test, busy, handIn, allowHelp }: { test: MixedTest; busy: string; handIn: () => Promise<void>; allowHelp: () => void }) {
  return (
    <>
      <TestClock endsAt={test.endsAt} help={test.help} timeUp={handIn}>{test.help ? 'Help is on' : 'Help is off'}</TestClock>
      <p className="reading mt-4 text-muted">
        Take them in any order. Nothing is checked until you hand in.{test.endsAt && ' The clock keeps running if you close the app.'}
      </p>
      <ol className="mt-4">
        {test.tasks.map((task, i) => (
          <li key={task.attemptId} className="flex flex-wrap items-start justify-between gap-3 border-t border-line py-4">
            <div className="min-w-0 flex-1 basis-72">
              <p className="label">Problem {i + 1} of {test.tasks.length}</p>
              <h2 className="font-serif text-lg font-semibold">{task.title}</h2>
              <Task text={task.ticket} className="mt-1" />
            </div>
            <Button asChild variant="secondary"><Link to={`/attempts/${task.attemptId}`} aria-label={`Open problem ${i + 1}: ${task.title}`}>Open</Link></Button>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-ink pt-4">
        <ConfirmButton variant="primary" title="Hand the test in?" description="Each problem you worked on is checked. You cannot go back to them."
          confirm="Hand in" action={handIn}>{busy === 'hand-in' ? 'Checking…' : 'Hand in'}</ConfirmButton>
        {!test.help && (
          <ConfirmButton variant="ghost" title="Turn help on?" description="Hints, lessons and the lab partner come back. The result will say help was on."
            confirm="Turn help on" action={async () => allowHelp()}>Turn help on</ConfirmButton>
        )}
      </div>
    </>
  )
}

function Results({ test, again }: { test: MixedTest; again: () => void }) {
  // A problem left untouched was never checked, so it is neither passed nor missed.
  const checked = test.tasks.filter((t) => t.passed !== null)
  const passed = checked.filter((t) => t.passed).length
  const missed = checked.filter((t) => !t.passed)
  const left = test.tasks.length - checked.length
  return (
    <div className="fade-in">
      <h2 className={cn('font-serif text-xl font-semibold', passed < test.tasks.length ? 'text-warn' : 'text-good')}>
        {checked.length ? `${passed} of ${checked.length} passed` : 'Nothing was checked'}
      </h2>
      <p className="text-muted">
        {test.help ? 'Help was on for this test.' : 'Done without help.'}{left > 0 && ` ${left} not checked.`}{checked.length > 0 && ' Open a problem to see what was checked.'}
      </p>

      {missed.length > 0 && <>
        <RuledLabel as="h3" className="mt-6">Practice these again</RuledLabel>
        <ul>
          {missed.map((task) => (
            <li key={task.attemptId} className="border-b border-line py-2">
              <span className="font-semibold">{task.area}</span>
              {task.lessons.map((l, n) => <span key={l.id}>{n ? ', ' : ': '}<Link to={`/learn/${l.id}`} className="link">{l.title}</Link>{l.new && <span className="text-muted"> (new)</span>}</span>)}
            </li>
          ))}
        </ul>
      </>}

      <RuledLabel as="h3" className="mt-6">Problem by problem</RuledLabel>
      <ol>{test.tasks.map((task) => <Result key={task.attemptId} task={task} />)}</ol>
      <div className="mt-6 flex flex-wrap gap-2">
        <Button onClick={again}>New test</Button>
        <Button asChild variant="ghost"><Link to="/problems">Back to problems</Link></Button>
      </div>
    </div>
  )
}

const Result = ({ task }: { task: MixedTask }) => (
  <li className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 border-b border-line py-3">
    {task.passed === null ? <Minus size={18} strokeWidth={3} aria-label="Not checked" className="mt-0.5 text-muted" />
      : task.passed ? <Check size={18} strokeWidth={3} aria-label="Passed" className="mt-0.5 text-good" /> : <X size={18} strokeWidth={3} aria-label="Not passed" className="mt-0.5 text-bad" />}
    <div className="min-w-0">
      <p className="label">{task.area}{task.passed === null && ' · not checked'}{task.helped && ' · used help'}</p>
      <p><Link to={`/attempts/${task.attemptId}`} className="link">{task.title}</Link></p>
    </div>
  </li>
)
