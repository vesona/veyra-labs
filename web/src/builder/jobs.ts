/** The building jobs, in the order they are offered. */
import { firstOffice } from './jobFirst'
import { twoOffices } from './jobOffices'
import { repair } from './jobRepair'
import { visitors } from './jobVisitors'
import type { Job } from './job'

export const JOBS: Job[] = [firstOffice, visitors, twoOffices, repair]
