/** A router's own pages: the networks it looks after, and, where it has a link to another office, its routes. */
import { useState, type FormEvent } from 'react'
import { Button } from '../components/ui'
import { addNetwork, addRoute, LINE, linkAt, lineFault, networkFault, removeNetwork, removeRoute, routeFault, routerOf, setLine, type Node, type Wired } from '../site/wired'

export const field = 'border border-rule bg-bg px-2 py-1'
type Props = { w: Wired; router: Node; change: (next: Wired) => void; say: (text: string) => void }
const text = (data: FormData, name: string) => String(data.get(name) ?? '').trim()
const Failure = ({ says }: { says: string }) => says ? <p role="alert" className="text-bad">{says}</p> : null

export function Networks({ w, router, vlans, change, say }: Props & { vlans?: boolean }) {
  const [failure, setFailure] = useState('')
  const own = w.nets.filter((n) => routerOf(n) === router.id)
  const add = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget, data = new FormData(form)
    const net = { name: text(data, 'name'), vlan: vlans ? Number(text(data, 'vlan') || 1) : 1, ip: text(data, 'ip'), dhcp: data.has('dhcp'), router: router.id }
    const wrong = networkFault(w, net)
    setFailure(wrong ?? '')
    if (wrong) return
    change(addNetwork(w, net))
    form.reset()
    say(`Network ${net.name} added.`)
  }
  const fields = (
    <form onSubmit={add} className="flex flex-col gap-3">
      <label className="flex flex-col gap-1 font-semibold">Name<input name="name" maxLength={12} placeholder="Office" className={`${field} font-normal`} /></label>
      {vlans && <label className="flex flex-col gap-1 font-semibold">VLAN number
        <input name="vlan" placeholder="1" inputMode="numeric" className={`${field} font-mono font-normal`} />
        <span className="font-normal text-muted">1 is the network whose traffic has no VLAN tag.</span>
      </label>}
      <label className="flex flex-col gap-1 font-semibold">The router’s own address
        <input name="ip" placeholder="192.168.1.1" inputMode="decimal" className={`${field} font-mono font-normal`} />
        <span className="font-normal text-muted">Home and office networks usually start 192.168. Devices here get the same first three numbers.</span>
      </label>
      <label className="flex items-center gap-2"><input type="checkbox" name="dhcp" defaultChecked /> <span>Hand out addresses by itself (DHCP)</span></label>
      <div><Button type="submit" size="sm">Add network</Button></div>
      <Failure says={failure} />
    </form>
  )
  if (!own.length) return <><p className="mb-3">None yet, so the router has no addresses to hand out.</p>{fields}</>
  return <>
    {own.map((net) => (
      <div key={net.name} className="mb-2 flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold">{net.name}{vlans && <span className="font-normal text-muted"> on VLAN {net.vlan}</span>}</p>
          <p>Router’s address <span className="font-mono">{net.ip}</span></p>
          <p>Hands out addresses (DHCP): {net.dhcp ? 'on' : 'off'}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => change(removeNetwork(w, net.name))}>Remove</Button>
      </div>
    ))}
    <p className="text-muted">{own.length > 1 ? 'Their people may use the internet. The router keeps these networks apart.' : 'Its people may use the internet.'}</p>
    {vlans && <details className="mt-2"><summary className="cursor-pointer text-muted">Add another network</summary><div className="mt-2">{fields}</div></details>}
  </>
}

export function Routes({ w, router, change, say }: Props) {
  const [failure, setFailure] = useState('')
  const give = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const ip = text(new FormData(e.currentTarget), 'line')
    const wrong = lineFault(w, ip)
    setFailure(wrong ?? '')
    if (wrong) return
    change(setLine(w, router.id, ip))
    say(`${router.name} is ${ip} on the link.`)
  }
  const add = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget, data = new FormData(form)
    const route = { to: text(data, 'to'), via: text(data, 'via') }
    const wrong = routeFault(w, router.id, route)
    setFailure(wrong ?? '')
    if (wrong) return
    change(addRoute(w, router.id, route))
    form.reset()
    say(`Route added on the ${router.name.toLowerCase()}.`)
  }
  return <>
    <p className="mb-2 text-muted">{linkAt(w, router.id, LINE) ? 'The office link has a cable.' : 'The office link has no cable.'} The link is a small network with one address for each end.</p>
    {router.line ? (
      <div className="mb-3 flex items-center justify-between gap-2">
        <p>Address on the link <span className="font-mono">{router.line}</span></p>
        <Button variant="secondary" size="sm" onClick={() => change(setLine(w, router.id, ''))}>Clear</Button>
      </div>
    ) : (
      <form onSubmit={give} className="mb-3 flex flex-col gap-2">
        <label className="flex flex-col gap-1 font-semibold">Address on the link<input name="line" placeholder="10.0.0.1" inputMode="decimal" className={`${field} font-mono font-normal`} /></label>
        <div><Button type="submit" size="sm">Set address</Button></div>
      </form>
    )}
    <p className="font-semibold">Routes added by hand</p>
    {!router.routes?.length && <p className="text-muted">None. The router knows only what is plugged into it.</p>}
    {router.routes?.map((r) => (
      <div key={r.to} className="flex items-center justify-between gap-2 py-1">
        <span className="font-mono">{r.to} via {r.via}</span>
        <Button variant="secondary" size="sm" aria-label={`Remove route to ${r.to}`} onClick={() => change(removeRoute(w, router.id, r.to))}>Remove</Button>
      </div>
    ))}
    <form onSubmit={add} className="mt-2 flex flex-col gap-2">
      <label className="flex flex-col gap-1 font-semibold">For these addresses<input name="to" placeholder="192.168.5.0/24" className={`${field} font-mono font-normal`} />
        <span className="font-normal text-muted">A network, or default for everything else.</span></label>
      <label className="flex flex-col gap-1 font-semibold">By way of<input name="via" placeholder="The other router’s link address" inputMode="decimal" className={`${field} font-mono font-normal`} /></label>
      <div><Button type="submit" variant="secondary" size="sm">Add route</Button></div>
      <Failure says={failure} />
    </form>
  </>
}
