import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { difficultyName, type Exercise } from '../lib/api'
import { cn } from './ui'

/** Not begun, begun and not finished, and done. The shape says it as well as the colour: empty, a light, filled. */
export type PortState = 'off' | 'open' | 'on'
export const portWord: Record<PortState, string> = { off: 'Not tried', open: 'Not finished', on: 'Solved' }

/** One piece of work, drawn as the socket of a network cable. Beside it the state is always said in words too. */
export function Port({ state, size = 14, className }: { state: PortState; size?: number; className?: string }) {
  return (
    <svg className={cn('port', className)} data-state={state} width={size} height={size} viewBox="0 0 14 14" aria-hidden="true">
      <path d="M1 1h12v8.5h-2.5V13h-7V9.5H1z" />
      <rect className="port-light" x="5" y="4" width="4" height="3" />
    </svg>
  )
}

export const stateOf = (e: Exercise): PortState => e.openAttemptId ? 'open' : e.solved ? 'on' : e.attempts ? 'open' : 'off'

/**
 * Every problem as a port, in groups by difficulty, so that how far one has come and what is left is one look. It is
 * one stop for the Tab key, and the arrow keys walk along it. The line under it names the port pointed at.
 */
export function PatchPanel({ problems, number, current, choose, className }: {
  problems: Exercise[]; number: (e: Exercise) => number; current?: string; choose: (e: Exercise) => void; className?: string
}) {
  const [at, setAt] = useState<string>()
  const [stop, setStop] = useState<string>()
  const host = useRef<HTMLDivElement>(null)
  const levels = [...new Set(problems.map((e) => e.difficulty))].sort()
  const order = levels.flatMap((l) => problems.filter((e) => e.difficulty === l))
  const named = order.find((e) => e.id === at)
  // Where Tab arrives: where it last was, or the problem that is open.
  const tab = order.find((e) => e.id === stop) ?? order.find((e) => e.id === current) ?? order[0]
  const solved = order.filter((e) => e.solved).length
  if (!order.length) return null

  const walk = (event: KeyboardEvent) => {
    const from = order.findIndex((e) => e.id === (event.target as HTMLElement).dataset.port)
    const to = { ArrowRight: from + 1, ArrowDown: from + 1, ArrowLeft: from - 1, ArrowUp: from - 1, Home: 0, End: order.length - 1 }[event.key]
    if (from < 0 || to === undefined || !order[to]) return
    event.preventDefault()
    setStop(order[to].id)
    host.current?.querySelector<HTMLElement>(`[data-port="${CSS.escape(order[to].id)}"]`)?.focus()
  }

  return (
    <div className={className}>
      <div ref={host} role="toolbar" aria-label="All problems by difficulty" onKeyDown={walk} onPointerLeave={() => setAt(undefined)} className="flex flex-wrap gap-x-7 gap-y-3">
        {levels.map((level) => (
          <div key={level} role="group" aria-label={difficultyName(level)}>
            <div className="flex flex-wrap">
              {order.filter((e) => e.difficulty === level).map((e) => (
                <button key={e.id} type="button" data-port={e.id} className="panel-port" tabIndex={e.id === tab?.id ? 0 : -1} aria-current={e.id === current || undefined}
                  aria-label={`${number(e)}. ${e.title}, ${portWord[stateOf(e)].toLowerCase()}`}
                  onPointerEnter={() => setAt(e.id)} onFocus={() => { setAt(e.id); setStop(e.id) }} onBlur={() => setAt(undefined)} onClick={() => choose(e)}>
                  <Port state={stateOf(e)} />
                </button>
              ))}
            </div>
            <p aria-hidden className="mx-1 mt-1 border-t border-line pt-1 text-xs font-semibold text-muted">{difficultyName(level)}</p>
          </div>
        ))}
      </div>
      <p aria-hidden className="mt-2 ml-1 min-h-5 truncate text-sm text-muted">
        {named ? <><b className="text-ink">{named.title}</b> · {portWord[stateOf(named)]}</> : `${solved} of ${order.length} solved`}
      </p>
    </div>
  )
}

/** Work that is only counted, as a row of ports with the finished ones lit. The numbers are said in words beside it. */
export const PortCount = ({ done, total, className }: { done: number; total: number; className?: string }) => (
  <div aria-hidden className={cn('flex flex-wrap gap-1.5', className)}>{Array.from({ length: total }, (_, i) => <Port key={i} state={i < done ? 'on' : 'off'} size={12} />)}</div>
)

/** One stop on a run of cable down the margin: its port, what stands beside it, and the cable on to the next. */
export function RunStop({ state, last, children }: { state: PortState; last?: boolean; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-4">
      <span aria-hidden className="flex flex-col items-center pt-1"><Port state={state} size={18} />{!last && <span className="lead" data-on={state === 'on'} />}</span>
      <div className={cn('min-w-0', !last && 'pb-5')}>{children}</div>
    </li>
  )
}
