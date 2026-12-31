import type { ReactNode } from 'react'
import type { Exercise } from '../lib/api'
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

/** One stop on a run of cable down the margin: its port, what stands beside it, and the cable on to the next. */
export function RunStop({ state, last, fresh, children }: { state: PortState; last?: boolean; /** Just done: the plug goes in. */ fresh?: boolean; children: ReactNode }) {
  return (
    <li data-new={fresh || undefined} className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-4">
      <span aria-hidden className="flex flex-col items-center pt-1"><Port state={state} size={18} />{!last && <span className="lead" data-on={state === 'on'} />}</span>
      <div className={cn('min-w-0', !last && 'pb-5')}>{children}</div>
    </li>
  )
}
