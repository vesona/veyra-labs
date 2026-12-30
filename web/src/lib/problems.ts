import type { Exercise } from './api'
import type { LessonSummary } from './lessons'

/**
 * The problems in the order they are numbered: by difficulty, and within one the first tasks that ask for no writing
 * come first, in the order of the lessons behind them. A problem keeps its number however a list is filtered.
 */
export function inOrder(problems: Exercise[], lessons?: LessonSummary[]) {
  const taught = (e: Exercise) => e.writingOptional ? lessons?.findIndex((l) => l.practice.includes(e.id)) ?? 0 : Infinity
  return problems.filter((e) => !e.comingSoon).sort((a, b) => a.difficulty - b.difficulty || (taught(a) === taught(b) ? 0 : taught(a) - taught(b)))
}
