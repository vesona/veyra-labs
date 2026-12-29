/** The window of one device, beside the plan: the router's page, the switch's console or a computer. */
import { X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { prompt, run, type Mode } from '../cases/warehouse/cli'
import { Button, cn } from '../components/ui'
import Computer from '../places/Computer'
import { Words } from '../places/Help'
import { addressOf, configureSwitch, farEnd, linkAt, node, portCount, reach, siteOf, type End, type Wired } from '../site/wired'
import type { Job } from './job'
import { portName } from './ports'
import { field, Networks, Routes } from './RouterPage'

export type Console = { mode: Mode; lines: string[] }

export default function DeviceWindow({ w, job, id, console: kept, keep, change, close, connect, unplug, remove, say }: {
  w: Wired; job: Job; id: string
  console?: Console; keep: (next: Console) => void
  change: (next: Wired) => void
  close: () => void
  connect: (a: End, b: End) => void
  unplug: (link: string) => void
  remove: () => void
  say: (text: string) => void
}) {
  const n = node(w, id)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.querySelector<HTMLElement>('input, select, button')?.focus({ preventScroll: true }) }, [id])
  const name = n.name.toLowerCase().replaceAll(' ', '')
  const now = kept ?? { mode: { at: 'exec' } as Mode, lines: [`${n.name}, a simulated switch. Type ? for the commands.`] }
  const parts = n.kind === 'pc' ? 'Computer' : n.kind === 'socket' ? 'The way to the internet' : n.kind === 'printer' ? 'Network printer' : n.kind === 'router' ? (n.line === undefined ? 'Between your office and the provider' : 'Joins this office to the others') : 'Joins the office together'
  return (
    <div ref={box} role="dialog" aria-label={n.name} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close() } }}
      className="appear border border-line bg-surface text-sm">
      <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
        <div>
          <h3 className="font-serif text-lg leading-tight font-semibold">{n.name}</h3>
          <p className="text-muted">{parts}</p>
        </div>
        <button type="button" aria-label="Close" onClick={close} className="-mr-1 cursor-pointer p-1 text-muted hover:text-ink"><X size={18} /></button>
      </div>
      <div className="flex flex-col divide-y divide-line px-4">
        {n.kind === 'router' && <Part title="Networks"><Networks key={id} w={w} router={n} vlans={job.vlans} change={change} say={say} /></Part>}
        {n.kind === 'router' && n.line !== undefined && <Part title="Office link and routes"><Routes key={id} w={w} router={n} change={change} say={say} /></Part>}
        {n.kind === 'switch' && <Part title="Console">
          <p className="mb-2">{job.console}</p>
          <Computer book="switch" prompt={prompt(now.mode, name)} lines={now.lines} send={(line) => {
            const site = siteOf(w, id), next = run(site, now.mode, line)
            if (next.site.switch !== site.switch) change(configureSwitch(w, id, next.site.switch!))
            keep({ mode: next.mode, lines: [...now.lines, `${prompt(now.mode, name)} ${line}`, ...next.out].slice(-300) })
          }} />
        </Part>}
        {n.kind === 'socket' && <p className="py-3">The provider’s socket. It takes one cable, and that cable brings the internet.</p>}
        {(n.kind === 'pc' || n.kind === 'printer') && <Desk key={id} w={w} id={id} />}
        <Cables w={w} id={id} connect={connect} unplug={unplug} />
      </div>
      <div className="border-t border-line px-4 py-3">
        <Words text={GLOSSARY[n.kind]} />
        {!n.fixed && <Button variant="ghost" size="sm" className="mt-2 px-0" onClick={remove}>Put back in the tray</Button>}
      </div>
    </div>
  )
}

/** Which terms each kind of device brings up. */
const GLOSSARY = { pc: 'IP address, gateway, ping, DHCP', printer: 'IP address, gateway, ping, DHCP', router: 'router, DHCP, LAN, IP address', switch: 'switch, port, VLAN, trunk', socket: 'router' }

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="py-3">
    <h4 className="mb-1.5 text-xs font-semibold tracking-wider text-muted uppercase">{title}</h4>
    {children}
  </section>
)

