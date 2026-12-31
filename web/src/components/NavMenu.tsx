import { ChevronDown } from 'lucide-react'
import { useId, useRef, type CSSProperties, type ReactNode } from 'react'
import { cn } from './ui'

/** A button that opens a small panel under itself. A native popover, so Escape and a click elsewhere close it. */
export function Menu({ name, label, className, panelClass, children, arrow = true }:
  { name: string; label?: ReactNode; className: string; panelClass?: string; arrow?: boolean; children: (close: () => void) => ReactNode }) {
  const id = useId()
  const panel = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  // The id keeps two menus of one name, such as two lab partners, from hanging on each other's button.
  const anchor = `--menu-${(name + id).replace(/[^a-z0-9]+/gi, '-').toLowerCase()}`
  return (
    <>
      <button ref={button} type="button" popoverTarget={id} aria-label={label && arrow ? undefined : `${name} menu`} style={{ anchorName: anchor } as CSSProperties}
        className={cn('nav-menu-button cursor-pointer', className)}>
        {label}
        {arrow && <ChevronDown size={14} aria-hidden />}
      </button>
      <div ref={panel} id={id} popover="auto" className={cn('nav-menu', panelClass)} onToggle={(e) => button.current?.toggleAttribute('data-open', (e.nativeEvent as ToggleEvent).newState === 'open')} style={{ positionAnchor: anchor } as CSSProperties}>
        {children(() => panel.current?.hidePopover())}
      </div>
    </>
  )
}

export const menuRow = 'block w-full border-l-[3px] py-1.5 pr-4 pl-3 text-left'
