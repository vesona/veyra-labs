import { useState } from 'react'
import { post, useApi, type Attempt, type Debrief } from '../lib/api'
import { Alert, Button, cn } from './ui'

type CauseQuestion = { prompt: string; choices: string[] }

/** Naming the cause, once the work is checked and before the review gives it away. The server marks it. */
export function CauseAsk({ attemptId, onAnswered }: { attemptId: string; onAnswered: (attempt: Attempt) => void }) {
  const { data: question, error } = useApi<CauseQuestion>(`/api/attempts/${attemptId}/cause`)
  const [chosen, setChosen] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  if (!question) return <Alert>{error}</Alert>
  const send = async () => {
    setBusy(true)
    setFailure('')
    try {
      onAnswered(await post<Attempt>(`/api/attempts/${attemptId}/cause`, { cause: chosen }))
    } catch (e) {
      setFailure((e as Error).message)
      setBusy(false)
    }
  }
  // Saying so costs less than a wrong pick, so there is no reason to guess.
  const options = [...question.choices.map((c) => ({ value: c, label: c })), { value: '', label: 'I am not sure' }]
  return (
    <div className="appear mt-6">
      <p className="mb-3 text-muted">Your work is checked. One question before the review.</p>
      <fieldset className="mb-3">
        <legend className="reading mb-1 font-semibold">{question.prompt}</legend>
        {options.map((option) => (
          <label key={option.value} className={cn('-mx-3 flex cursor-pointer items-start gap-3 rounded-[3px] px-3 py-1.5 hover:bg-sunk')}>
            <input type="radio" name="cause" className="mt-1" checked={chosen === option.value} onChange={() => setChosen(option.value)} />
            <span className="min-w-0 flex-1 font-serif break-words">{option.label}</span>
          </label>
        ))}
      </fieldset>
      <Button disabled={busy || chosen === null} onClick={send}>See the review</Button>
      <Alert>{failure}</Alert>
    </div>
  )
}

export function CauseMarked({ result }: { result: NonNullable<Debrief['cause']> }) {
  return (
    <p className={cn('note reading mt-2', result.right ? '[--note:var(--good)]' : '[--note:var(--warn)]')}>
      {result.right ? 'You named the cause: ' : result.chosen ? `You picked "${result.chosen}". The cause: ` : 'You were not sure. The cause: '}
      {result.answer}.
    </p>
  )
}
