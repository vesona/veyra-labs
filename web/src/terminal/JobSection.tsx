/** Jobs with a terminal in the browser, listed on the Problems screen for every system. */
import { Link } from 'react-router'
import { Section } from '../components/ui'
import { difficultyName } from '../lib/api'
import { terminalJobs } from '../lib/terminalJobs'
import { progressOf } from '../places/progress'

export default function JobSection({ id, title, aside }: { /** The part of the address too, such as cloud. */ id: string; title: string; aside: string }) {
  return (
    <Section id={id} title={title} aside={aside}>
      <ul className="flex flex-col gap-2">
        {terminalJobs.filter((job) => job.part === id).map((job) => (
          <li key={job.id} className="flex flex-wrap items-baseline gap-x-3">
            <Link to={job.to} className="link font-serif">{job.title}</Link>
            <span className="text-sm text-muted">{job.about} {difficultyName(job.level)}.</span>
            {progressOf(job.id) === 'done' && <span className="text-sm font-semibold text-good">Done</span>}
          </li>
        ))}
      </ul>
    </Section>
  )
}
