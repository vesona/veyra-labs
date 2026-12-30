/** All network jobs, in the order of the catalog. */
import { providers } from './providers'
import { publish } from './publish'
import { ring } from './ring'
import { rules } from './rules'
import { tunnel } from './tunnel'

export { verdict, type Job } from './job'
export const jobs = [rules, publish, tunnel, ring, providers]
