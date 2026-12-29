/** The incident list on the network operations page, and the desk that works one. */
import { useEffect, useRef, useState } from 'react'
import BackToOperations from '../../components/BackToOperations'
import { Button, Page, Section, cn } from '../../components/ui'
import { ShiftReport } from '../../places/Ending'
import { act, clock, end, report, start, wait, type Act, type Incident, type Run } from './engine'
import { INCIDENTS } from './index'
import Overlay from '../Overlay'

export function IncidentList({ begin }: { begin: (run: Run) => void }) {
  return (
    <Section title="Incidents" aside="One problem at a time. Your decisions.">
      <ul className="flex max-w-3xl flex-col gap-3">
        {INCIDENTS.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="min-w-0 flex-1 basis-72"><span className="block font-semibold">{i.title}</span><span className="text-sm text-muted">{i.about}</span></span>
            <Button variant="secondary" size="sm" aria-label={`Start: ${i.title}`} onClick={() => begin(start(i))}>Start</Button>
          </li>
        ))}
      </ul>
    </Section>
  )
}

// Runs being sent right now, so a redraw does not send one twice.
const sending = new Set<string>()

const heading = 'mb-2 border-b border-line pb-1 text-xs font-semibold tracking-wider text-muted uppercase'
const toneClass = { good: 'text-good', warn: 'text-warn', bad: 'text-bad' }
const toneMark = { good: '✓', warn: '◐', bad: '✕' }

export function IncidentDesk({ run, setRun, leave }: { run: Run; setRun: (next: Run) => void; leave: () => void }) {
  const incident = INCIDENTS.find((i) => i.id === run.incident)!
  const [showReport, setShowReport] = useState(run.ended)
  // When the button that was pressed is gone or switched off, the desk takes the keyboard. Closing the report gives it back.
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const at = document.activeElement
    if (!at || at === document.body || at.matches(':disabled')) top.current?.focus({ preventScroll: true })
  }, [run])
  const closeReport = () => { setShowReport(false); setTimeout(() => top.current?.focus()) }
  const out = run.minute >= incident.length
  const over = run.ended || out
  // An ended one is told to the server once, for the Progress page, as a network shift is. It is tried again if that fails.
  useEffect(() => {
    if (!run.ended || run.counted || !run.acted || sending.has(run.incident)) return
    sending.add(run.incident)
    void fetch(`/api/places/jobs/noc-${run.incident}?score=${report(incident, run).score}`, { method: 'POST' })
      .then((answer) => { if (answer.ok) setRun({ ...run, counted: true }) }, () => {})
      .finally(() => sending.delete(run.incident))
  }, [incident, run, setRun])
  const finish = () => { setRun(end(incident, run)); setShowReport(true) }
  return (
    <Page title={incident.title} subtitle="Kestrel Freight · network operations" back={<BackToOperations />}>
      <div ref={top} tabIndex={-1} className="mb-5 flex flex-wrap items-center gap-3 border-b-2 border-ink pb-3 outline-none!">
        <span className="font-mono"><span className="sr-only">Time </span>{clock(incident, run.minute)}</span>
        {out && !run.ended && <span className="text-sm text-warn">Time is up.</span>}
        <span className="ml-auto" />
        {!over && <span className="text-sm text-muted">Finishing runs the clock to the end.</span>}
        {!over && <Button variant="secondary" size="sm" onClick={() => setRun(wait(incident, run))}>Wait</Button>}
        {run.ended ? <Button variant="secondary" size="sm" onClick={() => setShowReport(true)}>Report</Button>
          : <Button size="sm" onClick={finish}>Finish and see the report</Button>}
        <Button variant="ghost" size="sm" onClick={leave}>Leave</Button>
      </div>
      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
        <div>
          <h2 className={heading}>What you can see</h2>
          <ul className="mb-6">
            {incident.board(run.facts, run.minute).map((r) => (
              <li key={r.name} className="flex justify-between gap-3 border-b border-line py-1.5">
                <span>{r.name}</span>
                <span className={cn('text-right', toneClass[r.tone])}><span aria-hidden>{toneMark[r.tone]} </span>{r.note}</span>
              </li>
            ))}
          </ul>
          <h2 className={heading}>Log</h2>
          <ol aria-label="Log" aria-live="polite" className="text-sm">
            {[...run.log].reverse().map((e, i) => <li key={run.log.length - i} className="border-b border-line py-1.5"><span className="mr-2 font-mono text-muted">{clock(incident, e.at)}</span>{e.text}</li>)}
          </ol>
        </div>
        <div>
          {(['Look', 'Change', 'People'] as const).map((group) => (
            <section key={group} className="mb-5">
              <h2 className={heading}>{group}</h2>
              <ul className="flex flex-col items-start gap-2">
                {incident.acts.filter((a) => a.group === group && (!a.show || a.show(run.facts))).map((a) => (
                  <li key={a.id} className="w-full"><Action incident={incident} action={a} disabled={over} go={(picked) => setRun(act(incident, run, a.id, picked))} /></li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
      {showReport && run.ended && <Report incident={incident} run={run} close={closeReport} again={() => { setRun(start(incident)); closeReport() }} leave={leave} />}
    </Page>
  )
}

/** A button; one that needs something picked opens its choices under itself first. */
function Action({ incident, action, disabled, go }: { incident: Incident; action: Act<Record<string, unknown>>; disabled: boolean; go: (picked: string[]) => void }) {
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const button = useRef<HTMLButtonElement>(null)
  const { choices, many } = action
  const name = `${incident.id}-${action.id}`
  return (
    <>
      <Button ref={button} variant="secondary" size="sm" className="h-auto min-h-8 py-1 text-left whitespace-normal" disabled={disabled} aria-expanded={choices ? open : undefined}
        onClick={() => choices ? setOpen(!open) : go([])}>
        {action.label} <span className="font-normal whitespace-nowrap text-muted">· {action.minutes} min</span>
      </Button>
      {choices && open && !disabled && (
        <form className="mt-2 border-l-2 border-line pl-3" onSubmit={(e) => { e.preventDefault(); button.current?.focus(); go(picked); setOpen(false); setPicked([]) }}>
          <fieldset className="mb-2 flex flex-col gap-1">
            <legend className="sr-only">{action.label}</legend>
            {choices.map((c) => (
              <label key={c.id} className="flex items-start gap-2">
                <input className="mt-1.5" type={many ? 'checkbox' : 'radio'} name={name} checked={picked.includes(c.id)}
                  onChange={(e) => setPicked(!many ? [c.id] : e.target.checked ? [...picked, c.id] : picked.filter((p) => p !== c.id))} /> {c.text}
              </label>
            ))}
          </fieldset>
          <Button type="submit" size="sm" disabled={!picked.length}>Do it</Button>
        </form>
      )}
    </>
  )
}

function Report({ incident, run, close, again, leave }: { incident: Incident; run: Run; close: () => void; again: () => void; leave: () => void }) {
  const { results, score } = report(incident, run)
  return (
    <Overlay title="Shift report" close={close}>
      <ShiftReport desk title={`Score ${score} of 100`} job={incident.title} results={results} close={close}
        summary={[`Time lost: ${run.lost} person-minutes.`]} ways={incident.lessons}
        timeline={run.log.map((e) => ({ at: e.at, stamp: clock(incident, e.at), text: e.text }))} stopped={[]} commands={[]}
        actions={<><Button onClick={again}>Try it again</Button><Button variant="secondary" onClick={leave}>Other incidents</Button></>} />
    </Overlay>
  )
}
