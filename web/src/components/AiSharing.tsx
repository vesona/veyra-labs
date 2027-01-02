import { setSharing, useSharing } from '../lib/aiSharing'
import { Button, cn } from './ui'

/** The question asked once for each AI server that is not on this computer. */
export function SharingQuestion({ server, onAnswer, className }: { server: string; onAnswer?: () => void; className?: string }) {
  const answer = (allow: boolean) => { setSharing(server, allow); onAnswer?.() }
  return (
    <div role="group" aria-label="What your online AI may get" className={cn('text-sm', className)}>
      <p>Your AI is not on this computer. May it also get your terminal text, app records, pictures you add and what is on your screen? They go to {server}. Your questions are sent either way, with the ticket and hints of an open problem.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={() => answer(true)}>Allow</Button>
        <Button type="button" size="sm" variant="secondary" onClick={() => answer(false)}>Don’t send those</Button>
      </div>
    </div>
  )
}

/** The same answer as a box to tick, to change it later. */
export function SharingSwitch({ server, className }: { server: string; className?: string }) {
  const allowed = useSharing(server)
  return (
    <label className={cn('flex items-start gap-2 text-sm', className)}>
      <input type="checkbox" className="mt-0.5 shrink-0" checked={allowed === true} onChange={(e) => setSharing(server, e.target.checked)} />
      <span>Also send terminal text, app records, pictures you add and what is on my screen to {server}.</span>
    </label>
  )
}
