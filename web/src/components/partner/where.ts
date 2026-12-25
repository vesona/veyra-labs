const pages: Record<string, string> = { '': 'today', learn: 'learn', problems: 'problems', create: 'create', skills: 'skills', history: 'history', settings: 'settings' }

/** What the address says the learner is working on, for the lab partner. */
export function whereAmI(pathname: string) {
  const [, first = '', second] = pathname.split('/')
  return { first, attemptId: first === 'attempts' ? second ?? null : null, lessonId: first === 'learn' ? second ?? null : null, page: pages[first] ?? 'main' }
}
