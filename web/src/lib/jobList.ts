/**
 * The jobs whose progress is kept in this browser: the 3D places, the network builder, the practice Windows
 * Server, the practice cloud account and the network desk. The server counts them by id (PlaceJobs.cs); their names, addresses and state are here.
 */
import { JOBS as buildJobs } from '../builder/jobs'
import { catalog as cloudJobs } from '../cloud/catalog'
import { jobId as cloudId, savedAt } from '../cloud/saved'
import { INCIDENTS } from '../noc/incidents'
import { places } from '../places/list'
import { progressOf } from '../places/progress'
import { jobs as serverJobs } from '../winserver/jobs'
import { jobId } from '../winserver/saved'

export type ListedJob = { id: string; title: string; to: string; where: string; begun: boolean; done: boolean }

function saved<T>(key: string): T | undefined {
  try { return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? undefined } catch { return undefined }
}

const place = (id: string, title: string, to: string, where: string): ListedJob =>
  ({ id, title, to, where, begun: progressOf(id) === 'started', done: progressOf(id) === 'done' })

/** Every job with how far it has got, read afresh each time. */
export function jobList(): ListedJob[] {
  const shift = saved<{ handover?: string; night?: unknown }>('veyralabs.noc.v2')
  const incident = saved<{ incident: string; ended: boolean }>('veyralabs.noc.incident.v1')
  return [
    ...places.flatMap((p) => p.jobs.map((j) => place(j.id, j.title, j.to, p.name))),
    ...serverJobs.map((j) => {
      const job = place(jobId(j), j.title, `/winserver/${j.id}`, 'Practice Windows Server')
      // Only a server somebody has typed at is saved.
      return { ...job, begun: !job.done && localStorage.getItem(`veyralabs.winserver.${j.id}`) !== null }
    }),
    ...cloudJobs.map((j) => {
      const job = place(cloudId(j.id), j.title, `/cloud/${j.id}`, 'Practice AWS account')
      return { ...job, begun: !job.done && localStorage.getItem(savedAt(j.id)) !== null }
    }),
    ...buildJobs.map((j, i) => {
      const kept = saved<{ step: number; done: boolean }>(i ? `veyralabs.builder.v2.${j.id}` : 'veyralabs.builder.v2')
      return { id: j.id, title: j.title, to: `/builder/${j.id}`, where: 'Network builder', begun: !!kept && !kept.done && kept.step > 0, done: !!kept?.done }
    }),
    {
      id: 'noc-shift', title: shift?.night && shift.handover === undefined ? 'Change night' : 'Day shift on the network desk', to: '/noc', where: 'Network operations',
      begun: !!shift && shift.handover === undefined, done: false,
    },
    ...INCIDENTS.map((i) => ({
      id: `noc-${i.id}`, title: i.title, to: '/noc', where: 'Network operations',
      begun: incident?.incident === i.id && !incident.ended, done: false,
    })),
  ]
}
