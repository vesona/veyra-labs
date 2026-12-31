/**
 * A drawing of one site's equipment and cables (see site/map.ts), with the same devices as a list for the keyboard and
 * screen readers. Clicking a device opens whatever `open` gives for it. It shows links, not causes.
 */
import type { MapDevice, SiteMap } from '../site/map'
import Equipment, { type EquipmentKind } from './Equipment'
import { cn } from './ui'

/** A way out of the site, drawn from its router: a provider line, say. */
export type MapUplink = { name: string; note: string; inUse: boolean; up: boolean }

const link = 'cursor-pointer text-left underline decoration-rule underline-offset-4 hover:decoration-ink'
const STEP = 92, BOX = 86, TALL = 88, TALL_WIDE = 50

/** Words onto at most three short lines. The drawing is near its own size in the board's middle column. */
function wrap(text: string) {
  const lines: string[] = []
  for (const word of text.split(' ')) {
    const last = lines.at(-1)
    if (last !== undefined && (last + ' ' + word).length <= 13) lines[lines.length - 1] = last + ' ' + word
    else lines.push(word)
  }
  return lines.slice(0, 3)
}

/** One device: its drawing, its name and what is known of its link. */
function Box({ x, y, width = BOX, kind, title, note, down, open }: { x: number; y: number; width?: number; kind: EquipmentKind; title: string; note?: string; down?: boolean; open?: () => void }) {
  const wide = width > BOX, lines = wide ? [title] : wrap(title), at = wide ? { x: x - width / 2 + 32, y: y + TALL_WIDE / 2 } : { x, y: y + 26 }
  const height = wide ? TALL_WIDE : TALL, words = wide ? { x: x + 24, y: y + height / 2 + (note ? -3 : 4) } : { x, y: y + 60 + (lines.length === 1 ? 6 : 0) }
  return (
    <g onClick={open} className={cn(open && 'cursor-pointer [&:hover>rect]:fill-sunk')}>
      <rect x={x - width / 2} y={y} width={width} height={height} rx={2} className={cn('fill-surface', down ? 'stroke-bad' : 'stroke-rule')} />
      <Equipment kind={kind} x={at.x} y={at.y} off={down} />
      {lines.map((line, i) => <text key={i} x={words.x} y={words.y + i * 13} textAnchor="middle" className="fill-ink text-xs font-semibold">{line}</text>)}
      {note && <text x={words.x} y={words.y + 15} textAnchor="middle" className={cn('text-[11px]', down ? 'fill-bad' : 'fill-muted')}>{note}</text>}
    </g>
  )
}

const Cable = ({ d, up, idle }: { d: string; up: boolean; idle?: boolean }) =>
  <path d={d} fill="none" strokeWidth={up && !idle ? 2 : 1.5} strokeDasharray={up && !idle ? undefined : '5 4'} className={up ? idle ? 'stroke-rule' : 'stroke-good' : 'stroke-bad'} />

const Socket = ({ x, y, up }: { x: number; y: number; up: boolean }) => <><rect className="eq-socket" x={x - 7} y={y - 6} width={14} height={11} /><circle cx={x + 12} cy={y} r={2} className={up ? 'fill-[#5fc48a]' : 'fill-bad'} /></>

/** Without `open` the drawing is only for looking at. */
export default function NetworkMap({ label, map, uplinks = [], open }: { label: string; map: SiteMap; uplinks?: MapUplink[]; open?: (id: string) => void }) {
  const opens = (id: string) => open && (() => open(id))
  const named = (id: string, name: string) => open ? <button type="button" className={link} onClick={() => open(id)}>{name}</button> : name
  const router = uplinks.length ? map.devices.find((d) => d.kind === 'router') : undefined
  const below = map.devices.filter((d) => d !== router)
  const width = Math.max(560, below.length * STEP), middle = width / 2
  const top = router ? 174 : 0
  const at = (i: number) => middle + (i - (below.length - 1) / 2) * STEP
  const port = (d: MapDevice) => d.port === undefined ? '' : `port ${d.port}`
  const state = (d: MapDevice) => [port(d), d.up ? '' : 'no link'].filter(Boolean).join(' · ')
  return (
    <div>
      {/* Scaled down as far as it stays readable, and left to the list below on a phone. */}
      <div className="overflow-x-auto max-sm:hidden" data-layout="sideways" aria-hidden>
        <svg viewBox={`0 0 ${width} ${top + 196}`} className="mx-auto w-full min-w-[30rem]" style={{ maxWidth: width * (open ? 1.15 : 0.9) }}>
          {router && <>
            <Box x={middle} y={1} width={190} kind="provider" title="Provider" />
            {uplinks.slice(0, 2).map((u, i) => {
              const side = i || uplinks.length === 1 ? 1 : -1, x = uplinks.length === 1 ? middle : middle + side * 62
              return <g key={u.name}>
                <Cable d={`M${x} 51 V96`} up={u.up} idle={!u.inUse} />
                <text x={x + side * 10} y={70} textAnchor={side > 0 ? 'start' : 'end'} className="fill-ink text-xs font-semibold">{u.name}</text>
                <text x={x + side * 10} y={85} textAnchor={side > 0 ? 'start' : 'end'} className={cn('text-[11px]', u.up ? 'fill-muted' : 'fill-bad')}>{u.note}</text>
              </g>
            })}
            <Cable d={`M${middle} 146 V${top + 9}`} up={router.up} />
            <Box x={middle} y={96} width={190} kind="router" title={router.name} note={state(router)} down={!router.up} open={opens(router.id)} />
          </>}
          <g onClick={opens('switch')} className={cn(open && map.switch && 'cursor-pointer [&:hover>rect]:fill-sunk')}>
            <rect x={2} y={top} width={width - 4} height={44} rx={2} className="fill-surface stroke-ink" />
            {/* Its front, with a socket over each cable. */}
            <rect className="eq-plate" x={6} y={top + 4} width={width - 12} height={36} rx={1} />
            {router && <Socket x={middle} y={top + 13} up={router.up} />}
            {below.map((d, i) => <Socket key={d.id} x={at(i)} y={top + 31} up={d.up} />)}
            <text x={14} y={top + 18} className="eq-plate-name text-xs font-semibold">{map.switch ? `Switch ${map.switch}` : 'Network'}</text>
          </g>
          {below.map((d, i) => <g key={d.id}>
            <Cable d={`M${at(i)} ${top + 34} V${top + 102}`} up={d.up} />
            <text x={at(i) + 6} y={top + 66} className="fill-muted text-[11px]">{port(d)}</text>
            {!d.up && <text x={at(i) + 6} y={top + 81} className="fill-bad text-[11px]">no link</text>}
            <Box x={at(i)} y={top + 102} kind={d.kind} title={d.name} down={!d.up} open={opens(d.id)} />
          </g>)}
        </svg>
      </div>
      {/* The same devices as words, for a screen reader, the keyboard (it shows once focus is in it) and a phone. */}
      <ul aria-label={label} className="flex flex-wrap gap-x-5 gap-y-1 pt-2 text-sm max-sm:flex-col sm:sr-only sm:focus-within:not-sr-only">
        {map.switch && <li>{named('switch', `Switch ${map.switch}`)}</li>}
        {map.devices.map((d) => (
          <li key={d.id}>
            {named(d.id, d.name)}
            <span className={cn('ml-1.5', d.up ? 'text-muted' : 'text-bad')}>{state(d)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
