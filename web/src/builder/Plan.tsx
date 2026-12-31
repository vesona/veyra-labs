/**
 * The plan of the place, drawn: rooms, devices, ports and cables. Kit and cables are dragged with the mouse, and
 * everything can be done from the keyboard too. It changes nothing itself: it says what was asked for.
 */
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent as ReactPointer } from 'react'
import { addressOf, farEnd, LAN, linkAt, node, portCount, routerOf, WAN, type End, type Kind, type Node, type Wired } from '../site/wired'
import Equipment from '../components/Equipment'
import { PLAN, type Flow, type Room } from './job'
import { portHelp, portName, sizeOf } from './ports'

export type View = { x: number; y: number; z: number }
export type Mark = { node: string; text: string }
export type Asked = {
  open: (id: string) => void
  connect: (a: End, b: End) => void
  /** A cable's end was dragged off: to another port, or away altogether. */
  replug: (link: string, keep: End, to?: End) => void
  unplug: (link: string) => void
  remove: (id: string) => void
  move: (id: string, x: number, y: number) => void
  say: (text: string) => void
}

/** Where a port is, and which way its cable leaves: -1 up, 1 down, 0 whichever way the other end is. */
function portAt(w: Wired, end: End) {
  const n = node(w, end.node), { h } = sizeOf(n.kind)
  if (n.kind === 'switch') return { x: n.x - 132 + (end.port - 1) * 24, y: n.y - h / 2 + 24, out: 0 }
  if (n.kind === 'router') return { x: n.x + (end.port === LAN ? -55 : end.port === WAN ? 55 : 0), y: n.y - h / 2, out: -1 }
  if (n.kind === 'socket') return { x: n.x, y: n.y - h / 2, out: -1 }
  return { x: n.x, y: n.y + h / 2, out: 1 }
}
type Point = { x: number; y: number; out: number }
function curve(a: Point, b: Point) {
  const d = Math.min(110, Math.abs(b.y - a.y) / 2 + 34)
  const ay = a.y + d * (a.out || Math.sign(b.y - a.y) || 1), by = b.y + d * (b.out || Math.sign(a.y - b.y) || 1)
  return { d: `M${a.x} ${a.y}C${a.x} ${ay} ${b.x} ${by} ${b.x} ${b.y}`, mid: { x: (a.x + b.x) / 2, y: (a.y + 3 * ay + 3 * by + b.y) / 8 } }
}

/** What a device says about itself, in plain words, as things stand. */
function status(w: Wired, n: Node): string {
  if (n.kind === 'socket') return linkAt(w, n.id, 1) ? 'cable in' : 'no cable'
  if (n.kind === 'router') {
    const own = w.nets.filter((net) => routerOf(net) === n.id).map((net) => net.name)
    return own.length ? `Network: ${own.join(', ')}` : 'Not set up yet'
  }
  if (n.kind === 'switch') {
    const vlans = Object.keys(n.sw!.running.vlans).length
    return vlans > 1 ? `${vlans} VLANs` : 'ready as it is'
  }
  const address = addressOf(w, n.id)
  return !linkAt(w, n.id, 1) ? 'no cable' : !address ? 'cable in, no link' : address.net ? address.ip : 'cable in, no address yet'
}

/** What the button on a device says. The provider's socket has nothing behind it to open. */
const action = (kind: Kind) => kind === 'router' || kind === 'switch' ? 'Set up' : kind === 'socket' ? undefined : 'Open'

/** What is written on a computer, printer or socket stands beside its drawing. */
const SHIFT = 22

/** The button drawn on a device, so that nobody has to guess that it opens. */
const Press = ({ x, y, label }: { x: number; y: number; label: string }) =>
  <g className="plan-button"><rect x={x - 34} y={y} width={68} height={22} rx={3} /><text x={x} y={y + 15}>{label}</text></g>

