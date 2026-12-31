import { useState } from 'react'
import type { Debrief } from '../lib/api'
import { formatted } from './Debrief'
import { Choice, Note, Title } from './ui'

type Call = NonNullable<Debrief['judgment']>[number]

/** One decision the fix alone does not settle. Choosing shows the reasoning. Nothing is scored or kept. */
function Decision({ call, name }: { call: Call; name: string }) {
  const [choice, setChoice] = useState('')
  // By text, so that the order stays put and the best one is not always in the same place.
  const options = [call.best, ...call.others].sort()
  return (
    <fieldset className="mt-4">
      <legend className="reading mb-2 font-semibold">{formatted(call.question)}</legend>
      {options.map((option) => (
        <Choice key={option} name={name} checked={choice === option} onChoose={() => setChoice(option)}
          state={choice && option === call.best ? 'right' : undefined} mark={choice && option === call.best && 'Best'}>{formatted(option)}</Choice>
      ))}
      {choice && <Note role="status" tone={choice === call.best ? 'good' : 'warn'} className="appear reading mt-2">{formatted(call.why)}</Note>}
    </fieldset>
  )
}

export default function Judgment({ calls }: { calls: Call[] }) {
  return (
    <section>
      <Title as="h3" size="sm" className="mt-7">Before you close it</Title>
      <p className="text-sm text-muted">Decisions the machine cannot check. Not scored.</p>
      {calls.map((call, i) => <Decision key={call.question} call={call} name={`judgment-${i}`} />)}
    </section>
  )
}
