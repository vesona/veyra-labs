/** The network desk: a board of what people need at two sites, and the tools to get it back when it stops. */
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import NetworkMap from '../components/NetworkMap'
import BackToOperations from '../components/BackToOperations'
import ListAndSheet, { useWide } from '../components/ListAndSheet'
import Sheet from '../components/Sheet'
import { Button, Loading, Modal, Page, cn } from '../components/ui'
import { dev } from '../lib/dev'
import { CHECKS, type Check } from '../noc/checks'
import { SITES, type SiteId } from '../noc/company'
import { grade } from '../noc/grade'
import { IncidentDesk, incidentWork } from '../noc/incidents/Incidents'
import { useIncident } from '../noc/incidents/useIncident'
import { finish, gradeNight, NIGHT, startNight, changeOf, WINDOW } from '../noc/night'
import NightPanel, { FinishNight } from '../noc/NightPanel'
import { carried, LINES_OUT, type Which } from '../noc/network'
import SiteNotes from '../noc/SiteNotes'
import Overlay from '../noc/Overlay'
import { affected, change, clockOf, EARLIEST, lastHeard, report, start, tell, switchLine, wait, type Shift } from '../noc/shift'
import { Handover, OnSite, SwitchConsole, UpdateForm, type Terminal } from '../noc/Tools'
import { ShiftReport } from '../places/Ending'
import { siteMap } from '../site/map'
import type { Site } from '../site/model'

const ServerDesk = lazy(() => import('../noc/ServerDesk'))

const KEY = 'veyralabs.noc.v2'
function stored(): Shift | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Shift | null
    return saved?.version === 2 ? saved : undefined
  } catch { return undefined }
}

// Seeds being sent right now, so a redraw does not send one twice.
const sending = new Set<number>()

const heading = 'mb-2 border-b border-line pb-1 text-xs font-semibold tracking-wider text-muted uppercase'
type Tool = 'switch' | 'server' | 'onsite' | 'update' | 'handover' | 'report'

export default function NocPage() {
  const [shift, setShift] = useState(stored)
  useEffect(() => { if (shift) localStorage.setItem(KEY, JSON.stringify(shift)) }, [shift])
  // For the headless playthrough only; left out of a release build.
  useEffect(() => dev('noc', { get: () => shift, set: setShift }))
  const seed = () => Math.floor(Math.random() * 2 ** 31)
  const again = () => { localStorage.removeItem(KEY); setShift(undefined) }
  const incident = useIncident()
  if (!shift && incident.run) return <IncidentDesk key={incident.run.incident} run={incident.run} setRun={incident.setRun} leave={incident.leave} />
  if (!shift) {
    return <ChooseWork incidents={incidentWork(incident.setRun)} day={() => setShift(start(seed()))} night={() => setShift(startNight(seed()))} />
  }
  return <Desk key={shift.seed} shift={shift} setShift={setShift} again={again} />
}

type Work = { id: string; title: string; line: string; text: ReactNode; note: string; start: { label: string; says?: string; go: () => void } }

