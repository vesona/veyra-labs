/** Where each network job is kept in this browser. */
import type { Job } from './job'
import type { World } from './model'

/** The job's name in the app's progress and skills (PlaceJobs.cs on the server). */
export const jobId = (id: string) => `networks-${id}`
export const savedAt = (id: string) => `veyralabs.networks.${id}`
/** `round` counts how often the job was started: addresses and faults differ from one to the next. */
export type Saved = { round: number; world: World }

export function load(job: Job): Saved {
  const fresh = job.start(0)
  try {
    const found = JSON.parse(localStorage.getItem(savedAt(job.id)) ?? '') as Saved
    // Work saved by an older version may lack parts. Then the job starts again.
    if (Object.keys(fresh.nodes).every((id) => found.world.nodes[id]?.kind === fresh.nodes[id].kind) && Array.isArray(found.world.wires)) return found
  } catch { /* Nothing saved yet. */ }
  return { round: 0, world: fresh }
}
export const save = (job: Job, saved: Saved) => localStorage.setItem(savedAt(job.id), JSON.stringify(saved))
