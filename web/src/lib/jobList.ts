/**
 * The jobs whose progress is kept in this browser: the 3D places, the network builder, the practice Windows
 * Server, the jobs with a terminal (terminalJobs.ts) and the network desk. The server counts them by id (PlaceJobs.cs);
 * their names, addresses and state are here.
 */
import { JOBS as buildJobs } from '../builder/jobs'
import { INCIDENTS } from '../noc/incidents'
import { places } from '../places/list'
import { progressOf } from '../places/progress'
import { terminalJobs } from './terminalJobs'
import { jobs as serverJobs } from '../winserver/jobs'
import { jobId } from '../winserver/saved'

export type ListedJob = { id: string; title: string; to: string; where: string; /** Null for one under Operations. */ os: string | null; begun: boolean; done: boolean }

function saved<T>(key: string): T | undefined {
  try { return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? undefined } catch { return undefined }
}

const place = (id: string, title: string, to: string, where: string, os: string | null = null): ListedJob =>
  ({ id, title, to, where, os, begun: progressOf(id) === 'started', done: progressOf(id) === 'done' })

/** Every job with how far it has got, read afresh each time. */
export function jobList(): ListedJob[] {
  const shift = saved<{ handover?: string; night?: unknown }>('veyralabs.noc.v2')
  const incident = saved<{ incident: string; ended: boolean }>('veyralabs.noc.incident.v1')
  return [
    ...places.flatMap((p) => p.jobs.map((j) => place(j.id, j.title, j.to, p.name, p.system ?? null))),
    ...serverJobs.map((j) => {
      const job = place(jobId(j), j.title, `/winserver/${j.id}`, 'Practice Windows Server', 'windows')
      // Only a server somebody has typed at is saved.
      return { ...job, begun: !job.done && localStorage.getItem(`veyralabs.winserver.${j.id}`) !== null }
    }),
    ...terminalJobs.map((j) => {
      const job = place(j.id, j.title, j.to, j.where)
      return { ...job, begun: !job.done && localStorage.getItem(j.savedAt) !== null }
    }),
    ...buildJobs.map((j, i) => {
      const kept = saved<{ step: number; done: boolean }>(i ? `veyralabs.builder.v2.${j.id}` : 'veyralabs.builder.v2')
      return { id: j.id, title: j.title, to: `/builder/${j.id}`, where: 'Network builder', os: null, begun: !!kept && !kept.done && kept.step > 0, done: !!kept?.done }
    }),
    {
      id: 'noc-shift', title: shift?.night && shift.handover === undefined ? 'Change night' : 'Day shift on the network desk', to: '/noc', where: 'Network desk', os: null,
      begun: !!shift && shift.handover === undefined, done: false,
    },
    ...INCIDENTS.map((i) => ({
      id: `noc-${i.id}`, title: i.title, to: '/noc', where: 'Network desk', os: null,
      begun: incident?.incident === i.id && !incident.ended, done: false,
    })),
  ]
}
