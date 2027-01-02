import { Loader2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { post, useApi } from '../lib/api'
import Sheet from './Sheet'
import { Episodes, type Outcome } from './Tuning'
import { Alert, Block, Button, Loading, Note, Title, cn } from './ui'

type Task = { id: string; kind: 'search' | 'rule'; title: string; task: string; solved: boolean; column?: string }
type Columns = { name: string; type: string }[]
export type LogList = { available: boolean; table: string; columns: Columns; tasks: Task[]; syslogColumns: Columns; servers: Task[] }
type Rule = { organization: string; days: number; alerts: number; attacks: number; caught: number; falseAlarms: number; breakInsOnly: boolean; episodes: Outcome[] }
type Result = { columns: string[]; rows: string[][]; total: number; records: number; passed: boolean | null; message: string; oneWay: string | null; rule: Rule | null }

// The lesson's table, searched with nothing to solve.
const free: Task = { id: '', kind: 'search', title: 'Try things out', task: 'A small table of records to try anything on. It is the one the lesson uses.', solved: false }

// What was typed for each exercise stays while the app is open, so that looking at another one loses nothing.
const drafts = new Map<string, string>()

/** Search Windows security logs with KQL, and turn a search into an alert rule. */
export default function LogSearch() {
  const { data, error, reload } = useApi<LogList>('/api/soc/logs')
  const [chosen, setChosen] = useState('')
  if (!data) return <Loading error={error} />
  const open = data.tasks.find((t) => t.id === chosen) ?? free

  const group = (title: string, tasks: Task[]) => (
    <Block title={title} flush>
      <ul className="divide-y divide-line">
        {tasks.map((t) => (
          <li key={t.id}>
            <button type="button" aria-pressed={t.id === open.id} onClick={() => setChosen(t.id)}
              className={cn('flex w-full items-baseline justify-between gap-4 border-l-3 px-4 py-2.5 text-left',
                t.id === open.id ? 'border-accent bg-surface font-semibold' : 'border-transparent text-muted hover:bg-sunk hover:text-ink')}>
              <span className="font-serif">{t.title}</span>
              {t.solved && <span className="text-sm text-good">Passed</span>}
            </button>
          </li>
        ))}
      </ul>
    </Block>
  )

  return (
    <div className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]">
      <section aria-label="Exercises" className="space-y-4">
        <p className="reading">
          Search Windows sign-in records with KQL, the query language of Microsoft Sentinel. Then write alert rules that
          catch attacks and leave ordinary work alone.
        </p>
        <p className="text-sm text-muted">New to this? <Link to="/learn/log-queries" className="link">Read the lesson.</Link> No VM needed.</p>
        {!data.available && <Note tone="warn" className="text-sm">The exercises need Veyra, which this copy of Veyra Labs was built without.</Note>}
        {group('Start here', [free])}
        {group('Search', data.tasks.filter((t) => t.kind === 'search'))}
        {group('Alert rules', data.tasks.filter((t) => t.kind === 'rule'))}
      </section>
      <div className="min-w-0">
        <QueryEditor key={open.id} task={open} table={data.table} columns={data.columns} record={reload} available={data.available} />
      </div>
    </div>
  )
}

