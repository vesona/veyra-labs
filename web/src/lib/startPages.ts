import type { Prefs } from './prefs'

/** Where each "Start page" choice in settings.json opens. A test keeps the two in step. */
export const startPages: Record<Prefs['startPage'], string> = { today: '/', learn: '/learn', problems: '/problems', projects: '/projects', soc: '/operations', progress: '/skills', night: '/night' }
