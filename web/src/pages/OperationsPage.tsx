/** Today under Operations, on the same frame as a system's own. Built from the list of everything to practice. */
import { Task } from '../components/Prose'
import { Link } from 'react-router'
import { NeedsLabel } from '../components/Needs'
import Sheet from '../components/Sheet'
import TodayFrame, { AnotherLook, ComingUp, OpenWork, RecentWork, ShortOrLong, TodayTown, YourRecord, lookAgain, openOf, useJobs, worthAnotherLook } from '../components/TodayFrame'
import RoomPicture from '../components/RoomPicture'
import Town from '../components/Town'
import { Button, Difficulty, Loading } from '../components/ui'
import { attemptOf, difficultyName, useApi, type Attempt, type Dashboard } from '../lib/api'
import { KINDS, usePractice, type PracticeItem } from '../lib/practice'
import { usePrefs } from '../lib/prefs'
import { useTopics } from '../lib/topics'

const AHEAD = 5

/** What to do next, easiest first and a different kind each time, so that the start is not five of the same. */
function ahead(items: PracticeItem[]) {
  // The alert queue and the drills have no end, so they are offered as the long and the short thing instead.
  const left = items.filter((i) => i.state === 'new' && i.from !== 'alerts' && i.kind !== 'drill').toSorted((a, b) => a.difficulty - b.difficulty)
  const byKind = KINDS.map((k) => left.filter((i) => i.kind === k.id))
  const list: PracticeItem[] = []
  for (let round = 0; list.length <= AHEAD && round < AHEAD; round++) for (const kind of byKind) if (kind[round]) list.push(kind[round])
  return list
}

export default function OperationsPage() {
  const { prefs } = usePrefs()
  const { data: practice, error } = usePractice('operations')
  const { data } = useApi<Dashboard>('/api/dashboard')
  const { data: attempts } = useApi<Attempt[]>('/api/attempts')
  const topics = useTopics(practice)
  const jobs = useJobs()
  if (!practice || !data || !attempts) return <Loading error={error} />

  const { items } = practice
  const mine = attempts.filter((a) => attemptOf(a, null))
  const active = openOf(attempts, null)[0]
  const job = active ? undefined : jobs.find((j) => j.begun && !j.os)
  const [first, ...rest] = ahead(items)
  const item = active ? items.find((i) => i.id === active.exerciseId) : job ? items.find((i) => i.id === job.id) : first
  const begun = active ?? job
  const title = begun?.title ?? first?.title ?? 'You have done everything here'
  const kind = KINDS.find((k) => k.id === item?.kind)
  const done = (from: string) => { const all = items.filter((i) => i.from === from); return `${all.filter((i) => i.state === 'done').length} of ${all.length}` }
  const shift = items.find((i) => i.from === 'alerts'), drill = items.find((i) => i.kind === 'drill')

  return (
    <TodayFrame subtitle="Security, networks and the cloud: work that belongs to no one operating system."
      caption={['The security room', 'Your network and security work. The lamps come on as you finish it.']}
      picture={<RoomPicture room="security" about="The operations room. Go to the places for networks and security" to="/operations/places"
        lit={items.length ? items.filter((i) => i.state === 'done').length / items.length : 0} />}
      side={<YourRecord data={data} numbers={[['Investigations solved', done('investigation')], ['Jobs done', done('job')], ['Rules tuned', done('tuning')]]} />}>
      <Sheet aria-labelledby="next-title" stub={
        <Button asChild size="lg"><Link to={active ? `/attempts/${active.id}` : job?.to ?? first?.to ?? '/practice'}>{active ? 'Resume the investigation' : job ? 'Resume your work' : !first ? 'Find practice' : first.kind === 'read' ? 'Read the lesson' : 'Start'}</Link></Button>
      }>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="label text-accent">{begun ? 'Where you left off' : 'Your next step'}</span>
          {item && <span className="flex flex-wrap items-center gap-x-4 text-sm text-muted"><span>{item.where ?? kind?.name}</span><Difficulty level={item.difficulty} /><NeedsLabel needs={item.needs} /></span>}
        </p>
        <h2 id="next-title" className="job-name mt-2">{title}</h2>
        {active?.ticket && <Task text={active.ticket} className="mt-3" />}
        <p className="mt-3 text-muted">{begun ? 'It is as you left it.' : kind?.note}</p>
      </Sheet>

      <ComingUp aside={<Link to="/operations/learn" className="link text-sm">All lessons</Link>}
        items={(begun && first ? [first, ...rest] : rest).slice(0, AHEAD).map((i) => ({ id: i.id, kind: i.kind === 'read' ? 'Read' : 'Do', title: i.title, to: i.to, note: i.kind === 'read' ? 'Lesson' : i.where ?? difficultyName(i.difficulty) }))} />
      {topics && <TodayTown><Town topics={topics} /></TodayTown>}
      {prefs.todayChoices && <ShortOrLong choices={[
        drill && { title: 'Networking drills', why: 'A few short questions with new numbers every time.', to: '/operations/drills' },
        shift && { title: 'A shift at the alert queue', why: 'Alerts from several companies. Decide which are real.', to: shift.to },
      ]} />}
      <OpenWork attempts={attempts} jobs={jobs.filter((j) => j !== job)} os={null} after={active?.id} />
      {prefs.todayReview && <AnotherLook items={worthAnotherLook(mine).map(lookAgain)} all="/operations/history" />}
      <RecentWork attempts={mine} all="/operations/history" />
    </TodayFrame>
  )
}
