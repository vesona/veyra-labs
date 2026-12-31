/** The network builder: a place with nothing plugged in, built up a step at a time and tested. */
import { useEffect, useState, type KeyboardEvent, type PointerEvent as ReactPointer } from 'react'
import { Link, useParams } from 'react-router'
import '../builder/builder.css'
import DeviceWindow, { type Console } from '../builder/DeviceWindow'
import { BOXES, newBox, nextMove, PLAN, unmet, type Box, type Job, type Move } from '../builder/job'
import { JOBS } from '../builder/jobs'
import Plan, { type Asked, type View } from '../builder/Plan'
import { cableEffect, sizeOf } from '../builder/ports'
import Sheet from '../components/Sheet'
import SectionTabs from '../components/SectionTabs'
import { Block, Button, boxed, cn } from '../components/ui'
import { dev } from '../lib/dev'
import { Words } from '../places/Help'
import { add, connect, linkAt, move, node, remove, unplug, type End, type Wired } from '../site/wired'

/** `shown` is set once "Show me how" has been used, and `done` when every step passed a test. */
type Saved = { layout: number; w: Wired; step: number; hints: number; shown: boolean; done: boolean }
// The first job keeps the name it was saved under before there were others.
const keyOf = (job: Job) => job === JOBS[0] ? 'veyralabs.builder.v2' : `veyralabs.builder.v2.${job.id}`
const fresh = (job: Job, layout = 0): Saved => ({ layout, w: job.start(layout), step: 0, hints: 0, shown: false, done: false })
function read(job: Job): Saved | undefined {
  try {
    return (JSON.parse(localStorage.getItem(keyOf(job)) ?? 'null') as Saved | null) ?? undefined
  } catch { return }
}
const HINT_KINDS = ['What to look at', 'What to do', 'Exactly how']
const home: View = { x: 0, y: 0, z: 1 }

/** Kept inside the room it is over, and beside whatever is already there, so that nothing hides another. */
function freeSpot(job: Job, w: Wired, id: string, kind: Box['kind'], x: number, y: number) {
  const size = sizeOf(kind)
  const clear = (at: { x: number; y: number }) => w.nodes.every((n) => n.id === id || Math.abs(n.x - at.x) >= (size.w + sizeOf(n.kind).w) / 2 + 6 || Math.abs(n.y - at.y) >= (size.h + sizeOf(n.kind).h) / 2 + 6)
  for (let away = 0; away <= PLAN.w; away += 20) {
    for (const at of [inRoom(job, kind, x + away, y), inRoom(job, kind, x - away, y)]) if (clear(at)) return at
  }
  return inRoom(job, kind, x, y)
}

