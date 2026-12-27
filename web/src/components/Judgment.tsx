import { useState } from 'react'
import type { Debrief } from '../lib/api'
import { formatted } from './Debrief'
import { cn } from './ui'

type Call = NonNullable<Debrief['judgment']>[number]

/** One decision the fix alone does not settle. Choosing shows the reasoning. Nothing is scored or kept. */
function Decision({ call, name }: { call: Call; name: string }) {
  const [choice, setChoice] = useState('')
  // By text, so that the order stays put and the best one is not always in the same place.
  const options = [call.best, ...call.others].sort()
  return (
    <fieldset className="mt-4">
      <legend className="reading mb-1 font-semibold">{formatted(call.question)}</legend>
      {options.map((option) => (
        <label key={option} className={cn('-mx-3 flex cursor-pointer items-start gap-3 rounded-[3px] px-3 py-1.5 hover:bg-sunk', choice && option === call.best && 'text-good')}>
          <input type="radio" name={name} className="mt-1" checked={choice === option} onChange={() => setChoice(option)} />
          <span className="min-w-0 flex-1 font-serif break-words">{formatted(option)}</span>
          {choice && option === call.best && <span className="text-sm font-semibold">Best</span>}
        </label>
      ))}
      {choice && <p role="status" className={cn('note appear reading mt-2', choice === call.best ? '[--note:var(--good)]' : '[--note:var(--warn)]')}>{formatted(call.why)}</p>}
    </fieldset>
  )
}

export default function Judgment({ calls }: { calls: Call[] }) {
  return (
    <section>
      <h3 className="mt-7 font-serif text-lg font-semibold">Before you close it</h3>
      <p className="text-sm text-muted">Decisions the machine cannot check. Not scored.</p>
      {calls.map((call, i) => <Decision key={call.question} call={call} name={`judgment-${i}`} />)}
    </section>
  )
}
