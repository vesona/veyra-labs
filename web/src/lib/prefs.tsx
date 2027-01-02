import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { request } from './api'
import { prefsSync } from './prefsSync'
import { applyCursor } from './cursor'
import { settings } from './settings'
import { onAsked, setFeel, type Feel } from '../places/feel'
import type { Button } from '../places/pad/buttons'
import { copy } from './copy'
import { themes, type ActiveTheme, type ThemeId } from './themes'
import { deriveTheme, readTheme, startingFrom } from './customTheme'
import { carried } from './carried'
import { useKeySounds } from './keySounds'
import { setSounds } from './sounds'

export type Prefs = {
  /** Saved choices from before the newer themes keep their meaning: 'dark' is Night and 'light' is Paper. */
  theme: ActiveTheme | 'system'
  /** The theme the learner made, as one line (customTheme.ts), and those they saved, a line each. */
  customTheme: string
  savedThemes: string
  /** Which themes "match my system" switches between. */
  lightTheme: ThemeId
  darkTheme: ThemeId
  /** The first three are stored under their original names: aurora is Pine, ocean is Ink blue, ember is Rust. */
  accent: 'aurora' | 'ocean' | 'ember' | 'ochre' | 'slate'
  highContrast: boolean
  textSize: 'small' | 'standard' | 'large' | 'larger'
  readingFace: 'serif' | 'sans'
  lineSpacing: 'compact' | 'standard' | 'relaxed'
  worksheetSide: 'left' | 'right'
  worksheetWidth: 'narrow' | 'standard' | 'wide'
  showTimer: boolean
  /** Off means a problem started now has no clock and records no time. */
  timeProblems: boolean
  /** The simulated desktops, described in settings.json and resolved in screens/os/choices.ts. */
  deskStyle: string
  deskShade: 'style' | 'system' | 'light' | 'dark'
  deskAccent: string
  deskWallpaper: string
  deskDock: 'style' | 'bottom' | 'left' | 'panel'
  deskDockSize: 'style' | 'small' | 'medium' | 'large'
  deskPins: string
  deskMotion: string
  deskClock: 'system' | '24' | '12'
  deskTextSize: number
  deskProblemLook: 'varied' | 'mine'
  terminalColours: 'theme' | 'dark' | 'light' | 'contrast'
  terminalFontSize: number
  terminalCursor: 'block' | 'bar' | 'underline'
  terminalBlink: boolean
  /** The faint preview of what Tab would fill in, on the simulated server. */
  terminalSuggestions: boolean
  terminalScrollback: number
  reduceMotion: boolean
  /** Read by the app when it starts: off removes the program from before the last update. */
  keepPreviousVersion: boolean
  celebrations: boolean
  sound: boolean
  typingSound: boolean
  appSounds: boolean
  /** Which main tabs show, and their order as ids separated by spaces. Settings always shows, last. */
  tabToday: boolean
  tabPlaces: boolean
  tabLearn: boolean
  tabProblems: boolean
  tabProjects: boolean
  tabSoc: boolean
  tabSkills: boolean
  tabOrder: string
  pointer: 'lab' | 'system'
  scrolling: 'smooth' | 'native'
  scrollFeel: 'light' | 'medium' | 'heavy'
  backToTop: boolean
  /** How the next SOC shift is made. */
  socCompanies: number
  socMix: 'fewer' | 'some' | 'more'
  socHardest: 1 | 2 | 3
  /** The longest queue, or 0 for every alert. */
  socAlerts: number
  socHints: boolean
  socGuidance: boolean
  /** Cases left out, as their ids separated by spaces. */
  socSkip: string
  /** Whether SOC pages offer help from the loaded model. */
  socAi: boolean
  /** Which operating system the app is about. The server lists only its content. */
  system: string
  /** Whether a problem started now asks for a hypothesis and an explanation. */
  writing: 'required' | 'optional'
  /** Each of these is described in settings.json, with what it may be. */
  startPage: 'today' | 'learn' | 'problems' | 'projects' | 'soc' | 'progress' | 'night'
  findShortcut: 'k' | 'p' | 'off'
  partnerShortcut: 'j' | '.' | 'off'
  terminalLineHeight: number
  problemLevel: number
  /** The RHCSA study plan, as year-month-day. Empty when not set. */
  studyStart: string
  examDate: string
  studyHours: number
  studyDays: number
  studyReview: boolean
  studyReviewDays: number
  hideSolved: boolean
  /** The two optional lists on Today. */
  todayChoices: boolean
  todayReview: boolean
  linuxPlan: boolean
  questionsPerSet: number
  aiAutoConnect: boolean
  partnerHolds: boolean
  aiSuccinct: boolean
  aiHistory: number
  partnerButton: boolean
  askAboutSelection: boolean
  notices: 'all' | 'failures' | 'none'
  /** The night office as a 3D scene, or the same servers as a list. `flat` is kept to send old choices to Places. */
  nightView: 'scene' | 'flat' | 'plain'
  /** How much the 3D office draws; auto steps down while frames are slow. */
  nightQuality: 'auto' | 'high' | 'medium' | 'low'
  nightFps: boolean
  /** The most pictures a second the 3D places draw. */
  frameCap: 'off' | '30' | '60' | '120'
  /** Spreads mouse movement evenly over the frames it covers. */
  evenMouse: boolean
  /** Where the 3D office opens: on foot at the door, the map, or a room. */
  nightStart: 'start' | 'overview' | 'office' | 'servers' | 'reception' | 'desk' | 'window'
  nightSound: boolean
  nightVolume: number
  nightMusic: boolean
  nightMusicVolume: number
  /** Times the usual speed of turning with the mouse, and of walking. */
  nightLook: number
  nightWalk: number
  /** The rest of what the 3D places read, described in settings.json. */
  invertLook: boolean
  fieldOfView: number
  keyForward: string
  keyBack: string
  keyLeft: string
  keyRight: string
  keyUse: string
  keyThrow: string
  keyPhone: string
  keyHint: string
  keyCheck: string
  keyRun: string
  keyTask: string
  keyMusic: string
  keyLarge: string
  keyFull: string
  /** A game controller in the 3D places. */
  padOn: boolean
  padLook: number
  padPointer: number
  padUse: Button
  padThrow: Button
  padPhone: Button
  padNotebook: Button
  padTask: Button
  padHint: Button
  padCheck: Button
  padMusic: Button
  padRun: Button
  padFull: Button
  placeShadows: boolean
  brightness: number
  crosshair: boolean
  aimOutline: boolean
  roomVolume: number
  callVolume: number
  /** Where the work phone stands along the bottom: 0 left, 100 right. */
  phoneAt: number
  phoneLarge: boolean
  incidentPace: 'calm' | 'normal' | 'fast'
  jobEnds?: boolean
  pauseHidden: boolean
  placeHints: boolean
  /** Whether the night office answers back: a second ticket for a server taken down, and fixes that do not last. */
  consequences: 'on' | 'off'
  version: number
}

