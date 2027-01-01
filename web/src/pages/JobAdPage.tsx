import { useState } from 'react'
import { Link } from 'react-router'
import { ModelNeeded } from '../components/ModelPicker'
import SectionTabs from '../components/SectionTabs'
import { Alert, Button, Field, Page, Section, Tick, Title } from '../components/ui'
import { AiWaiting } from '../components/Working'
import { post, useApi } from '../lib/api'
import { useAiReady } from '../lib/models'
import { practiceLink, useOpenItem, usePractice, type PracticeItem } from '../lib/practice'
import { useRemembered } from '../lib/remember'
import { systemName } from '../lib/systems'

type Span = { start: number; length: number; byModel: boolean }
type Item = { from: string; id: string }
type Status = 'shown' | 'helped' | 'missing' | 'read' | 'none'
type Row = {
  id: string; name: string; status: Status; extra: boolean; byModel: boolean; spans: Span[]
  solved: number; work: number; examTasks: number; proof: Item[]; next: Item[]; topic: string | null
  scores: { skill: string; area: string; score: number }[]
}
type Report = { rows: Row[] }

/** In the order they are shown: what to work on comes first. */
const GROUPS: { status: Status; title: string; note: string }[] = [
  { status: 'missing', title: 'Not shown yet', note: 'The app has practice for these. You have not solved any of it.' },
  { status: 'helped', title: 'Solved only with hints', note: 'Do one again without help.' },
  { status: 'read', title: 'Lessons only', note: 'The app explains these but cannot test you on them.' },
  { status: 'none', title: 'Not taught here', note: 'Learn these somewhere else.' },
  { status: 'shown', title: 'Solved work to show', note: 'You solved something here. It does not mean you have all the job needs.' },
]

const areaName = (area: string) => (area === 'rhcsa' ? 'RHCSA' : systemName(area))

