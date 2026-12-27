import { usePrefs } from '../lib/prefs'

/** Shown where a problem or investigation is started. The app reads the choice as it starts, and it is remembered. */
export function WritingChoice({ label = 'Require a written hypothesis and explanation' }: { label?: string }) {
  const { prefs, set } = usePrefs()
  return (
    <label className="flex gap-3 text-sm">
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
      <b>Checked: {what}.</b> What you write does not change the score. Write it anyway: it trains how you think, and
      with an AI model connected you can ask for comments on it afterwards.
    </p>
  )
}
