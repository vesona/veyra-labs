/** How far one has come with the work under Operations, topic by topic. */
import { Link } from 'react-router'
import { Port } from '../components/Ports'
import SectionTabs from '../components/SectionTabs'
import { Block, Loading, Meter, Page } from '../components/ui'
import { practiceLink, usePractice, type PracticeItem } from '../lib/practice'
import { useTopics } from '../lib/topics'

const kinds: { id: string; name: string; of: (i: PracticeItem) => boolean }[] = [
  { id: 'investigation', name: 'Investigations', of: (i) => i.from === 'investigation' },
  { id: 'tuning', name: 'Detection rules tuned', of: (i) => i.from === 'tuning' },
  { id: 'job', name: 'Jobs and incidents', of: (i) => i.from === 'job' || i.from === 'alerts' },
  { id: 'lesson', name: 'Lessons', of: (i) => i.kind === 'read' },
]

export default function WorkPage() {
  const { data, error } = usePractice('operations')
  const topics = useTopics(data)
  if (!data) return <Loading error={error} />
  return (
    <Page wide title="Progress" subtitle="How far you are with the work under Operations. It counts toward your skills too.">
      <SectionTabs set="Work" />
      <div className="grid items-start gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Block title="By topic">
          <ul>
            {topics?.map((t) => (
              <li key={t.id} className="py-2.5">
                <p className="mb-1.5 flex items-baseline justify-between gap-4">
                  <Link to={practiceLink(t.id)} className="font-serif text-lg font-semibold hover:text-accent hover:underline">{t.name}</Link>
                  <span className="text-sm text-muted tabular-nums">{t.done} of {t.total} done</span>
                </p>
                <Meter value={(t.done / t.total) * 100} label={`${t.name}, done`} />
              </li>
            ))}
          </ul>
        </Block>
        <Block title="By kind of work">
          <ul>
            {kinds.map(({ id, name, of }) => {
              const all = data.items.filter(of), done = all.filter((i) => i.state === 'done').length
              return (
                <li key={id} className="flex items-center gap-2.5 py-2">
                  <Port state={done === all.length ? 'on' : done || all.some((i) => i.state === 'begun') ? 'open' : 'off'} />
                  <span className="flex-1">{name}</span><span className="text-sm text-muted tabular-nums">{done} of {all.length}</span>
                </li>
              )
            })}
          </ul>
        </Block>
      </div>
    </Page>
  )
}