export default function Plan({ w, rooms, view, setView, open, marks, flows, asked }:
  { w: Wired; rooms: Room[]; view: View; setView: (v: View) => void; open?: string; marks: Mark[]; flows: Flow[]; asked: Asked }) {
  const svg = useRef<SVGSVGElement>(null)
  const [drag, setDrag] = useState<{ from: End; x: number; y: number; loose?: string }>()
  const [started, setStarted] = useState<End>()
  const [shift, setShift] = useState<{ id: string; x: number; y: number }>()
  const [moving, setMoving] = useState<string>()
  const [menu, setMenu] = useState<{ id: string; x: number; y: number }>()
  const [tip, setTip] = useState<{ text: string; x: number; y: number }>()
  // A press that dragged something is not also a click.
  const dragged = useRef(false)

  const plan: Wired = shift ? { ...w, nodes: w.nodes.map((n) => n.id === shift.id ? { ...n, x: shift.x, y: shift.y } : n) } : w
  const from = drag?.from ?? started
  const toPlan = (e: { clientX: number; clientY: number }) => new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current!.getScreenCTM()!.inverse())
  const portUnder = (e: PointerEvent): End | undefined => {
    const found = document.elementFromPoint(e.clientX, e.clientY)?.closest<SVGElement>('[data-port]')
    return found ? { node: found.dataset.node!, port: Number(found.dataset.port) } : undefined
  }
  const zoom = (by: number, at = { x: view.x + PLAN.w / view.z / 2, y: view.y + PLAN.h / view.z / 2 }) => {
    const z = Math.min(2.5, Math.max(0.6, view.z * by))
    setView({ x: at.x - (at.x - view.x) * view.z / z, y: at.y - (at.y - view.y) * view.z / z, z })
  }
  // As tall as is left below where it starts, so that the whole plan is in sight without scrolling, banners or not.
  const [height, setHeight] = useState<number>()
  useEffect(() => {
    const fit = () => {
      const box = svg.current!.getBoundingClientRect()
      setHeight(Math.round(Math.max(260, Math.min(innerHeight - box.top - scrollY - 8, box.width * PLAN.h / PLAN.w))))
    }
    const watch = new ResizeObserver(fit)
    watch.observe(document.body)
    addEventListener('resize', fit)
    return () => { watch.disconnect(); removeEventListener('resize', fit) }
  }, [])
  // The wheel zooms the plan rather than scrolling the page, which React's own listener cannot ask for.
  const wheel = useRef<(e: WheelEvent) => void>(() => {})
  useEffect(() => { wheel.current = (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.1 : 1 / 1.1, toPlan(e)) } })
  useEffect(() => {
    const el = svg.current!, turned = (e: WheelEvent) => wheel.current(e)
    // A finger on a port or a device drags it. Anywhere else it scrolls.
    const touched = (e: TouchEvent) => { if ((e.target as Element).closest('[data-port], [data-device]')) e.preventDefault() }
    el.addEventListener('wheel', turned, { passive: false })
    el.addEventListener('touchmove', touched, { passive: false })
    return () => { el.removeEventListener('wheel', turned); el.removeEventListener('touchmove', touched) }
  }, [])

  /** Follows the mouse from a press until it is let go. */
  const follow = (start: { clientX: number; clientY: number }, move: (e: PointerEvent) => void, drop: (e: PointerEvent, moved: boolean) => void) => {
    let moved = false
    dragged.current = false
    const on = (e: PointerEvent) => { if (moved || Math.hypot(e.clientX - start.clientX, e.clientY - start.clientY) > 4) { moved = dragged.current = true; setTip(undefined); move(e) } }
    const done = () => { removeEventListener('pointermove', on); removeEventListener('pointerup', up); removeEventListener('pointercancel', done) }
    const up = (e: PointerEvent) => { done(); drop(e, moved) }
    addEventListener('pointermove', on)
    addEventListener('pointerup', up)
    // A swipe that the browser takes for scrolling ends here, and drops nothing.
    addEventListener('pointercancel', done)
  }

  const press = (e: ReactPointer) => {
    if (e.button !== 0) return
    const target = e.target as Element
    setMenu(undefined)
    if (moving) { const at = toPlan(e); asked.move(moving, at.x, at.y); setMoving(undefined); dragged.current = true; return }
    const port = target.closest<SVGElement>('[data-port]'), device = target.closest<SVGElement>('[data-device]')
    if (port) {
      e.preventDefault()
      let start: End = { node: port.dataset.node!, port: Number(port.dataset.port) }
      const link = linkAt(w, start.node, start.port)
      // Dragging a port that has a cable takes that end off and carries it.
      if (link) start = farEnd(link, start.node, start.port)
      follow(e, (m) => { const p = toPlan(m); setDrag({ from: start, x: p.x, y: p.y, loose: link?.id }) }, (m, moved) => {
        setDrag(undefined)
        if (!moved) return
        const to = portUnder(m)
        if (link) asked.replug(link.id, start, to)
        else if (to) asked.connect(start, to)
      })
    } else if (device) {
      e.preventDefault()
      const n = node(w, device.dataset.device!), grab = toPlan(e)
      const where = (m: PointerEvent) => { const p = toPlan(m); return { x: n.x + p.x - grab.x, y: n.y + p.y - grab.y } }
      follow(e, (m) => { if (!n.fixed) setShift({ id: n.id, ...where(m) }) }, (m, moved) => {
        setShift(undefined)
        if (!moved) return
        if (n.fixed) return asked.say(`${n.name} stays where it is.`)
        const to = where(m)
        asked.move(n.id, to.x, to.y)
      })
    } else if (!target.closest('[data-link]')) {
      e.preventDefault()
      const was = view, scale = svg.current!.getScreenCTM()!.a
      follow(e, (m) => setView({ ...was, x: was.x - (m.clientX - e.clientX) / scale, y: was.y - (m.clientY - e.clientY) / scale }), (_, moved) => { if (!moved) setStarted(undefined) })
    }
  }

  /** A port chosen without dragging: the first press starts a cable and the second ends it. */
  const choose = (end: End) => {
    const link = linkAt(w, end.node, end.port)
    if (!started) {
      if (link) return asked.say(`${portName(w, end)} has a cable. Delete or right click takes it out.`)
      setStarted(end)
      return asked.say(`Cable started at ${portName(w, end)}. Choose the other port, or press Escape.`)
    }
    setStarted(undefined)
    if (started.node === end.node && started.port === end.port) return asked.say('Cable put down.')
    asked.connect(started, end)
  }

  const endOf = (el: SVGElement): End => ({ node: el.dataset.node!, port: Number(el.dataset.port) })
  const click = (e: MouseEvent) => {
    if (dragged.current) { dragged.current = false; return }
    const target = e.target as Element
    const port = target.closest<SVGElement>('[data-port]'), device = target.closest<SVGElement>('[data-device]'), link = target.closest<SVGElement>('[data-link]')
    if (port) choose(endOf(port))
    else if (device) asked.open(device.dataset.device!)
    else if (link) asked.say('Right click the cable, or press Delete, to take it out.')
  }

  const rightClick = (e: MouseEvent) => {
    const target = e.target as Element
    const port = target.closest<SVGElement>('[data-port]'), device = target.closest<SVGElement>('[data-device]'), link = target.closest<SVGElement>('[data-link]')
    const cable = link?.dataset.link ?? (port && linkAt(w, endOf(port).node, endOf(port).port)?.id)
    e.preventDefault()
    setTip(undefined)
    if (cable) return asked.unplug(cable)
    const id = device?.dataset.device
    if (!id) return
    // From the keyboard there is no mouse position, so the menu opens on the device.
    const box = svg.current!.getBoundingClientRect(), at = device.getBoundingClientRect()
    setMenu({ id, x: (e.clientX || at.left + 20) - box.left, y: (e.clientY || at.bottom) - box.top })
  }

  const key = (e: KeyboardEvent) => {
    const target = e.target as Element
    const port = target.closest<SVGElement>('[data-port]'), device = target.closest<SVGElement>('[data-device]'), link = target.closest<SVGElement>('[data-link]')
    const arrow = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key]
    const done = () => { e.preventDefault(); e.stopPropagation() }
    if (e.key === 'Escape') { setStarted(undefined); setMoving(undefined); setMenu(undefined) }
    else if (moving && (e.key === 'Enter' || e.key === ' ')) { done(); setMoving(undefined); asked.say('Left there.') }
    else if (e.key === 'Enter' || e.key === ' ') {
      if (port) { done(); choose(endOf(port)) } else if (device) { done(); asked.open(device.dataset.device!) }
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      const cable = link?.dataset.link ?? (port && linkAt(w, endOf(port).node, endOf(port).port)?.id)
      if (cable) { done(); asked.unplug(cable) } else if (device) { done(); asked.remove(device.dataset.device!) }
    } else if (arrow && (device || moving)) {
      done()
      const n = node(w, moving ?? device!.dataset.device!)
      if (n.fixed) return asked.say(`${n.name} stays where it is.`)
      const step = e.shiftKey ? 60 : 12
      asked.move(n.id, n.x + arrow[0] * step, n.y + arrow[1] * step)
    } else if (arrow) { done(); setView({ ...view, x: view.x + arrow[0] * 60, y: view.y + arrow[1] * 60 }) }
    else if (e.key === '+' || e.key === '=') zoom(1.25)
    else if (e.key === '-') zoom(0.8)
  }

  const point = (text: string, target: Element) => {
    const box = svg.current!.getBoundingClientRect(), at = target.getBoundingClientRect()
    setTip({ text, x: Math.min(Math.max(at.left + at.width / 2 - box.left, 140), box.width - 140), y: at.bottom - box.top + 8 })
  }

  const startMoving = (id: string) => {
    setMoving(id)
    asked.say('Click where it should go, or use the arrow keys and press Enter.')
    document.querySelector<SVGElement>(`svg.plan [data-device="${id}"]`)?.focus()
  }

  const ports = (n: Node) => Array.from({ length: portCount(n) }, (_, i) => {
    const end = { node: n.id, port: i + 1 }, at = portAt(plan, end), used = !!linkAt(plan, n.id, i + 1), sw = n.sw?.running.ports[i]
    const extra = sw && (!sw.up ? 'off' : sw.mode === 'trunk' ? 'trunk' : sw.vlan > 1 ? `VLAN ${sw.vlan}` : '')
    return (
      <g key={i} className="plan-port" tabIndex={0} role="button" data-port={end.port} data-node={n.id} data-used={used || undefined}
        data-from={(from?.node === n.id && from.port === end.port) || undefined} data-take={(from && from.node !== n.id && !used) || undefined}
        aria-label={`${portName(plan, end)}, ${used ? 'cable in' : 'free'}${extra ? `, ${extra}` : ''}. ${portHelp(plan, end)}`}
        onPointerEnter={(e) => { if (!drag) point(portHelp(plan, end), e.currentTarget) }} onPointerLeave={() => setTip(undefined)}
        onFocus={(e) => point(portHelp(plan, end), e.currentTarget)} onBlur={() => setTip(undefined)}>
        <circle cx={at.x} cy={at.y} r={11} />
        <rect x={at.x - 8} y={at.y - 8} width={16} height={16} />
        {n.kind === 'switch' && <text className="plan-num" x={at.x} y={at.y + 21}>{end.port}</text>}
        {n.kind === 'switch' && extra && <text className="plan-num" x={at.x} y={at.y - 13}>{extra.replace('VLAN ', 'V')}</text>}
      </g>
    )
  })

  const box = (n: Node) => {
    const { w: width, h } = sizeOf(n.kind), top = n.y - h / 2, note = status(plan, n)
    return (
      <g key={n.id}>
        <g className="plan-device" tabIndex={0} role="button" data-device={n.id} data-open={open === n.id || undefined} data-moving={moving === n.id || undefined}
          data-bad={marks.some((m) => m.node === n.id) || undefined} aria-label={`${n.kind === 'router' ? 'LAN Internet ' : ''}${[n.name, note, action(n.kind)].filter(Boolean).join(' ')}${n.fixed ? '' : ', arrow keys move it'}`}>
          <rect className="plan-hit" x={n.x - width / 2} y={top} width={width} height={h} />
          {n.kind === 'switch' ? <>
            {/* The front, with the light of each socket that has a cable. */}
            <rect className="eq-plate" x={n.x - width / 2} y={top} width={width} height={h - 29} />
            <text className="plan-name plan-left" x={n.x - width / 2 + 12} y={top + 70}>{n.name}</text>{' '}
            <text className="plan-status" x={n.x + 14} y={top + 70}>{note}</text>{' '}
          </> : n.kind === 'router' ? <>
            <Equipment kind="router" x={n.x - 86} y={top + 58} />
            <text className="plan-side" x={n.x - 55} y={top + 27}>LAN</text>{' '}
            <text className="plan-side" x={n.x + 55} y={top + 27}>Internet</text>{' '}
            {n.line !== undefined && <text className="plan-side" x={n.x} y={top + 27}>Link</text>}{' '}
            <text className="plan-name" x={n.x} y={top + 51}>{n.name}</text>{' '}
            <text className="plan-status" x={n.x} y={top + 70}>{note}</text>{' '}
          </> : <>
            <Equipment kind={n.kind === 'printer' ? 'printer' : n.kind === 'socket' ? 'provider' : 'pc'} x={n.x - 58} y={n.kind === 'socket' ? n.y + 4 : top + 27} scale={0.9} off={!linkAt(plan, n.id, 1)} />
            <text className="plan-name" x={n.x + SHIFT} y={top + (n.kind === 'socket' ? 28 : 20)}>{n.name}</text>{' '}
            <text className="plan-status" x={n.x + SHIFT} y={top + (n.kind === 'socket' ? 45 : 37)}>{note}</text>{' '}
          </>}
          {action(n.kind) && <Press label={action(n.kind)!} x={n.kind === 'switch' ? n.x + width / 2 - 44 : n.x} y={top + (n.kind === 'switch' ? 54 : n.kind === 'router' ? 80 : 46)} />}
        </g>
        {ports(n)}
      </g>
    )
  }

  const through = new Set(flows.flatMap((f) => f.path ?? []))
  return (
    <div className="relative border border-(--edge) bg-surface max-md:overflow-x-auto" data-layout="sideways" onKeyDown={key}>
      <svg ref={svg} className="plan" style={{ height }} viewBox={`${view.x} ${view.y} ${PLAN.w / view.z} ${PLAN.h / view.z}`} aria-label="Plan of the place"
        onPointerDown={press} onClick={click} onContextMenu={rightClick}>
        {rooms.map((r) => <g key={r.name}><rect className="plan-room" x={r.x} y={r.y} width={r.w} height={r.h} /><text className="plan-room-name" x={r.x + 12} y={r.y + r.h - 12}>{r.name}</text></g>)}
        {/* Boxes, then cables over them so none disappears, then what is written and pressed on the boxes. */}
        {plan.nodes.map((n) => { const size = sizeOf(n.kind); return <rect key={n.id} className="plan-box" data-device={n.id} x={n.x - size.w / 2} y={n.y - size.h / 2} width={size.w} height={size.h} /> })}
        {plan.links.map((l) => {
          const { d, mid } = curve(portAt(plan, l.a), portAt(plan, l.b))
          return (
            <g key={l.id} className="plan-cable" tabIndex={0} role="button" data-link={l.id} opacity={drag?.loose === l.id ? 0.15 : 1}
              aria-label={`Cable, ${portName(plan, l.a)} to ${portName(plan, l.b)}. Delete takes it out.`}>
              <path className="hit" d={d} />
              <path className="wire" d={d} />
              {through.has(l.id) && <path className="flow" d={d} />}
              {[l.a, l.b].some((e) => node(plan, e.node).sw?.running.ports[e.port - 1].mode === 'trunk') &&
                <g transform={`translate(${mid.x} ${mid.y})`}><rect className="plan-tag" x={-24} y={-9} width={48} height={18} /><text className="plan-tag-text" y={4}>trunk</text></g>}
            </g>
          )
        })}
        {plan.nodes.map(box)}
        {drag && <path className="plan-rubber" d={curve(portAt(plan, drag.from), { x: drag.x, y: drag.y, out: 0 }).d} />}
        {marks.map((m) => {
          const n = node(plan, m.node), y = n.y - sizeOf(n.kind).h / 2 - (n.kind === 'pc' || n.kind === 'printer' ? 26 : 36)
          return <g key={m.node} className="plan-mark"><rect x={n.x - 60} y={y} width={120} height={20} /><text x={n.x} y={y + 14}>{m.text}</text></g>
        })}
      </svg>
      {tip && <p role="tooltip" style={{ left: tip.x, top: tip.y }} className="pointer-events-none absolute z-10 w-64 -translate-x-1/2 border border-rule bg-surface px-2.5 py-1.5 text-sm">{tip.text}</p>}
      {menu && (
        <div role="menu" aria-label={node(w, menu.id).name} style={{ left: menu.x, top: menu.y }} className="absolute z-20 flex min-w-32 flex-col border border-rule bg-surface py-1"
          onKeyDown={(e) => { if (e.key === 'Escape') setMenu(undefined); e.stopPropagation() }}
          onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setMenu(undefined) }}>
          {[['Open', () => asked.open(menu.id)] as const,
            ...(node(w, menu.id).fixed ? [] : [
              ['Move', () => startMoving(menu.id)] as const,
              ['Remove', () => asked.remove(menu.id)] as const,
            ])].map(([label, pick], i) => (
            <button key={label} type="button" role="menuitem" autoFocus={i === 0} className="cursor-pointer px-3 py-1 text-left text-sm font-semibold hover:bg-sunk"
              onClick={() => { setMenu(undefined); pick() }}>{label}</button>
          ))}
        </div>
      )}
    </div>
  )
}