export default function JobAdPage() {
  // Kept for this browser tab, so that going off to practice does not lose it. It is saved nowhere else.
  const [ad, setAd] = useRemembered('jobad.text', '')
  const [read, setRead] = useRemembered<{ ad: string; report: Report } | undefined>('jobad.report', undefined)
  const [busy, setBusy] = useState<'words' | 'model'>()
  const [failure, setFailure] = useState('')
  const [agreed, setAgreed] = useState(false)
  const { ready } = useAiReady()
  const ai = useApi<{ endpoint: string }>('/api/ai/settings')
  const { data: practice } = usePractice()
  const local = !ai.data || /^https?:\/\/(localhost|127\.|\[::1\])/i.test(ai.data.endpoint)

  const run = async (useModel: boolean) => {
    setBusy(useModel ? 'model' : 'words')
    setFailure('')
    try {
      setRead({ ad, report: await post<Report>('/api/jobad', { ad, useModel, allowRemote: !local && agreed }) })
    } catch (e) {
      setFailure((e as Error).message)
    }
    setBusy(undefined)
  }

  const items = new Map(practice?.items.map((i) => [`${i.from}.${i.id}`, i]))
  const find = (wanted: Item[]) => wanted.flatMap((w) => items.get(`${w.from}.${w.id}`) ?? [])
  const rows = read?.report.rows ?? []
  // One thing for each of the first few gaps: the plan.
  const plan = GROUPS.slice(0, 3).flatMap((g) => rows.filter((r) => r.status === g.status))
    .sort((a, b) => Number(a.extra) - Number(b.extra) || b.spans.length - a.spans.length)
    .flatMap((row) => {
      const item = find(row.next)[0]
      return item ? [{ row, item }] : []
    })
    .filter((step, at, all) => all.findIndex((s) => s.item === step.item) === at)
    .slice(0, 5)

  return (
    <Page wide title="Job ad" subtitle="Paste a job ad to see what it asks for, what you have solved, and what to practice next.">
      <SectionTabs set="Progress" />
      <Field>
        The job ad
        <textarea className="min-h-40 w-full" rows={8} maxLength={20000} value={ad} onChange={(e) => setAd(e.target.value)} />
      </Field>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button onClick={() => void run(false)} disabled={!ad.trim() || !!busy}>Read the ad</Button>
        <Button variant="secondary" onClick={() => void run(true)} disabled={!ad.trim() || !!busy || !ready || (!local && !agreed)}>
          {busy === 'model' ? <AiWaiting>Reading…</AiWaiting> : 'Read it with AI too'}
        </Button>
        {ad && <Button variant="ghost" onClick={() => { setAd(''); setRead(undefined) }}>Clear</Button>}
      </div>
      <p className="mt-2 text-sm text-muted">
        {local ? 'The ad stays on this computer. It is not saved.' : 'Reading the ad without AI keeps it on this computer.'}
      </p>
      {!local && <Tick checked={agreed} onChange={(e) => setAgreed(e.target.checked)}>Send this ad to my AI server, which is not on this computer ({ai.data!.endpoint})</Tick>}
      <ModelNeeded />
      <Alert>{failure}</Alert>

      {read && (
        <div className="mt-8" aria-live="polite">
          {read.ad !== ad && <p className="mb-4 text-muted">You changed the ad. Read it again to update what is below.</p>}
          {rows.length === 0 && <p>No skill on the app's list was found. Check that you pasted the part about the work and the skills.</p>}
          <div className="grid grid-cols-1 items-start gap-x-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div>
              {plan.length > 0 && (
                <Section title="Practice next">
                  <ol className="space-y-3">
                    {plan.map(({ row, item }, at) => (
                      <li key={row.id} className="flex gap-3">
                        <span aria-hidden className="text-muted tabular-nums">{at + 1}</span>
                        <span><ItemLink item={item} /><span className="block text-sm text-muted">For {row.name}</span></span>
                      </li>
                    ))}
                  </ol>
                </Section>
              )}
              {GROUPS.map((group) => {
                const mine = rows.filter((r) => r.status === group.status)
                return mine.length > 0 && (
                  <Section key={group.status} title={group.title} aside={mine.length}>
                    <p className="mb-4 text-muted">{group.note}</p>
                    <ul className="space-y-6">
                      {mine.map((row) => <Need key={row.id} row={row} ad={read.ad} find={find} />)}
                    </ul>
                  </Section>
                )
              })}
            </div>
            {rows.length > 0 && (
              <Section title="Your ad">
                <p className="mb-3 text-sm text-muted">
                  Marked words were found. The list of words is not complete, so read the unmarked lines yourself.
                </p>
                <Marked ad={read.ad} spans={rows.flatMap((r) => r.spans)} />
              </Section>
            )}
          </div>
        </div>
      )}
    </Page>
  )
}

function ItemLink({ item }: { item: PracticeItem }) {
  const open = useOpenItem()
  return <Link to={item.to} className="link" onClick={(e) => void open(item, e)}>{item.kind === 'read' ? `Lesson: ${item.title}` : item.title}</Link>
}

/** The words of the ad this came from, each once. */
const quotes = (row: Row, ad: string) => [...new Map(row.spans.map((s) => {
  const text = ad.slice(s.start, s.start + s.length).replace(/\s+/g, ' ')
  return [text.toLowerCase(), text]
})).values()]

function Need({ row, ad, find }: { row: Row; ad: string; find: (items: Item[]) => PracticeItem[] }) {
  const proof = find(row.proof)
  const next = find(row.next)
  return (
    <li>
      <Title as="h3" size="sm">{row.name}</Title>
      <p className="mt-0.5 text-sm text-muted">
        The ad says {quotes(row, ad).map((q, at) => <span key={q}>{at > 0 && ', '}<q className="text-ink">{q}</q></span>)}
        {row.extra && ' · nice to have'}{row.byModel && ' · found by AI, so check it'}
      </p>
      {row.solved > 0 && (
        <p className="mt-1">
          <b className="tabular-nums">{row.solved}</b> of {row.work} solved
          {proof.length > 0 && <>: {proof.map((p, at) => <span key={p.id}>{at > 0 && ', '}<ItemLink item={p} /></span>)}{row.solved > proof.length && ' and more'}</>}
        </p>
      )}
      {row.examTasks > 0 && <p className="mt-0.5"><b className="tabular-nums">{row.examTasks}</b> mock exam tasks passed</p>}
      {row.scores.length > 0 && (
        <p className="mt-0.5 text-sm text-muted">Progress score out of 100: {row.scores.map((s) => `${areaName(s.area)} ${s.score}`).join(', ')}</p>
      )}
      {row.status !== 'shown' && next.length > 0 && (
        <ul className="mt-1">{next.map((n) => <li key={n.from + n.id}><ItemLink item={n} /></li>)}</ul>
      )}
      {row.topic && <p className="mt-1 text-sm"><Link to={`${practiceLink(row.topic)}&system=any`} className="link" aria-label={`All practice for ${row.name}`}>All practice for this topic</Link></p>}
    </li>
  )
}

/** The ad as it was pasted, with what was found marked. */
function Marked({ ad, spans }: { ad: string; spans: Span[] }) {
  const parts = []
  let done = 0
  for (const s of spans.toSorted((a, b) => a.start - b.start || b.length - a.length)) {
    const end = s.start + s.length
    if (end <= done) continue
    const start = Math.max(s.start, done)
    parts.push(ad.slice(done, start), <mark key={start} className="bg-transparent font-semibold text-ink underline decoration-accent decoration-2 underline-offset-4">{ad.slice(start, end)}</mark>)
    done = end
  }
  parts.push(ad.slice(done))
  return <p className="reading break-words whitespace-pre-wrap">{parts}</p>
}
