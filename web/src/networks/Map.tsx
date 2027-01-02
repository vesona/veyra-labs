/** The drawing of a network. A click on a device opens its window, and lines between places can be cut. */
import { cn } from '../components/ui'
import { shortName } from './iosText'
import { textOf } from './ip'
import type { Node, Wire, World } from './model'

const WIDTH = 820, HEIGHT = 430, APART = 52
type Point = { x: number; y: number }
const between = (a: Point, b: Point, part: number): Point => ({ x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part })
/** Just outside the router's box, on the way to the other end. */
const portAt = (from: Point, to: Point): Point => between(from, to, Math.min(74 / Math.abs(to.x - from.x || 0.001), 34 / Math.abs(to.y - from.y || 0.001), 0.8))

/** Where each end of a wire is drawn. Cables between the same two devices are set apart, so that each can be seen. */
function ends(w: World, l: Wire): Point[] {
  const at: Point[] = l.ends.map((e) => w.nodes[e.node]), pair = (x: Wire) => x.ends.map((e) => e.node).sort().join()
  const same = at.length === 2 ? w.wires.filter((x) => pair(x) === pair(l)) : []
  if (same.length < 2) return at
  const [a, b] = at, long = Math.hypot(b.x - a.x, b.y - a.y), by = (same.findIndex((x) => x.id === l.id) - (same.length - 1) / 2) * APART / long
  return at.map((p) => ({ x: p.x - (b.y - a.y) * by, y: p.y + (b.x - a.x) * by }))
}

/** Where a wire with several devices on it has its middle: a short bar that stands for the switch. */
function hub(w: World, l: Wire): Point {
  const [first, ...rest] = ends(w, l), mean = { x: rest.reduce((n, p) => n + p.x, 0) / rest.length, y: rest.reduce((n, p) => n + p.y, 0) / rest.length }
  const middle = between(first, mean, l.line ? 0.5 : rest.length > 1 ? 0.5 : 0.6)
  // Devices on every side of a router: their wires meet in the router itself.
  return Math.abs(middle.x - first.x) < 75 && Math.abs(middle.y - first.y) < 40 ? { x: first.x, y: first.y } : middle
}

export default function Map({ world, at, open, cut }: { world: World; at: string; open: (id: string) => void; cut: (wire: string) => void }) {
  const place = (p: Point) => ({ left: `${(p.x / WIDTH) * 100}%`, top: `${(p.y / HEIGHT) * 100}%` })
  return (
    <div className="net-scroll" data-layout="sideways" tabIndex={0} role="region" aria-label="Map of the network">
      <div className="net-map" data-layout="free" style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}>
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden>
          {world.wires.map((l) => {
            const drawn = ends(world, l), middle = hub(world, l), many = l.ends.length > 2, used = !!world.trail?.includes(l.id), start = drawn[0], apart = middle.x !== start.x || middle.y !== start.y
            const far = drawn[1], sideways = far.x - start.x
            // The name stands beside a wire that slopes, on the side where the wire is not.
            const slopes = Math.abs(sideways) > 20 && Math.abs(far.y - start.y) > 20, side = many || (slopes && sideways > 0) ? 'start' : slopes ? 'end' : 'middle'
            return (
              <g key={l.id} className={cn('net-wire', used && 'net-used', l.cut && 'net-cut')}>
                {l.ends.map((e, i) => <line key={`${e.node}${e.iface}`} x1={middle.x} y1={middle.y} x2={drawn[i].x} y2={drawn[i].y} />)}
                {many && apart && <circle cx={middle.x} cy={middle.y} r="4" />}
                {!l.line && l.name && apart && <text x={middle.x} y={middle.y + (far.y > start.y ? -8 : 16)} dx={side === 'start' ? 8 : side === 'end' ? -8 : 0} textAnchor={side}>{l.name}</text>}
              </g>
            )
          })}
          {world.wires.flatMap((l) => l.ends.filter((e) => e.iface && !theirs(world.nodes[e.node])).map((e) => {
            const drawn = ends(world, l), mine = l.ends.indexOf(e), here = drawn[mine], there = hub(world, l)
            // A switch has many cables close together, so its labels stand further down them, where they have spread.
            const p = world.nodes[e.node].kind === 'switch' && Math.abs(there.y - here.y) > 40 ? between(here, drawn[mine ? 0 : 1], 0.3) : portAt(here, there)
            return <text key={`${e.node}${e.iface}`} className="net-port" x={p.x} y={p.y + 4} textAnchor="middle">{shortName(e.iface!)}</text>
          }))}
        </svg>
        {world.wires.filter((l) => l.line).map((l) => (
          <button key={l.id} type="button" className={cn('net-line', l.cut && 'net-line-cut')} style={place(hub(world, l))} onClick={() => cut(l.id)}>
            {l.name} <span>{l.cut ? 'Put back' : 'Cut'}</span></button>
        ))}
        {Object.entries(world.nodes).map(([id, n]) => <Device key={id} n={n} here={id === at} style={place(n)} open={() => open(id)} />)}
      </div>
    </div>
  )
}

/** Nobody signs in to a device that belongs to somebody else, unless it may be looked at. */
const theirs = (n: Node) => n.kind !== 'switch' && !!n.theirs
export const opens = (n: Node) => n.kind === 'switch' || !n.theirs || (n.kind === 'router' && !!n.look)

function Device({ n, here, style, open }: { n: Node; here: boolean; style: { left: string; top: string }; open: () => void }) {
  const inside = <><b>{n.name}</b><small>{n.kind === 'host' ? textOf(n.ip) : n.kind === 'switch' ? 'Switch' : n.look ? 'You may look' : n.theirs ? 'Not ours' : 'Router'}</small></>, look = cn('net-device', n.kind !== 'host' && 'net-router', here && 'net-here')
  if (!opens(n)) return <div className={cn(look, 'net-shut')} style={style}>{inside}{n.kind === 'host' && <span className="sr-only">, {n.role}</span>}</div>
  return <button type="button" className={look} style={style} aria-pressed={here} onClick={open} title={n.kind === 'host' ? n.role : undefined}>{inside}{n.kind === 'host' && <span className="sr-only">, {n.role}</span>}</button>
}
