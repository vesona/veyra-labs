import { Check, TriangleAlert, X } from 'lucide-react'
import { useId, useState, type ChangeEvent } from 'react'
import {
  MOST_SAVED, NAME_LENGTH, cleanName, deriveTheme, fromHsl, isDark, readSaved, readTheme, startingFrom, toHsl, writeTheme,
  type ColorKey, type CustomTheme,
} from '../lib/customTheme'
import { usePrefs } from '../lib/prefs'
import { themeIds, themes, type ThemeId } from '../lib/themes'
import CopyButton from './CopyButton'
import { Choice } from './settings'
import { Button } from './ui'

const systemColors: [ColorKey, string][] = [['linux', 'Linux'], ['windows', 'Windows Server'], ['rocky', 'Rocky Linux'], ['operations', 'Operations']]

/** The same theme with its grounds and text turned light or dark, each keeping its hue. */
function turned(t: CustomTheme, dark: boolean): CustomTheme {
  const at = (color: string, lightness: number) => { const [h, s] = toHsl(color); return fromHsl(h, s, lightness) }
  return { ...t, background: at(t.background, dark ? 0.11 : 0.93), panel: at(t.panel, dark ? 0.15 : 0.98), text: at(t.text, dark ? 0.93 : 0.12) }
}

/** Moves the background's hue, color or brightness, and the panels with it. */
function withGround(t: CustomTheme, part: 0 | 1 | 2, value: number): CustomTheme {
  const background = toHsl(t.background), panel = toHsl(t.panel)
  // A gray has no hue of its own to move, so it is given a little color first.
  if (part === 0 && background[1] < 0.15) background[1] = panel[1] = 0.3
  if (part === 2) panel[2] = Math.min(1, Math.max(0, panel[2] + value - background[2]))
  else panel[part] = value
  background[part] = value
  return { ...t, background: fromHsl(...background), panel: fromHsl(...panel) }
}

