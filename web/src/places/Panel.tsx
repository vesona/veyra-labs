/**
 * The one dialog of the places: a panel over the room takes the keyboard when it appears, so a screen reader says what
 * came up and Tab starts in it, and gives the keyboard back when it goes. The room's own keys keep working.
 */
import { useEffect, useRef, type ReactNode } from 'react'
import { CloseX, cn } from '../components/ui'

export function Panel({ label, className, scrollsItself, close, children }: { label: string; className?: string; scrollsItself?: boolean; /** Puts an X at the top right. */ close?: () => void; children: ReactNode }) {
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    const panel = box.current!, before = document.activeElement
    if (!panel.contains(before)) panel.focus({ preventScroll: true })
    return () => {
      // Only when the focus went with the panel. If it has moved on, it is left where it is.
      if (document.activeElement === document.body && before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true })
    }
  }, [label])
  return <section ref={box} role="dialog" aria-label={label} tabIndex={-1} data-panel data-lenis-prevent={scrollsItself || undefined} className={cn('outline-none', close && '[&>h2]:pr-8', className)}>{close && <div className="sticky top-0 z-10 flex h-0 justify-end"><CloseX close={close} className="-mt-2 -mr-2 h-fit bg-surface" /></div>}{children}</section>
}
