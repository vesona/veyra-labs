export type MixedTask = { attemptId: string; title: string; area: string; ticket: string; passed: boolean | null; helped: boolean; lessons: { id: string; title: string; new: boolean }[] }
/** The areas a new test would draw from, and the latest test if there is one. */
export type MixedTest = { ready: number; needed: number; areas: string[]; running: boolean; minutes: number; endsAt: string | null; help: boolean; tasks: MixedTask[] }
