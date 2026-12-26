/** The network desk: a board of what people need at two sites, and the tools to get it back when it stops. */
import * as Dialog from '@radix-ui/react-dialog'
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import NetworkMap from '../components/NetworkMap'
import SectionTabs from '../components/SectionTabs'
import { Button, Loading, Modal, Page, cn } from '../components/ui'
import { dev } from '../lib/dev'
import { CHECKS, type Check } from '../noc/checks'
import { SITES, type SiteId } from '../noc/company'
import { grade } from '../noc/grade'
import { carried, LINES_OUT, type Which } from '../noc/network'
import SiteNotes from '../noc/SiteNotes'
import { affected, change, clockOf, EARLIEST, report, start, tell, switchLine, wait, type Shift } from '../noc/shift'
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
  const begin = () => setShift(start(Math.floor(Math.random() * 2 ** 31)))
  if (!shift) {
    return (
      <Page title="Network operations" subtitle="Keep Kestrel Freight’s head office and warehouse working." actions={<Button onClick={begin}>Start the shift</Button>}>
        <SectionTabs set="SOC" />
        <div className="flex max-w-2xl flex-col gap-3">
          <p>The board shows what people need at each site. When something stops or turns slow, find out where the trouble really is, then fix it or pass it on, and tell the people it affects.</p>
          <p className="text-muted">Reading costs no time. The clock moves when you change something, ask somebody to, or press Wait.</p>
        </div>
      </Page>
    )
  }
  return <Desk shift={shift} setShift={setShift} again={begin} />
}

function Desk({ shift, setShift, again }: { shift: Shift; setShift: (next: Shift) => void; again: () => void }) {
  const red = CHECKS.filter((c) => shift.since[c.id] !== undefined).sort((a, b) => shift.since[a.id] - shift.since[b.id])
  const [picked, setPicked] = useState<string>()
  const [site, setSite] = useState<SiteId>(red[0]?.site ?? 'office')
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
    void fetch(`/api/places/jobs/noc-shift?score=${grade(shift).score}`, { method: 'POST' })
      .then((answer) => { if (answer.ok) setShift({ ...shift, counted: true }) }, () => {})
      .finally(() => sending.delete(shift.seed))
  }, [over, shift, setShift])

  return (
    <main id="main" tabIndex={-1} className="mx-auto w-full max-w-7xl outline-none px-5 pt-4 pb-16 sm:px-8">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b-2 border-ink pb-3">
        <h1 className="font-serif text-2xl font-semibold">Network operations</h1>
        <span className="text-muted">Kestrel Freight</span>
        <span className="ml-auto font-mono" aria-label="Time">{clockOf(shift.minute)}</span>
        {over ? <>
          <Button variant="secondary" size="sm" onClick={() => setTool('report')}>Report</Button>
          <Button size="sm" onClick={() => { again(); setTool(undefined); setTerminals({}); setPicked(undefined) }}>New shift</Button>
        </> : <>
          <Button variant="secondary" size="sm" onClick={() => setShift(wait(shift))}>Wait</Button>
          <Button variant="secondary" size="sm" disabled={early} aria-describedby={early ? 'locked' : undefined} onClick={() => setTool('handover')}>Hand over the shift</Button>
          {early && <p id="locked" className="w-full text-right text-sm text-muted">More can go wrong until {clockOf(EARLIEST)}, so you cannot hand over yet. Fix what is down, or press Wait.</p>}
        </>}
      </header>

      <div className="grid grid-cols-1 items-start gap-x-8 gap-y-6 pt-4 md:grid-cols-2 lg:grid-cols-[17rem_minmax(0,1fr)_21rem]">
        <section aria-label="Needs attention">
          <h2 className={heading}>Needs attention</h2>
          {!red.length && <p className="text-muted">Everything is working.</p>}
          <ul>
            {red.map((c) => (
              <li key={c.id}>
                <button type="button" aria-pressed={chosen?.id === c.id} onClick={() => pick(c)} className="block w-full cursor-pointer border-b border-l-3 border-b-line border-l-transparent py-2 pl-3 text-left hover:bg-sunk aria-pressed:border-l-accent aria-pressed:bg-surface">
                  <span className="font-semibold"><span aria-hidden className={cn('mr-1.5', shift.how[c.id] === 'slow' ? 'text-warn' : 'text-bad')}>{shift.how[c.id] === 'slow' ? '◐' : '✕'}</span>{c.title}<span className="sr-only"> is {shift.how[c.id]}</span></span>
                  <span className="block text-sm text-muted">{shift.how[c.id] === 'slow' && 'Slow · '}{SITES[c.site].name} · since {clockOf(shift.since[c.id])} · {c.people} {c.people === 1 ? 'person' : 'people'}</span>
                </button>
              </li>
            ))}
          </ul>
          <h2 className={cn(heading, 'mt-6')}>Shift log</h2>
          <ol tabIndex={0} aria-label="Shift log" className="flex max-h-72 flex-col-reverse overflow-y-auto text-sm" data-lenis-prevent>
            {[...shift.log].reverse().map((e, i) => <li key={shift.log.length - i} className="border-b border-line py-1"><span className="mr-2 font-mono text-muted">{clockOf(e.at)}</span><span className="whitespace-pre-line">{e.text}</span></li>)}
          </ol>
        </section>

        {/* In a narrow window the work comes before the sites, next to the list it was picked from. */}
        <section aria-label="Sites" className="max-lg:order-last max-lg:md:col-span-2">
          <h2 className={heading}>Sites</h2>
          <div className="mb-5 flex gap-3">
            <SiteBox id="office" shift={shift} on={site === 'office'} pick={setSite} />
            <SiteBox id="warehouse" shift={shift} on={site === 'warehouse'} pick={setSite} />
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
                {!shift.how[c.id] ? <span className="text-good">✓ Working</span> : <button type="button" className={cn('cursor-pointer font-semibold underline-offset-4 hover:underline', shift.how[c.id] === 'slow' ? 'text-warn' : 'text-bad')} onClick={() => pick(c)}>{shift.how[c.id] === 'slow' ? '◐ Slow' : '✕ Down'}</button>}
              </li>
            ))}
          </ul>
          <details className="mt-4">
            <summary className="cursor-pointer font-semibold">Site notes: what is meant to be where</summary>
            <div className="pt-2"><SiteNotes id={site} /></div>
          </details>
        </section>

        <section aria-label="Work">
          <h2 className={heading}>{chosen ? chosen.title : SITES[site].name}</h2>
          <p className="mb-4">{chosen ? shift.how[chosen.id] === 'slow' ? chosen.slow : chosen.down : 'Nothing here needs you right now.'}</p>
          <h2 className={heading}>Work on the {SITES[site].name.toLowerCase()}</h2>
          <div className="mb-6 flex flex-wrap gap-2">
            <Button size="sm" disabled={over} onClick={() => setTool('switch')}>Switch console</Button>
            <Button variant="secondary" size="sm" disabled={over} onClick={() => setTool('server')}>Server</Button>
            <Button variant="secondary" size="sm" disabled={over} onClick={() => { setDevice(undefined); setTool('onsite') }}>Ask {SITES[site].contact} on site</Button>
            <Button variant="secondary" size="sm" disabled={over} onClick={() => setShift(report(shift, site).shift)}>Call the provider</Button>
          </div>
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
              const last = shift.updates.findLast((u) => u.teams.includes(team))
              return <li key={team} className="flex justify-between gap-3 py-0.5"><span>{team}</span><span className="text-muted">{last ? `told at ${clockOf(last.at)}` : 'not told yet'}</span></li>
            })}
          </ul>
          <Button variant="secondary" size="sm" disabled={over} onClick={() => setTool('update')}>Write an update</Button>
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
      <Modal open={tool === 'handover'} onClose={close} title="Hand over the shift">
        <Handover shift={shift} done={(note) => { setShift({ ...shift, handover: note }); setTool('report') }} />
      </Modal>
      {tool === 'server' && (
        <Overlay title={`${SITES[site].name} server`} close={close}>
          <Suspense fallback={<Loading />}><ServerDesk key={site} id={site} site={net} clock={clockOf(shift.minute)} change={changed} close={close} /></Suspense>
        </Overlay>
      )}
      {tool === 'report' && over && <Report shift={shift} close={close} />}
    </main>
  )
}

