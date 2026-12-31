import { Link } from 'react-router'
import { useApi } from '../lib/api'
import type { LessonList } from '../lib/lessons'
import { isExam } from '../lib/rhcsa'
import { comesLater, rhcsaHelp } from '../lib/rhcsaHelp'
import { cn } from './ui'

const MOST = 3

/**
 * What to read before and during a problem: the lessons that teach its subject and, for an RHCSA task, the manual pages.
 * It names where to look and never what to do. A mock exam has none, as on the day itself.
 */
export default function AtHand({ exercise, skills, during, className }: {
  exercise: string; skills: string[]; /** Beside open work, a lesson opens in a tab of its own. */ during?: boolean; className?: string }) {
  const { data } = useApi<LessonList>('/api/lessons')
  const help = rhcsaHelp(exercise)
  if (!data || isExam(exercise)) return null
  const own = data.lessons.filter((l) => l.practice.includes(exercise))
  const named = data.lessons.filter((l) => help?.lessons.includes(l.id) && !own.includes(l))
  // Without a lesson of its own, those on what it practices.
  const near = help || own.length ? [] : data.lessons.filter((l) => skills.includes(l.skill))
  const lessons = [...own, ...named, ...near].slice(0, MOST)
  const pages = help?.pages ?? []
  if (!lessons.length && !pages.length) return null
  return (
    <section aria-label="Look it up" className={cn('at-hand', className)}>
      {lessons.length > 0 && <>
        <h3 className="label">{lessons.length === 1 ? 'The lesson' : 'The lessons'}</h3>
        <ul>
          {lessons.map((l) => (
            <li key={l.id}>
              <Link to={`/learn/${l.id}`} className="link font-semibold" {...during && { target: '_blank', rel: 'noreferrer' }}>{l.title}</Link>
              {l.completed && <span className="text-good"> · passed</span>}
              {!during && <span className="block text-muted">{l.summary.replaceAll('`', '')}</span>}
            </li>
          ))}
        </ul>
      </>}
      {pages.length > 0 && <>
        <h3 className="label">In the manual</h3>
        <p>
          {pages.map((page) => { const [, name, section] = /^(.+)\((\d)\)$/.exec(page)!; return <code key={page} className="literal mr-2 inline-block">man {section === '1' || section === '8' ? '' : `${section} `}{name}</code> })}
          <span className="block text-muted">Type one in the terminal. {pages.some(comesLater) && 'A program brings its own pages, so they open once it is installed. '}The exam has manual pages too.</span>
        </p>
      </>}
    </section>
  )
}
