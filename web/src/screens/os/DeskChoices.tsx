/** The desktop's settings, on the desktop: the same ones as on the Settings pages, read from the same list. */
import type { Prefs } from '../../lib/prefs'
import { settings } from '../../lib/settings'
import { useDeskPrefs } from './linux/problemLook'

const chosen = settings.filter((s) => s.group === 'Simulated desktop')

export function DeskChoices() {
  const { prefs, set, reset } = useDeskPrefs()
  const short = (name: string) => name.replace(/^Desktop /, '').replace(/^./, (first) => first.toUpperCase())
  return (
    <div className="os-choices">
      {chosen.filter((s) => s.type === 'choice').map((s) => (
        <label key={s.id}>
          <span>{short(s.name)}</span>
          <select aria-label={short(s.name)} value={String(prefs[s.id as keyof Prefs])} onChange={(e) => set({ [s.id]: s.options!.find((o) => String(o.value) === e.target.value)!.value })}>
            {s.options!.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.label}</option>)}
          </select>
        </label>
      ))}
      <button type="button" className="os-btn" onClick={() => reset(Object.fromEntries(chosen.map((s) => [s.id, s.default])))}>Reset the desktop</button>
    </div>
  )
}
