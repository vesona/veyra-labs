/**
 * The learner's own theme. They choose a few colors and everything else is worked out from them, so that words stay
 * readable whatever is chosen. A theme is one line of text, which is how it is saved, shared and changed by the AI:
 *
 *   name=Harbor; background=#0c2140; panel=#122b50; text=#edf4ff; linux=#63e2b2; windows=#74cdff; rocky=#e9aef2; operations=#ffc56e; strength=70; bar=filled
 *
 * The line is only ever read as data: colors are six hex digits and nothing else reaches the page. The server checks
 * the same shape (SettingsRegistry.cs).
 */
import { quietAccents, themes, type ThemeId } from './themes'

export const colorKeys = ['background', 'panel', 'text', 'linux', 'windows', 'rocky', 'operations'] as const
export type ColorKey = (typeof colorKeys)[number]
export type CustomTheme = Record<ColorKey, string> & {
  name: string
  /** How much of the system's color is in the names of the parts, 0 to 100. */
  strength: number
  /** Whether the whole top bar takes the system's color. */
  bar: 'filled' | 'plain'
}

export const NAME_LENGTH = 24
export const MOST_SAVED = 20

export const writeTheme = (t: CustomTheme) =>
  [`name=${cleanName(t.name)}`, ...colorKeys.map((k) => `${k}=${t[k]}`), `strength=${t.strength}`, `bar=${t.bar}`].join('; ')

export const cleanName = (name: string) => name.replace(/[;=\r\n]/g, ' ').slice(0, NAME_LENGTH).trim() || 'My theme'

/** The theme a line describes, or null. Every part must be there once, and nothing else. */
export function readTheme(line: string): CustomTheme | null {
  if (line.length > 400) return null
  const parts = new Map<string, string>()
  for (const part of line.trim().split(';')) {
    const [key, value, ...more] = part.split('=').map((s) => s.trim())
    if (value === undefined || more.length || parts.has(key)) return null
    parts.set(key, value)
  }
  const name = parts.get('name'), strength = Number(parts.get('strength')), bar = parts.get('bar')
  if (parts.size !== colorKeys.length + 3 || !name || name.length > NAME_LENGTH) return null
  if (!/^\d{1,3}$/.test(parts.get('strength') ?? '') || strength > 100 || (bar !== 'filled' && bar !== 'plain')) return null
  const colors = {} as Record<ColorKey, string>
  for (const key of colorKeys) {
    const color = parts.get(key)
    if (!color || !/^#[0-9a-f]{6}$/i.test(color)) return null
    colors[key] = color.toLowerCase()
  }
  return { ...colors, name, strength, bar }
}

export const readSaved = (text: string) => text.split('\n').map(readTheme).filter((t) => t !== null)

/** A built-in theme as a place to start from. */
export function startingFrom(id: ThemeId): CustomTheme {
  const t = themes[id]
  const [linux, windows, rocky, operations] = 'accents' in t ? t.accents : quietAccents[t.scheme]
  const colorful = 'bar' in t
  return {
    name: 'My theme', background: t.paper, panel: t.panel, text: t.ink, linux, windows, rocky, operations,
    strength: colorful ? 70 : 0, bar: colorful && t.bar === 'system' ? 'filled' : 'plain',
  }
}

// ---- Color arithmetic ----

type Rgb = [number, number, number]
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb
const hex = (c: number[]) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')}`
/** `share` of the first color, the rest of the second, as CSS color-mix does in sRGB. */
export const mix = (a: string, share: number, b: string) => hex(rgb(a).map((v, i) => v * share + rgb(b)[i] * (1 - share)))

function luminance(color: string) {
  const [r, g, b] = rgb(color).map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function contrast(a: string, b: string) {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (light + 0.05) / (dark + 0.05)
}

/** Hue in degrees, saturation and lightness 0 to 1. */
export function toHsl(color: string): [number, number, number] {
  const [r, g, b] = rgb(color).map((v) => v / 255)
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min
  if (!d) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}
export function fromHsl(h: number, s: number, l: number) {
  const a = s * Math.min(l, 1 - l)
  const channel = (n: number) => {
    const k = (n + h / 30) % 12
    return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))
  }
  return hex([channel(0), channel(8), channel(4)])
}

