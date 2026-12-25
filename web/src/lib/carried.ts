/**
 * Choices the simulated computers used to keep for themselves, as the settings they are now. Read once, then removed,
 * so what is chosen later is never undone.
 */
export function carried() {
  const size = Number(localStorage.getItem('veyralabs.screen.size'))
  let linux: { wall?: string; dark?: boolean } = {}
  try { linux = JSON.parse(localStorage.getItem('veyralabs.desktop.linux') ?? '{}') } catch { /* nothing to carry */ }
  localStorage.removeItem('veyralabs.screen.size')
  localStorage.removeItem('veyralabs.desktop.linux')
  const old = {
    ...size && size !== 1.15 && { deskTextSize: size },
    ...linux.wall && linux.wall !== 'ridges' && { deskWallpaper: linux.wall },
    ...linux.dark !== undefined && { deskShade: linux.dark ? 'dark' as const : 'light' as const },
  }
  return Object.keys(old).length ? old : undefined
}
