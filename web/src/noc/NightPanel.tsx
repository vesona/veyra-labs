/** Tonight's change: the plan as written, and what can be done about it apart from the work itself. */
import { useState } from 'react'
import { Button } from '../components/ui'
import { changeOf, putBack, runChecks, saveCopy, WINDOW } from './night'
import type { Shift } from './shift'

const heading = 'mb-2 border-b border-line pb-1 text-xs font-semibold tracking-wider text-muted uppercase'

export default function NightPanel({ shift, clock, set }: { shift: Shift; clock: (minute: number) => string; set: (next: Shift) => void }) {
  const night = shift.night!, c = changeOf(night), over = shift.handover !== undefined
  return (
    <div className="mb-6">
      <h2 className={heading}>Tonight’s change</h2>
      <p className="font-semibold">{c.title}</p>
      <p className="mb-3 text-muted">{c.why} The window closes at {clock(WINDOW)}.</p>
      <ol className="mb-3 list-decimal pl-5">{c.steps.map((s) => <li key={s} className="py-0.5">{s}</li>)}</ol>
      <p className="mb-2">{c.goal}</p>
      <p className="mb-4 text-muted">If you cannot get it working in time, put things back as they were. That is a good result too.</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" disabled={over} onClick={() => set(saveCopy(shift))}>Save a copy of the configuration</Button>
        <Button variant="secondary" size="sm" disabled={over} onClick={() => set(runChecks(shift))}>Run the checks</Button>
        <Button variant="secondary" size="sm" disabled={over || !night.copy} onClick={() => set(putBack(shift))}>Put the saved copy back</Button>
      </div>
      <p className="mt-2 text-sm text-muted">{night.copy ? 'A copy of the switch’s configuration is saved. Leads are not part of it.' : 'No copy saved yet.'}</p>
    </div>
  )
}

export function FinishNight({ shift, finish }: { shift: Shift; finish: (claim: 'done' | 'back', note: string) => void }) {
  const [claim, setClaim] = useState<'done' | 'back'>()
  const [note, setNote] = useState('')
  const { checked, changedAt } = shift.night!
  return (
    <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); finish(claim!, note.trim()) }}>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 font-semibold">How did it go?</legend>
        <label className="flex items-center gap-2"><input type="radio" name="claim" checked={claim === 'done'} onChange={() => setClaim('done')} /> The change is done</label>
        <label className="flex items-center gap-2"><input type="radio" name="claim" checked={claim === 'back'} onChange={() => setClaim('back')} /> I put things back as they were</label>
      </fieldset>
      {(!checked.at || checked.at < changedAt) && <p className="text-warn">Something has changed since the checks were last run.</p>}
      <label className="flex flex-col gap-1">Note for the morning
        <textarea className="min-h-24 border border-rule bg-surface p-2" value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div><Button type="submit" disabled={!claim}>Finish and see the report</Button></div>
    </form>
  )
}
