import { useCallback, useEffect, useState } from 'react'

export type Check = { id: string; label: string; passed: boolean; collateral: boolean; metAtStart?: boolean; detail?: string }
export type ScoreCard = { resolved: boolean; score: number; xp: number; checks: Check[]; breakdown: { label: string; points: number }[] }
export type Debrief = { asking?: boolean; cause?: { chosen: string; answer: string; right: boolean } | null; card: ScoreCard; rootCause: string; learningObjectives: string[]; skills: string[]; questions?: import('./investigation').QuestionResult[] | null; takeaways?: string[]; lessons?: string[]; judgment?: { question: string; best: string; others: string[]; why: string }[]; note?: { points: { label: string; found: boolean; tip: string }[]; example: string; missed: { id: string; text: string; learned?: string }[] } | null; approaches?: { how: string; when: string; solution?: string[] | null }[]; pitfalls?: { tried: string; why: string }[]; steps?: JobStep[]; looked?: number; solution?: string[]; layers?: { layers: { layer: string; question: string; when: 'before' | 'after' | 'never' }[]; before: number } | null }
/** One command that changed a simulated server, and what it caused. */
export type JobStep = { at: string; did: string; changes: string[]; fixed: string[]; broke: string[] }
/** One word for where an attempt stands, the same on every page. */
export const statusName: Record<Attempt['status'], string> = { preparing: 'Setting up', active: 'In progress', paused: 'Saved', completed: 'Checked', abandoned: 'Stopped', failed: 'Setup failed', walked: 'Walked through' }
/** What a button or question calls this attempt. */
export const kindName = (a: Attempt) => a.investigation ? 'investigation' : a.project ? 'project' : 'problem'

export type ExamTask = { id: string; area: string; text: string; passed: boolean | null; failed: string[]; solution: string[]; answerNote: string; lessons: { id: string; title: string }[] }
export type Attempt = {
  /** Set while it is a problem of the running mixed test. */
  test?: { number: number; count: number; endsAt: string | null; help: boolean } | null
  /** A timed mock exam: its clock and tasks. */
  exam?: { minutes: number; endsAt: string; tasks: ExamTask[] } | null
  /** The learner chose to do this try with no hints, walkthrough or AI. */
  withoutHelp?: boolean
  /** Seconds its page was out of sight, left out of its clock. */
  awaySeconds?: number
  /** Started with the timer off: there is no clock. */
  untimed?: boolean
  id: string; exerciseId: string; title: string; difficulty: number; ticket: string; seed: number
  /** The system its problem belongs to. Nothing for work under Operations. */
  os?: string | null
  environment: string; labId: string | null; status: 'preparing' | 'active' | 'paused' | 'completed' | 'abandoned' | 'failed' | 'walked'
  startedAt: string; endedAt: string | null; hypothesis: string; explanation: string
  hints: { level: number; text: string; requestedAt: string }[]; hintCount: number
  environmentAvailable: boolean; needsRestore: boolean; boxed: boolean; investigation: boolean; writingOptional?: boolean; job?: boolean; ticketNote?: boolean; debrief: Debrief | null
  review: Review | null; tutor: { role: string; content: string }[]; failure: string; savedAt: string | null
  events: { at: string; action: string; result: string; failed: boolean }[]
  countedUnder?: string | null
  /** Nothing the learner did has changed the simulated server yet. */
  untouched?: boolean
  skillChanges: { skill: string; before: number; after: number }[]
  project: { deliverables: string[]; constraints: string[]; requirements: string[]; script?: string | null; desktop: boolean } | null
}
export type Review = { verdict: string; causeScore: number; strengths: string; gaps: string; nextStep: string; model: string }
export type Exercise = {
  /** A real VM can run it. */
  onVm?: boolean
  /** It changes the VM itself, also on one with containers. */
  wholeVm?: boolean
  /** Has a simulation although its system mostly does not. */
  simulated?: boolean
  /** What it cannot do without. Shown with NeedsLabel. */
  needs?: import('../components/Needs').NeedsKind | null
  /** The attempt still open, to go back to. */
  openAttemptId?: string | null
  /** It never asks for writing, so starting it offers no choice about that. */
  writingOptional?: boolean
  /** Shown, but it cannot be started yet. */
  comingSoon?: boolean
  id: string; title: string; category: string; difficulty: number; estimatedMinutes: number; ticket: string
  prerequisites: string[]; attempts: number; solved: boolean; bestScore: number | null; custom: boolean; tools: string[]; skills: string[]
  /** Narrower words it is found by, such as cron. */
  keywords: string[]
}
export type Skill = { skill: string; proficiency: number; attempts: number; resolved: number; hints: number; lastPracticed: string | null; questions: number; questionsRight: number; solved: number; alone: number; withHints: number; work: number; examTasks: number; examTasksPassed: number; known: number; bank: number; ceiling: number; read: number; lessons: number }
export type PathStep = { kind: 'lesson' | 'problem' | 'exam' | 'review'; id: string; title: string; why: string; minutes: number; needs?: string | null }
export type Dashboard = {
  xp: number; level: number; xpIntoLevel: number; xpForLevel: number; resolved: number; completed: number
  streakDays: number; daysPracticed: number; time: { short: PathStep | null; long: PathStep | null } | null; minutesPracticed: number; path: { step: PathStep; instead: PathStep | null } | null; skills: Skill[]
  achievements: { id: string; title: string; description: string; earned: boolean }[]
  totals: { problems: number; projects: number; investigations: number; questions: number; points: number; lessons: number }
  overall: number
  areas: { id: string; name: string; score: number }[]
  rhcsaSkills: Skill[]
  next: { exerciseId: string; title: string; reason: string } | null
}
export type Lab = { id: string; name: string; vmxPath: string; host: string; port: number; user: string; fingerprint: string; os: string }
export type LabState = { id: string; name: string; running: boolean; baseline: boolean; problem: string }
export type SystemStatus = { vmrunFound: boolean; keyExists: boolean; keyPath: string; publicKey: string; dataDirectory: string; snapshotName: string }
export type Inspection = { displayName: string; safe: boolean; findings: { id: string; label: string; passed: boolean; detail: string }[]; snapshots: string[] }