/** The color, moved toward `end` (white or black) only as far as it takes to stand out from every ground. */
function readable(color: string, grounds: string[], end: string, need = 4.5) {
  for (let step = 0; step <= 20; step++) {
    const tried = step ? mix(end, step / 20, color) : color
    if (grounds.every((g) => contrast(tried, g) >= need)) return tried
  }
  return end
}

// ---- The theme worked out ----

/** The darkest a light background and the lightest a dark one may be, so that words of the other kind can be read. */
const LIGHTEST_DARK = 0.06, DARKEST_LIGHT = 0.6

export const isDark = (color: string) => contrast(color, '#ffffff') > contrast(color, '#000000')

/** The nearest color to this one that is dark enough, or light enough, to be a ground. */
function ground(color: string, dark: boolean) {
  const [h, s] = toHsl(color)
  let [, , l] = toHsl(color)
  let tried = color
  while (dark ? luminance(tried) > LIGHTEST_DARK : luminance(tried) < DARKEST_LIGHT) {
    l += dark ? -0.02 : 0.02
    tried = fromHsl(h, s, Math.min(1, Math.max(0, l)))
  }
  return tried
}

export type Derived = {
  scheme: 'dark' | 'light'
  /** Custom properties for the page, as index.css names them. */
  vars: Record<string, string>
  terminal: Record<'background' | 'foreground' | 'black' | 'red' | 'green' | 'yellow' | 'blue' | 'magenta' | 'cyan' | 'white', string>
  /** Which version of the V mark can be seen on the bar, for each system. */
  mark: Record<'linux' | 'windows' | 'rocky' | 'operations', 'light' | 'dark'>
  /** What was changed from what was chosen, in words. */
  notes: string[]
}

const areas = ['linux', 'windows', 'rocky', 'operations'] as const
const areaNames = { linux: 'Linux', windows: 'Windows Server', rocky: 'Rocky Linux', operations: 'Operations' }

/** Every color of words for one amount of tint behind the names of the parts, or null if something cannot be read. */
function inWords(t: CustomTheme, grounds: string[], panel: string, tint: number, end: string, highContrast: boolean) {
  const headOf = (accent: string) => (tint ? mix(accent, tint / 100, panel) : grounds[grounds.length - 1])
  // The heads take their color from the accents, and the accents have to be read on the heads: settled in two rounds.
  const first = areas.map((a) => readable(t[a], grounds, end))
  const behindFirst = [...grounds, ...first.map(headOf)]
  const accents = first.map((accent) => readable(accent, behindFirst, end))
  const behind = [...grounds, ...accents.map(headOf)]
  const ink = readable(t.text, behind, end)
  const muted = readable(mix(ink, highContrast ? 0.9 : 0.7, grounds[0]), behind, end)
  const status = (end === '#ffffff' ? ['#86e28c', '#ffd25e', '#ffa08c'] : ['#1d642b', '#744800', '#a82510']).map((c) => readable(c, behind, end))
  const all = [ink, muted, ...accents, ...status]
  return all.every((color) => behind.every((g) => contrast(color, g) >= 4.5)) ? { ink, muted, accents, status } : null
}