// The defaults are the registry's. The cases left out of SOC shifts are a list, chosen on their own page.
export const defaults = {
  ...Object.fromEntries(settings.filter((s) => !s.store).map((s) => [s.id, s.default])),
  socSkip: '', version: 2,
} as Prefs
type Value = {
  prefs: Prefs; theme: ActiveTheme; scheme: 'light' | 'dark'; set: (patch: Partial<Prefs>) => void
  /** Reads what the app has saved, after the server changed it. */
  reload: () => Promise<void>
  /** Done once every choice made here has reached the app. */
  saved: () => Promise<unknown>
}
const Context = createContext<Value>({ prefs: defaults, theme: 'dark', scheme: 'dark', set: () => {}, reload: async () => {}, saved: async () => {} })

// The app's own data is what counts, so choices survive restarts and other browsers. The browser keeps a copy to draw
// the first screen with, and any change that has not reached the app yet.
const KEY = 'veyralabs.prefs'
const app = prefsSync(() => localStorage, (method, body) => request('/api/preferences', method, body))

function complete(saved: Partial<Prefs>): Prefs {
  // The terminal was dark unless changed; it now follows the theme unless changed.
  if (!saved.version && saved.terminalColours === 'dark') saved.terminalColours = 'theme'
  return { ...defaults, ...saved, version: defaults.version }
}

function load(): Prefs {
  try {
    return complete(JSON.parse(localStorage.getItem(KEY) ?? '{}'))
  } catch {
    return defaults
  }
}

const rootSize = { small: '93.75%', standard: '', large: '112.5%', larger: '125%' }

/** Puts the colors of the learner's own theme on the page, or takes them off again. */
function paintOwnTheme(root: HTMLElement, made: ReturnType<typeof deriveTheme> | null, bar?: string) {
  for (const name of ownThemeNames) root.style.removeProperty(name)
  delete root.dataset.bar
  if (!made) return
  for (const [name, value] of Object.entries(made.vars)) root.style.setProperty(name, value)
  root.dataset.bar = bar
  for (const [area, mark] of Object.entries(made.mark)) root.dataset[`mark${area[0].toUpperCase()}${area.slice(1)}`] = mark
}
const ownThemeNames = Object.keys(deriveTheme(startingFrom('dark')).vars)

