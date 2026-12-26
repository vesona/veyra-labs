import { Check } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { Button, Loading, Page, Section } from '../components/ui'
import { skillName, useApi } from '../lib/api'
import { roomName, type Room, type RoomTask } from '../lib/rooms'

const verbs = { lesson: 'Read', problem: 'Fix', project: 'Build', investigation: 'Investigate', questions: 'Answer' }

const taskLink = (task: RoomTask) =>
  task.kind === 'lesson' ? `/learn/${task.id}`
    : task.kind === 'problem' ? `/problems?start=${task.id}`
      : task.kind === 'project' ? `/projects#${task.id}`
        : task.kind === 'investigation' ? `/soc?view=investigations#${task.id}`
          : `/problems?view=questions&topic=${task.id}`

const taskName = (task: RoomTask) =>
  task.kind === 'questions' ? `${task.target} questions on ${skillName(task.id)} (${task.count} right so far)` : task.title

const Progress = ({ room }: { room: Room }) => (
  <span className={room.done === room.tasks.length ? 'inline-flex items-center gap-1 font-semibold text-good' : ''}>
    {room.done === room.tasks.length && <Check size={14} strokeWidth={3} aria-hidden />}
    {room.done} of {room.tasks.length} tasks done
  </span>
)

/** One topic worked through, task by task. Learn lists the topics. */
export default function RoomsPage() {
  const { id } = useParams()
  const { data, error } = useApi<Room[]>('/api/rooms')
  if (!data) return <Loading error={error} />

  const room = data.find((r) => r.id === id)
  if (room) return <RoomView room={room} />
  return (
    <Page title="Learn" subtitle="There is no room of that name for this system.">
      <Link to="/learn" className="link">All topics</Link>
    </Page>
  )
}

function RoomView({ room }: { room: Room }) {
  const next = room.tasks.findIndex((t) => !t.done)
  return (
    <Page title={roomName(room)} subtitle={next < 0 ? 'You have done everything in this room.' : 'Work down the list. You can come back at any time.'}
      actions={<Link to="/learn" className="link text-sm">All topics</Link>}>
      <p className="text-sm text-muted"><Progress room={room} /></p>
      <Section title="Tasks">
        <ol className="divide-y divide-line">
          {room.tasks.map((task, i) => (
            <li key={`${task.kind}-${task.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
              <span className="w-6 text-muted tabular-nums">{task.done ? <><Check size={16} strokeWidth={3} className="text-good" aria-hidden /><span className="sr-only">Done</span></> : i + 1}</span>
              <span className="min-w-0 flex-1 basis-60">{verbs[task.kind]}: <Link to={taskLink(task)} className="link">{taskName(task)}</Link></span>
              {i === next && <Button asChild className="max-sm:ml-9"><Link to={taskLink(task)}>Do this next</Link></Button>}
            </li>
          ))}
        </ol>
        <p className="mt-4 text-sm text-muted">
          Stuck on a problem? Its page can walk you through it with your AI model. Want more practice?{' '}
          <Link to={`/ask?wish=${encodeURIComponent(`Something about ${skillName(room.skill).toLowerCase()}`)}`} className="link">Ask for a lab</Link>.
        </p>
      </Section>
    </Page>
  )
}