export const restartNeeded = 'Veyra Labs was updated while it was running. Your saved work is safe. Close it and start it again.'
const unreachable = 'Veyra Labs is not answering. What you just did may not be saved. Check that it is still running, then try again.'

/** `fetch`, with any failure thrown as a message a learner can act on. */
export async function reach(url: string, init?: RequestInit, failure?: string): Promise<Response> {
  const response = await fetch(url, init).catch((e: Error) => {
    throw e.name === 'AbortError' ? e : new Error(unreachable)
  })
  if (!response.ok) {
    const problem = await response.json().catch(() => null)
    throw new Error(problem?.error ?? failure ?? `That did not work (error ${response.status}). Try again, and restart Veyra Labs if it happens again.`, { cause: response.status })
  }
  // Only a server without this route answers with the app's own page.
  if (response.headers.get('content-type')?.includes('text/html')) throw new Error(restartNeeded)
  return response
}

/** The words of an answer as they arrive. */
export async function* words(response: Response) {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  for (;;) {
    const chunk = await reader.read().catch((e: Error) => {
      throw e.name === 'AbortError' ? e : new Error('The answer was cut off before it finished. Try again.')
    })
    if (chunk.done) return
    yield chunk.value
  }
}

const codeName = 'veyralabs.scriptCode'
/** The code that lets PowerShell and Python tasks run, pasted once for each time the app is started. */
export const keepScriptCode = (code: string) => code ? localStorage.setItem(codeName, code) : localStorage.removeItem(codeName)

// Sent only where a script can run, and not with what the page asks every few seconds.
function scriptCodeHeader(url: string): Record<string, string> {
  const code = /^\/api\/attempts\/[^/]+\/(script(\/allow)?|check|submit)$/.test(url) ? localStorage.getItem(codeName) : null
  return code ? { 'X-Script-Code': code } : {}
}

/** Whether a hint waits for a written guess: not when writing is off, and not on a first-level problem. */
export const guessFirst = (attempt: { writingOptional?: boolean; difficulty: number }) => !attempt.writingOptional && attempt.difficulty > 1

/** A last save as the page closes: the browser finishes sending it, and nobody is left to read the reply. */
export function sendOnClose(url: string, method: string, body: unknown) {
  void fetch(url, { method, keepalive: true, headers: { 'Content-Type': 'application/json', ...scriptCodeHeader(url) }, body: JSON.stringify(body) })
}

/** The status of a refusal that only the learner's own limits ask for, so they may allow it. */
export const overLimit = 428

export async function request<T>(url: string, method = 'GET', body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await reach(url, {
    method,
    signal,
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...scriptCodeHeader(url) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (response.status === 204) return undefined as T
  return await response.json().catch((e: Error) => {
    throw e.name === 'AbortError' ? e : new Error('The reply from Veyra Labs was cut off. Reload the page to see what was saved.')
  }) as T
}

export const post = <T>(url: string, body: unknown = {}, signal?: AbortSignal) => request<T>(url, 'POST', body, signal)
export const get = <T>(url: string) => request<T>(url, 'GET')

/** Loads data once per URL, with a manual reload. */
/** What an address answers, asked for once. With null nothing is asked. */
export function useApi<T>(url: string | null) {
  const [data, setData] = useState<T>()
  const [error, setError] = useState('')
  const reload = useCallback(() => {
    if (url) request<T>(url).then(
      (value) => { setData(value); setError('') },
      (e: Error) => setError(e.message),
    )
  }, [url])
  useEffect(reload, [reload])
  return { data, error, reload, setData }
}

// A skill id is short. This is what it is called on screen, where the id itself does not read well. What belongs to each is in SkillNames.cs.
const skillNames: Record<string, string> = {
  storage: 'Disks and file systems', shell: 'Files and the command line', systemd: 'Services and startup', 'log-analysis': 'Reading logs',
  scheduling: 'Scheduled jobs', packages: 'Installing software', ssh: 'Remote access with SSH', 'linux-permissions': 'File permissions',
  'users-groups': 'Users and groups', 'vulnerability-management': 'Vulnerabilities and patching', pipelines: 'Deployment pipelines',
  selinux: 'SELinux', firewalld: 'firewalld', lvm: 'LVM', apis: 'Web APIs', sql: 'SQL', vpn: 'VPN',
  'windows-powershell': 'Windows PowerShell', 'windows-dns': 'Windows DNS', 'windows-logging': 'Windows auditing', 'active-directory': 'Active Directory',
}
export const skillName = (id: string) => skillNames[id] ?? (id[0].toUpperCase() + id.slice(1)).replaceAll('-', ' ')
/** Whether an attempt is of this system, or with null, of Operations. One whose problem is gone for good shows under every system. */
export const attemptOf = (a: Attempt, os: string | null) => os === null ? a.investigation : !a.investigation && (a.os ?? os) === os
export const difficultyName = (level: number) => ['', 'Foundation', 'Intermediate', 'Advanced', 'Expert'][level] ?? String(level)
export const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