/** One exercise: the query, what it returns and how it was judged. `lines` are a server's own records, for a job's rule. */
export function QueryEditor({ task, table, columns, record, available, lines }: {
  task: Task; table: string; columns: Columns; record: () => void; available: boolean; lines?: { time: string; computer: string; process: string; processId: number | null; message: string }[]
}) {
  const [query, setQuery] = useState(() => drafts.get(task.id) ?? `${table}\n`)
  const [result, setResult] = useState<Result>()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const usable = !task.id || available

  const run = async () => {
    if (busy || !usable) return
    setBusy(true)
    setFailure('')
    try {
      const next = await post<Result>('/api/soc/logs/run', { query, exercise: task.id || null, lines })
      setResult(next)
      if (next.passed) record()
    } catch (e) {
      setResult(undefined)
      setFailure((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  // The result is below the query, so each run brings it into view.
  const shown = useRef<HTMLDivElement>(null)
  useEffect(() => { shown.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [result])

  return (
    <>
      <Sheet aria-label={task.title} className="appear" stub={
        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={!usable || busy} onClick={run}>
            {busy ? <><Loader2 size={16} className="animate-spin" /> Running…</> : task.kind === 'rule' ? 'Run the rule' : 'Run'}
          </Button>
          <span className="text-sm text-muted">Ctrl+Enter also runs it.</span>
        </div>
      }>
        <Title size="lg">{task.title}</Title>
        <p className="reading mt-3">{task.task}</p>
        {task.id && !lines && <p className="reading mt-2 text-sm text-muted">These are not the lesson’s records. There are many more of them.</p>}
        {task.kind === 'rule' && (
          <p className="reading mt-2 text-sm text-muted">Each row your query returns is one alert. Keep the {task.column ?? 'IpAddress'} column, so an alert says who it is about.</p>
        )}
        <label className="mt-4 block">
          <span className="text-sm font-semibold">Query</span>
          <textarea aria-label="Query" value={query} rows={Math.min(18, Math.max(6, query.split('\n').length + 1))} spellCheck={false} autoCapitalize="off" autoComplete="off"
            onChange={(e) => { setQuery(e.target.value); drafts.set(task.id, e.target.value) }}
            onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void run() } }}
            className="mt-1 block w-full resize-y !font-mono text-sm !leading-relaxed" />
        </label>
        <details className="mt-2">
          <summary className="cursor-pointer text-sm font-semibold text-muted">Columns of {table}</summary>
          <ul className="mt-2 grid gap-x-8 text-sm sm:grid-cols-2">
            {columns.map((c) => <li key={c.name} className="flex justify-between gap-3"><code>{c.name}</code><span className="text-muted">{c.type}</span></li>)}
          </ul>
        </details>
        <Alert>{failure}</Alert>
      </Sheet>

      {result && (
        <div ref={shown} className="mt-8 space-y-8 scroll-mt-4">
          {result.passed !== null && (
            <Note tone={result.passed ? 'good' : 'warn'} role="status">{result.message}</Note>
          )}
          {result.rule && <Judged rule={result.rule} />}
          <Block title="Result" aside={<span className="text-sm text-muted">{result.total.toLocaleString()} {result.total === 1 ? 'row' : 'rows'} from {result.records.toLocaleString()} records</span>} flush>
            {result.total === 0 ? <p className="panel-body text-muted">No rows.</p> : (
              <div className="max-h-[28rem] overflow-auto" tabIndex={0} role="group" aria-label="Result rows">
                <table className="w-full text-left font-mono text-xs tabular-nums">
                  <thead className="sticky top-0 bg-surface">
                    <tr>{result.columns.map((c) => <th key={c} scope="col" className="px-3 py-2 font-semibold whitespace-nowrap">{c}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {result.rows.map((row, i) => <tr key={i}>{row.map((v, j) => <td key={j} className="px-3 py-1 whitespace-nowrap">{v}</td>)}</tr>)}
                  </tbody>
                </table>
              </div>
            )}
            {result.total > result.rows.length && <p className="panel-body text-sm text-muted">The first {result.rows.length} rows are shown.</p>}
          </Block>
          {result.oneWay && (
            <details>
              <summary className="cursor-pointer font-semibold">One way to write it</summary>
              <p className="mt-2 text-sm text-muted">Yours passed, so it is right too. This is for comparing.</p>
              <pre className="mt-2 overflow-x-auto bg-sunk p-3 font-mono text-sm">{result.oneWay}</pre>
            </details>
          )}
        </div>
      )}
    </>
  )
}

/** What a rule caught and what it got wrong. */
function Judged({ rule }: { rule: Rule }) {
  const targets = rule.episodes.filter((e) => e.attack)
  const others = rule.episodes.filter((e) => !e.attack && e.flagged)
  const what = rule.breakInsOnly ? 'break-ins' : 'attacks'
  return (
    <Block title="What the rule did" aside={<span className="text-sm text-muted">{`${rule.organization} · ${rule.days} days`}</span>}>
      <p className="text-lg font-semibold">
        Caught {rule.caught} of {rule.attacks} {what}, with {rule.falseAlarms} false {rule.falseAlarms === 1 ? 'alarm' : 'alarms'}
        <span className="font-normal text-muted"> ({rule.alerts} {rule.alerts === 1 ? 'alert' : 'alerts'} in all)</span>
      </p>
      <h3 className="label mt-4">{rule.breakInsOnly ? 'Break-ins' : 'Attacks'}</h3>
      <Episodes list={targets} />
      <h3 className="label mt-4">{rule.breakInsOnly ? 'Other things it flagged' : 'Normal activity it flagged'}</h3>
      {others.length > 0 && <p className="mt-1 text-sm text-muted">False alarms are counted as alerts. One thing listed here can set off several, and one alert can cover several.</p>}
      {others.length ? <Episodes list={others} /> : <p className="mt-1 text-sm text-muted">None.</p>}
    </Block>
  )
}
