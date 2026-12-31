/** The ways to narrow that several lists share, so that a filter reads the same wherever it stands. */
import type { Facet, Sort } from '../components/Filtered'
import { needsFilterName, type NeedsKind } from '../components/Needs'
import { difficultyName } from './api'

export const byLevel = <T extends { difficulty: number }>(): Facet<T> => ({
  id: 'level', name: 'Difficulty', of: (e) => String(e.difficulty), options: [1, 2, 3, 4].map((l) => ({ id: String(l), name: difficultyName(l) })),
})

export const byNeeds = <T extends { needs?: NeedsKind | null }>(): Facet<T> => ({
  id: 'needs', name: 'Needs', of: (e) => e.needs ?? 'none', options: (['none', 'vm', 'ai'] as const).map((n) => ({ id: n, name: needsFilterName(n) })),
})

export type Progress = 'new' | 'open' | 'tried' | 'done'
/** Where an entry stands. `done` is the list's own word for it. */
export const byState = <T>(of: (entry: T) => Progress, done: string): Facet<T> => ({
  id: 'state', name: 'Progress', of, options: [{ id: 'new', name: 'Not tried' }, { id: 'open', name: 'In progress' }, { id: 'tried', name: 'Tried' }, { id: 'done', name: done }],
})
export const progressOf = (e: { openAttemptId?: string | null; attempts: number; solved?: boolean; completed?: boolean }): Progress =>
  e.openAttemptId ? 'open' : e.solved || e.completed ? 'done' : e.attempts ? 'tried' : 'new'

type Titled = { title: string; difficulty: number }
const levels = <T extends Titled>(entries: T[], order: number[]) => order.map((l) => ({ title: difficultyName(l), entries: entries.filter((e) => e.difficulty === l) }))
/** The orders most lists offer. A list puts its usual one before them. */
export const easiest = <T extends Titled>(): Sort<T> => ({ id: 'easiest', name: 'Easiest first', groups: (all) => levels(all, [1, 2, 3, 4]) })
export const hardest = <T extends Titled>(): Sort<T> => ({ id: 'hardest', name: 'Hardest first', groups: (all) => levels(all, [4, 3, 2, 1]) })
export const byName = <T extends Titled>(): Sort<T> => ({ id: 'name', name: 'Name', groups: (all) => [{ title: 'A to Z', entries: all.toSorted((a, b) => a.title.localeCompare(b.title)) }] })
export const byTopic = <T extends Titled>(of: (entry: T) => string): Sort<T> => ({
  id: 'topic', name: 'Topic', groups: (all) => [...new Set(all.map(of))].sort((a, b) => a.localeCompare(b)).map((title) => ({ title, entries: all.filter((e) => of(e) === title) })),
})
/** What the page itself would do first. */
export const usual = <T,>(groups: Sort<T>['groups'], name = 'Suggested'): Sort<T> => ({ id: 'usual', name, groups })
