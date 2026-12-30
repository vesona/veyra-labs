/** Where each cloud job is kept in this browser: what is in the account, and the files on the laptop and the servers. */
import type { Job } from './jobs'
import type { Desk } from './shell'

/** The job's name in the app's progress and skills (PlaceJobs.cs on the server). */
export const jobId = (id: string) => `cloud-${id}`
export const savedAt = (id: string) => `veyralabs.cloud.${id}`
/** `round` counts how often the job was started: one with several faults gives another each time. */
export type Saved = { round: number; desk: Desk }

export function load(job: Job): Saved {
  try {
    const found = JSON.parse(localStorage.getItem(savedAt(job.id)) ?? '') as Saved, fresh = job.start(0)
    // Work saved by an older version may lack parts. Then the job starts again.
    if (Object.keys(fresh.cloud).every((part) => part in found.desk.cloud) && found.desk.files && found.desk.disks) return found
  } catch { /* Nothing saved yet. */ }
  return { round: 0, desk: job.start(0) }
}
export const save = (job: Job, saved: Saved) => localStorage.setItem(savedAt(job.id), JSON.stringify(saved))