/** What there is to do here: a shift by day, a change by night, or one incident. */
function ChooseWork({ incidents, day, night }: { incidents: Work[]; day: () => void; night: () => void }) {
  const beside = useWide()
  const [picked, setPicked] = useState<string>()
  const shifts: Work[] = [
    { id: 'day', title: 'Day shift', line: 'Keep both sites working', note: 'Reading costs no time. The clock moves when you change something, ask somebody to, or press Wait.', start: { label: 'Start the shift', go: day },
      text: <p className="reading">The board shows what people need at each site. When something stops or turns slow, find out where the trouble really is, then fix it or pass it on, and tell the people it affects.</p> },
    { id: 'night', title: 'Change night', line: 'One planned change, after hours', note: 'Running the checks takes time on the clock too.', start: { label: 'Start a change night', go: night },
      text: <p className="reading">Nobody is there to complain, so run the checks yourself. Make the change. If you cannot get it to work, undo it.</p> },
  ]
  const all = [...shifts, ...incidents]
  const selected = picked ?? (beside ? 'day' : undefined)
  const rows = (list: Work[]) => list.map((w) => ({ id: w.id, title: w.title, detail: w.line }))
  return (
    <Page title="Network operations" subtitle="The work of a NOC (network operations center): keep Kestrel Freight’s head office and warehouse working." back={<BackToOperations />}>
      <ListAndSheet selected={selected} choose={(id) => setPicked(id === selected && !beside ? undefined : id)}
        groups={[{ title: 'Shifts', rows: rows(shifts) }, { title: 'Incidents', rows: rows(incidents) }]}
        sheet={(id, titled) => {
          const w = all.find((x) => x.id === id)!
          return (
            <Sheet key={id} aria-label={w.title} className="appear" stub={<Button aria-label={w.start.says} onClick={w.start.go}>{w.start.label}</Button>}>
              {titled && <h2 className="mb-3 font-serif text-2xl leading-snug font-semibold">{w.title}</h2>}
              {w.text}
              <p className="mt-4 text-sm text-muted">{w.note} No virtual machine (VM) needed.</p>
            </Sheet>
          )
        }} />
    </Page>
  )
}

