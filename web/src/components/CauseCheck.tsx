import type { Debrief } from '../lib/api'
import { cn } from './ui'

export type CauseQuestion = { prompt: string; choices: string[] }

/** Naming the cause, asked before the review gives it away. The server marks it. */
export function CausePick({ question, chosen, onChoose }: { question: CauseQuestion; chosen: string | null; onChoose: (cause: string) => void }) {
  // Saying so costs less than a wrong pick, so there is no reason to guess.
  const options = [...question.choices.map((c) => ({ value: c, label: c })), { value: '', label: 'I am not sure' }]
  return (
    <fieldset className="appear mb-3">
      <legend className="reading mb-1 font-semibold">{question.prompt}</legend>
      {options.map((option) => (
        <label key={option.value} className={cn('-mx-3 flex cursor-pointer items-start gap-3 rounded-[3px] px-3 py-1.5 hover:bg-sunk')}>
          <input type="radio" name="cause" className="mt-1" checked={chosen === option.value} onChange={() => onChoose(option.value)} />
          <span className="min-w-0 flex-1 font-serif break-words">{option.label}</span>
        </label>
      ))}
    </fieldset>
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
