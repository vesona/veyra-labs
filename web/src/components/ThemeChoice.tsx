import { useId } from 'react'
import { quietAccents, themeIds, themes, type ActiveTheme, type ThemeId } from '../lib/themes'
import { cn } from './ui'

/** The themes of one kind, each drawn small: the bar, a part of a page, the system colors and a terminal. */
export default function ThemeChoice({ legend, scheme, value, onChange }:
  { legend: string; scheme: 'light' | 'dark'; value: ActiveTheme; onChange: (id: ThemeId) => void }) {
  const name = useId()
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold">{legend}</legend>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2">
        {themeIds.filter((id) => themes[id].scheme === scheme).map((id) => (
          <label key={id} className={cn(
            'relative block cursor-pointer rounded-[3px] border p-1 text-[0.9375rem] transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent',
            id === value ? 'border-ink bg-sunk font-semibold' : 'border-line text-muted hover:border-rule hover:text-ink')}>
            <input type="radio" className="sr-only" name={name} checked={id === value} onChange={() => onChange(id)} />
            <Miniature id={id} />
            <span className="block px-1 pt-1">{themes[id].name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

function Miniature({ id }: { id: ThemeId }) {
  const t = themes[id]
  const accents = 'accents' in t ? t.accents : quietAccents[t.scheme]
  const bar = !('bar' in t) ? t.paper : t.bar === 'system' ? accents[0] : t.bar
  const terminal = 'terminal' in t ? t.terminal : { background: t.scheme === 'dark' ? t.paper : t.sunk, green: accents[0] }
  return (
    <svg viewBox="0 0 120 66" aria-hidden className="block w-full">
      <path fill={t.paper} d="M0 0h120v66H0z" />
      <path fill={bar} d="M0 0h120v12H0z" />
      {accents.map((c, i) => <path key={c} fill={c} d={`M${66 + i * 13} 4h9v5h-9z`} />)}
      <path fill={t.ink} opacity="0.55" d="M6 5h26v3H6z" />
      <path fill={'head' in t ? t.head : t.sunk} d="M6 17h62v10H6z" />
      <path fill={accents[0]} d={`M6 17h${'head' in t ? 62 : 16}v2H6z`} />
      <path fill={t.ink} d="M10 22h30v2.5H10zM6 33h56v2H6zM6 39h48v2H6zM6 45h52v2H6z" />
      <path fill={accents[0]} d="M6 53h28v8H6z" />
      <path fill={terminal.background} stroke={t.ink} strokeOpacity="0.25" d="M74 17h40v44H74z" />
      <path fill={terminal.green} d="M79 23h6v2.5h-6zM79 37h6v2.5h-6z" />
      <path fill={t.ink} d="M88 23h18v2.5H88zM79 30h26v2.5H79zM88 37h12v2.5H88z" />
    </svg>
  )
}
