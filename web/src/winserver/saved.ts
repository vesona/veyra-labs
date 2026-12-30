/** Where each job's server is kept in this browser. It holds no password, only whether one was strong. */
import type { Job } from './jobs'
import type { Server } from './model'

/** The job's name in the app's progress and skills (PlaceJobs.cs on the server). */
export const jobId = (job: Job) => `winserver-${job.id}`
const key = (job: Job) => `veyralabs.winserver.${job.id}`

export function load(job: Job): Server {
  try {
    const found = JSON.parse(localStorage.getItem(key(job)) ?? '') as Server
    // A server saved by an older version may lack parts; then the job starts again.
    if (Object.keys(job.start()).every((part) => part === 'policy' || part in found)) return found
  } catch { /* Nothing saved yet. */ }
  return job.start()
}

export const save = (job: Job, server: Server) => localStorage.setItem(key(job), JSON.stringify(server))

/** Whether something was already done on it. */
export const begun = (job: Job) => localStorage.getItem(key(job)) !== null
