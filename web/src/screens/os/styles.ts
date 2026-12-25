/**
 * The desktop styles. A style is this data, which says how it starts and moves, and a block of styles.css under its id,
 * which says how it looks. A new one is an entry here, a block there and an option of the deskStyle setting.
 */
import { spring } from './spring'
import { WINDOWS_MOTION, type Motion } from './motion'

export type Dock = 'bottom' | 'left' | 'panel'
export type Style = {
  wall: string
  dark: boolean
  dock: Dock
  size: 'small' | 'medium' | 'large'
  motion: string
  /** Room between tiled windows, and whether they start tiled. */
  gap: number
  tiled: boolean
  /** In place of the wallpaper's own, on light windows and on dark ones. */
  accent?: [light: string, dark: string]
}

export const STYLES: Record<string, Style> = {
  ridge: { wall: 'ridges', dark: false, dock: 'bottom', size: 'medium', motion: 'spring', gap: 14, tiled: false },
  tiles: { wall: 'circuit', dark: true, dock: 'left', size: 'small', motion: 'snap', gap: 6, tiled: true },
  classic: { wall: 'plain', dark: false, dock: 'panel', size: 'small', motion: 'fade', gap: 4, tiled: false },
  dusk: { wall: 'stars', dark: true, dock: 'bottom', size: 'medium', motion: 'glide', gap: 18, tiled: false, accent: ['#8a5a32', '#d9a577'] },
  pop: { wall: 'waves', dark: false, dock: 'bottom', size: 'large', motion: 'bounce', gap: 16, tiled: false, accent: ['#b0366b', '#f27fae'] },
}

/** How windows move. Only position, size and opacity, so none of it costs more than another. */
export const MOTIONS: Record<string, Motion> = {
  spring: { ...spring(480, .72), out: { ms: 200, ease: 'cubic-bezier(.4, 0, 1, 1)' }, appear: 'translateY(22px) scale(.9)', leave: 'translateY(10px) scale(.92)' },
  snap: { ms: 140, ease: 'cubic-bezier(.2, 0, 0, 1)', out: { ms: 100, ease: 'linear' }, appear: 'scale(.97)', leave: 'scale(.97)' },
  glide: { ms: 420, ease: 'cubic-bezier(.22, 1, .36, 1)', out: { ms: 300, ease: 'ease-in' }, appear: 'translateY(34px)', leave: 'translateY(24px)' },
  bounce: { ...spring(620, .45), out: { ms: 260, ease: 'cubic-bezier(.5, -.4, 1, 1)' }, appear: 'scale(.55)', leave: 'scale(.6)' },
  fade: { ...WINDOWS_MOTION, appear: 'none', leave: 'none' },
  none: { ms: 0, ease: 'linear', out: { ms: 0, ease: 'linear' }, appear: 'none', leave: 'none' },
}

export const DOCK_SIZES = { small: 36, medium: 46, large: 56 }

export const ACCENT_PAIRS: Record<string, [light: string, dark: string]> = {
  blue: ['#2763c4', '#6ea2f5'], teal: ['#14766a', '#4fd1bd'], green: ['#2c7a52', '#5fcf94'],
  amber: ['#8f6416', '#e8b85c'], rose: ['#a8486a', '#f089ab'], plum: ['#7a4d8c', '#c79be0'],
}

/** The time as the clock shows it, as the player's system or the setting says. */
export const timeOf = (now: Date, clock: string) =>
  now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: clock === 'system' ? undefined : clock === '12' })