function Desk({ w, id }: { w: Wired; id: string }) {
  const others = w.nodes.filter((o) => o.id !== id && (o.kind === 'pc' || o.kind === 'printer'))
  const [to, setTo] = useState('internet')
  const [heard, setHeard] = useState<{ ok: boolean; text: string }>()
  const address = addressOf(w, id)
  const ping = (e: FormEvent) => {
    e.preventDefault()
    const who = to === 'internet' ? 'the internet' : node(w, to).name, ok = !!reach(w, id, to)
    setHeard({ ok, text: ok ? `Reply from ${who}.` : `No reply from ${who}.` })
  }
  return <>
    <Part title="IP address">
      <p className="font-mono text-lg">{address?.ip ?? 'none'}</p>
      <p className="text-muted">{!linkAt(w, id, 1) ? 'No cable, so no network.' : !address ? 'The cable is in, but there is no link, as if it were unplugged. Look at the port at its other end.' : address.net ? `Given by the router. Gateway ${address.net.ip}.` : 'No DHCP server answered, so it gave itself this address (169.254).'}</p>
    </Part>
    <Part title="Ping: can it reach?">
      <form onSubmit={ping} className="flex gap-2">
        <select aria-label="Ping" value={to} onChange={(e) => { setTo(e.target.value); setHeard(undefined) }} className={`${field} min-w-0 flex-1`}>
          <option value="internet">the internet</option>
          {others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
        <Button type="submit" variant="secondary" size="sm">Send</Button>
      </form>
      <p role="status" className={cn(heard ? 'mt-2 border-l-3 pl-2' : 'sr-only', heard?.ok ? 'border-good' : 'border-bad')}>{heard?.text}</p>
    </Part>
  </>
}

/** The same cabling without dragging, in words. */
function Cables({ w, id, connect, unplug }: { w: Wired; id: string; connect: (a: End, b: End) => void; unplug: (link: string) => void }) {
  const n = node(w, id)
  const ports = (of: string) => Array.from({ length: portCount(node(w, of)) }, (_, i) => ({ node: of, port: i + 1 }))
  const free = (e: End) => !linkAt(w, e.node, e.port)
  const mine = ports(id), far = w.nodes.filter((o) => o.id !== id).flatMap((o) => ports(o.id)).filter(free)
  const linked = mine.flatMap((e) => { const link = linkAt(w, e.node, e.port); return link ? [{ link, here: e, there: farEnd(link, e.node, e.port) }] : [] })
  const join = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget), [to, port] = String(data.get('to')).split(':')
    connect({ node: id, port: Number(data.get('from')) }, { node: to, port: Number(port) })
  }
  return (
    <Part title={linked.length > 1 ? 'Cables' : 'Cable'}>
      {linked.length === 0 && <p>Nothing is cabled to it.</p>}
      {linked.map(({ link, here, there }) => (
        <div key={link.id} className="flex items-center justify-between gap-2 py-1">
          <span>{n.kind === 'pc' || n.kind === 'printer' || n.kind === 'socket' ? 'To' : `${portName(w, here)} to`} {portName(w, there)}</span>
          <Button variant="secondary" size="sm" onClick={() => unplug(link.id)}>Take out</Button>
        </div>
      ))}
      {mine.some(free) && far.length > 0 && (
        <details className="mt-1">
          <summary className="cursor-pointer text-muted">Connect without dragging</summary>
          <form onSubmit={join} className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
            <label className="contents">From<select name="from" className={field}>{mine.filter(free).map((e) => <option key={e.port} value={e.port}>{portName(w, e)}</option>)}</select></label>
            <label className="contents">To<select name="to" className={field}>{far.map((e) => <option key={`${e.node}:${e.port}`} value={`${e.node}:${e.port}`}>{portName(w, e)}</option>)}</select></label>
            <div className="col-start-2"><Button type="submit" variant="secondary" size="sm">Connect</Button></div>
          </form>
        </details>
      )}
    </Part>
  )
}
