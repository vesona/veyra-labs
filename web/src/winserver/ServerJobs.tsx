/** The practice Windows Server's jobs, listed on the Problems screen. */
import { Link } from 'react-router'
import { Section } from '../components/ui'
import { jobs } from './jobs'
import { progressOf } from '../places/progress'
import { jobId } from './saved'

export default function ServerJobs() {
  return (
    <Section title="Windows Server" aside="Simulated here. No VM needed.">
      <ul className="flex flex-col gap-2">
        {jobs.map((job) => (
          <li key={job.id} className="flex flex-wrap items-baseline gap-x-3">
            <Link to={`/winserver/${job.id}`} className="link font-serif">{job.title}</Link>
            <span className="text-sm text-muted">{job.about}</span>
            {progressOf(jobId(job)) === 'done' && <span className="text-sm font-semibold text-good">Done</span>}
          </li>
        ))}
      </ul>
    </Section>
  )
}
