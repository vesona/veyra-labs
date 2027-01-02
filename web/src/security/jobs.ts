/** Every security job. A new one goes in the file it fits, or in one of its own beside these. */
import { guessingJobs } from './guessing'
import type { Job } from './job'
import { leaverJobs } from './leaver'
import { mailing } from './mailing'
import { patching } from './patching'

export { verdict } from './job'
export type { Job } from './job'
export const jobs: Job[] = [...patching, ...mailing, ...guessingJobs, ...leaverJobs]
