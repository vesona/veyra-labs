import { ChevronUp, CornerDownRight } from 'lucide-react'
import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react'
import { post } from '../lib/api'
import type { PracticeMachine } from '../lib/lessons'
import { lessonKey } from '../winserver/lessonKey'
import { preloaded } from '../lib/preload'
import { cue } from '../lib/sounds'
import ConfirmButton from './ConfirmButton'
import { Port } from './Ports'
import type { Typed } from './Terminal'
import { useCable } from './useCable'
import { Button, CloseX, Waiting } from './ui'
import './practice.css'

const Terminal = preloaded(() => import('./Terminal'))
const LessonServer = lazy(() => import('../winserver/LessonServer'))

/** Tells practice.css where the drawer starts and ends in the window, so that an open one fills it and slides under nothing. */
function useRoom(open: boolean) {
  const drawer = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const box = drawer.current
    if (!open || !box) return
    const measure = () => {
      box.style.setProperty('--top', `${box.getBoundingClientRect().top}px`)
      // At the end of the lesson the page below it comes into view, and the drawer ends above that.
      box.style.setProperty('--below', `${innerHeight - box.parentElement!.getBoundingClientRect().bottom}px`)
    }
    // A lesson shorter than the drawer gets its height from it, so another window size starts afresh.
    const resized = () => { box.style.removeProperty('--below'); measure() }
    resized()
    addEventListener('scroll', measure, { passive: true })
    addEventListener('resize', resized)
    return () => { removeEventListener('scroll', measure); removeEventListener('resize', resized) }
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
 * The lesson's own machine, in a drawer at its side. Without `machine` it is the simulated Windows Server, which runs in
 * the browser. The port in its edge takes the cable from the lesson when it is pulled
 * open, and only then is the machine started. The look is in practice.css, with where it goes when there is no room beside.
 */
export default function PracticeDrawer({ id, machine, pc, open, setOpen, typed }:
  { id: string; machine?: PracticeMachine; /** The simulated machine is a Windows PC and not the server. */ pc?: boolean; open: boolean; setOpen: (open: boolean) => void; typed?: Typed }) {
  // Closed again, the terminal stays as it is behind the front.
  const [started, setStarted] = useState(open)
  if (open && !started) setStarted(true)
  // One that was open before the page was does not take the keyboard from the reader.
  const [quiet] = useState(open)
  const [session, setSession] = useState(0)
  const drawer = useRoom(open)
  const joined = useCable(drawer, open)
  const names = Object.entries(machine?.names ?? {})
  const pull = () => {
    if (!open) cue('plug')
    setOpen(!open)
  }

  return (
    <aside ref={drawer} className="drawer" aria-label="Practice" data-open={open || undefined}>
      <span className="drawer-port" data-joined={joined || undefined} aria-hidden><i /><Port state={joined ? 'on' : 'off'} size={22} /></span>
      <div className="drawer-front">
        {open ? (
          <h2 className="drawer-title"><b>Practice</b><span className="drawer-about">{pc ? 'A PC' : 'A server'} for this lesson</span></h2>
        ) : (
          <button type="button" className="drawer-title drawer-pull" aria-expanded={false} onClick={pull} title={`Open a terminal on a ${pc ? 'PC' : 'server'} for this lesson`}>
            <ChevronUp size={18} aria-hidden />
            <b>Practice</b>
            <span className="drawer-about">Open the practice terminal</span>
          </button>
        )}
        {open && (
          <>
            <ConfirmButton key={id} size="sm" title="Start with a fresh server?" confirm="Start fresh" description="Everything you did on this one is gone. Your place in the lesson stays."
              action={async () => {
                if (machine) await post(`/api/lessons/${id}/machine/fresh`, {})
                else localStorage.removeItem(lessonKey(id))
                setSession(session + 1)
              }}>
              Start fresh
            </ConfirmButton>
            {/* Far from Start fresh: a slip between the two would wipe the server. */}
            <CloseX close={pull} label="Close the practice terminal" title="Close. The server stays as it is." className="ml-auto" />
          </>
        )}
      </div>
      {started && (
        <div className="drawer-inside" hidden={!open}>
          {machine ? (
            <>
              <ul className="drawer-notes">
                {machine.root && <li>This lesson works as root. Type <code>sudo -i</code> first.</li>}
                {machine.passwords && <li>The password is <code>student</code>, and <code>redhat</code> for root.</li>}
                {names.map(([said, here]) => <li key={said}>The lesson’s <code>{said}</code> is <code>{here}</code> here.</li>)}
                <li>Dates, sizes and ID numbers here differ from the lesson’s. That is normal.</li>
              </ul>
              <div className="min-h-0 flex-1">
                <Suspense fallback={<Waiting className="p-4">Opening the terminal…</Waiting>}>
                  <Terminal key={session} attemptId={`lesson:${id}`} short quiet={quiet && session === 0} typed={typed} />
                </Suspense>
              </div>
            </>
          ) : (
            <>
              <ul className="drawer-notes">
                <li>{pc ? 'A simulated Windows 11 PC named PRACTICE-PC, where you are signed in as alex' : 'A simulated Windows Server named DC01'}. Where the lesson says your computer, here it is this one.</li>
                <li>Names, addresses and dates on it are made up. Your own PC shows its own.</li>
                <li>The questions that ask you to guess what a command prints show another computer.</li>
              </ul>
              <div className="min-h-0 flex-1">
                <Suspense fallback={<Waiting className="p-4">Opening the terminal…</Waiting>}>
                  <LessonServer key={session} id={id} pc={pc} typed={typed} />
                </Suspense>
              </div>
            </>
          )}
        </div>
      )}
    </aside>
  )
}
