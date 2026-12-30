/** Where each security job is kept in this browser. */
import type { Job } from './job'
import type { World } from './world'

/** The job's name in the app's progress and skills (PlaceJobs.cs on the server). */
export const jobId = (id: string) => `security-${id}`
export const savedAt = (id: string) => `veyralabs.security.${id}`
/** `round` counts how often the job was started: names and faults differ from one to the next. */
export type Saved = { round: number; world: World }

export function load(job: Job): Saved {
  const fresh = job.start(0)
  try {
    const found = JSON.parse(localStorage.getItem(savedAt(job.id)) ?? '') as Saved
    // Work saved by an older version may lack parts. Then the job starts again.
    if (Object.keys(fresh).every((part) => part in found.world) && Object.keys(fresh.machines).every((name) => name in found.world.machines)) return found
  } catch { /* Nothing saved yet. */ }
  return { round: 0, world: fresh }
}
export const save = (job: Job, saved: Saved) => localStorage.setItem(savedAt(job.id), JSON.stringify(saved))
