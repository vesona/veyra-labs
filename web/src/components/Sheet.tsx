import type { ReactNode } from 'react'
import { Port, type PortState } from './Ports'
import { cn } from './ui'

/**
 * The sheet a piece of work comes on. Today, the lists and the workbench use this one, so it can be carried from one to
 * the next (lib/morph.ts). A page has one at most.
 */
export default function Sheet({ children, stub, port, cable, tight, className, ...rest }: {
  /** The socket in its edge, where the cable from its server ends. */ port?: PortState
  /** Which edge that is, when the cable is the short one to the machine beside a worksheet. */ cable?: 'left' | 'right'; /** For a narrow column. */ tight?: boolean
  children: ReactNode; /** What is done with it, below the line to tear along. */ stub?: ReactNode; className?: string; id?: string; 'aria-label'?: string; 'aria-labelledby'?: string }) {
  return (
    <article {...rest} className={cn('sheet', className)}>
      {port && <span className="sheet-port" data-cable={cable} data-state={port}><Port state={port} size={22} /></span>}
      <div className={cn('px-5', tight ? cn('py-4', port && !cable && 'lg:pr-9') : 'py-5 sm:px-7 sm:py-6')}>{children}</div>
      {stub && <div className={cn('sheet-stub px-5 py-4', !tight && 'sm:px-7')}>{stub}</div>}
    </article>
  )
}
