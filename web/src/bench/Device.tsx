/** The panel of the thing chosen in the rack: its cable, and the switch's console or the router's page. */
import { useState, type FormEvent } from 'react'
import { prompt, run, type Mode } from '../cases/warehouse/cli'
import { Button, Tick, Title } from '../components/ui'
import { field, Networks } from '../builder/RouterPage'
import Computer from '../places/Computer'
import { configureSwitch, siteOf, type Wired } from '../site/wired'
import { asWired, cableAt, endName, farEnd, portCount, type End, type Router, type SwitchSettings, type View } from './bench'

export type Console = { mode: Mode; lines: string[] }

/** The same cabling without pointing at ports, in words. */
export function Cables({ view, id, plug, unplug }: { view: View; id: string; plug: (a: End, b: End) => void; unplug: (cable: string) => void }) {
  const ports = (node: string) => Array.from({ length: portCount(view.nodes.find((n) => n.id === node)!.kind) }, (_, i) => ({ node, port: i + 1 }))
  const free = (e: End) => !cableAt(view.cables, e.node, e.port)
  const mine = ports(id), far = view.nodes.filter((n) => n.id !== id).flatMap((n) => ports(n.id)).filter(free)
  const several = mine.length > 1
  const join = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget), [node, port] = String(data.get('to')).split(':')
    plug({ node: id, port: Number(data.get('from') ?? 1) }, { node, port: Number(port) })
  }
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
      {mine.map((here) => {
        const cable = cableAt(view.cables, here.node, here.port)
        return cable && <span key={here.port} className="flex items-center gap-2">
          {several ? `Port ${here.port} to` : 'Cable to'} {endName(view.nodes, farEnd(cable, id))}
          <Button variant="ghost" size="sm" onClick={() => unplug(cable.id)}>Unplug</Button>
        </span>
      })}
      {mine.some(free) && far.length > 0 && (
        <form onSubmit={join} className="flex flex-wrap items-center gap-2">
          {several && <label className="flex items-center gap-1">Port<select name="from" className={field}>{mine.filter(free).map((e) => <option key={e.port}>{e.port}</option>)}</select></label>}
          <label className="flex items-center gap-1 whitespace-nowrap">{several ? 'to' : 'Plug into'}
            <select name="to" className={field}>{far.map((e) => <option key={`${e.node}:${e.port}`} value={`${e.node}:${e.port}`}>{endName(view.nodes, e)}</option>)}</select></label>
          <Button type="submit" variant="secondary" size="sm">Plug in</Button>
        </form>
      )}
    </div>
  )
}

export function SwitchConsole({ view, id, kept, keep, change }: {
  view: View; id: string; kept?: Console; keep: (next: Console) => void; change: (settings: SwitchSettings) => void
}) {
  const now = kept ?? { mode: { at: 'exec' } as Mode, lines: [`${id}, a simulated switch. Type ? for the commands.`] }
  return (
    <div className="bench-console px-(--inset) py-4 text-sm">
      <p className="mb-2 text-muted">VLANs and trunks work as they do in the network builder. Port security and spanning tree loops are not simulated here.</p>
      <Computer book="switch" prompt={prompt(now.mode, id)} lines={now.lines} send={(line) => {
        const w = asWired(view), site = siteOf(w, id), next = run(site, now.mode, line)
        if (next.site.switch !== site.switch) {
          const sw = configureSwitch(w, id, next.site.switch!).nodes.find((n) => n.id === id)!.sw!
          change({ running: sw.running, startup: sw.startup })
        }
        keep({ mode: next.mode, lines: [...now.lines, `${prompt(now.mode, id)} ${line}`, ...next.out].slice(-300) })
      }} />
    </div>
  )
}

export function RouterSetup({ view, id, change }: { view: View; id: string; change: (router: Router) => void }) {
  const [said, setSaid] = useState('')
  const w = asWired(view), router = view.routers[id]
  const own = w.nodes.find((n) => n.id === id)!
  const send = (next: Wired, internet = router.internet) =>
    change({ nets: next.nets.map(({ name, vlan, ip, dhcp }) => ({ name, vlan, ip, dhcp })), rules: next.rules, internet })
  const allows = (from: string, to: string) => w.rules.some((r) => r.from === from && r.to === to && r.action === 'Allow')
  const allow = (from: string, to: string, yes: boolean) => send({
    ...w, rules: [...w.rules.filter((r) => r.from !== from || r.to !== to), ...(yes ? [{ from, to, action: 'Allow' as const }] : [])],
  })
  return (
    <div className="flex flex-col gap-4 px-(--inset) py-4 text-sm">
      <section>
        <Title as="h3" size="sm">Networks</Title>
        <Networks w={w} router={own} vlans change={(next) => send(next)} say={setSaid} />
        <p role="status" className="sr-only">{said}</p>
      </section>
      {router.nets.length > 0 && <section>
        <Title as="h3" size="sm">Who may reach whom</Title>
        <p className="mb-2 text-muted">What is not ticked is blocked. A rule works one way; answers come back.</p>
        {router.nets.flatMap((a) => [...router.nets.filter((b) => b !== a).map((b) => b.name), 'Internet'].map((to) => (
          <Tick key={`${a.name}>${to}`} checked={allows(a.name, to)} onChange={(e) => allow(a.name, to, e.target.checked)}>
            {a.name} may {to === 'Internet' ? 'use the internet' : `reach ${to}`}
          </Tick>
        )))}
      </section>}
      <Tick checked={router.internet} onChange={(e) => send(w, e.target.checked)}>The line to the internet is up</Tick>
    </div>
  )
}
