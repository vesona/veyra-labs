import { usePrefs } from '../lib/prefs'
import { Field } from './ui'

export const timerOptions = [
  { value: 'on', label: 'On' },
  { value: 'hidden', label: 'Hidden, time still counts' },
  { value: 'off', label: 'Off, no time recorded' },
] as const

/**
 * The timer as one choice, over the two settings behind it. It is remembered. Off is fixed for a problem as it starts;
 * on and hidden apply at once.
 */
export function useTimerChoice() {
  const { prefs, set } = usePrefs()
  const value: (typeof timerOptions)[number]['value'] = !prefs.timeProblems ? 'off' : prefs.showTimer ? 'on' : 'hidden'
  const choose = (to: string) => set(to === 'off' ? { timeProblems: false } : { timeProblems: true, showTimer: to === 'on' })
  return [value, choose] as const
}

/** The choice as it shows where a problem or project is started. */
export default function TimerChoice() {
  const [value, choose] = useTimerChoice()
  return (
    <Field>
      Timer
      <select value={value} onChange={(e) => choose(e.target.value)}>
        {timerOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Field>
  )
}
