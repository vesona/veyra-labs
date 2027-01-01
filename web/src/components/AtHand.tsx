import { Link } from 'react-router'
import { useApi } from '../lib/api'
import type { LessonList } from '../lib/lessons'
import { isExam } from '../lib/rhcsa'
import { comesLater, rhcsaHelp } from '../lib/rhcsaHelp'
import { Menu, menuRow } from './NavMenu'
import { cn } from './ui'

/** The most lessons named for a problem that has none of its own, only ones near its subject. */
const MOST_NEAR = 3

/**
 * What to read before and during a problem: the lessons that teach its subject and, for an RHCSA task, the manual pages.
 * It names where to look and never what to do. A mock exam has none, as on the day itself.
 */
export default function AtHand({ exercise, skills, during, className }: {
  exercise: string; skills: string[]; /** Beside open work, a lesson opens in a tab of its own. */ during?: boolean; className?: string }) {
  const { data } = useApi<LessonList>('/api/lessons')
  const help = rhcsaHelp(exercise)
  if (!data || isExam(exercise)) return null
  // Every lesson it needs: those that practise it and those named for it, in the order they are read.
  const needed = data.lessons.filter((l) => l.practice.includes(exercise) || help?.lessons.includes(l.id))
  // Without any, those on what it practices.
  const lessons = needed.length || help ? needed : data.lessons.filter((l) => skills.includes(l.skill)).slice(0, MOST_NEAR)
  const pages = help?.pages ?? []
  if (!lessons.length && !pages.length) return null
  return (
    <section aria-label="Look it up" className={cn('at-hand', className)}>
      {lessons.length > 0 && <>
        <h3 className="label">{lessons.length === 1 ? 'The lesson' : 'The lessons'}</h3>
        {/* Beside open work, several lessons stay behind one button, so that the task keeps its room. */}
        {during && lessons.length > 1 ? (
          <div>
            <Menu name="Lessons" label={`${lessons.length} lessons`} className="link flex w-max items-center gap-1 font-semibold" panelClass="max-w-[22rem] py-1">
              {(close) => lessons.map((l) => (
                <Link key={l.id} to={`/learn/${l.id}`} className={cn(menuRow, 'border-transparent hover:border-accent')} target="_blank" rel="noreferrer" onClick={close}>
                  {l.title}{l.completed && <span className="text-good"> · {l.marked ? 'marked done' : 'passed'}</span>}
                </Link>
              ))}
            </Menu>
          </div>
        ) : (
          <ul>
            {lessons.map((l) => (
              <li key={l.id}>
                <Link to={`/learn/${l.id}`} className="link font-semibold" {...during && { target: '_blank', rel: 'noreferrer' }}>{l.title}</Link>
                {l.completed && <span className="text-good"> · {l.marked ? 'marked done' : 'passed'}</span>}
                {!during && <span className="block text-muted">{l.summary.replaceAll('`', '')}</span>}
              </li>
            ))}
          </ul>
        )}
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
