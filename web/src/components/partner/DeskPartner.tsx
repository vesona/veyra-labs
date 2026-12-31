import { Suspense, useRef, useState } from 'react'
import { preloaded } from '../../lib/preload'
import type { Explain } from './LabPartner'
import { usePicked } from './usePicked'
import { whereAmI } from './where'
import './partner.css'
import { Waiting } from '../ui'

const PartnerChat = preloaded(() => import('./PartnerChat'))

/** The lab partner as a program on a simulated desktop: the same chat, in one of its windows. */
export default function DeskPartner({ explain, explained }: {
  /** Words that something outside the chat asked to have put in the message box. */
  explain: Explain | null; explained: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const { picked, take } = usePicked(box)
  const [added, setAdded] = useState<Explain | null>(null)
  // Read from the address itself: a desktop is also tried on a page with no router, and leaving a page closes it.
  const { attemptId, lessonId, page } = whereAmI(window.location.pathname)
  return (
    <div ref={box} className="partner-app" data-own-keys>
      <Suspense fallback={<Waiting className="px-4 py-3">Loading…</Waiting>}>
        <PartnerChat attemptId={attemptId} lessonId={lessonId} page={page} open explain={explain ?? added} picked={picked?.text ?? ''}
          onExplained={() => { explained(); setAdded(null) }} onExplainPicked={() => { const text = take(); if (text) setAdded({ id: Date.now(), text }) }} />
      </Suspense>
    </div>
  )
}
