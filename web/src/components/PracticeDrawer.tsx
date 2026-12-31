import { ChevronLeft, ChevronRight, CornerDownRight } from 'lucide-react'
import { Suspense, useLayoutEffect, useRef, useState } from 'react'
import { post } from '../lib/api'
import type { PracticeMachine } from '../lib/lessons'
import { preloaded } from '../lib/preload'
import { cue } from '../lib/sounds'
import ConfirmButton from './ConfirmButton'
import { Port } from './Ports'
import type { Typed } from './Terminal'
import { Button } from './ui'
import './practice.css'

const Terminal = preloaded(() => import('./Terminal'))

/** Tells practice.css how far down the window the drawer starts, so that an open one ends at the foot of the window. */
function useTop(open: boolean) {
  const drawer = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (!open) return
    const measure = () => drawer.current?.style.setProperty('--top', `${Math.max(0, drawer.current.getBoundingClientRect().top)}px`)
    measure()
    addEventListener('scroll', measure, { passive: true })
    addEventListener('resize', measure)
    return () => { removeEventListener('scroll', measure); removeEventListener('resize', measure) }
  }, [open])
  return drawer
}

/** Beside a command of the lesson: puts it on the command line and leaves Enter to the learner. */
export function TryIt({ line, type }: { line: string; type: (line: string) => void }) {
  return (
    <Button type="button" size="sm" variant="ghost" className="try-it shrink-0 px-2" onClick={() => type(line)}
      aria-label={`Try it: ${line}`} title="Puts the command in the practice terminal. Press Enter there to run it.">
      <CornerDownRight size={14} aria-hidden /> Try it
    </Button>
  )
}

/**
 * The lesson's own machine, in a drawer at its side. The port in its edge takes the cable from the lesson when it is pulled
 * open, and only then is the machine started. The look is in practice.css, with where it goes when there is no room beside.
 */
export default function PracticeDrawer({ id, machine, open, setOpen, typed }:
  { id: string; machine: PracticeMachine; open: boolean; setOpen: (open: boolean) => void; typed?: Typed }) {
  // Closed again, the terminal stays as it is behind the front.
  const [started, setStarted] = useState(open)
  if (open && !started) setStarted(true)
  // One that was open before the page was does not take the keyboard from the reader.
  const [quiet] = useState(open)
  const [session, setSession] = useState(0)
  const drawer = useTop(open)
  const names = Object.entries(machine.names)
  const pull = () => {
    if (!open) cue('plug')
    setOpen(!open)
  }

  return (
    <aside ref={drawer} className="drawer" aria-label="Practice" data-open={open || undefined}>
      <span className="drawer-port" aria-hidden><i /><Port state={open ? 'on' : 'off'} size={22} /></span>
      <div className="drawer-front">
        <button type="button" className="drawer-pull" aria-expanded={open} onClick={pull} title={open ? 'Close the practice terminal' : 'Open a terminal on a server for this lesson'}>
          {open ? <ChevronRight size={18} aria-hidden /> : <ChevronLeft size={18} aria-hidden />}
          <b>Practice</b>
          <span className="drawer-about">{open ? 'A server for this lesson' : 'Open a terminal'}</span>
        </button>
        {open && (
          <ConfirmButton key={id} size="sm" title="Start with a fresh server?" confirm="Start fresh" description="Everything you did on this one is gone. Your place in the lesson stays."
            action={async () => { await post(`/api/lessons/${id}/machine/fresh`, {}); setSession(session + 1) }}>
            Start fresh
          </ConfirmButton>
        )}
      </div>
      {started && (
        <div className="drawer-inside" hidden={!open}>
          {(names.length > 0 || machine.root || machine.passwords) && (
            <ul className="drawer-notes">
              {machine.root && <li>This lesson works as root. Type <code>sudo -i</code> first.</li>}
              {machine.passwords && <li>The password is <code>student</code>, and <code>redhat</code> for root.</li>}
              {names.map(([said, here]) => <li key={said}>The lesson’s <code>{said}</code> is <code>{here}</code> here.</li>)}
            </ul>
          )}
          <div className="min-h-0 flex-1">
            <Suspense fallback={<p className="delayed p-4 font-serif text-muted italic">Opening the terminal…</p>}>
              <Terminal key={session} attemptId={`lesson:${id}`} short quiet={quiet && session === 0} typed={typed} />
            </Suspense>
          </div>
        </div>
      )}
    </aside>
  )
}
