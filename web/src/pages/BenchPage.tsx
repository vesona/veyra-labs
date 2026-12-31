/** The open bench: a rack filled with simulated machines, cabled and broken freely, with no task and no grade. */
import { useCallback, useEffect, useRef, useState } from 'react'
import '../bench/bench.css'
import { asWired, isMachine, KINDS, markTime, room, type End, type Kind, type Line, type View } from '../bench/bench'
import { Cables, RouterSetup, SwitchConsole, type Console } from '../bench/Device'
import Inside from '../bench/Inside'
import Rack, { type Plugging } from '../bench/Rack'
import Wire from '../bench/Wire'
import { field } from '../builder/RouterPage'
import Terminal from '../components/Terminal'
import { Alert, Button, Loading, Modal, Page, TextButton, cn } from '../components/ui'
import { post, request } from '../lib/api'

export default function BenchPage() {
  const [view, setView] = useState<View>()
  const [lines, setLines] = useState<Line[]>([])
  const [failure, setFailure] = useState('')
  const [chosen, setChosen] = useState<string>()
  const [inside, setInside] = useState(false)
  const [plugging, setPlugging] = useState<Plugging>({ taking: false })
  const [asking, setAsking] = useState<{ from: string; to: string }>()
  const [opened, setOpened] = useState<string[]>([])
  const [consoles, setConsoles] = useState<Record<string, Console>>({})
  const [adding, setAdding] = useState(false)
  const [saving, setSaving] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [marking, setMarking] = useState('')
  const [fresh, setFresh] = useState<Line>()
  const after = useRef(0)
  const epoch = useRef<number>(undefined)

  const take = useCallback((next: View) => {
    const news = next.lines.filter((l) => l.number > after.current)
    if (news.length) {
      after.current = news.at(-1)!.number
      setLines((had) => [...had, ...news].slice(-200))
      setFresh(news.at(-1))
    }
    // Machines put back by a rewind or an opened setup are new ones.
    if (epoch.current !== undefined && epoch.current !== next.epoch) { setOpened([]); setConsoles({}); setInside(false) }
    epoch.current = next.epoch
    setView(next)
  }, [])

  // The rack is asked how it stands, as a person looks at one.
  useEffect(() => {
    let gone = false
    const look = () => request<View>(`/api/bench?after=${after.current}`).then((next) => { if (!gone) take(next) }, (e: Error) => { if (!gone) setFailure(e.message) })
    void look()
    const every = setInterval(() => { if (!document.hidden) void look() }, 1500)
    return () => { gone = true; clearInterval(every) }
  }, [take])
  useEffect(() => {
    if (!fresh) return
    const fade = setTimeout(() => setFresh(undefined), 3000)
    return () => clearTimeout(fade)
  }, [fresh])

  const send = useCallback((path: string, body?: unknown) => post<View>(`/api/bench/${path}?after=${after.current}`, body)
    .then((next) => { take(next); setFailure(''); return next }, (e: Error) => { setFailure(e.message); return undefined }), [take])

  const machines = view?.nodes.filter((n) => isMachine(n.kind)) ?? []
  const node = view?.nodes.find((n) => n.id === chosen) ?? machines[0] ?? view?.nodes[0]
  const id = node?.id
  const stillThere = !asking || (machines.some((m) => m.id === asking.from) && machines.some((m) => m.id === asking.to))
  useEffect(() => {
    if (!asking || !stillThere) return
    const every = setInterval(() => void send('ask', asking), 5000)
    return () => clearInterval(every)
  }, [asking, stillThere, send])
  // A terminal once opened stays open behind the others, so that nothing typed is lost.
  if (node && isMachine(node.kind) && !opened.includes(node.id)) setOpened([...opened, node.id])
  useEffect(() => {
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setPlugging({ taking: false }) }
    addEventListener('keydown', escape)
    return () => removeEventListener('keydown', escape)
  }, [])

  if (!view) return <Loading error={failure} />
  const empty = view.nodes.length === 0
  const add = (kind: string) => void send('add', { kind }).then((next) => { setAdding(false); if (next) setChosen(next.nodes.at(-1)?.id) })
  const plug = (a: End, b: End) => void send('plug', { a, b })
  const unplug = (cable: string) => void send('unplug', { id: cable }).then(() => setPlugging({ taking: false }))
  const port = (end: End) => {
    if (!plugging.from || plugging.from.node === end.node) return setPlugging({ taking: false, from: end })
    plug(plugging.from, end)
    setPlugging({ taking: false })
  }

  const palette = (
    <ul className="flex flex-col gap-2">
      {(Object.keys(KINDS) as Kind[]).map((kind) => (
        <li key={kind}>
          <button type="button" draggable disabled={!room(view, kind)} onDragStart={(e) => e.dataTransfer.setData('bench/kind', kind)} onClick={() => add(kind)}
            className="flex w-full cursor-pointer items-baseline justify-between gap-3 border border-(--edge) px-3 py-2 text-left hover:bg-sunk disabled:cursor-default disabled:opacity-45">
            <span className="font-semibold">{KINDS[kind].name}</span><span className="text-right text-sm text-muted">{KINDS[kind].about}</span>
          </button>
        </li>
      ))}
    </ul>
  )
  const setups = (
    <section>
      <p className="label mb-1 border-b border-line pb-1">Saved setups</p>
      {view.setups.length === 0 && <p className="text-sm text-muted">None yet.</p>}
      {view.setups.map((s) => (
        <div key={s.name} className="flex items-center justify-between gap-3 py-1 text-sm">
          <span className="min-w-0 truncate">{s.name}</span>
          <span className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => void send('open', { name: s.name }).then(() => setAdding(false))}>Open</Button>
            <Button variant="ghost" size="sm" aria-label={`Delete the setup ${s.name}`} onClick={() => void send('delete', { name: s.name })}>Delete</Button>
          </span>
        </div>
      ))}
    </section>
  )

  return (
    <Page wide title="Bench" subtitle="Simulated machines you cable and break as you like. There is no task and no grade."
      actions={!empty && <div className="flex flex-wrap gap-2">
        {view.name && <span className="self-center text-sm text-muted">{view.name}</span>}
        <Button variant="secondary" size="sm" onClick={() => setAdding(true)}>Add or open</Button>
        <Button variant="secondary" size="sm" aria-pressed={plugging.taking} onClick={() => setPlugging({ taking: !plugging.taking })} disabled={!view.cables.length}>
          {plugging.taking ? 'Stop unplugging' : 'Unplug a cable'}
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setSaving(true)}>Save setup</Button>
        <Button variant="secondary" size="sm" onClick={() => setClearing(true)}>Clear the rack</Button>
      </div>}>
      {failure && <Alert>{failure}</Alert>}
      <p role="status" className={cn('mb-2 text-sm', !plugging.from && !plugging.taking && 'sr-only')}>
        {plugging.taking ? 'Press a cable or a port to pull the cable out. Esc stops.' : plugging.from ? 'Now press a free port for the other end. Esc puts the cable down.' : ''}
      </p>

      <div className={cn('bench-grid', inside && 'is-inside')}>
        {inside && node ? <>
          <nav aria-label="The rack" className="panel flex flex-col gap-2 p-2">
            {view.nodes.map((n) => <button key={n.id} type="button" aria-current={n.id === id || undefined} onClick={() => { setChosen(n.id); if (!isMachine(n.kind)) setInside(false) }}
              className="cursor-pointer border border-(--edge) px-3 py-2 text-left font-semibold hover:bg-sunk aria-[current]:border-accent">{n.id}</button>)}
            <Button variant="secondary" size="sm" className="mt-auto" onClick={() => setInside(false)}>Back to the rack</Button>
          </nav>
          <Inside key={node.id} view={view} node={node} lines={lines} />
        </> : (
          <div className="panel flex min-h-96 flex-col">
            {empty ? <p className="p-5 text-muted">The rack is empty. Add something from the list, or drag it here.</p> : null}
            <Rack view={view} chosen={id} choose={setChosen} plugging={plugging} port={port} unplug={unplug} asking={asking} last={fresh} drop={add} />
          </div>
        )}

        <div className={cn('bench-side', !empty && !inside && 'is-filled')}>
          {empty ? <div className="panel flex flex-col gap-5 p-5">
            <p className="font-serif text-lg">Build any small network. Type anything, break anything, and go back. There is no task and no grade.</p>
            {palette}
            {setups}
          </div> : node && (
            <section key={node.id} className={cn('panel bench-device flex flex-col', !isMachine(node.kind) && 'is-box')}>
              <div className="panel-head items-center">
                <h2 className="font-serif text-lg font-semibold">{node.id}</h2>
                <span className="flex gap-2">
                  {isMachine(node.kind) && !inside && <Button variant="secondary" size="sm" onClick={() => setInside(true)}>Look inside</Button>}
                  <Button variant="ghost" size="sm" onClick={() => void send('remove', { id: node.id })}>Take out of the rack</Button>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 border-b border-line px-(--inset) py-2"><Cables view={view} id={node.id} plug={plug} unplug={unplug} />
                {isMachine(node.kind) && <p className="text-sm text-muted">To sign in with ssh: student, password <span className="font-mono">{view.password}</span>.</p>}</div>
              {node.kind === 'switch' && <SwitchConsole view={view} id={node.id} kept={consoles[node.id]} keep={(next) => setConsoles((had) => ({ ...had, [node.id]: next }))}
                change={(settings) => void send('switch', { id: node.id, settings })} />}
              {node.kind === 'router' && <RouterSetup key={asWired(view).nets.length} view={view} id={node.id} change={(settings) => void send('router', { id: node.id, settings })} />}
            </section>
          )}
          {opened.filter((m) => machines.some((x) => x.id === m)).map((m) => (
            <div key={`${m}:${view.epoch}`} className={cn('bench-terminal border border-(--edge)', m !== id && 'hidden')}>
              <Terminal attemptId={`bench:${m}`} host={m} short quiet />
            </div>
          ))}
          {!empty && !inside && <Wire view={view} lines={lines} asking={stillThere ? asking : undefined} ask={(next) => { setAsking(next); if (next) void send('ask', next) }} />}
          {!empty && !inside && <details className="text-sm text-muted">
            <summary className="cursor-pointer">What is simulated here, and what is not</summary>
            <p className="mt-1">Cables, the switch’s VLANs, the router’s addresses, names and rules, ping, traceroute, curl, wget, nc, ssh, services, files and firewalls. A PostgreSQL container answers psql from another machine.</p>
            <p className="mt-1">Only between two Rocky servers: ssh keys, scp and sftp. Elsewhere ssh asks for the password.</p>
            <p className="mt-1">Not simulated: port security and spanning tree loops on the switch, https, apt on Ubuntu (run servers with Docker), a database on a Rocky server, delay and speed, and anything on the internet beyond ping.</p>
          </details>}
        </div>
      </div>

      {!empty && <div className="bench-rewind mt-3 flex flex-wrap items-baseline gap-3 border-t border-line pt-3">
        <span className="font-semibold">Rewind</span>
        <ol className="bench-timeline" data-layout="sideways">
          {view.marks.map((m) => <li key={m.id}>
            <button type="button" onClick={() => void send('rewind', { id: m.id })} title={`Go back to how everything was at ${markTime(m.at)}`}>
              <span className={cn('bench-stop', !m.own && 'is-auto')} aria-hidden />{m.label}<span className="block text-xs text-muted">{markTime(m.at)}</span>
            </button>
          </li>)}
          <li aria-current="step"><span className="bench-stop is-now" aria-hidden />Now</li>
        </ol>
        <form className="ml-auto flex gap-2" onSubmit={(e) => { e.preventDefault(); void send('mark', { name: marking }).then(() => setMarking('')) }}>
          <input aria-label="Name of the mark" value={marking} maxLength={40} placeholder="Name, if you like" onChange={(e) => setMarking(e.target.value)} className={`${field} text-sm`} />
          <Button type="submit" variant="secondary">Mark this moment</Button>
        </form>
      </div>}

      <Modal open={adding} onClose={() => setAdding(false)} title="Add to the rack" description="Or open a setup you saved. Opening one replaces what is in the rack, and a mark lets you go back.">
        <div className="flex flex-col gap-4">{palette}{setups}</div>
      </Modal>
      <Modal open={saving} onClose={() => setSaving(false)} title="Save setup" description="Everything in the rack is saved: machines, files, cables and settings.">
        <form className="flex flex-col gap-3" onSubmit={(e) => {
          e.preventDefault()
          void send('save', { name: String(new FormData(e.currentTarget).get('name')) }).then((next) => { if (next) setSaving(false) })
        }}>
          <label className="flex flex-col gap-1">Name<input name="name" required maxLength={40} defaultValue={view.name ?? ''} className={field} /></label>
          {view.setups.length > 0 && <p className="text-sm text-muted">A setup with the same name is replaced.</p>}
          <div><Button type="submit" size="sm">Save</Button></div>
          {failure && <Alert>{failure}</Alert>}
        </form>
      </Modal>
      <Modal open={clearing} onClose={() => setClearing(false)} title="Clear the rack?" description="Everything in it goes. A mark is made first, so you can rewind to how it is now.">
        <div className="flex gap-2">
          <Button size="sm" onClick={() => void send('clear').then(() => { setClearing(false); setAsking(undefined) })}>Clear it</Button>
          <TextButton onClick={() => setClearing(false)}>Keep it</TextButton>
        </div>
      </Modal>
    </Page>
  )
}
