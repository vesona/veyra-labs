/** The jobs with a terminal in the browser that belong to no operating system: the cloud, routers and security engineering. */
import { Link } from 'react-router'
import ListAndSheet, { RowStatus, useWide } from '../components/ListAndSheet'
import SectionTabs from '../components/SectionTabs'
import Sheet from '../components/Sheet'
import { Button, Difficulty, Page } from '../components/ui'
import { difficultyName } from '../lib/api'
import { jobList } from '../lib/jobList'
import { useRemembered } from '../lib/remember'
import { terminalJobs } from '../lib/terminalJobs'

const parts = {
  cloud: { title: 'Cloud', about: 'A simulated AWS account, with its command line. No sign-up and no bill.' },
  networks: { title: 'Network', about: 'Simulated routers with a command line like Cisco’s, across several sites.' },
  security: { title: 'Security', about: 'Close weaknesses in simulated Ubuntu servers, and stop false mail.' },
}

export default function TerminalJobsPage({ part }: { part: keyof typeof parts }) {
  const beside = useWide()
  const [picked, setPicked] = useRemembered<string | undefined>(`jobs.${part}`, undefined)
  const { title, about } = parts[part]
  const how = new Map(jobList().map((j) => [j.id, j]))
  const jobs = terminalJobs.filter((j) => j.part === part).map((j) => ({ ...j, begun: !!how.get(j.id)?.begun, done: !!how.get(j.id)?.done }))
  const selected = picked ?? (beside ? (jobs.find((j) => j.begun) ?? jobs.find((j) => !j.done) ?? jobs[0]).id : undefined)
  const levels = [...new Set(jobs.map((j) => j.level))].sort()
  return (
    <Page wide title={title} subtitle={about}>
      {part === 'security' && <SectionTabs set="Security" />}
      {part === 'networks' && <SectionTabs set="Network" />}
      <ListAndSheet name={part} selected={selected} choose={(id) => setPicked(id === selected && !beside ? undefined : id)}
        groups={levels.map((level) => {
          const listed = jobs.filter((j) => j.level === level)
          return {
            title: difficultyName(level), aside: `${listed.filter((j) => j.done).length} of ${listed.length} done`,
            rows: listed.map((j) => ({
              id: j.id, title: j.title, detail: j.where, state: j.begun ? 'open' as const : j.done ? 'on' as const : 'off' as const,
              status: <RowStatus open={j.begun} done={j.done && 'Done'} />,
            })),
          }
        })}
        sheet={(id, titled) => {
          const job = jobs.find((j) => j.id === id)!
          return (
            <Sheet key={id} aria-label={job.title} className="appear" stub={<Button asChild><Link to={job.to}>{job.begun ? 'Continue' : job.done ? 'Do it again' : 'Start'}</Link></Button>}>
              {titled && <h2 className="font-serif text-2xl leading-snug font-semibold">{job.title}</h2>}
              <p className="mt-1 text-sm text-muted"><Difficulty level={job.level} /></p>
              <p className="label mt-6 mb-1.5">The job</p>
              <p className="reading">{job.about}</p>
            </Sheet>
          )
        }} />
    </Page>
  )
}
