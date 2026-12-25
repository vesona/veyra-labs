/** The Linux look of the shared desktop: `<Shell {...useLinuxLook()} />`, or `useLinuxLook({ dark: true })`. */
import { useMemo, type CSSProperties } from 'react'
import { DOCK_SIZES, MOTIONS } from '../styles'
import { useChoice } from './choice'
import { frost, wallOf } from './paint'
import { LinuxTray } from './Tray'
import { LinuxWallpaper } from './Wallpaper'
import './theme.css'
import './panel.css'
import './apps.css'
import './styles.css'
import type { Tray } from '../Shell'

export function useLinuxLook({ dark: darkFirst }: { dark?: boolean } = {}) {
  const { id, style, wall, dark, accent, dock, size } = useChoice(darkFirst)
  const paper = wallOf(wall)
  const frosted = useMemo(() => `url(${frost(paper, dark)})`, [paper, dark])
  // The whole desktop takes these, so they are on the desktop itself before it is painted.
  const mixed = (percent: number) => `color-mix(in srgb, ${accent} ${percent}%, var(--face))`
  return {
    look: 'os-linux',
    manage: { spaces: 4, gap: style.gap, tiled: style.tiled },
    motion: MOTIONS[style.motion],
    wallpaper: <LinuxWallpaper darkFirst={darkFirst} />,
    tray: (parts: Tray) => <LinuxTray {...parts} darkFirst={darkFirst} />,
    dress: {
      'data-style': id, 'data-dock': dock, 'data-dark': dark ? '' : undefined,
      style: {
        '--accent': accent, '--accent-soft': mixed(dark ? 32 : 18), '--accent-press': mixed(dark ? 45 : 32),
        '--accent-strong': `color-mix(in srgb, ${accent} 82%, ${dark ? '#ffffff' : '#000000'})`,
        '--folder': accent, '--folder-fill': mixed(40),
        '--wall-base': paper.base(dark), '--frost': frosted, '--dock-size': `${DOCK_SIZES[size]}px`,
      } as CSSProperties,
    },
  }
}
