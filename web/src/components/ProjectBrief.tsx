import { Check, Circle, Loader2, X } from 'lucide-react'
import { useState } from 'react'
import { post, type Attempt, type Check as Outcome } from '../lib/api'
import { openScript } from '../lib/scriptEditor'
import { Alert, Button, KeepOptions, RuledLabel, cn } from './ui'

/** An empty line after "It printed:" does not say that it printed nothing, so this does. */
const saysNothing = (detail: string) => detail.replace(/:\n(?=\nExpected:)|:\n\s*$/g, ': (nothing)')

/** What a project asks for. The learner can have the server checked against it as often as they like. */
export default function ProjectBrief({ attempt, checkable, readOnly }: {
  attempt: Attempt; checkable: boolean
  /** Lists the requirements without the button that checks them. */
  readOnly?: boolean
}) {
  const [outcomes, setOutcomes] = useState<Outcome[]>()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const project = attempt.project!
  const check = async () => {
    setBusy(true)
    setFailure('')
    try {
      await openScript.save()
      setOutcomes(await post<Outcome[]>(`/api/attempts/${attempt.id}/check`))
    } catch (e) {
      setFailure((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const met = outcomes?.filter((o) => o.passed).length
  return (
    <div className="mt-5 space-y-4">
      {([['Deliver', project.deliverables], ['Keep to', project.constraints]] as const).map(([title, lines]) => lines.length > 0 && (
        <div key={title}>
          <RuledLabel>{title}</RuledLabel>
          <ul className="list-disc pt-1 pl-5">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
        </div>
      ))}
      {(checkable || readOnly) && (
        <div>
          <RuledLabel>Requirements</RuledLabel>
          <ul>
            {project.requirements.map((label, i) => {
              const outcome = outcomes?.[i]
              return (
                <li key={label} className="flex gap-2.5 border-b border-line py-2">
                  {!outcome ? <Circle size={14} aria-hidden className="mt-1 shrink-0 text-muted" />
                    : outcome.passed ? <Check size={18} strokeWidth={3} aria-hidden className="pop mt-0.5 shrink-0 text-good" />
                    : <X size={18} strokeWidth={3} aria-hidden className="mt-0.5 shrink-0 text-bad" />}
                  <span className="min-w-0">{label}<span className="sr-only">{outcome ? outcome.passed ? ': met' : ': not met' : ''}</span>
                    {outcome && !outcome.passed && outcome.detail && <span className={cn('mt-1 block text-sm whitespace-pre-wrap break-words text-muted', outcome.detail.includes('\n') && 'font-mono')}><KeepOptions text={saysNothing(outcome.detail)} /></span>}
                  </span>
                </li>
              )
            })}
          </ul>
          {checkable && <><div className="mt-3 flex flex-wrap items-center gap-3">
            <Button size="sm" variant="secondary" disabled={busy} onClick={check}>
              {busy ? <><Loader2 size={15} className="animate-spin" /> Checking…</> : 'Check progress'}
            </Button>
            <span className="text-sm text-muted" role="status">
              {outcomes ? `${met} of ${outcomes.length} met when last checked.` : 'Costs nothing, and does not submit.'}
            </span>
          </div>
          <Alert>{failure}</Alert></>}
        </div>
      )}
    </div>
  )
}
