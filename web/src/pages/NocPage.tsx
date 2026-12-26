/** The network desk: a board of what people need at two sites, and the tools to get it back when it stops. */
import { lazy, Suspense, useEffect, useState } from 'react'
import SectionTabs from '../components/SectionTabs'
import { Button, Loading, Modal, Page, cn } from '../components/ui'
import { dev } from '../lib/dev'
import { CHECKS, type Check } from '../noc/checks'
import { SITES, type SiteId } from '../noc/company'
import { grade } from '../noc/grade'
import SiteNotes from '../noc/SiteNotes'
import { affected, change, clockOf, EARLIEST, report, start, tell, wait, type Shift } from '../noc/shift'
import { Handover, OnSite, SwitchConsole, UpdateForm, type Terminal } from '../noc/Tools'
import { ShiftReport } from '../places/Ending'
import type { Site } from '../site/model'

const ServerDesk = lazy(() => import('../noc/ServerDesk'))

const KEY = 'veyralabs.noc.v1'
function stored(): Shift | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Shift | null
    return saved?.version === 1 ? saved : undefined
  } catch { return undefined }
}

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
          <p>The board shows what people need at each site. When something stops, find out where the trouble really is, then fix it or pass it on, and tell the people it affects.</p>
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
  const [tool, setTool] = useState<Tool | undefined>(shift.handover === undefined ? undefined : 'report')
  const [terminals, setTerminals] = useState<Partial<Record<SiteId, Terminal>>>({})
  const over = shift.handover !== undefined
  const chosen: Check | undefined = red.find((c) => c.id === picked) ?? red.find((c) => c.site === site)
  const pick = (c: Check) => { setPicked(c.id); setSite(c.site) }
  const net = shift.company.sites[site]
  const changed = (next: Site) => setShift(change(shift, site, next))
  const close = () => setTool(undefined)
  const early = shift.minute < EARLIEST

  return (
    <main id="main" className="mx-auto w-full max-w-7xl px-5 pt-4 pb-16 sm:px-8">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b-2 border-ink pb-3">
        <h1 className="font-serif text-2xl font-semibold">Network operations</h1>
        <span className="text-muted">Kestrel Freight</span>
        <span className="ml-auto font-mono" aria-label="Time">{clockOf(shift.minute)}</span>
        {over ? <>
          <Button variant="secondary" size="sm" onClick={() => setTool('report')}>Report</Button>
          <Button size="sm" onClick={() => { again(); setTool(undefined); setTerminals({}); setPicked(undefined) }}>New shift</Button>
        </> : <>
          <Button variant="secondary" size="sm" onClick={() => setShift(wait(shift))}>Wait</Button>
          <Button variant="secondary" size="sm" disabled={early} onClick={() => setTool('handover')}>Hand over the shift</Button>
          {early && <span className="text-sm text-muted">from {clockOf(EARLIEST)}</span>}
        </>}
      </header>

      <div className="grid gap-x-8 gap-y-6 pt-4 lg:grid-cols-[17rem_minmax(0,1fr)_21rem]">
        <section aria-label="Needs attention">
          <h2 className={heading}>Needs attention</h2>
          {!red.length && <p className="text-muted">Everything is working.</p>}
          <ul>
            {red.map((c) => (
              <li key={c.id}>
                <button type="button" aria-pressed={chosen?.id === c.id} onClick={() => pick(c)} className="block w-full cursor-pointer border-b border-l-3 border-b-line border-l-transparent py-2 pl-3 text-left hover:bg-sunk aria-pressed:border-l-accent aria-pressed:bg-surface">
                  <span className="font-semibold"><span className="text-bad">✕ Down</span> · {c.title}</span>
                  <span className="block text-sm text-muted">{SITES[c.site].name} · since {clockOf(shift.since[c.id])} · {c.people} {c.people === 1 ? 'person' : 'people'}</span>
                </button>
              </li>
            ))}
          </ul>
          <h2 className={cn(heading, 'mt-6')}>Shift log</h2>
          <ol tabIndex={0} aria-label="Shift log" className="flex max-h-72 flex-col-reverse overflow-y-auto text-sm" data-lenis-prevent>
            {[...shift.log].reverse().map((e, i) => <li key={shift.log.length - i} className="border-b border-line py-1"><span className="mr-2 font-mono text-muted">{clockOf(e.at)}</span><span className="whitespace-pre-line">{e.text}</span></li>)}
          </ol>
        </section>

        <section aria-label="Sites">
          <h2 className={heading}>Sites</h2>
          <div className="flex items-center py-4">
            <SiteBox id="office" shift={shift} on={site === 'office'} pick={setSite} />
            <span aria-hidden className="h-px grow bg-rule" />
            <span className="border border-line px-3 py-2 text-sm text-muted">Provider</span>
            <span aria-hidden className="h-px grow bg-rule" />
            <SiteBox id="warehouse" shift={shift} on={site === 'warehouse'} pick={setSite} />
          </div>
          <h2 className={heading}>{SITES[site].name}</h2>
          <ul>
            {CHECKS.filter((c) => c.site === site).map((c) => (
              <li key={c.id} className="flex justify-between gap-3 border-b border-line py-1.5">
                <span>{c.title}{c.team !== SITES[site].name && <span className="text-sm text-muted"> · {c.team}</span>}</span>
                {shift.since[c.id] === undefined ? <span className="text-good">✓ Working</span> : <button type="button" className="cursor-pointer font-semibold text-bad underline-offset-4 hover:underline" onClick={() => pick(c)}>✕ Down</button>}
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
          <p className="mb-4">{chosen ? chosen.down : 'Nothing here needs you right now.'}</p>
          <h2 className={heading}>Work on the {SITES[site].name.toLowerCase()}</h2>
          <div className="mb-6 flex flex-wrap gap-2">
            <Button size="sm" disabled={over} onClick={() => setTool('switch')}>Switch console</Button>
            <Button variant="secondary" size="sm" disabled={over} onClick={() => setTool('server')}>Server</Button>
            <Button variant="secondary" size="sm" disabled={over} onClick={() => setTool('onsite')}>Ask {SITES[site].contact} on site</Button>
            <Button variant="secondary" size="sm" disabled={over} onClick={() => setShift(report(shift, site).shift)}>Call the provider</Button>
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
        <SwitchConsole key={site} id={site} site={net} terminal={terminals[site]} show={(next) => setTerminals((t) => ({ ...t, [site]: next }))} change={changed} />
      </Modal>
      <Modal open={tool === 'onsite'} onClose={close} title={`Ask ${SITES[site].contact} on site`}>
        <OnSite key={site} id={site} site={net} ask={(said, next) => setShift(change(shift, site, next, `${SITES[site].contact}: “${said}”`, 2))} />
      </Modal>
      <Modal open={tool === 'update'} onClose={close} title="Write an update">
        <UpdateForm shift={shift} send={(teams, state, note) => { setShift(tell(shift, teams, state, note)); close() }} />
      </Modal>
      <Modal open={tool === 'handover'} onClose={close} title="Hand over the shift">
        <Handover shift={shift} done={(note) => { setShift({ ...shift, handover: note }); setTool('report') }} />
      </Modal>
      {tool === 'server' && (
        <div className="fixed inset-0 z-50">
          <Suspense fallback={<Loading />}><ServerDesk key={site} id={site} site={net} clock={clockOf(shift.minute)} change={changed} close={close} /></Suspense>
        </div>
      )}
      {tool === 'report' && over && <Report shift={shift} close={close} />}
    </main>
  )
}

function SiteBox({ id, shift, on, pick }: { id: SiteId; shift: Shift; on: boolean; pick: (id: SiteId) => void }) {
  const down = CHECKS.filter((c) => c.site === id && shift.since[c.id] !== undefined).length
  return (
    <button type="button" aria-pressed={on} onClick={() => pick(id)} className={cn('w-40 cursor-pointer border px-3 py-2 text-left aria-pressed:bg-surface', down ? 'border-bad' : 'border-rule')}>
      <span className="block font-semibold">{SITES[id].name}</span>
      <span className={cn('text-sm', down ? 'text-bad' : 'text-good')}>{down ? `✕ ${down} down` : '✓ all working'}</span>
    </button>
  )
}

function Report({ shift, close }: { shift: Shift; close: () => void }) {
  const { results, score, causes } = grade(shift)
  return (
    <div className="fixed inset-0 z-50">
      <ShiftReport title={`Score ${score} of 100`} job="Network operations" results={results} close={close}
        summary={[...causes, ...(shift.handover ? [`Your note: “${shift.handover}”`] : [])]}
        timeline={shift.log.map((e) => ({ at: e.at, stamp: clockOf(e.at), text: e.text }))} stopped={[]} commands={[]}
        actions={<Button onClick={close}>Back to the board</Button>} />
    </div>
  )
}
