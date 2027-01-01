/** The rack: everything on the bench in its slot, and the cables down the left side. */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from '../components/ui'
import { cableAt, endName, KINDS, portCount, type Cable, type End, type Line, type View } from './bench'

export type Plugging = { from?: End; taking: boolean }

export default function Rack({ view, chosen, choose, plugging, port, unplug, asking, last, drop }: {
  view: View; chosen?: string; choose: (id: string) => void
  plugging: Plugging; port: (end: End) => void; unplug: (cable: string) => void
  asking?: { from: string; to: string }
  /** What was sent a moment ago, written on the cables it used. */
  last?: Line
  drop: (kind: string) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [paths, setPaths] = useState<{ cable: Cable; d: string; x: number; a: number; b: number }[]>([])

  // The cables are drawn from where the ports ended up on the screen.
  useLayoutEffect(() => {
    const draw = () => {
      const rack = box.current
      if (!rack) return
      const frame = rack.getBoundingClientRect()
      const at = (end: End) => {
        const jack = rack.querySelector(`[data-jack="${end.node}:${end.port}"]`)?.getBoundingClientRect()
        const strip = view.nodes.find((n) => n.id === end.node)?.kind === 'switch'
        return jack && { strip, x: (strip ? jack.left + jack.width / 2 : jack.left) - frame.left, y: (strip ? jack.bottom : jack.top + jack.height / 2) - frame.top }
      }
      setPaths(view.cables.flatMap((cable, i) => {
        const a = at(cable.a), b = at(cable.b)
        if (!a || !b) return []
        const lane = 28 + (i % 8) * 11
        // A switch's ports are left from below, everything else from the side.
        const out = (p: typeof a) => p.strip ? `L${p.x} ${p.y + 6 + (i % 4) * 4}` : ''
        const from = `M${a.x} ${a.y}${out(a)}H${lane}`
        const to = b.strip ? `V${b.y + 6 + (i % 4) * 4}H${b.x}V${b.y}` : `V${b.y}H${b.x}`
        const run = b.strip ? b.y + 6 + (i % 4) * 4 : b.y
        return [{ cable, d: from + to, x: lane, a: a.strip ? a.y + 6 + (i % 4) * 4 : a.y, b: run }]
      }))
    }
    draw()
    const watch = new ResizeObserver(draw)
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [view])

  /** The word on one cable for what was sent last: the question on the sender's, the answer on the other. */
  const word = (cable: Cable): { text: string; x: number; y: number; back: boolean } | undefined => {
    const path = paths.find((p) => p.cable.id === cable.id)
    if (!last || !path) return
    const touches = (node: string) => cable.a.node === node || cable.b.node === node
    const web = last.what.startsWith('web page')
    const text = touches(last.from) ? web ? 'GET' : last.what.split(/[ ,:]/)[0]
      : touches(last.to) && last.result !== 'no reply' ? web && last.result === 'answered' ? '200' : last.result : undefined
    // The light runs from the sender's end of its own cable, and towards the far end of the other.
    const starts = touches(last.from) ? last.from : cable.a.node === last.to ? cable.b.node : cable.a.node
    return text ? { text, x: path.x, y: (path.a + path.b) / 2, back: starts !== cable.a.node } : undefined
  }

  const jack = (end: End, small?: boolean) => {
    const taken = cableAt(view.cables, end.node, end.port)
    const picked = plugging.from?.node === end.node && plugging.from.port === end.port
    const says = `${endName(view.nodes, end)}: ${taken ? `cable to ${endName(view.nodes, taken.a.node === end.node && taken.a.port === end.port ? taken.b : taken.a)}` : 'free'}`
    return (
      <button key={end.port} type="button" data-jack={`${end.node}:${end.port}`} title={says} aria-label={says} aria-pressed={picked}
        disabled={plugging.taking ? !taken : !!taken}
        onClick={(e) => { e.stopPropagation(); if (plugging.taking && taken) unplug(taken.id); else port(end) }}
        className={cn('bench-jack', small && 'bench-jack-small', taken && 'is-taken', picked && 'is-picked')} />
    )
  }

  const address = (id: string) => view.addresses.find((a) => a.node === id)
  const under = (id: string, kind: keyof typeof KINDS): string => {
    if (kind === 'switch') return 'Switch, 12 ports'
    if (kind === 'router') return `Router, ${view.routers[id]?.nets.map((n) => n.ip).join(', ') || 'no network yet'}`
    const at = address(id)
    return `${kind === 'ubuntu' ? 'Ubuntu' : kind === 'rocky' ? 'Rocky' : 'Computer'}, ${at?.address ?? 'no address'}`
  }
  const light = (text: ReactNode, tone: 'good' | 'bad' | 'warn' | 'off', key?: string) => (
    <span key={key} className="flex items-center gap-1.5"><span className={`bench-light is-${tone}`} aria-hidden />{text}</span>
  )

  return (
    <div ref={box} className={cn('bench-rack', plugging.taking && 'is-taking')}
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const kind = e.dataTransfer.getData('bench/kind'); if (kind) drop(kind) }}>
      {view.nodes.map((n) => {
        const front = view.fronts.find((f) => f.id === n.id)
        return (
          <div key={n.id} className={cn('bench-unit', chosen === n.id && 'is-chosen', front && 'is-machine', n.kind === 'switch' && 'is-switch')} onClick={() => choose(n.id)}>
            {n.kind !== 'switch' && jack({ node: n.id, port: 1 })}
            <button type="button" className="min-w-28 cursor-pointer text-left" aria-current={chosen === n.id || undefined} onClick={() => choose(n.id)}>
              <span className="block font-semibold">{n.id}</span>
              <span className="block text-xs text-muted">{under(n.id, n.kind)}</span>
            </button>
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              {n.kind === 'switch' && <><span className="flex flex-wrap gap-1.5">{Array.from({ length: portCount(n.kind) }, (_, i) => jack({ node: n.id, port: i + 1 }, true))}</span></>}
              {n.kind === 'router' && <>
                {light('Addresses given out', view.routers[n.id]?.nets.some((net) => net.dhcp) ? 'good' : 'off')}
                {light('Internet', view.routers[n.id]?.internet ? 'good' : 'off')}
              </>}
              {front && !address(n.id)?.cabled && light('No cable', 'off')}
              {front?.lights.map((l) => light(l.name, l.failed ? 'bad' : 'good', l.name))}
              {asking?.from === n.id && light(`Asking ${asking.to} every 5 s`, 'warn')}
            </div>
            {front && <div className="flex gap-1.5" aria-label={front.disks.map((d) => `${d.folder} ${d.percent}% full`).join(', ')} role="img">
              {front.disks.map((d) => <span key={d.folder} title={`${d.folder} ${d.percent}% full`} className="bench-disk"><span style={{ height: `${d.percent}%` }} /></span>)}
            </div>}
          </div>
        )
      })}
      <svg className="bench-cables" aria-hidden>
        {paths.map((p) => {
          const lit = word(p.cable)
          return <g key={p.cable.id} className={cn(lit && 'is-busy')}>
            <path className="bench-cable" d={p.d} />
            {plugging.taking && <path className="bench-grab" d={p.d} onClick={() => unplug(p.cable.id)} />}
            {lit && <path key={last!.number} className={cn('bench-pulse', lit.back && 'is-back')} d={p.d} pathLength={100} />}
          </g>
        })}
        {/* After every cable, so that none is drawn over a word. */}
        {paths.map((p) => {
          const lit = word(p.cable)
          return lit && <g key={p.cable.id} transform={`translate(${Math.max(lit.x, lit.text.length * 3.5 + 6)} ${lit.y})`}>
            <rect x={-lit.text.length * 3.5 - 5} y={-8} width={lit.text.length * 7 + 10} height={16} /><text textAnchor="middle" y={4}>{lit.text}</text>
          </g>
        })}
      </svg>
    </div>
  )
}
