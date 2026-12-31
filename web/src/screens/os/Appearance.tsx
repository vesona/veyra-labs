/** The settings for how a desktop looks, for any system's set of wallpapers. */
import { usePrefs, type Prefs } from '../../lib/prefs'
import { settings } from '../../lib/settings'
import { ACCENTS, type Personal, type Wall } from './personal'

const shade = settings.find((s) => s.id === 'deskShade')!

export function Appearance({ walls, personal, change }: { walls: Wall[]; personal: Personal; change: (to: Partial<Personal>) => void }) {
  const { prefs, set } = usePrefs()
  return (
    <div className="os-settings">
      <div className="os-choices">
        <label>
          <span>Light or dark</span>
          <select value={prefs.deskShade} onChange={(e) => set({ deskShade: e.target.value as Prefs['deskShade'] })}>
            {/* This desktop has no styles: left alone, it keeps what was ticked on it. */}
            {shade.options!.map((o) => <option key={String(o.value)} value={String(o.value)}>{o.value === 'style' ? 'As this desktop has it' : o.label}</option>)}
          </select>
        </label>
      </div>
      <fieldset>
        <legend>Wallpaper</legend>
        {walls.map(({ id, name, Draw }) => (
          <label key={id} className="os-choice">
            <input type="radio" name="wall" checked={personal.wall === id} onChange={() => change({ wall: id })} />
            <span aria-hidden className="os-sample"><Draw /></span>{name}
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>Accent color</legend>
        {ACCENTS.map(([id, name]) => (
          <label key={id} className="os-choice">
            <input type="radio" name="accent" checked={personal.accent === id} onChange={() => change({ accent: id })} />
            <span aria-hidden className={`os-dot os-accent-${id}`} />{name}
          </label>
        ))}
      </fieldset>
      {prefs.deskShade === 'style' && <label className="os-switch"><input type="checkbox" checked={personal.dark} onChange={(e) => change({ dark: e.target.checked })} /> Dark windows</label>}
    </div>
  )
}
