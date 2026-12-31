/** What the Linux desktop looks like now: the chosen style, with whatever was chosen on its own on top. */
import { ACCENT_PAIRS, STYLES } from '../styles'
import { wallOf } from './paint'
import { useDeskPrefs } from './problemLook'
import { useDark } from '../shade'

/** `darkFirst` is how a computer in a dim room starts, until light or dark is chosen. */
export function useChoice(darkFirst?: boolean) {
  const { prefs, set } = useDeskPrefs()
  const id = prefs.deskStyle in STYLES ? prefs.deskStyle : 'ridge'
  const style = STYLES[id]
  const wall = prefs.deskWallpaper === 'style' ? style.wall : wallOf(prefs.deskWallpaper).id
  const dark = useDark(prefs.deskShade, !!darkFirst || style.dark)
  const accents = ACCENT_PAIRS[prefs.deskAccent] ?? style.accent ?? wallOf(wall).accent
  return {
    id, style, wall, dark, set,
    accent: accents[dark ? 1 : 0],
    dock: prefs.deskDock === 'style' ? style.dock : prefs.deskDock,
    size: prefs.deskDockSize === 'style' ? style.size : prefs.deskDockSize,
    clock: prefs.deskClock,
  }
}
