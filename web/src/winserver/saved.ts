/** Where each job's server is kept in this browser. It holds no password, only whether one was strong. */
import type { Job } from './jobs'
import type { Server } from './model'

const key = (job: Job) => `veyralabs.winserver.${job.id}`

export function load(job: Job): { server: Server; done: boolean } {
  try {
    const found = JSON.parse(localStorage.getItem(key(job)) ?? '') as { server: Server; done: boolean }
    // A server saved by an older version may lack parts; then the job starts again.
    if (Object.keys(job.start()).every((part) => part === 'policy' || part in found.server)) return found
    return { server: job.start(), done: found.done }
  } catch {
    return { server: job.start(), done: false }
  }
}

export const save = (job: Job, server: Server, done: boolean) => localStorage.setItem(key(job), JSON.stringify({ server, done }))
export const isDone = (job: Job) => load(job).done