export function deriveTheme(t: CustomTheme, highContrast = false): Derived {
  const notes: string[] = []
  const dark = isDark(t.background)
  const end = dark ? '#ffffff' : '#000000'
  const bg = ground(t.background, dark), panel = ground(t.panel, dark)
  if (bg !== t.background) notes.push(`The background was made ${dark ? 'darker' : 'lighter'}, so that words can be read on it.`)
  if (panel !== t.panel) notes.push(`The panels were made ${dark ? 'darker' : 'lighter'}, like the background.`)
  const sunk = mix(end, 0.05, panel)
  const grounds = [bg, panel, sunk]

  // The names of the parts have some of the system's color behind them: as much as was asked for, while every word on
  // them stays readable. With none, they are the sunk ground, which always works.
  let tint = Math.round(t.strength * 0.22)
  let words = inWords(t, grounds, panel, tint, end, highContrast)
  while (!words && tint > 0) words = inWords(t, grounds, panel, --tint, end, highContrast)
  const { ink, muted, accents, status } = words!
  if (ink !== t.text) notes.push(`The text was made ${dark ? 'lighter' : 'darker'}, so that it stays easy to read.`)
  areas.forEach((a, i) => { if (accents[i] !== t[a]) notes.push(`The ${areaNames[a]} color was made ${dark ? 'lighter' : 'darker'}, so that its words can be read.`) })
  const alike = (x: string, y: string) => Math.hypot(...rgb(x).map((v, i) => v - rgb(y)[i])) < 40
  if (accents.some((a, i) => accents.some((b, j) => j > i && alike(a, b)))) notes.push('Two system colors look alike. The name in the bar still says which one you are in.')

  const rule = highContrast ? ink : readable(mix(ink, 0.45, panel), [bg, panel], end, 3)
  const onAccent = dark ? mix(bg, 0.4, '#000000') : '#ffffff'

  // Night in the drawings, in the hue of the background.
  const [hue, saturation] = toHsl(bg)
  const night = (l: number) => fromHsl(hue, Math.min(saturation, 0.6), l)

  const terminalGround = dark ? mix(bg, 0.7, '#000000') : panel
  const ansi = (dark
    ? { black: '#6b7280', red: '#ff9d8c', green: '#7fe0a2', yellow: '#ffd25e', blue: '#7cc0ff', magenta: '#eeaef0', cyan: '#6fe0e0', white: '#d8dce6' }
    : { black: '#1d211c', red: '#9c2f1d', green: '#2a6a22', yellow: '#755200', blue: '#1f4f91', magenta: '#7a3672', cyan: '#12616a', white: '#5c615a' })
  for (const name of Object.keys(ansi) as (keyof typeof ansi)[]) ansi[name] = readable(ansi[name], [terminalGround], end, name === 'black' && dark ? 3 : 4.5)

  return {
    scheme: dark ? 'dark' : 'light',
    notes,
    terminal: { ...ansi, background: terminalGround, foreground: readable(ink, [terminalGround], end) },
    mark: Object.fromEntries(areas.map((a, i) => [a, isDark(t.bar === 'filled' ? accents[i] : panel) ? 'dark' : 'light'])) as Derived['mark'],
    vars: {
      '--bg': bg, '--surface': panel, '--sunk': sunk, '--ink': ink, '--muted': muted, '--rule': rule,
      '--line': highContrast ? mix(ink, 0.45, bg) : mix(ink, 0.16, panel),
      ...Object.fromEntries(areas.map((a, i) => [`--accent-${a}`, accents[i]])),
      '--on-accent': onAccent, '--good': status[0], '--warn': status[1], '--bad': status[2],
      '--head': tint ? `color-mix(in srgb, var(--accent) ${tint}%, var(--surface))` : 'var(--sunk)',
      '--night-sky': night(0.07), '--night-wall': night(0.16), '--night-wall2': night(0.21), '--night-edge': night(0.42),
      '--night-ground': night(0.32), '--night-hover': night(0.2), '--night-hover2': night(0.26), '--night-off': night(0.11),
      '--night-lit': '#ffc85a', '--night-ink': '#eef3fa', '--night-muted': night(0.75), '--night-cool': '#6fc3a8',
      '--night-dim': night(0.28), '--night-screen': night(0.1), '--night-net': night(0.48),
    },
  }
}