function SiteBox({ id, shift, on, pick }: { id: SiteId; shift: Shift; on: boolean; pick: (id: SiteId) => void }) {
  const count = (how: 'down' | 'slow') => CHECKS.filter((c) => c.site === id && shift.how[c.id] === how).length
  const down = count('down'), slow = count('slow')
  return (
    <button type="button" aria-pressed={on} onClick={() => pick(id)} className={cn('w-44 min-w-0 cursor-pointer border px-3 py-2 text-left aria-pressed:bg-surface', down ? 'border-bad' : slow ? 'border-warn' : 'border-rule')}>
      <span className="block font-semibold">{SITES[id].name}</span>
      <span className={cn('text-sm', down ? 'text-bad' : slow ? 'text-warn' : 'text-good')}>{down || slow ? [down && `✕ ${down} down`, slow && `◐ ${slow} slow`].filter(Boolean).join(' · ') : '✓ all working'}</span>
    </button>
  )
}

function Report({ shift, close }: { shift: Shift; close: () => void }) {
  const { results, score, causes } = grade(shift)
  return (
    <Overlay title="Shift report" close={close}>
      <ShiftReport title={`Score ${score} of 100`} job="Network operations" results={results} close={close}
        summary={[...causes, ...(shift.handover ? [`Your note: “${shift.handover}”`] : [])]}
        timeline={shift.log.map((e) => ({ at: e.at, stamp: clockOf(e.at), text: e.text }))} stopped={[]} commands={[]}
        actions={<Button onClick={close}>Back to the board</Button>} />
    </Overlay>
  )
}

/**
 * Something over the whole window: a dialog, so that the keyboard stays inside it. Escape closes it, unless what is
 * inside used the key for itself.
 */
function Overlay({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  return (
    <Dialog.Root open>
      <Dialog.Portal>
        <Dialog.Content asChild aria-describedby={undefined} onEscapeKeyDown={(e) => e.preventDefault()} onCloseAutoFocus={(e) => e.preventDefault()}>
          <div className="fixed inset-0 z-50" onKeyDown={(e) => { if (e.key === 'Escape') close() }}>
            <Dialog.Title className="sr-only">{title}</Dialog.Title>
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
