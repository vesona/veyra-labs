import { usePrefs } from '../lib/prefs'
import { boxed, cn } from './ui'

/** Shown where a problem or investigation is started. The app reads the choice as it starts, and it is remembered. */
export function WritingChoice({ label = 'Require a written hypothesis and explanation', plain }: { label?: string; /** Among other settings that share a frame. */ plain?: boolean }) {
  const { prefs, set } = usePrefs()
  return (
    <label className={plain ? 'flex items-center gap-2.5 font-semibold' : cn(boxed, 'w-fit')}>
      <input type="checkbox" checked={prefs.writing !== 'optional'} onChange={(e) => set({ writing: e.target.checked ? 'required' : 'optional' })} />
      <span>{label}</span>
    </label>
  )
}

/** What grading looks at, said once above the steps of an open exercise. */
export function WhatIsChecked({ what, noWriting, ticketNote }: { what: string; noWriting?: boolean; ticketNote?: boolean }) {
  if (noWriting) return <p className="note text-sm [--note:var(--line)]"><b>Checked: what you do on the server.</b> No writing is needed.</p>
  if (ticketNote) {
    return (
      <p className="note text-sm [--note:var(--line)]">
        <b>Checked: {what}.</b> The ticket note does not change the score. It is your record for the next person who
        gets this ticket, and writing it well is part of the job.
      </p>
    )
  }
  return (
    <p className="note text-sm [--note:var(--line)]">
      <b>Checked: {what}.</b> Your writing does not change the score. It trains how you think.
    </p>
  )
}
