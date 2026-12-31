import { useSystemDark, type Prefs } from '../../lib/prefs'

/** Whether a desktop's windows are dark. `own` is what it shows when the choice is left to its style. */
export function useDark(shade: Prefs['deskShade'], own: boolean) {
  const system = useSystemDark()
  return shade === 'style' ? own : shade === 'system' ? system : shade === 'dark'
}