/** Makes a theme of one's own. Every change shows on the whole page at once and is kept. */
export default function ThemeEditor() {
  const { prefs, theme, set } = usePrefs()
  const current = theme === 'custom' ? readTheme(prefs.customTheme) : null
  const saved = readSaved(prefs.savedThemes)
  // What "Undo changes" goes back to: the theme as it was last started, loaded or saved.
  const [origin, setOrigin] = useState(current)
  const [message, setMessage] = useState('')
  // What is being typed as the name: it may be empty or end in a space for a moment, which a saved name may not.
  const [naming, setNaming] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const codeBox = useId()

  const show = (t: CustomTheme) => set({ theme: 'custom', customTheme: writeTheme(t) })
  const open = (t: CustomTheme, said = '') => { setOrigin(t); show(t); setMessage(said) }
  const keep = (list: CustomTheme[]) => set({ savedThemes: list.map(writeTheme).join('\n') })
  const change = (patch: Partial<CustomTheme>) => { setMessage(''); if (current) show({ ...current, ...patch }) }

  const save = () => {
    if (!current) return
    const t = { ...current, name: cleanName(current.name) }
    const others = saved.filter((s) => s.name !== t.name)
    if (others.length >= MOST_SAVED) return setMessage(`You can save ${MOST_SAVED} themes. Delete one first.`)
    keep([...others, t])
    open(t, `Saved “${t.name}”.`)
  }
  const load = (text: string) => {
    const t = readTheme(text)
    if (!t) return setMessage('That is not a theme. Paste the whole line, from “name=” to the end.')
    setCode('')
    open(t, `Loaded “${t.name}”. Save it to keep it in your list.`)
  }
  const loadFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) load(file.size < 1000 ? await file.text() : '')
  }
  const saveFile = (t: CustomTheme) => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([writeTheme(t)], { type: 'text/plain' }))
    link.download = `${t.name}.veyra-theme.txt`
    link.click()
    URL.revokeObjectURL(link.href)
  }

  const startFrom = (
    <label className="block max-w-56 text-sm font-semibold">Start from
      <select className="mt-1 font-normal" value="" onChange={(e) => open({ ...startingFrom(e.target.value as ThemeId), name: current?.name ?? 'My theme' })}>
        <option value="" disabled>Choose a theme</option>
        {themeIds.map((id) => <option key={id} value={id}>{themes[id].name}</option>)}
      </select>
    </label>
  )

  return (
    <div className="space-y-4">
      {!current && (
        <div className="flex flex-wrap items-end gap-3">
          <Button onClick={() => open(startingFrom(theme as ThemeId))}>Make your own</Button>
          {startFrom}
        </div>
      )}
      {saved.length > 0 && (
        <div>
          <h3 className="mb-1.5 text-sm font-semibold">Saved themes</h3>
          <ul className="flex flex-wrap gap-2">
            {saved.map((t) => (
              <li key={t.name} className="flex items-center gap-1 border border-line pl-2">
                <span aria-hidden className="h-3 w-3" style={{ background: t.background }} />
                <span aria-hidden className="h-3 w-3" style={{ background: t.linux }} />
                <Button variant="ghost" size="sm" onClick={() => open(t)}>{t.name}</Button>
                <Button variant="ghost" size="sm" aria-label={`Delete ${t.name}`} onClick={() => { keep(saved.filter((s) => s.name !== t.name)); setMessage(`Deleted “${t.name}”.`) }}><X size={14} aria-hidden /></Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {current && (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <label className="block min-w-40 flex-1 text-sm font-semibold sm:max-w-56">Name
              <input className="mt-1 font-normal" maxLength={NAME_LENGTH} value={naming ?? current.name} onBlur={() => setNaming(null)}
                onChange={(e) => { const typed = e.target.value.replace(/[;=]/g, ''); setNaming(typed); if (typed.trim()) change({ name: typed }) }} />
            </label>
            {startFrom}
          </div>

          <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
            <div className="space-y-3">
              <Choice legend="Light or dark" value={isDark(current.background) ? 'dark' : 'light'} onChange={(to) => change(turned(current, to === 'dark'))}
                options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }]} />
              <Slider label="Background hue" value={Math.round(toHsl(current.background)[0])} max={359}
                onChange={(v) => change(withGround(current, 0, v))} />
              <Slider label="Background color" value={Math.round(toHsl(current.background)[1] * 100)} unit="%"
                onChange={(v) => change(withGround(current, 1, v / 100))} />
              <Slider label="Background brightness" value={Math.round(toHsl(current.background)[2] * 100)} unit="%"
                onChange={(v) => change(withGround(current, 2, v / 100))} />
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                <Color label="Background" value={current.background} onChange={(background) => change({ background })} />
                <Color label="Panels" value={current.panel} onChange={(panel) => change({ panel })} />
                <Color label="Text" value={current.text} onChange={(text) => change({ text })} />
              </div>
            </div>
            <div className="space-y-3">
              <fieldset>
                <legend className="mb-1.5 text-sm font-semibold">A color for each system</legend>
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  {systemColors.map(([key, label]) => <Color key={key} label={label} value={current[key]} onChange={(v) => change({ [key]: v })} />)}
                </div>
              </fieldset>
              <Slider label="System color in headings" value={current.strength} unit="%" onChange={(strength) => change({ strength })} />
              <Choice legend="Top bar" value={current.bar} onChange={(bar) => change({ bar })}
                options={[{ value: 'filled', label: 'In the system color' }, { value: 'plain', label: 'Plain' }]} />
              <Sample theme={current} />
            </div>
          </div>

          <div role="status" className="space-y-1 text-sm empty:hidden">
            {deriveTheme(current).notes.map((note) => <p key={note} className="note">{note}</p>)}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={save}>Save</Button>
            <Button variant="secondary" disabled={!origin || writeTheme(origin) === writeTheme(current)} onClick={() => origin && show(origin)}>Undo changes</Button>
            <Button variant="ghost" onClick={() => saveFile(current)}>Save as a file</Button>
          </div>
          <div className="flex items-end gap-2">
            <label className="min-w-0 flex-1 text-sm font-semibold">To share it, copy this line
              <input readOnly className="mt-1 font-mono font-normal" value={writeTheme(current)} onFocus={(e) => e.target.select()} />
            </label>
            <CopyButton text={writeTheme(current)} what="the theme" />
          </div>
        </>
      )}
      <div className="space-y-2">
        <label htmlFor={codeBox} className="block text-sm font-semibold">Add a theme someone shared</label>
        <div className="flex flex-wrap items-center gap-2">
          <input id={codeBox} className="min-w-0 flex-1 font-mono" placeholder="name=…; background=#…" value={code} onChange={(e) => setCode(e.target.value)} />
          <Button variant="secondary" disabled={!code.trim()} onClick={() => load(code)}>Add</Button>
          <label className="link cursor-pointer text-sm has-focus-visible:outline-2 has-focus-visible:outline-accent">
            Open a file
            <input type="file" accept=".txt,text/plain" className="sr-only" onChange={(e) => void loadFile(e)} />
          </label>
        </div>
      </div>
      <p role="status" className="text-sm empty:hidden">{message}</p>
    </div>
  )
}

function Slider({ label, value, max = 100, unit = '', onChange }: { label: string; value: number; max?: number; unit?: string; onChange: (value: number) => void }) {
  return (
    <label className="block text-sm font-semibold">
      <span className="flex justify-between gap-3">{label}<span className="font-normal text-muted tabular-nums" aria-hidden>{value}{unit}</span></span>
      <input type="range" min={0} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  )
}

const Color = ({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) => (
  <label className="flex items-center gap-2 text-sm font-semibold">
    <input type="color" value={value} onChange={(e) => onChange(e.target.value)} />{label}
  </label>
)

/** What the choices give, close to the controls: words, a button, the three marks and a terminal. */
function Sample({ theme }: { theme: CustomTheme }) {
  const { terminal } = deriveTheme(theme)
  return (
    <figure className="panel">
      <figcaption className="panel-head font-serif font-semibold">How it reads</figcaption>
      <div className="panel-body space-y-2">
        <p>Words to read, <span className="text-muted">quieter words</span> and <span className="link">a link</span>.</p>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 font-semibold">
          <span className="bg-accent px-3 py-1 text-on-accent">Button</span>
          <span className="flex items-center gap-1 text-good"><Check size={15} aria-hidden />Right</span>
          <span className="flex items-center gap-1 text-warn"><TriangleAlert size={15} aria-hidden />Warning</span>
          <span className="flex items-center gap-1 text-bad"><X size={15} aria-hidden />Wrong</span>
        </p>
        <p className="p-2 font-mono text-sm" style={{ background: terminal.background, color: terminal.foreground }}>
          <span style={{ color: terminal.green }}>student@server</span>:<span style={{ color: terminal.blue }}>~</span>$ ls
        </p>
      </div>
    </figure>
  )
}
