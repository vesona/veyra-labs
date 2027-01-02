import { atPrompt } from './prose'

/** A page something was checked against. */
export interface SourcePage { url: string; title: string }
export type LessonSummary = {
  id: string; title: string; skill: string; difficulty: number; minutes: number; summary: string
  completed: boolean; /** Done by hand, with no check passed. */ marked: boolean; tried: boolean; practice: string[]
}
export type LessonList = { lessons: LessonSummary[]; next: { id: string; title: string; reason: string } | null }
/** `where` names the program that takes the keys, such as "In vim", when a step is not typed at the prompt. */
export type WalkStep = { command: string; output: string; note: string; where?: string | null; /** It needs the commands above it. */ builds?: boolean; /** Why it has no Try it, when the practice machine cannot do it. */ noTry?: string | null }
export type LessonPart = { title: string; text: string[]; walk: WalkStep[] | null; demo: 'permissions' | 'service' | 'resolver' | 'ports' | null
  figure: 'prompt' | 'command' | 'volumes' | 'links' | 'umask' | 'special-bits' | 'boot' | 'selinux-labels' | 'firewall-rules' | 'autofs' | null
  exercise?: Exercise | null
  /** What the learner does step by step, and what the part says after it. */
  /** The options or signs of the part, before the examples that use them. */
  list?: string[] | null
  /** Extra information, closed until it is wanted. */
  more?: string[] | null
  steps?: DoStep[] | null; then?: string[] | null
  /** What the learner then works out alone, easiest first. */
  goals?: Exercise[] | null }
/** One thing to do. `type` is a line for the prompt, `do` anything else. `then` names the parts of the output beside it. */
export type DoStep = { type?: string | null; do?: string | null; see?: string | null; output?: string | null; then?: string[] | null; /** In place of both: an example to read, with its record in `output`. */ name?: string | null }
/** A part's own words, and the lines it has the learner type. */
export const saidIn = (part: LessonPart) => [...part.text, ...(part.list ?? []), ...(part.steps ?? []).flatMap((s) => [s.do, s.see, ...(s.then ?? [])]).filter((t): t is string => !!t), ...(part.then ?? []), ...(part.goals ?? []).flatMap((g) => [g.task, g.answer, ...(g.working ?? [])]).filter((t): t is string => !!t), ...(part.more ?? [])]
/** Not the lines of a here document: they are text, not commands. */
export const typedIn = (part: LessonPart) => commandsIn((part.steps ?? []).flatMap((s) => (s.type ? [{ command: s.type, note: s.see ?? '' }] : [])))
const commandsIn = (lines: { command: string; note: string }[]) => lines.filter((_, i) => atPrompt(lines.map((l) => l.command))[i])
/** Something to work out alone after a part. Nothing checks it. `command` is one way to reach it at the prompt; a judgment has `answer` and `working` in its place. `record` is what the task is about. */
export type Exercise = { task: string; command?: string | null; output?: string | null; note?: string | null; record?: string | null; answer?: string | null; working?: string[] | null; /** The same goal with other names and numbers. */ others?: Exercise[] | null }
/** A mistake that is easy to make, how it shows and how to avoid it. `task` is a practice task to try it on. */
export type Pitfall = { wrong: string; notice: string; avoid: string; task?: string | null }
export type LessonPitfalls = { id: string; title: string; pitfalls: Pitfall[]; practice: LessonView['practice'] }
export type LessonView = {
  id: string; title: string; skill: string; difficulty: number; minutes: number; summary: string; parts: LessonPart[]
  checks: { id: string; prompt: string; options: string[]; hint?: string | null }[]
  practice: { id: string; title: string; difficulty: number; project: boolean; solved: boolean; investigation?: boolean }[]
  pitfalls?: Pitfall[]
  /** What the lesson relies on. Empty: it needs nothing. Missing: not written for it. */
  before?: { id: string; title: string; need: string }[] | null
  after: { id: string; title: string }[]; following: { id: string; title: string } | null
  completed: boolean; marked: boolean; points: number; sources: SourcePage[]; drills: 'networking' | 'linux-permissions' | null; /** Its commands only read, and are typed on the learner's own Windows PC. */ ownPc?: boolean; /** It has the simulated Windows Server beside it. */ practiceServer?: boolean; /** That machine is a Windows PC. */ practicePc?: boolean; builder?: boolean; logSearch?: boolean; jobs?: { id: string; solved: boolean }[]; real?: { id: string; title: string; solved: boolean }[]
  /** Listed under Operations, with the work it teaches for. */ operations?: boolean
  /** The operating system it is about. */ os: string
  /** The practice machine beside the lesson. Null for a lesson that has none. */ machine?: PracticeMachine | null
}
/** `works`: for each part's commands, whether the machine answers as the lesson says. `names`: what the lesson calls something, and its name there. `passwords`: some commands ask for one. */
export type PracticeMachine = { works: boolean[][]; names: Record<string, string>; root: boolean; passwords: boolean }
export type LessonResult = {
  right: number; total: number; answers: { correct: boolean; answer: string; why: string }[]
  skill: string; before: number; after: number
}
