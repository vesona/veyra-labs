/** The cloud jobs, listed on the Problems screen for every system. */
import { Link } from 'react-router'
import { Section } from '../components/ui'
import { difficultyName } from '../lib/api'
import { progressOf } from '../places/progress'
import { catalog } from './catalog'
import { jobId } from './saved'

export default function CloudJobs() {
  return (
    <Section id="cloud" title="Cloud" aside="A simulated AWS account. No sign-up, no bill.">
      <ul className="flex flex-col gap-2">
        {catalog.map((job) => (
          <li key={job.id} className="flex flex-wrap items-baseline gap-x-3">
            <Link to={`/cloud/${job.id}`} className="link font-serif">{job.title}</Link>
            <span className="text-sm text-muted">{job.about} {difficultyName(job.level)}.</span>
            {progressOf(jobId(job.id)) === 'done' && <span className="text-sm font-semibold text-good">Done</span>}
          </li>
        ))}
      </ul>
    </Section>
  )
}