/** Whether the computer is set to dark, and follows it when that changes. */
export function useSystemDark() {
  const [dark, setDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const follow = () => setDark(media.matches)
    follow()
    media.addEventListener('change', follow)
    return () => media.removeEventListener('change', follow)
  }, [])
  return dark
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState(load)
  const systemDark = useSystemDark()
  const made = prefs.theme === 'custom' ? readTheme(prefs.customTheme) : null
  const theme: ActiveTheme = made ? 'custom' : prefs.theme === 'system' ? (systemDark ? prefs.darkTheme : prefs.lightTheme) : prefs.theme in themes ? prefs.theme as ThemeId : 'dark'
  const scheme = made ? deriveTheme(made).scheme : themes[theme as ThemeId].scheme
  const current = useRef(prefs)
  const changed = useRef<Partial<Prefs>>({})
  // What is chosen while the saved choices are on their way. It is newer than they are, so it stays.
  const meanwhile = useRef(new Set<Partial<Prefs>>())

  // The same function on every draw: an effect that depends on it would otherwise run again after each change.
  const set = useCallback((patch: Partial<Prefs>) => {
    Object.assign(changed.current, patch)
    for (const newer of meanwhile.current) Object.assign(newer, patch)
    setPrefs((p) => ({ ...p, ...patch }))
  }, [])
  const reload = useCallback(async () => {
    const newer: Partial<Prefs> = {}
    meanwhile.current.add(newer)
    const saved = await app.pull(current.current)
    meanwhile.current.delete(newer)
    if (!saved) return
    // Choices from an early version are written back once in their present form.
    if (!saved.version) app.save(complete(saved))
    const next = { ...complete(saved), ...newer }
    // A test copy is there to be judged, so each new one switches the frame rate on, once. The choice saved by the
    // app already says off, so a default could not do it, and switching it off again stays.
    if (copy && localStorage.getItem('veyralabs.copy.frameRate') !== copy) {
      localStorage.setItem('veyralabs.copy.frameRate', copy)
      next.nightFps = true
      app.save({ nightFps: true })
    }
    // Unchanged choices keep the same object, so an open terminal is left alone.
    setPrefs((p) => (Object.entries(next).every(([k, v]) => p[k as keyof Prefs] === v) ? p : next))
  }, [])
  const saved = useCallback(() => app.saved(), [])

  // What a computer's screen remembered by itself before these were settings.
  useEffect(() => { const old = carried(); if (old) set(old) }, [set])

  // Read what the app has saved, at start and when returning to this window after changing it in another.
  useEffect(() => {
    const sync = () => void reload()
    sync()
    window.addEventListener('focus', sync)
    return () => window.removeEventListener('focus', sync)
  }, [reload])

  useEffect(() => setFeel(prefs as unknown as Partial<Feel>), [prefs])
  useEffect(() => setSounds(prefs.appSounds), [prefs.appSounds])
  useKeySounds()
  // The places change their own sound with the keys, so those come back here to be kept.
  useEffect(() => onAsked((patch) => { Object.assign(changed.current, patch); setPrefs((p) => ({ ...p, ...patch })) }), [])

  useEffect(() => {
    current.current = prefs
    localStorage.setItem(KEY, JSON.stringify(prefs))
    if (Object.keys(changed.current).length) app.save(changed.current)
    changed.current = {}
  }, [prefs])

  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme
    root.dataset.scheme = scheme
      // A theme of one's own brings a color for each system.
      root.dataset.accent = made ? 'aurora' : prefs.accent
      paintOwnTheme(root, made && deriveTheme(made, prefs.highContrast), made?.bar)
      root.dataset.contrast = prefs.highContrast ? 'high' : 'standard'
      root.dataset.reading = prefs.readingFace
      root.dataset.spacing = prefs.lineSpacing
      root.dataset.motion = prefs.reduceMotion ? 'reduced' : 'full'
      root.dataset.crosshair = prefs.crosshair ? 'on' : 'off'
      // Everything is sized in rem, so one number scales the whole interface.
      root.style.fontSize = rootSize[prefs.textSize] ?? ''
      // After the theme attributes, because the pointer is drawn in their colours.
      applyCursor(root, prefs.pointer === 'lab')
  }, [prefs, theme]) // eslint-disable-line react-hooks/exhaustive-deps -- the rest follows from these

  return (
    <Context.Provider value={{ prefs, theme, scheme, set, reload, saved }}>
      {children}
    </Context.Provider>
  )
}

export const usePrefs = () => useContext(Context)
