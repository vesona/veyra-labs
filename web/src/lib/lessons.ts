export type LessonSummary = {
  id: string; title: string; skill: string; difficulty: number; minutes: number; summary: string
  completed: boolean; tried: boolean; practice: string[]
}
export type LessonList = { lessons: LessonSummary[]; next: { id: string; title: string; reason: string } | null }
/** `where` names the program that takes the keys, such as "In vim", when a step is not typed at the prompt. */
export type WalkStep = { command: string; output: string; note: string; where?: string | null }
export type LessonPart = { title: string; text: string[]; walk: WalkStep[] | null; demo: 'permissions' | 'service' | 'resolver' | 'ports' | null
  figure: 'prompt' | 'command' | 'volumes' | 'links' | 'umask' | 'special-bits' | 'boot' | 'selinux-labels' | 'firewall-rules' | 'autofs' | null }
export type LessonView = {
  id: string; title: string; skill: string; difficulty: number; minutes: number; summary: string; parts: LessonPart[]
  checks: { id: string; prompt: string; options: string[] }[]
  practice: { id: string; title: string; difficulty: number; project: boolean; solved: boolean; investigation?: boolean }[]
  after: { id: string; title: string }[]; following: { id: string; title: string } | null
  completed: boolean; points: number; source: string; drills: boolean; builder?: boolean; jobs?: { id: string; solved: boolean }[]
  /** Listed under Operations, with the work it teaches for. */ operations?: boolean
}
export type LessonResult = {
  right: number; total: number; answers: { correct: boolean; answer: string; why: string }[]
  skill: string; before: number; after: number
}
