import { Loader2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import AskModel from '../components/AskModel'
import CaseDebrief from '../components/CaseDebrief'
import LogExplorer from '../components/LogExplorer'
import ResponsePanel, { Clock, RecordActions } from '../components/ResponsePanel'
import SessionControls from '../components/SessionControls'
import DeskSheet from '../components/Sheet'
import { Alert, Badge, Block, Button, Difficulty, Loading, cn } from '../components/ui'
import { Celebration } from '../components/visuals'
import { statusName, post, request, sendOnClose, useApi, type Attempt } from '../lib/api'
import { useSaveOnClose } from '../lib/useSaveOnClose'
import { stamp, type LogEvent } from '../lib/investigation'
import { useAiReady } from '../lib/models'
import { usePrefs } from '../lib/prefs'
import { optionsOf, saved, workOf, type ActionKind, type CaseSheet, type Alert as QueueAlert, type Sheet, type Shift, type Verdict, type Work } from '../lib/soc'
import { Timer, worksheetWidths } from './AttemptPage'

const said: Record<Verdict, string> = { '': 'Open', escalate: 'Escalated', close: 'Closed' }

/** The most records one company's timeline keeps, as the server does. */
const MOST_PINS = 40

/** A shift on the alert queue: the queue and the learner's notes beside the logs of the alert being worked. */
export default function ShiftPage({ attempt, onChanged, reload }: { attempt: Attempt; onChanged: (next: Attempt) => void; reload: () => void }) {
  // A stopped shift's files are deleted, so there is nothing to ask for.
  if (attempt.status === 'abandoned') {
    return (
      <main id="main" className="mx-auto max-w-3xl p-8">
        <h1 className="font-serif text-2xl font-semibold">{attempt.title}</h1>
        <p className="mt-2 text-muted">You stopped this shift, and its logs were deleted.</p>
        <Button asChild className="mt-4"><Link to="/soc">Back to the alert queue</Link></Button>
      </main>
    )
  }
  return <Loaded attempt={attempt} onChanged={onChanged} reload={reload} />
}

function Loaded(props: { attempt: Attempt; onChanged: (next: Attempt) => void; reload: () => void }) {
  const { data, error } = useApi<Shift>(`/api/soc/shifts/${props.attempt.id}`)
  if (!data) return <Loading error={error} />
  return <Open shift={data} {...props} />
}

function Open({ shift: loaded, attempt, onChanged, reload }:
  { shift: Shift; attempt: Attempt; onChanged: (next: Attempt) => void; reload: () => void }) {
  // Replaced when a hint is taken. The learner's own work is held separately.
  const [shift, setShift] = useState(loaded)
  const url = `/api/soc/shifts/${attempt.id}`
  const active = attempt.status === 'active'
  const [work, setWork] = useState<Work>(() => workOf(shift))
  const [selected, setSelected] = useState(() => shift.alerts.find((a) => !a.verdict)?.id ?? shift.alerts[0].id)
  // Counts the times an alert's records were asked for, so the log search starts again from them.
  const [shown, setShown] = useState(0)
  const [explanation, setExplanation] = useState(() => localStorage.getItem(`veyralabs.draft.${attempt.id}`) ?? '')
  const [busy, setBusy] = useState('')
  const [failure, setFailure] = useState('')
  const [celebrate, setCelebrate] = useState(false)
  const [graded, setGraded] = useState(false)
  const navigate = useNavigate()
  const { prefs } = usePrefs()
  const ai = useAiReady()
  const free = !!attempt.writingOptional

  // Work is saved shortly after each change, and at once when the page is left.
  const pending = useRef<Work | null>(null)
  // The latest work the server has not yet confirmed, including a save still on its way.
  const unsent = useRef<Work | null>(null)
  const timer = useRef(0)
  const saving = useRef(Promise.resolve())
  const flush = () => {
    clearTimeout(timer.current)
    const next = pending.current
    pending.current = null
    // One save at a time, so an older one cannot land after a newer one.
    if (next) saving.current = saving.current.then(() => request<Shift>(url, 'PUT', saved(next))).then(
      // Deciding moves the clock, so what comes back can hold new alerts.
      (view) => {
        if (unsent.current === next) unsent.current = null
        setFailure('')
        if (view.response) setShift(view)
      },
      (e: Error) => {
        pending.current ??= next
        setFailure(`Not saved. ${e.message} Trying again.`)
        clearTimeout(timer.current)
        timer.current = window.setTimeout(() => void leave.current(), 5000)
      })
    return saving.current
  }
  const leave = useRef(flush)
  leave.current = flush
  useEffect(() => () => { void leave.current() }, [])
  useSaveOnClose(() => { if (unsent.current) sendOnClose(url, 'PUT', saved(unsent.current)) })
  const change = (update: (current: Work) => Work) => setWork((current) => {
    const next = update(current)
    pending.current = next
    unsent.current = next
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void leave.current(), 600)
    return next
  })

  const alert = shift.alerts.find((a) => a.id === selected)!
  const company = shift.cases.find((c) => c.id === alert.caseId)!
  // An alert that arrived after the page opened has no decision yet.
  const decided = (id: string) => work.decisions[id] ?? { verdict: '' as Verdict, note: '' }
  const decision = decided(alert.id)
  const response = shift.response
  const panel = response?.cases.find((c) => c.caseId === company.id)
  const sheet = work.sheets[company.id]
  const escalated = shift.alerts.some((a) => a.caseId === company.id && decided(a.id).verdict === 'escalate')
  const open = shift.alerts.filter((a) => !decided(a.id).verdict).length
  const next = shift.alerts.find((a) => a.id !== alert.id && !decided(a.id).verdict)
  const detail = useRef<HTMLElement>(null)
  const logs = useRef<HTMLElement>(null)
  // In a narrow window the logs are under everything else, so asking for records goes there.
  const show = () => {
    // Asking for an alert's records again drops what was typed over that search.
    const search = alert.search
    if (search) sessionStorage.removeItem(`veyralabs.view.logs.${url}/cases/${company.id}/logs..${search.eventId ? String(search.eventId) : ''}.${search.text}`)
    setShown((n) => n + 1)
    if (!window.matchMedia('(min-width: 1024px)').matches) requestAnimationFrame(() => logs.current?.scrollIntoView({ behavior: 'smooth' }))
  }
  const choose = (id: string) => {
    setSelected(id)
    setShown((n) => n + 1)
    // The queue can fill the column, so the chosen alert is brought up to be read and decided.
    requestAnimationFrame(() => detail.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
  }

  const decide = (next: Partial<Work['decisions'][string]>) => {
    change((w) => ({ ...w, decisions: { ...w.decisions, [alert.id]: { ...(w.decisions[alert.id] ?? { verdict: '', note: '' }), ...next } } }))
    // With a clock running, a verdict is sent at once. The timeout lets the change above land first.
    if (response && next.verdict) window.setTimeout(() => void leave.current(), 0)
  }
  const fill = (next: (sheet: Sheet) => Partial<Sheet>) =>
    change((w) => ({ ...w, sheets: { ...w.sheets, [company.id]: { ...w.sheets[company.id], ...next(w.sheets[company.id]) } } }))
  const pin = (event: LogEvent) => fill((s) => ({
    timeline: [...s.timeline, { pin: { record: event.id, note: '' }, event }].sort((a, b) => a.event.time.localeCompare(b.event.time)),
  }))
  const unpin = (record: string) => fill((s) => ({ timeline: s.timeline.filter((p) => p.pin.record !== record) }))

  const run = async (name: string, action: () => Promise<void>) => {
    setBusy(name)
    setFailure('')
    try { await action() }
    catch (e) { setFailure((e as Error).message) }
    finally { setBusy('') }
  }
  const hint = () => run('hint', async () => {
    await flush()
    setShift(await post<Shift>(`${url}/hints`, { alertId: alert.id }))
    reload()
  })
  // Each of these changes the logs, after any work still waiting to be saved.
  const move = (path: string, body: object) => run('move', async () => {
    await flush()
    setShift(await post<Shift>(`${url}/${path}`, body))
  })
  const act = (kind: ActionKind, target: string) => move('actions', { caseId: company.id, kind, target, alertId: alert.id })
  const submit = () => run('submit', async () => {
    await flush()
    if (pending.current) throw new Error('Your work could not be saved, so nothing was submitted.')
    const next = await post<Attempt>(`${url}/submit`, { explanation })
    onChanged(next)
    setGraded(true)
    if (next.debrief?.card.resolved) setCelebrate(true)
  })
  const again = () => run('again', async () => {
    const next = await post<Attempt>('/api/soc/shifts', { options: optionsOf(prefs) })
    navigate(`/attempts/${next.id}`)
  })

  const verdict = (
    <>
      {active && (
        <>
          <div role="group" aria-label="Verdict" className="flex flex-wrap gap-2">
            <Button size="sm" aria-pressed={decision.verdict === 'escalate'} variant={decision.verdict === 'escalate' ? 'primary' : 'secondary'}
              onClick={() => decide({ verdict: 'escalate' })}>Escalate</Button>
            <Button size="sm" aria-pressed={decision.verdict === 'close'} variant={decision.verdict === 'close' ? 'primary' : 'secondary'}
              onClick={() => decide({ verdict: 'close' })}>Close as false alarm</Button>
          </div>
          <label className="mt-3 block text-sm font-semibold" htmlFor="reason">Your reason (optional)</label>
          <input id="reason" maxLength={500} value={decision.note} placeholder="What in the logs decided it"
            onChange={(e) => decide({ note: e.target.value })} />
          {decision.verdict && next && (
            <Button size="sm" variant="secondary" className="mt-2" onClick={() => choose(next.id)}>Next open alert</Button>
          )}
        </>
      )}
      {!active && decision.note && <p className="mt-1 text-sm text-muted">Your reason: {decision.note}</p>}
    </>
  )

  return (
    <main id="main" className="flex flex-col lg:h-[calc(100vh-var(--masthead)-1px)] lg:min-h-[600px] lg:flex-row">
      {celebrate && <Celebration />}
      <section aria-label="Worksheet" className={cn('relative min-h-0 space-y-5 bg-bg p-5 sm:px-6 lg:shrink-0 lg:overflow-y-auto',
        worksheetWidths[prefs.worksheetWidth], prefs.worksheetSide === 'right' ? 'lg:order-last' : '')}>
        <header className="desk-sign">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {shift.cases.length >= 4 ? <Difficulty level={attempt.difficulty} /> : <span className="text-sm text-muted">{shift.cases.length === 1 ? '1 company' : `${shift.cases.length} companies`}</span>}
            <Badge>SOC shift</Badge>
            {active ? prefs.showTimer && <Timer since={attempt.startedAt} /> : <Badge className="ml-auto">{statusName[attempt.status]}</Badge>}
          </div>
          <h1 className="mt-3 font-serif text-2xl leading-tight font-semibold">{attempt.title}</h1>
          {active && open === shift.alerts.length && (
            <p className="mt-3 text-sm">
              You look after {shift.cases.length} companies. Start with any alert: read the logs, then escalate it (report it as a real attack)
              or close it as a false alarm. For a company you escalate, fill in its report and add the records that show the attack to its
              timeline. {response && 'You can also act, to stop an attack before it goes further. '}All of it is made up.
            </p>
          )}

          {shift.story && <p className="reading mt-3 text-muted italic">{shift.story}</p>}

          {response && active && <Clock response={response} open={open} busy={!!busy} wait={() => move('wait', {})} />}

        </header>

        <CaseDebrief attempt={attempt} fresh={graded} onChanged={onChanged} reload={reload} />

        <Block flush label="Alert queue" title={<span className="flex items-baseline justify-between gap-4">
          Alert queue <span className="font-sans text-sm font-normal text-muted">{open ? `${open} of ${shift.alerts.length} open` : 'All decided'}</span>
        </span>}>
          <ul className="[&>li:last-child]:border-b-0">
            {shift.alerts.map((a) => (
              <QueueRow key={a.id} alert={a} organization={shift.cases.find((c) => c.id === a.caseId)!.organization}
                verdict={decided(a.id).verdict} selected={a.id === selected} choose={() => choose(a.id)}
                added={!loaded.alerts.some((b) => b.id === a.id)} />
            ))}
          </ul>
          {response && (
            <p role="status" className="mt-1 text-sm font-semibold empty:hidden">
              {shift.alerts.length > loaded.alerts.length && `${shift.alerts.length - loaded.alerts.length} new since you opened this page.`}
            </p>
          )}
        </Block>

        <section ref={detail} aria-label={`Alert ${alert.id}`} className="scroll-my-4">
          <DeskSheet tight className="bg-surface" cable={prefs.worksheetSide === 'right' ? 'left' : 'right'}
            port={decision.verdict ? 'on' : active ? 'open' : 'off'} stub={(active || decision.note) && verdict}>
            <h2 className="font-serif text-lg leading-snug font-semibold">{alert.id}. {alert.title}</h2>
            <p className="mt-1 text-sm text-muted">{alert.severity} severity · {company.organization} ({company.domain}) · {alert.host} · {stamp(alert.time)} UTC</p>
            <p className="reading mt-2">{alert.summary}</p>
            {alert.looks && <p className="mt-1 text-sm text-muted">The rule looks for: {alert.looks}</p>}
            <div className="flex flex-wrap gap-x-5">
              {alert.search && <Button size="sm" variant="ghost" className="px-0" onClick={show}>Show these records in the logs</Button>}
              {active && alert.hints.length < alert.hintCount && (
                <Button size="sm" variant="ghost" className="px-0" disabled={!!busy} onClick={hint}>{alert.hints.length ? 'Another hint' : 'Hint'} (10 points)</Button>
              )}
            </div>
            {alert.hints.map((h) => <p key={h} className="note appear mt-1.5 text-sm [--note:var(--accent)]">{h}</p>)}
            {active && prefs.socAi && (ai.ready
              ? <AskModel key={alert.id} quiet url={`${url}/alerts/${alert.id}/explain`} label="Explain this kind of alert" />
              : <p className="mt-1 text-sm text-muted"><Link to="/settings" className="link">Set up a model</Link> to have alerts explained.</p>)}
          </DeskSheet>
        </section>

        {panel && (
          <ResponsePanel key={company.id} organization={company.organization} panel={panel} editable={active} busy={!!busy}
            act={act} undo={(id) => move(`actions/${id}/undo`, {})} />
        )}

        <Timeline company={company} sheet={sheet} editable={active} wanted={escalated} fill={fill} unpin={unpin} />

        {escalated && (
          <Report company={company} sheet={sheet} editable={active} fill={fill} />
        )}

        {active && (
          <Block label="Hand over" title={<label htmlFor="explanation">Hand over the shift</label>}>
            <p className="text-sm text-muted">What should the next analyst know? Say what happened, to whom, and what you would do about it.</p>
            <textarea id="explanation" rows={5} className="mt-2" value={explanation} placeholder="At which company, what happened, and what to do now"
              onChange={(e) => { setExplanation(e.target.value); localStorage.setItem(`veyralabs.draft.${attempt.id}`, e.target.value) }} />
            <p className="text-sm text-muted">
              {open ? `Decide the ${open} open ${open === 1 ? 'alert' : 'alerts'} first.` : response?.moreComing ? 'The shift is not over. Wait for the next alert.' : free ? 'Optional, and still good practice: a clear handover is part of the job.' : 'At least 20 characters.'}
            </p>
            {prefs.socAi && ai.ready && (!free || !!explanation.trim()) && <AskModel quiet url={`${url}/report-check`} body={() => { void flush(); return { explanation } }} label="Ask my model to review the handover" />}
            <Button className="mt-2" disabled={!!busy || open > 0 || !!response?.moreComing || (!free && explanation.trim().length < 20)} onClick={submit}>
              {busy === 'submit' ? <><Loader2 size={16} className="animate-spin" /> Grading…</> : 'Submit the shift'}
            </Button>
          </Block>
        )}

        <div className="space-y-3 empty:hidden">
          <Alert>{failure}</Alert>
          {active && <p className="text-sm text-muted">Your verdicts, timelines and reports are saved on this computer as you go.</p>}
          <div className="flex flex-wrap gap-2">
            <SessionControls attempt={attempt} onChanged={onChanged} />
            {!active && (
              <>
                <Button disabled={!!busy} onClick={again}>{busy === 'again' ? <><Loader2 size={16} className="animate-spin" /> Generating the logs…</> : 'New shift'}</Button>
                <Button asChild variant="ghost"><Link to="/soc">Back to the alert queue</Link></Button>
              </>
            )}
          </div>
        </div>
      </section>

      <section ref={logs} aria-label="Logs" className={cn('flex h-[38rem] min-w-0 bg-bg p-5 lg:h-auto lg:flex-1', prefs.worksheetSide === 'right' ? 'lg:pr-0' : 'lg:pl-0')}>
        <div className="panel flex min-w-0 flex-1 flex-col">
          <div className="panel-head">
            <h2 className="font-serif text-lg leading-snug font-semibold">Logs of {company.organization}</h2>
            <p className="text-sm text-muted">
              {company.records.toLocaleString()} records {response?.clock ? 'so far,' : `over ${company.days} days`}{' '}
              from {stamp(company.windowStart)} UTC. Business hours are {company.timeZone}.
              {panel?.now && <> Logs run up to <b className="text-ink">{stamp(panel.now)}</b>.</>}
            </p>
          </div>
          <div className="min-h-0 flex-1">
            <LogExplorer key={`${alert.id}.${shown}`} url={`${url}/cases/${company.id}/logs`} sources={company.sources} hosts={company.hosts}
              explain={{ attemptId: attempt.id, caseId: company.id }}
              version={response && panel ? `${response.minutes}.${panel.done.length}.${panel.done.filter((d) => d.undone).length}` : undefined}
              initial={alert.search ? { eventId: alert.search.eventId ? String(alert.search.eventId) : '', text: alert.search.text } : undefined}
              lead={active && panel ? (event) => <RecordActions event={event} panel={panel} busy={!!busy} act={act} /> : undefined}
              actions={active ? (event) => (
                <>
                  {sheet.timeline.some((p) => p.pin.record === event.id)
                    ? <Button size="sm" variant="secondary" className="mt-2" onClick={() => unpin(event.id)}>Remove from the timeline</Button>
                    : sheet.timeline.length >= MOST_PINS
                      ? <p className="mt-2 text-sm text-muted">This timeline is full at {MOST_PINS} records. Remove one to add another.</p>
                      : <Button size="sm" variant="secondary" className="mt-2" onClick={() => pin(event)}>Add to the timeline</Button>}
                </>
              ) : undefined} />
          </div>
        </div>
      </section>
    </main>
  )
}

function QueueRow({ alert, organization, verdict, selected, choose, added }:
  { alert: QueueAlert; organization: string; verdict: Verdict; selected: boolean; choose: () => void; added: boolean }) {
  return (
    <li className="border-b border-line">
      <button type="button" aria-current={selected || undefined} onClick={choose}
        className={cn('grid w-full cursor-pointer grid-cols-[1.5rem_minmax(0,1fr)_auto] gap-2 border-l-3 py-1.5 pl-2 text-left hover:bg-sunk',
          selected ? 'border-accent bg-sunk' : 'border-transparent')}>
        <span className="tabular-nums text-muted">{alert.id}</span>
        <span className="min-w-0">
          <span className="block leading-snug font-semibold">{alert.title}</span>
          <span className="block truncate text-sm text-muted">{alert.severity} · {organization}</span>
        </span>
        <span className={cn('pr-2 text-sm', verdict ? 'font-semibold' : 'text-muted')}>{!verdict && added ? 'New' : said[verdict]}</span>
      </button>
    </li>
  )
}

function Timeline({ company, sheet, editable, wanted, fill, unpin }: {
  company: CaseSheet; sheet: Sheet; editable: boolean; wanted: boolean; fill: (next: (s: Sheet) => Partial<Sheet>) => void; unpin: (record: string) => void
}) {
  return (
    <Block label="Timeline" title={`Timeline for ${company.organization}`}>
      {sheet.timeline.length === 0 && (
        <p className="text-sm text-muted">{!editable ? 'You added no records.' : wanted
          ? 'This counts toward your score. Open a record that shows the attack and choose Add to the timeline.'
          : 'Open a record in the logs and add it here. Records stay in time order.'}</p>
      )}
      <ol>
        {sheet.timeline.map((p) => (
          <li key={p.pin.record} className="border-b border-line py-2">
            <div className="flex items-start gap-2">
              <p className="min-w-0 flex-1 text-sm break-words">
                <span className="font-mono text-xs text-muted">{stamp(p.event.time)}</span> {p.event.host}: {p.event.summary}
              </p>
              {editable && (
                <button type="button" aria-label="Remove from the timeline" className="cursor-pointer text-muted hover:text-ink" onClick={() => unpin(p.pin.record)}>
                  <X size={15} aria-hidden />
                </button>
              )}
            </div>
            {editable ? (
              <input aria-label={`Note on the record at ${stamp(p.event.time)}`} className="mt-1" maxLength={300} placeholder="What this shows" value={p.pin.note}
                onChange={(e) => fill((s) => ({ timeline: s.timeline.map((q) => q.pin.record === p.pin.record ? { ...q, pin: { ...q.pin, note: e.target.value } } : q) }))} />
            ) : p.pin.note && <p className="text-sm text-muted">{p.pin.note}</p>}
          </li>
        ))}
      </ol>
    </Block>
  )
}

const fields = [
  { key: 'address', label: 'Where the intruder came from', example: 'IP address' },
  { key: 'account', label: 'Account they got into, or tried', example: 'Account name' },
  { key: 'host', label: 'Computer affected', example: 'Computer name' },
] as const

function Report({ company, sheet, editable, fill }:
  { company: CaseSheet; sheet: Sheet; editable: boolean; fill: (next: (s: Sheet) => Partial<Sheet>) => void }) {
  return (
    <Block label="Incident report" title={`Incident report for ${company.organization}`}>
      {/* A company with only cloud records has no computer to name. */}
      {fields.filter((f) => f.key !== 'host' || company.hosts.some((h) => h !== 'Microsoft 365')).map((f) => (
        <div key={f.key} className="mt-2">
          <label htmlFor={f.key} className="block text-sm font-semibold">{f.label}</label>
          <input id={f.key} maxLength={100} placeholder={f.example} disabled={!editable} value={sheet[f.key]}
            onChange={(e) => fill(() => ({ [f.key]: e.target.value }))} />
        </div>
      ))}
    </Block>
  )
}
