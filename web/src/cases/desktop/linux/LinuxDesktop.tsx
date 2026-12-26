/** A simulated Linux server's desktop, over its attempt: the same machine as the terminal beside it. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Shell from '../../../screens/os/Shell'
import { useLinuxLook } from '../../../screens/os/linux/look'
import { ProblemLook } from '../../../screens/os/linux/problemLook'
import type { Attempt } from '../../../lib/api'
import { linuxApps, problemApps, type Problem } from './apps'
import { setOverlayHost } from '../../../lib/overlayHost'
import { usePrefs } from '../../../lib/prefs'
import { useKeySounds } from './keySounds'
// Part of the desktop's own download: a window that arrives late would blank the whole desktop while it loads.
import Brief from './Brief'
import { useMachine } from './machine'
import { useFileSearch } from './search'

type Props = {
  attempt: string; restarts?: number
  /** Windows and unsaved typing are still there another day. */
  lasting?: boolean
  /** A project's attempt, whose brief gets a window of its own, open beside the terminal at first. */
  brief?: Attempt
  problem?: Problem
  close: () => void
}

export default function LinuxDesktop(props: Props) {
  return <ProblemLook.Provider value={props.problem?.id}><Computer {...props} /></ProblemLook.Provider>
}

function Computer({ attempt, restarts = 0, lasting, brief, problem: job, close }: Props) {
  const { machine, problem } = useMachine(attempt, !job?.real && !job?.closed)
  const look = useLinuxLook()
  const box = useRef<HTMLDialogElement>(null)
  const { prefs } = usePrefs()
  useKeySounds(box, prefs.nightSound, prefs.nightVolume)
  // A modal dialog keeps the keyboard on the desktop and the page behind out of reach. It is shown before the desktop
  // measures itself, or the first window has no width to go by.
  useLayoutEffect(() => {
    box.current?.showModal()
    // Inside the desktop's own element, so dialogs take its colors.
    setOverlayHost(box.current!.querySelector<HTMLElement>('.os') ?? box.current)
    return () => setOverlayHost(null)
  }, [])
  // F2 goes to the ticket from anywhere, and from the ticket back to typing in the terminal.
  const [ask, setAsk] = useState<{ id: string }>()
  useEffect(() => {
    if (!job) return
    const press = (e: KeyboardEvent) => {
      if (e.key !== 'F2' || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
      // A question waiting for an answer keeps the keyboard.
      if (document.activeElement?.closest('[role="dialog"], [role="alertdialog"]')) return
      e.preventDefault()
      e.stopPropagation()
      const back = !!document.activeElement?.closest('[data-window=ticket]')
      setAsk({ id: back ? 'shell' : 'ticket' })
      if (back) window.setTimeout(() => box.current?.querySelector<HTMLElement>('[data-window=shell] .desk-tab:not([hidden]) .xterm-helper-textarea, [data-window=shell] .xterm-helper-textarea')?.focus(), 80)
    }
    window.addEventListener('keydown', press, true)
    return () => window.removeEventListener('keydown', press, true)
  }, [!!job]) // eslint-disable-line react-hooks/exhaustive-deps
  const search = useFileSearch(attempt, `${attempt}#${restarts}`, lasting || !!job, machine?.fileStamp)
  const down = machine?.units.filter((u) => u.active === 'failed').length
  return (
    <dialog ref={box} aria-label="Desktop" className="m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-transparent p-0"
      onCancel={(e) => { e.preventDefault(); close() }}
      // Menus and pop-ups stop their own Escape before it gets here. What has the keyboard to itself gives it back first.
      onKeyDownCapture={(e) => { if (e.key === 'Escape') e.preventDefault() }}
      onKeyDown={(e) => {
        // Escape on a dialog drawn over the desktop closes that dialog only.
        if (e.key !== 'Escape' || (e.target as HTMLElement).closest('[role="dialog"], [role="alertdialog"]')) return
        if ((e.target as HTMLElement).closest('[data-own-keys]')) box.current!.querySelector<HTMLElement>('.os')!.focus()
        else close()
      }}>
      <Shell fromPage desk={`linux:${attempt}`} ask={ask} lasting={lasting || !!job} close={close} {...look}
        name={job ? 'workstation' : machine?.name ?? 'veyra-sim'}
        note={job ? `connected to ${job.server}` : down ? `${down} failed ${down === 1 ? 'service' : 'services'}` : machine?.system ?? ''}
        search={job?.real || job?.closed ? undefined : search} apps={job ? problemApps(attempt, restarts, job) : linuxApps(attempt, restarts, lasting, brief && <Brief attempt={brief} />)}
        first={job ? ['ticket', 'shell'] : brief ? ['brief', 'shell'] : 'shell'}
        network={job?.real ? undefined : { fault: problem && 'Veyra Labs is not answering', open: 'settings' }} />
    </dialog>
  )
}
