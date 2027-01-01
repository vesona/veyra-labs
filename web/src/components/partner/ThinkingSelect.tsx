import { useCapabilities } from '../../lib/studio'
import { Hint } from '../disclosure'

const THINKING = [['off', 'Off'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]

/** How much the model thinks. What the model does not offer is greyed out, with the reason under it. */
export default function ThinkingSelect({ id, model, value, onChange }: { id: string; model: string; value: string; onChange: (value: string) => void }) {
  const { data, error } = useCapabilities(model)
  const choices = data?.choices ?? []
  const note = error ? 'The AI server did not answer, so it is not known what the model offers.'
    : data?.note || (choices.length > 0 && choices.length < THINKING.length ? 'This model does not offer the grayed out choices.' : '')
  const kept = !!data && value !== 'default' && !choices.includes(value)
  return (
    <div>
      <label htmlFor={id} className="font-semibold">Thinking</label><Hint about="thinking">How much the model thinks before it answers. More can give better answers, but is slower, and an online service charges for it. Short answers from the lab partner always think the least.</Hint>
      <select id={id} className="mt-1 block disabled:opacity-60" value={value} disabled={!choices.length && value === 'default'} onChange={(e) => onChange(e.target.value)}>
        <option value="default">Model’s own</option>
        {THINKING.map(([option, label]) => <option key={option} value={option} disabled={!choices.includes(option)}>{label}</option>)}
      </select>
      {(note || kept) && <p className="mt-1 text-sm text-muted">{note}{kept && ' Your choice is kept for models that offer it.'}</p>}
    </div>
  )
}