function Desk({ shift, setShift, again }: { shift: Shift; setShift: (next: Shift) => void; again: () => void }) {
  const night = shift.night
  // By day the board is live. At night it shows what the last run of the checks found.
  const how = night ? night.checked.how : shift.how
  const seen = night ? { ...shift, how, since: Object.fromEntries(Object.keys(how).map((id) => [id, night.checked.at])) } : shift
  const clock = (minute: number) => clockOf(minute + (night ? NIGHT : 0))
  const red = CHECKS.filter((c) => seen.since[c.id] !== undefined).sort((a, b) => seen.since[a.id] - seen.since[b.id])
  const [picked, setPicked] = useState<string>()
  const [site, setSite] = useState<SiteId>(night ? changeOf(night).site : red[0]?.site ?? 'office')
  const [tool, setShown] = useState<Tool | undefined>(shift.handover === undefined ? undefined : 'report')
  // Whatever opened a window gets the keyboard back when it closes. A dialog with no trigger of its own would lose it.
  const opener = useRef<HTMLElement>(null)
  const setTool = (next?: Tool) => {
    if (next && !tool) opener.current = document.activeElement as HTMLElement
    setShown(next)
    if (!next) setTimeout(() => (opener.current?.isConnected ? opener.current : document.getElementById('main'))?.focus())
  }
  // The button that started the shift is gone, so the board takes the keyboard.
  useEffect(() => { if (!document.activeElement || document.activeElement === document.body) document.getElementById('main')?.focus({ preventScroll: true }) }, [])
  const [terminals, setTerminals] = useState<Partial<Record<SiteId, Terminal>>>({})
  const over = shift.handover !== undefined
  const chosen: Check | undefined = red.find((c) => c.id === picked) ?? red.find((c) => c.site === site)
  const pick = (c: Check) => { setPicked(c.id); setSite(c.site) }
  const net = shift.company.sites[site]
  const changed = (next: Site) => setShift(change(shift, site, next))
  const [device, setDevice] = useState<string>()
  // A device on the map opens its console or desktop. One with neither is a job for whoever is on site.
  const openDevice = (id: string) => {
    if (over) return
    setDevice(id)
    setTool(id === 'switch' ? 'switch' : id === 'server' ? 'server' : 'onsite')
  }
  const lines = (Object.keys(LINES_OUT) as Which[]).map((which) => {
    const line = shift.company.wan[site][which], inUse = shift.company.wan[site].use === which
    const note = !line.up ? 'no link' : `${inUse ? `${carried(shift.company, site)} of ${LINES_OUT[which].mbit} Mbit` : `${LINES_OUT[which].mbit} Mbit, standing by`}${line.loss ? `, ${line.loss}% lost` : ''}`
    return { which, name: LINES_OUT[which].name, note, inUse, up: line.up }
  })
  const close = () => setTool(undefined)
  const early = shift.minute < EARLIEST

  // A handed-over shift is told to the server once, for the Progress page. It is tried again if that fails.
  useEffect(() => {
    if (!over || shift.counted || sending.has(shift.seed)) return
    sending.add(shift.seed)
    const score = shift.night ? gradeNight(shift).score : grade(shift).score
    // A night on which nothing was touched is not a go at anything.
    if (shift.night && !shift.night.touched) return
    void fetch(`/api/places/jobs/noc-shift?score=${score}`, { method: 'POST' })
      .then((answer) => { if (answer.ok) setShift({ ...shift, counted: true }) }, () => {})
      .finally(() => sending.delete(shift.seed))
  }, [over, shift, setShift])

  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-7xl outline-none px-5 pt-4 pb-16 sm:px-8">
      <BackToOperations />
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b-2 border-ink pb-3">
        <h1 className="font-serif text-2xl font-semibold">Network operations</h1>
        <span className="text-muted">Kestrel Freight</span>
        <span className="ml-auto font-mono" aria-label="Time">{clock(shift.minute)}</span>
        {over ? <>
          <Button variant="secondary" size="sm" onClick={() => setTool('report')}>Report</Button>
          <Button size="sm" onClick={again}>New shift</Button>
        </> : night ? <>
          <Button variant="secondary" size="sm" onClick={() => setTool('handover')}>Finish the night</Button>
          {shift.minute > WINDOW && <p className="w-full text-right text-sm text-warn">The window closed at {clock(WINDOW)}. Leave things working, with the change either finished or undone.</p>}
        </> : <>
          <Button variant="secondary" size="sm" onClick={() => setShift(wait(shift))}>Wait</Button>
          <Button variant="secondary" size="sm" disabled={early} aria-describedby={early ? 'locked' : undefined} onClick={() => setTool('handover')}>Hand over the shift</Button>
          {early && <p id="locked" className="w-full text-right text-sm text-muted">More can go wrong until {clock(EARLIEST)}, so you cannot hand over yet. Fix what is down, or press Wait.</p>}
        </>}
      </header>

      <div className="grid grid-cols-1 items-start gap-x-8 gap-y-6 pt-4 md:grid-cols-2 lg:grid-cols-[17rem_minmax(0,1fr)_21rem]">
        <section aria-label="Needs attention">
          <h2 className={heading}>Needs attention</h2>
          {night && <p className="mb-2 text-sm text-muted">{night.checked.at ? `From the checks at ${clock(night.checked.at)}.` : 'The checks have not been run tonight. All was well at the end of the day.'}{night.checked.at > 0 && night.changedAt > night.checked.at && ' Something has changed since.'}</p>}
          {!red.length && (!night || night.checked.at > 0) && <p className="text-muted">Everything is working.</p>}
          <ul>
            {red.map((c) => (
              <li key={c.id}>
                <button type="button" aria-pressed={chosen?.id === c.id} onClick={() => pick(c)} className="block w-full cursor-pointer border-b border-l-3 border-b-line border-l-transparent py-2 pl-3 text-left hover:bg-sunk aria-pressed:border-l-accent aria-pressed:bg-surface">
                  <span className="font-semibold"><span aria-hidden className={cn('mr-1.5', how[c.id] === 'slow' ? 'text-warn' : 'text-bad')}>{how[c.id] === 'slow' ? '◐' : '✕'}</span>{c.title}<span className="sr-only"> is {how[c.id]}</span></span>
                  <span className="block text-sm text-muted">{how[c.id] === 'slow' && 'Slow · '}{SITES[c.site].name} · since {clock(seen.since[c.id])} · {c.people} {c.people === 1 ? 'person' : 'people'}</span>
                </button>
              </li>
            ))}
          </ul>
          <h2 className={cn(heading, 'mt-6')}>Shift log</h2>
          <ol tabIndex={0} aria-label="Shift log" className="flex max-h-72 flex-col-reverse overflow-y-auto text-sm" data-lenis-prevent>
            {[...shift.log].reverse().map((e, i) => <li key={shift.log.length - i} className="border-b border-line py-1"><span className="mr-2 font-mono text-muted">{clock(e.at)}</span><span className="whitespace-pre-line">{e.text}</span></li>)}
          </ol>
        </section>

        {/* In a narrow window the work comes before the sites, next to the list it was picked from. */}
        <section aria-label="Sites" className="max-lg:order-last max-lg:md:col-span-2">
          <h2 className={heading}>Sites</h2>
          <div className="mb-5 flex gap-3">
            <SiteBox id="office" shift={seen} on={site === 'office'} pick={setSite} />
            <SiteBox id="warehouse" shift={seen} on={site === 'warehouse'} pick={setSite} />
          </div>
          <h2 className={heading}>{SITES[site].name}</h2>
          <div className="mb-4">
            <NetworkMap label={`Devices at the ${SITES[site].name.toLowerCase()}`} map={siteMap(net)} uplinks={lines} open={openDevice} />
          </div>
          <h2 className={heading}>What people need there</h2>
          <ul>
            {CHECKS.filter((c) => c.site === site).map((c) => (
              <li key={c.id} className="flex justify-between gap-3 border-b border-line py-1.5">
                <span>{c.title}{c.team !== SITES[site].name && <span className="text-sm text-muted"> · {c.team}</span>}</span>
                {!how[c.id] ? <span className={night && !night.checked.at ? 'text-muted' : 'text-good'}>{night && !night.checked.at ? 'Not checked' : '✓ Working'}</span> : <button type="button" className={cn('cursor-pointer font-semibold underline-offset-4 hover:underline', how[c.id] === 'slow' ? 'text-warn' : 'text-bad')} onClick={() => pick(c)}>{how[c.id] === 'slow' ? '◐ Slow' : '✕ Down'}</button>}
              </li>
            ))}
          </ul>
          <details className="mt-4">
            <summary className="cursor-pointer font-semibold">Site notes: what is meant to be where</summary>
            <div className="pt-2"><SiteNotes id={site} /></div>
          </details>
        </section>

        <section aria-label="Work">
          {night ? <NightPanel shift={shift} clock={clock} set={setShift} /> : <>
          <h2 className={heading}>{chosen ? chosen.title : SITES[site].name}</h2>
          <p className="mb-4">{chosen ? how[chosen.id] === 'slow' ? chosen.slow : chosen.down : 'Nothing here needs you right now.'}</p>
          </>}
          <h2 className={heading}>Work on the {SITES[site].name.toLowerCase()}</h2>
          <div className="mb-6 flex flex-wrap gap-2">
            <Button size="sm" disabled={over} onClick={() => setTool('switch')}>Switch console</Button>
            <Button variant="secondary" size="sm" disabled={over} onClick={() => setTool('server')}>Server</Button>
            <Button variant="secondary" size="sm" disabled={over} onClick={() => { setDevice(undefined); setTool('onsite') }}>Ask {SITES[site].contact} on site</Button>
            {!night && <Button variant="secondary" size="sm" disabled={over} onClick={() => setShift(report(shift, site).shift)}>Call the provider</Button>}
          </div>
          {!night && <>
          <h2 className={heading}>Way out of the {SITES[site].name.toLowerCase()}</h2>
          <ul className="mb-2 text-sm">
            {lines.map((l) => <li key={l.which} className="flex justify-between gap-3 py-0.5"><span>{l.name}{l.inUse && ', in use'}</span><span className="text-muted">{l.note}</span></li>)}
          </ul>
          <div className="mb-6">
            {shift.company.wan[site].use === 'main'
              ? <Button variant="secondary" size="sm" disabled={over} onClick={() => setShift(switchLine(shift, site, 'backup'))}>Use the backup line</Button>
              : <Button variant="secondary" size="sm" disabled={over} onClick={() => setShift(switchLine(shift, site, 'main'))}>Go back to the main line</Button>}
          </div>
          <h2 className={heading}>Tell people</h2>
          <ul className="mb-2 text-sm">
            {affected(shift).map((team) => {
              const last = lastHeard(shift, team)
              return <li key={team} className="flex justify-between gap-3 py-0.5"><span>{team}</span><span className="text-muted">{last ? `told at ${clock(last.at)}` : 'not told yet'}</span></li>
            })}
          </ul>
          <Button variant="secondary" size="sm" disabled={over} onClick={() => setTool('update')}>Write an update</Button>
          </>}
        </section>
      </div>

      <Modal wide open={tool === 'switch'} onClose={close} title={`${SITES[site].name}: switch console`}>
        <SwitchConsole key={site} id={site} company={shift.company} terminal={terminals[site]} show={(next) => setTerminals((t) => ({ ...t, [site]: next }))} change={changed} />
      </Modal>
      <Modal open={tool === 'onsite'} onClose={close} title={`Ask ${SITES[site].contact} on site`}>
        <OnSite key={site} id={site} company={shift.company} first={device} ask={(said, next) => setShift(change({ ...shift, company: next.company ?? shift.company }, site, next.site ?? net, `${SITES[site].contact}: “${said}”`, 2))} />
      </Modal>
      <Modal open={tool === 'update'} onClose={close} title="Write an update">
        <UpdateForm shift={shift} send={(teams, state, note) => { setShift(tell(shift, teams, state, note)); close() }} />
      </Modal>
      <Modal open={tool === 'handover'} onClose={close} title={night ? 'Finish the night' : 'Hand over the shift'}>
        {night ? <FinishNight shift={shift} finish={(claim, note) => { setShift(finish(shift, claim, note)); setTool('report') }} />
          : <Handover shift={shift} done={(note) => { setShift({ ...shift, handover: note }); setTool('report') }} />}
      </Modal>
      {tool === 'server' && (
        <Overlay title={`${SITES[site].name} server`} close={close}>
          <Suspense fallback={<Loading />}><ServerDesk key={site} id={site} site={net} clock={clock(shift.minute)} change={changed} close={close} /></Suspense>
        </Overlay>
      )}
      {tool === 'report' && over && <Report shift={shift} close={close} />}
    </main>
  )
}

