/** The jobs with a terminal in the browser, for every list that names them. `part` is the first part of their address. */
import { catalog as cloud } from '../cloud/catalog'
import { jobId as cloudId, savedAt as cloudAt } from '../cloud/saved'
import { catalog as security } from '../security/catalog'
import { jobId as securityId, savedAt as securityAt } from '../security/saved'

export const terminalJobs = [
  ...cloud.map((j) => ({ ...j, part: 'cloud', id: cloudId(j.id), to: `/cloud/${j.id}`, savedAt: cloudAt(j.id), where: 'Practice AWS account' })),
  ...security.map((j) => ({ ...j, part: 'security', id: securityId(j.id), to: `/security/${j.id}`, savedAt: securityAt(j.id), where: 'Practice servers' })),
]
