/** The review after a problem or a project: what you did and what each step caused, then other good ways to do it. */
import { Check, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { Fold } from './disclosure'
import CopyButton from './CopyButton'
import { KeepOptions, cn } from './ui'
import type { Attempt, JobStep } from '../lib/api'
import { lasting } from '../lib/clock'

/** The time since the job was started. */
const since = (from: string, at: string) => {
  const seconds = Math.max(0, Math.round((Date.parse(at) - Date.parse(from)) / 1000))
  return lasting(seconds)
}

/** What was wrong, or one way to build it. A script task's answer is a line and then the script, shown as code. */
export function RootCause({ text, className }: { text: string; className?: string }) {
  const script = /^(.+:)\n\n([\s\S]*)$/.exec(text)
  if (!script) return <p className={className}><KeepOptions text={text} /></p>
  return (
    <>
      <p className={className}>{script[1]}</p>
      <pre className="mt-2 overflow-x-auto rounded border border-line p-3 font-mono text-sm">{script[2]}</pre>
    </>
  )
}

export function Part({ title, small, children }: { title: string; small?: boolean; children: ReactNode }) {
  return (
    <div>
      <h3 className={small ? 'label mb-1 border-b border-line pb-1' : 'mt-7 mb-1 font-serif text-lg font-semibold'}>{title}</h3>
      {children}
    </div>
  )
}

/** The commands that changed the server, in order, with the hints taken between them. */
export function WhatYouDid({ attempt: a, small }: { attempt: Attempt; small?: boolean }) {
  const { steps = [], looked = 0 } = a.debrief ?? {}
  const walked = a.status === 'walked'
  if (!steps.length && !looked) return null
  const found = new Set(steps.flatMap((s) => s.fixed))
  const missed = a.investigation
    ? (a.debrief?.questions ?? []).flatMap((q, i) => q.evidence.length && !found.has(`Showed the evidence for question ${i + 1}`) ? [i + 1] : [])
    : []
  // A file copied in one step and renamed in the next fails "has only its new name" in between, which is no mistake.
  const cameBack = (label: string, step: JobStep) => steps.slice(steps.indexOf(step) + 1).some((later) => later.fixed.includes(label))
  const rows = [
    ...steps.map((step) => ({ at: step.at, step, hint: 0 })),
    ...a.hints.map((h) => ({ at: h.requestedAt, step: undefined, hint: h.level })),
  ].sort((x, y) => Date.parse(x.at) - Date.parse(y.at))
  return (
    <Part title={walked ? 'What the walkthrough did' : 'What you did'} small={small}>
      {!steps.length && <p className="text-muted">Nothing on the server was changed.</p>}
      {missed.length > 0 && <p className="mb-1 text-sm text-warn">No search of yours showed the evidence for {missed.length === 1 ? 'question' : 'questions'} {missed.join(', ')}.</p>}
      {!!steps.length && (
        <ol className="border-l-2 border-line">
          {rows.map(({ at, step, hint }, i) => (
            <li key={i} className="grid grid-cols-[3rem_1fr] gap-x-2 py-1.5 pl-3">
              <time dateTime={at} className="font-mono text-xs leading-5 text-muted tabular-nums">{!a.untimed && since(a.startedAt, at)}</time>
              {step ? (
                <div className="min-w-0">
                  <code className="block font-mono text-sm break-words whitespace-pre-wrap">{step.did}</code>
                  <ul className="text-sm">
                    {step.changes.map((c) => <li key={c} className="break-words text-muted">{c}</li>)}
                    {step.fixed.map((label) => <Effect key={label} good>{a.investigation ? label : `Now passes: ${label}`}</Effect>)}
                    {step.broke.map((label) => cameBack(label, step)
                      ? <li key={label} className="text-muted">Not met until a later step: {label}</li>
                      : <Effect key={label}>No longer passes: {label}</Effect>)}
                  </ul>
                </div>
              ) : <p className="text-sm text-muted">Took hint {hint}</p>}
            </li>
          ))}
        </ol>
      )}
      {looked > 0 && <p className="mt-1 text-sm text-muted">{looked === 1 ? 'One' : looked}{steps.length > 0 && ' other'} {looked === 1 ? 'command' : 'commands'} changed nothing.</p>}
    </Part>
  )
}

function Effect({ good, children }: { good?: boolean; children: ReactNode }) {
  const Mark = good ? Check : X
  return (
    <li className={cn('flex gap-1.5', good ? 'text-good' : 'text-bad')}>
      <Mark size={14} strokeWidth={3} aria-hidden className="mt-0.5 shrink-0" /><span className="min-w-0">{children}</span>
    </li>
  )
}

function Commands({ id, title, lines }: { id: string; title: string; lines: string[] }) {
  const text = lines.join('\n')
  return (
    <Fold id={id} title={title} titleClassName="text-sm">
      <div className="flex items-start gap-1 bg-sunk p-2">
        <code className="block min-w-0 flex-1 overflow-x-auto font-mono text-xs whitespace-pre">{text}</code>
        <CopyButton text={text} what="commands" />
      </div>
    </Fold>
  )
}

/** Other good ways to do the job, each with when to pick it, then the ways that fall short and what to remember. */
export function OtherWays({ attempt: a, small }: { attempt: Attempt; small?: boolean }) {
  const debrief = a.debrief
  if (!debrief) return null
  const { approaches = [], pitfalls = [], solution = [], takeaways = [] } = debrief
  return (
    <>
      {(approaches.length > 0 || solution.length > 0) && (
        <Part title={approaches.length ? a.project ? 'Good ways to build it' : 'Good ways to fix it' : 'Commands that work'} small={small}>
          {approaches.length > 0 && (
            <ul>
              {approaches.map((w, i) => (
                <li key={w.how} className="border-b border-line py-2">
                  <p><KeepOptions text={w.how} /> <span className="text-muted">{w.when}</span></p>
                  {!!w.solution?.length && <Commands id={`way.${a.id}.${i}`} title={a.project?.script ? 'Script' : 'Commands'} lines={w.solution} />}
                </li>
              ))}
            </ul>
          )}
          {/* The tested commands, unless a way above already shows its own. */}
          {solution.length > 0 && !approaches.some((w) => w.solution?.length)
            && <Commands id={`solution.${a.id}`} title={approaches.length ? 'Commands for one of them' : 'Show them'} lines={solution} />}
        </Part>
      )}
      {pitfalls.length > 0 && (
        <Part title="What falls short" small={small}>
          <ul>
            {pitfalls.map((p) => (
              <li key={p.tried} className="border-b border-line py-2">
                <p><KeepOptions text={p.tried} /></p>
                <p className="text-muted"><KeepOptions text={p.why} /></p>
              </li>
            ))}
          </ul>
        </Part>
      )}
      {takeaways.length > 0 && (
        <Part title="Worth remembering" small={small}>
          <ul className="list-disc pl-5">{takeaways.map((t) => <li key={t}><KeepOptions text={t} /></li>)}</ul>
        </Part>
      )}
    </>
  )
}
