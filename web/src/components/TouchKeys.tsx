import type { Terminal } from '@xterm/xterm'
import { useEffect, type RefObject } from 'react'
import { cn } from './ui'

/** The keys an on-screen keyboard leaves out, and what each one sends to the shell. */
const KEYS = [['Esc', '\x1b'], ['Tab', '\t'], ['↑', '\x1b[A'], ['↓', '\x1b[B'], ['←', '\x1b[D'], ['→', '\x1b[C'], ['Ctrl+C', '\x03']] as const

/**
 * A row of keys under the terminal for a tablet or phone. It also keeps the terminal in view while the on-screen
 * keyboard covers part of the page. `ctrl` turns the next letter typed into its Ctrl key.
 */
export function TouchKeys({ term, frame, ctrl, setCtrl, bar }: {
  term: RefObject<Terminal | null>; frame: RefObject<HTMLDivElement | null>; ctrl: boolean; setCtrl: (on: boolean) => void; bar: string
}) {
  useEffect(() => {
    const seen = window.visualViewport
    if (!seen) return
    let timer = 0
    const fit = () => {
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        const box = frame.current
        if (!box) return
        const typing = box.contains(document.activeElement)
        // No taller than what can be seen, then scrolled so that the line being typed is in it.
        box.style.maxHeight = typing ? `${seen.height}px` : ''
        if (typing) box.scrollIntoView({ block: 'end' })
      }, 150)
    }
    seen.addEventListener('resize', fit)
    const box = frame.current
    box?.addEventListener('focusin', fit)
    return () => { clearTimeout(timer); seen.removeEventListener('resize', fit); box?.removeEventListener('focusin', fit) }
  }, [frame])

  const key = 'min-h-10 min-w-11 flex-1 cursor-pointer border border-current/30 px-0.5 active:bg-current/20 max-sm:text-xs'
  return (
    // A press here must not take the focus, which would put the keyboard away.
    <div role="group" aria-label="Terminal keys" className={cn('flex flex-wrap gap-1 border-t px-1 py-1 font-mono text-sm', bar)} onPointerDown={(e) => e.preventDefault()}>
      <button type="button" aria-pressed={ctrl} className={cn(key, ctrl && 'bg-current/25 font-bold')} onClick={() => { setCtrl(!ctrl); term.current?.focus() }}>Ctrl</button>
      {KEYS.map(([name, sends]) => (
        <button key={name} type="button" className={key} onClick={() => term.current?.input(sends)}>{name}</button>
      ))}
    </div>
  )
}
