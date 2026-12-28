import { Link } from 'react-router'
import { fields, type ChangeText } from '../components/ChangeRecord'
import SectionTabs from '../components/SectionTabs'
import { Loading, Page } from '../components/ui'
import { useApi, when } from '../lib/api'

type Entry = { attemptId: string; title: string; endedAt: string; record: ChangeText }

export default function RecordsPage() {
  const { data, error } = useApi<Entry[]>('/api/records')
  if (!data) return <Loading error={error} />
  return (
    <Page title="Change records" subtitle="What you wrote down after your jobs.">
      <SectionTabs set="Progress" />
      {data.length === 0 && <p className="text-muted">No records yet. Finish a problem, then write one under its result. The lesson <Link to="/learn/planned-changes" className="link">Changing a running system safely</Link> says what belongs in one.</p>}
      {data.map((entry) => (
        <article key={entry.attemptId} className="border-b border-line py-4 first:pt-0">
          <h2 className="font-serif text-lg font-semibold"><Link to={`/attempts/${entry.attemptId}`} className="hover:underline">{entry.title}</Link></h2>
          <p className="font-mono text-sm text-muted">{when(entry.endedAt)}</p>
          <dl className="reading mt-2">
            {fields.filter((f) => entry.record[f.id]).map((f) => (
              <div key={f.id} className="mt-2"><dt className="font-semibold">{f.label}</dt><dd className="whitespace-pre-wrap text-muted">{entry.record[f.id]}</dd></div>
            ))}
          </dl>
        </article>
      ))}
    </Page>
  )
}
