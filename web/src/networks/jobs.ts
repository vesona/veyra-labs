/** All network jobs, in the order of the catalog. */
import { edge } from './edge'
import { floors } from './floors'
import { providers } from './providers'
import { publish } from './publish'
import { ring } from './ring'
import { rules } from './rules'
import { spare } from './spare'
import { tunnel } from './tunnel'

export { verdict, type Job } from './job'
export const jobs = [floors, spare, edge, rules, publish, tunnel, ring, providers]
