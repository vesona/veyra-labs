/**
 * Each problem's desktop has a look of its own, so they do not all feel the same. It is picked from the problem's id
 * alone, so it is the same every time that problem is opened and says nothing about what is wrong. What is changed on
 * that desktop is remembered for that problem. The setting "Problem desktop looks" switches back to one look everywhere.
 */
import { createContext, useContext } from 'react'
import { usePrefs, type Prefs } from '../../../lib/prefs'
import { settings } from '../../../lib/settings'
import { ACCENT_PAIRS, STYLES } from '../styles'
import { store, useStored } from '../personal'

/** The problem whose desktop this is, inside one. */
export const ProblemLook = createContext<string | undefined>(undefined)

const LOOK = ['deskStyle', 'deskAccent', 'deskWallpaper', 'deskDock', 'deskDockSize'] as const
type Look = Partial<Pick<Prefs, (typeof LOOK)[number]>>

const WALLS = settings.find((s) => s.id === 'deskWallpaper')!.options!.map((o) => String(o.value)).filter((v) => v !== 'style')

export function lookFor(problem: string): Look {
  // FNV-1a: small, and spreads names that differ by a letter.
  let n = 2166136261
  for (const letter of problem) n = Math.imul(n ^ letter.charCodeAt(0), 16777619) >>> 0
  const pick = <T>(list: T[]) => { const chosen = list[n % list.length]; n = Math.floor(n / list.length); return chosen }
  // A look that starts with its windows tiled, each filling what it can, is only for someone who chooses it.
  const style = pick(Object.keys(STYLES) as (keyof typeof STYLES)[])
  return { deskStyle: STYLES[style].tiled ? 'ridge' : style, deskWallpaper: pick(WALLS), deskAccent: pick(Object.keys(ACCENT_PAIRS)) }
}

/** The preferences as this desktop should read and change them. */
export function useDeskPrefs() {
  const { prefs, set } = usePrefs()
  const problem = useContext(ProblemLook)
  const key = `veyralabs.desk.look.${problem}`
  const kept = useStored<Look>(key)
  if (!problem || prefs.deskProblemLook === 'mine') return { prefs, set, reset: set }
  const here = (to: Partial<Prefs>) => {
    const look: Look = {}, rest: Partial<Prefs> = { ...to }
    for (const name of LOOK) {
      if (rest[name] === undefined) continue
      Object.assign(look, { [name]: rest[name] })
      delete rest[name]
    }
    if (Object.keys(look).length) store<Look>(key, look)
    if (Object.keys(rest).length) set(rest)
  }
  // Where the dock is stays as chosen for every desktop unless changed on this one. Light or dark is one choice for all
  // of them, so what an earlier version kept for one problem is passed over.
  const merged: Prefs = { ...prefs, ...lookFor(problem), ...kept, deskShade: prefs.deskShade }
  /** Everything back to how this problem came, and the rest of the desktop's settings to their defaults. */
  const reset = (to: Partial<Prefs>) => {
    const rest = { ...to }
    for (const name of LOOK) delete rest[name]
    store<Look>(key, Object.fromEntries(LOOK.map((name) => [name, undefined])))
    set(rest)
  }
  return { prefs: merged, set: here, reset }
}
