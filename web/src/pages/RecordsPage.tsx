import { Link } from 'react-router'
import { fields, type ChangeText } from '../components/ChangeRecord'
import SectionTabs from '../components/SectionTabs'
import { Block, Loading, Page } from '../components/ui'
import { useApi, when } from '../lib/api'

type Entry = { attemptId: string; title: string; endedAt: string; record: ChangeText }

export default function RecordsPage() {
  const { data, error } = useApi<Entry[]>('/api/records')
  if (!data) return <Loading error={error} />
  return (
    <Page wide title="Change records" subtitle="What you wrote down after your jobs.">
      <SectionTabs set="Progress" />
      {data.length === 0 && <p className="text-muted">No records yet. Finish a problem, then write one under its result. The lesson <Link to="/learn/planned-changes" className="link">Changing a running system safely</Link> says what belongs in one.</p>}
      <div className="space-y-5">
      {data.map((entry) => (
        <Block key={entry.attemptId} label={entry.title} title={<Link to={`/attempts/${entry.attemptId}`} className="hover:underline">{entry.title}</Link>}
          aside={<p className="font-mono text-sm text-muted">{when(entry.endedAt)}</p>}>
          <dl className="divide-y divide-line">
            {fields.filter((f) => entry.record[f.id]).map((f) => (
              <div key={f.id} className="grid gap-x-6 py-2.5 sm:grid-cols-[11rem_minmax(0,1fr)]"><dt className="font-semibold">{f.label}</dt><dd className="reading whitespace-pre-wrap">{entry.record[f.id]}</dd></div>
            ))}
          </dl>
        </Block>
      ))}
      </div>
    </Page>
  )
}