function SiteBox({ id, shift, on, pick }: { id: SiteId; shift: Shift; on: boolean; pick: (id: SiteId) => void }) {
  const unknown = !!shift.night && !shift.night.checked.at
  const count = (how: 'down' | 'slow') => CHECKS.filter((c) => c.site === id && shift.how[c.id] === how).length
  const down = count('down'), slow = count('slow')
  return (
    <button type="button" aria-pressed={on} onClick={() => pick(id)} className={cn('w-44 min-w-0 cursor-pointer border px-3 py-2 text-left aria-pressed:bg-surface', down ? 'border-bad' : slow ? 'border-warn' : 'border-rule')}>
      <span className="block font-semibold">{SITES[id].name}</span>
      <span className={cn('text-sm', down ? 'text-bad' : slow ? 'text-warn' : unknown ? 'text-muted' : 'text-good')}>{down || slow ? [down && `✕ ${down} down`, slow && `◐ ${slow} slow`].filter(Boolean).join(' · ') : unknown ? 'not checked tonight' : '✓ all working'}</span>
    </button>
  )
}

function Report({ shift, close }: { shift: Shift; close: () => void }) {
  const night = !!shift.night
  const { results, score, causes } = night ? gradeNight(shift) : grade(shift)
  const clock = (minute: number) => clockOf(minute + (night ? NIGHT : 0))
  return (
    <Overlay title="Shift report" close={close}>
      <ShiftReport desk title={`Score ${score} of 100`} job={night ? 'Change night' : 'Network operations'} results={results} close={close}
        summary={[...causes, ...(shift.handover ? [`Your note: “${shift.handover}”`] : [])]}
        timeline={shift.log.map((e) => ({ at: e.at, stamp: clock(e.at), text: e.text }))} stopped={[]} commands={[]}
        actions={<Button onClick={close}>Back to the board</Button>} />
    </Overlay>
  )
}