function inRoom(job: Job, kind: Box['kind'], x: number, y: number) {
  const room = job.rooms.find((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) ?? job.rooms.at(-1)!
  const { w, h } = sizeOf(kind)
  return { x: Math.round(Math.min(room.x + room.w - w / 2 - 8, Math.max(room.x + w / 2 + 8, x))), y: Math.round(Math.min(room.y + room.h - h / 2 - 28, Math.max(room.y + h / 2 + 24, y))) }
}

export default function BuilderPage() {
  const { job: wanted } = useParams()
  const job = JOBS.find((j) => j.id === wanted) ?? JOBS[0]
  // Each job starts from its own saved state, so changing jobs starts the view afresh.
  return <Building key={job.id} job={job} />
}

function Building({ job }: { job: Job }) {
  const [saved, setSaved] = useState(() => read(job) ?? fresh(job))
  useEffect(() => localStorage.setItem(keyOf(job), JSON.stringify(saved)), [job, saved])
  // For the headless playthrough only; left out of a release build.
  useEffect(() => dev('builder', { get: () => saved, set: setSaved }))
  const { w, step, layout } = saved
  const current = job.steps[step]
  const [past, setPast] = useState<Wired[]>([])
  const [tested, setTested] = useState(false)
  const [said, setSaid] = useState('')
  const [open, setOpen] = useState<string>()
  const [view, setView] = useState(home)
  const [consoles, setConsoles] = useState<Record<string, Console>>({})
  const [walk, setWalk] = useState<{ moves: Move[]; at: number }>()
  const [wantNext, setWantNext] = useState(false)
  const [ghost, setGhost] = useState<{ x: number; y: number; name: string }>()

  /** Every change to the network goes through here, so that each can be taken back. */
  const change = (next: Wired) => {
    if (next === w) return
    setPast((p) => [...p, w].slice(-100))
    setSaved((s) => ({ ...s, w: next }))
    setTested(false)
  }
  const undo = () => {
    const last = past.at(-1)
    if (!last) return setSaid('Nothing to undo.')
    setPast(past.slice(0, -1))
    setSaved((s) => ({ ...s, w: last }))
    setTested(false)
    setWalk(undefined)
    if (open && !last.nodes.some((n) => n.id === open)) setOpen(undefined)
    setSaid('Undone.')
  }
  const join = (a: End, b: End) => {
    if (a.node === b.node) return setSaid('A cable goes between two different things.')
    if (linkAt(w, a.node, a.port) || linkAt(w, b.node, b.port)) return setSaid('That port already has a cable.')
    change(connect(w, a, b))
    setSaid(cableEffect(w, a, b))
  }
  const asked: Asked = {
    open: setOpen,
    connect: join,
    replug: (link, keep, to) => {
      const without = unplug(w, link)
      if (to && linkAt(without, to.node, to.port)) return setSaid('That port already has a cable.')
      change(to ? connect(without, keep, to) : without)
      setSaid(to ? cableEffect(w, keep, to) : 'Cable taken out.')
    },
    unplug: (link) => { change(unplug(w, link)); setSaid('Cable taken out. Undo puts it back.') },
    remove: (id) => {
      const n = node(w, id)
      if (n.fixed) return setSaid(`${n.name} belongs here.`)
      change(remove(w, id))
      setOpen(undefined)
      setSaid(`${n.name} is back in the tray. Undo brings it back.`)
    },
    move: (id, x, y) => { const n = node(w, id); if (n.kind === 'switch' || n.kind === 'router') { const to = freeSpot(job, w, id, n.kind, x, y); change(move(w, id, to.x, to.y)) } },
    say: setSaid,
  }

  // The tray offers only what this step needs.
  const tray = current.kit.map((kind) => BOXES[kind])
  const left = (box: (typeof tray)[number]) => box.most - w.nodes.filter((n) => n.kind === box.kind).length
  const put = (kind: Box['kind'], x: number, y: number) => {
    if (w.nodes.some((n) => n.kind === kind)) return
    const at = freeSpot(job, w, kind, kind, x, y)
    change(add(w, newBox(kind, at.x, at.y)))
    setSaid(kind === 'switch' ? 'The switch is in. Now cable things to it.' : 'The router is in. Its LAN port faces the office, its Internet port the provider.')
  }
  const lift = (kind: Box['kind'], name: string) => (e: ReactPointer) => {
    if (e.button !== 0) return
    const start = { x: e.clientX, y: e.clientY }
    let moved = false
    const on = (m: PointerEvent) => { if (moved || Math.hypot(m.clientX - start.x, m.clientY - start.y) > 4) { moved = true; setGhost({ x: m.clientX, y: m.clientY, name }) } }
    const up = (m: PointerEvent) => {
      removeEventListener('pointermove', on)
      removeEventListener('pointerup', up)
      setGhost(undefined)
      if (!moved) return
      const plan = document.querySelector<SVGSVGElement>('svg.plan')!
      if (!plan.contains(document.elementFromPoint(m.clientX, m.clientY))) return setSaid('Drop it on the plan.')
      const at = new DOMPoint(m.clientX, m.clientY).matrixTransform(plan.getScreenCTM()!.inverse())
      put(kind, at.x, at.y)
    }
    addEventListener('pointermove', on)
    addEventListener('pointerup', up)
  }

  const faults = unmet(job, w, step)
  const test = () => {
    setOpen(undefined)
    setTested(true)
    if (faults.length) return setSaid('Not working yet.')
    const next = job.steps.findIndex((s, i) => i > step && s.fault(w))
    if (step < job.steps.length - 1 && next >= 0) {
      setSaved((s) => ({ ...s, step: next, hints: 0 }))
      setTested(false)
      setWalk(undefined)
      return setSaid(`${current.title}: that works. Now step ${next + 1}.`)
    }
    setSaid(job.done)
    if (!saved.done && !saved.shown) void fetch(`/api/places/jobs/${job.id}`, { method: 'POST' })
    setSaved((s) => ({ ...s, step: job.steps.length - 1, done: true }))
  }

  const restart = (next: number) => {
    setSaved(fresh(job, next % job.layouts))
    setPast([])
    setTested(false)
    setOpen(undefined)
    setWalk(undefined)
    setConsoles({})
    setView(home)
    setSaid('A clean start.')
  }
  const showHow = () => {
    const moves = job.demo(layout).filter((part) => part.step <= step).flatMap((part) => part.moves)
    change(job.start(layout))
    setSaved((s) => ({ ...s, shown: true }))
    setWalk({ moves, at: 0 })
    setOpen(undefined)
    setView(home)
    setSaid('The plan is cleared, so you can watch it from the start. Undo brings yours back.')
  }
  const showNext = () => {
    if (!walk) return
    change(walk.moves[walk.at].change(w))
    setSaid(walk.moves[walk.at].says)
    setWalk({ ...walk, at: walk.at + 1 })
  }

  const key = (e: KeyboardEvent) => {
    if ((e.target as Element).closest('input, select, textarea, [role="dialog"]')) return
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo() }
    else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 't') test()
  }

  const marks = tested ? faults.map((f) => ({ node: f.node, text: job.steps[f.step].mark })) : []
  const flows = tested || saved.done ? job.steps.slice(0, step + 1).flatMap((s) => s.flows(w)) : []
  return (
    <main id="main" tabIndex={-1} onKeyDown={key} className="appear mx-auto w-full max-w-7xl px-5 pt-5 pb-12 outline-none sm:px-8">
      <SectionTabs set="Network" />
      <header className="desk-bar">
        {/* Which job, then what to do with it: the parts, the view, going back, and the test. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="font-serif text-2xl font-semibold">Network builder</h1>
        <nav aria-label="Jobs" className="flex flex-wrap gap-2">
          {JOBS.map((other) => {
            const finished = other === job ? saved.done : read(other)?.done
            return (
              <Link key={other.id} to={other === JOBS[0] ? '/builder' : `/builder/${other.id}`} aria-current={other === job ? 'page' : undefined}
                className={cn(boxed, other === job ? 'border-accent bg-sunk text-ink' : 'text-muted hover:border-rule hover:text-ink')}>
                {other.title}{finished && <span className="text-good"> ✓<span className="sr-only"> done</span></span>}
              </Link>
            )
          })}
        </nav>
        </div>
        <span className="ml-auto flex flex-wrap items-center gap-x-6 gap-y-2">
          <span className="flex flex-wrap items-center gap-2 empty:hidden">
          {tray.length > 0 && <span className="text-sm text-muted">Tray:</span>}
          {tray.map((box) => (
            <Button key={box.kind} variant="secondary" size="sm" className="cursor-grab touch-none border-dashed select-none" disabled={!left(box)}
              onPointerDown={lift(box.kind, box.name)}
              // From the keyboard, or a plain click, it goes into the cupboard.
              onClick={() => put(box.kind, box.kind === 'switch' ? 560 : 340, box.kind === 'switch' ? 270 : 415)}>
              {box.name}<span className="font-normal text-muted">{left(box) ? 'drag me' : 'placed'}</span>
            </Button>
          ))}
          </span>
          <span className="flex gap-2">
            <Button variant="secondary" size="sm" aria-label="Zoom out" onClick={() => setView({ ...view, z: Math.max(0.6, view.z / 1.25) })}>−</Button>
            <Button variant="secondary" size="sm" aria-label="Zoom in" onClick={() => setView({ ...view, z: Math.min(2.5, view.z * 1.25) })}>+</Button>
            <Button variant="secondary" size="sm" onClick={() => setView(home)}>Fit</Button>
          </span>
          <span className="flex gap-2">
            <Button variant="secondary" size="sm" disabled={!past.length} onClick={undo}>Undo</Button>
            <Button variant="secondary" size="sm" onClick={() => restart(layout)}>Start over</Button>
          </span>
          <Button size="sm" onClick={test}>Test the network</Button>
        </span>
      </header>
      <div className="grid grid-cols-1 items-start gap-6 pt-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <section aria-label="Plan" className="min-w-0">
          <Plan w={w} rooms={job.rooms} view={view} setView={setView} open={open} marks={marks} flows={flows} asked={asked} />
          <p className="mt-2 text-sm text-muted">Drag from one small square to another to run a cable. Right click a cable to take it out. The button on a device, Open or Set up, shows what is inside it.<span className="md:hidden"> Scroll sideways to see the rest of the plan.</span></p>
        </section>
        <aside aria-label="The job" className="flex flex-col gap-5">
          {open && w.nodes.some((n) => n.id === open) ? (
            <DeviceWindow w={w} job={job} id={open} console={consoles[open]} keep={(next) => setConsoles({ ...consoles, [open]: next })} change={change}
              close={() => { setOpen(undefined); document.querySelector<SVGElement>(`[data-device="${open}"]`)?.focus() }}
              connect={join} unplug={asked.unplug} remove={() => asked.remove(open)} say={setSaid} />
          ) : !tested && <Sheet tight aria-label="The request"><p className="label mb-2 text-accent">The request</p><p className="reading">{job.brief}</p></Sheet>}
          <Block title={saved.done ? 'Done' : `Step ${step + 1} of ${job.steps.length}`} label="Steps">
            <ol className="mb-2">
              {job.steps.map((s, i) => {
                const met = saved.done || i < step, bad = tested && faults.some((f) => f.step === i)
                return (
                  <li key={s.title} className={cn('flex gap-2 py-0.5', i > step && !saved.done && 'text-muted', i === step && !saved.done && 'font-semibold')}>
                    <span aria-hidden className={cn('w-4', bad ? 'text-bad' : met ? 'text-good' : 'text-muted')}>{bad ? '✕' : met ? '✓' : i + 1}</span>
                    <span>{s.title}<span className="sr-only">{bad ? ', not working' : met ? ', works' : ''}</span></span>
                  </li>
                )
              })}
            </ol>
            {!saved.done && !current.begun(w) && <p className="mb-2"><strong>Start here:</strong> {current.first}</p>}
            <p role="status" className={cn('font-semibold', !said && 'sr-only')}>{said}</p>
            {tested && faults.length > 0 && (
              <ul aria-label="What is not working" role="status" className="note [--note:var(--bad)]">
                {faults.map((f) => <li key={f.step}>{f.says}</li>)}
              </ul>
            )}
          </Block>
          {walk ? (
            <section aria-label="Show me how" className="note">
              {walk.at < walk.moves.length
                ? <><p className="mb-2">Watching one way of doing it, move {walk.at + 1} of {walk.moves.length}.</p><Button size="sm" onClick={showNext}>Show the next move</Button></>
                : <><p className="mb-2">That is one way, not the only one. Now build it yourself, laid out differently.</p><Button size="sm" onClick={() => restart(layout + 1)}>Start again, differently</Button></>}
              <Button variant="ghost" size="sm" onClick={() => setWalk(undefined)}>Stop showing</Button>
            </section>
          ) : saved.done ? (
            <div><Button onClick={() => restart(layout + 1)}>Build it again, laid out differently</Button></div>
          ) : (
            <section aria-label="Help" className="flex flex-col items-start gap-2">
              {current.hints.slice(0, saved.hints).map((hint, i) => <p key={hint} className="border-l-2 border-accent pl-2"><strong>{HINT_KINDS[i]}.</strong> {hint}</p>)}
              {wantNext && <p className="border-l-2 border-rule pl-2" aria-live="polite"><strong>Next:</strong> {nextMove(job, w, step)}</p>}
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="sm" aria-pressed={wantNext} onClick={() => setWantNext(!wantNext)}>{wantNext ? 'Hide next' : 'What next?'}</Button>
                {saved.hints < current.hints.length && <Button variant="secondary" size="sm" onClick={() => setSaved((s) => ({ ...s, hints: s.hints + 1 }))}>Hint {saved.hints + 1} of {current.hints.length}</Button>}
                <Button variant="ghost" size="sm" onClick={showHow}>Show me how</Button>
              </div>
            </section>
          )}
          {!saved.done && <Block title="Good to know"><p>{current.idea}</p></Block>}
          {!open && <Words text={`${current.idea} ${current.hints.slice(0, saved.hints).join(' ')}`} />}
        </aside>
      </div>
      {ghost && <div aria-hidden style={{ left: ghost.x, top: ghost.y }} className="pointer-events-none fixed z-30 -translate-x-1/2 -translate-y-1/2 border border-accent bg-surface px-4 py-2 text-sm font-semibold">{ghost.name}</div>}
    </main>
  )
}
