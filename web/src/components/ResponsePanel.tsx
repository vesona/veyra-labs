import { useState } from 'react'
import { stamp, type LogEvent } from '../lib/investigation'
import type { ActionKind, ResponseCase, ResponseView } from '../lib/soc'
import { Button } from './ui'

/** Minutes as a person would say them: a quiet night can jump a long way. */
const spent = (minutes: number) => {
  const hours = Math.floor(minutes / 60)
  const rest = `${minutes % 60} ${minutes % 60 === 1 ? 'minute' : 'minutes'}`
  return hours ? `${hours} ${hours === 1 ? 'hour' : 'hours'} ${rest}` : rest
}

/** The shift's clock: how far the night has moved, and the way to let it move on. */
export function Clock({ response, open, busy, wait }: { response: ResponseView; open: number; busy: boolean; wait: () => void }) {
  if (!response.clock) {
    return (
      <p className="mt-3 border-b border-line pb-2 text-sm text-muted">
        No clock: all the logs are here. What you do counts from when the alert you have open came in.
      </p>
    )
  }
  return (
    <section aria-label="Clock" className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-line pb-2">
      <p className="text-sm">
        <b className="tabular-nums">{spent(response.minutes)}</b> into the shift
        <span className="block text-muted">Time moves when you decide an alert or wait. Reading costs none.</span>
      </p>
      {(open > 0 || response.moreComing) && (
        <Button size="sm" variant="secondary" disabled={busy} onClick={wait}>{open ? 'Wait a minute' : 'Wait for the next alert'}</Button>
      )}
    </section>
  )
}

/** One thing that can be done: to a computer, an address, an account or a session. */
type Target = { kind: ActionKind; target: string; name: string }
const verbs = { isolate: 'Isolate', block: 'Block', reset: 'Reset password of', end: 'End session of', rule: 'Remove rule' } as const
const done = { isolate: 'Isolated', block: 'Blocked', reset: 'Reset the password of', end: 'Ended the session', rule: 'Removed the rule' } as const

const targetsOf = (panel: ResponseCase): Target[] => [
  ...panel.computers.map((v) => ({ kind: 'isolate' as const, target: v, name: v })),
  ...panel.addresses.map((v) => ({ kind: 'block' as const, target: v, name: v })),
  ...panel.accounts.map((v) => ({ kind: 'reset' as const, target: v, name: v })),
  ...panel.sessions.map((s) => ({ kind: 'end' as const, target: s.id, name: s.label })),
  ...panel.rules.map((r) => ({ kind: 'rule' as const, target: r.id, name: r.label })),
]

/** A record can name an account with its domain in front or behind. */
const bare = (value: string) => value.slice(value.lastIndexOf('\\') + 1).split('@')[0].toLowerCase()

/** What in this record can be acted on: only what the server already offers. */
function targetsIn(event: LogEvent, panel: ResponseCase) {
  const values = event.fields.map((f) => f.value)
  const addresses = new Set(values.map((v) => v.replace('::ffff:', '')))
  const accounts = new Set(values.map(bare))
  const sessions = new Set(event.fields.filter((f) => f.name.endsWith('LogonId') || f.name === 'SessionId').map((f) => `${event.host}/${f.value.toLowerCase()}`))
  return targetsOf(panel).filter((t) =>
    t.kind === 'isolate' ? t.target === event.host
      : t.kind === 'block' ? addresses.has(t.target)
        : t.kind === 'reset' ? accounts.has(t.target.toLowerCase())
          : t.kind === 'rule' ? values.includes(t.target)
            : sessions.has(t.target))
}

/** The button for one action, or what has already been done. */
function Act({ target, panel, busy, act }: { target: Target; panel: ResponseCase; busy: boolean; act: (kind: ActionKind, target: string) => void }) {
  // A password can be reset again. The rest hold until taken back.
  const already = target.kind !== 'reset' && panel.done.some((d) => d.kind === target.kind && d.target === target.target && !d.undone)
  const label = `${verbs[target.kind]} ${target.kind === 'end' ? target.name.split(',')[0] : target.name}`
  return already
    ? <span className="text-sm text-muted">{done[target.kind]}{target.kind === 'end' ? '' : ` ${target.name}`}</span>
    : <Button size="sm" variant="secondary" disabled={busy} onClick={() => act(target.kind, target.target)}>{label}</Button>
}

/** The actions that fit the open record, shown under its fields. */
export function RecordActions({ event, panel, busy, act }:
  { event: LogEvent; panel: ResponseCase; busy: boolean; act: (kind: ActionKind, target: string) => void }) {
  const fitting = targetsIn(event, panel)
  if (fitting.length === 0) return null
  return (
    <div role="group" aria-label="Respond to this record" className="my-2 flex flex-wrap items-center gap-2 border-y border-line py-2">
      <span className="label">Respond</span>
      {fitting.map((t) => <Act key={t.kind + t.target} target={t} panel={panel} busy={busy} act={act} />)}
    </div>
  )
}

const most = 6

/** What has been done at one company, and a search for anything that is not in the record on screen. */
export default function ResponsePanel({ organization, panel, editable, busy, act, undo }: {
  organization: string; panel: ResponseCase; editable: boolean; busy: boolean
  act: (kind: ActionKind, target: string) => void; undo: (id: number) => void
}) {
  const [search, setSearch] = useState('')
  const wanted = search.trim().toLowerCase()
  const found = wanted ? targetsOf(panel).filter((t) => t.name.toLowerCase().includes(wanted)) : []
  return (
    <section aria-label="Respond" className="mt-6">
      <h3 className="label border-b border-ink pb-1">Respond at {organization}</h3>
      {editable && (
        <>
          <p className="mt-1 text-sm text-muted">
            Open a record to act on what it names. Acting cuts off later activity, harmful or not. You do not have to be sure first.
          </p>
          <label className="mt-2 block text-sm font-semibold">Or find a computer, address, account or rule
            <input type="search" className="mt-0.5 font-normal" value={search} maxLength={60} onChange={(e) => setSearch(e.target.value)} />
          </label>
          {wanted && (
            <ul aria-label="Found" className="mt-1">
              {found.slice(0, most).map((t) => (
                <li key={t.kind + t.target} className="border-b border-line py-1.5 break-words">
                  <Act target={t} panel={panel} busy={busy} act={act} />
                  {t.kind === 'end' && <span className="block text-sm text-muted">{t.name}</span>}
                </li>
              ))}
              {found.length === 0 && <li className="text-sm text-muted">Nothing by that name in these logs.</li>}
              {found.length > most && <li className="text-sm text-muted">{found.length - most} more. Type more of the name.</li>}
            </ul>
          )}
        </>
      )}
      {panel.done.length === 0 ? <p className="mt-2 text-sm text-muted">Nothing done here{editable ? ' yet' : ''}.</p> : (
        <ol aria-label="Done" className="mt-2 border-t border-line">
          {panel.done.map((d) => (
            <li key={d.id} className="flex items-baseline gap-2 border-b border-line py-1 text-sm">
              <p className="min-w-0 flex-1 break-words">
                <span className="font-mono text-xs text-muted">{stamp(d.time)}</span> {done[d.kind]}{d.kind === 'end' ? ' on ' : ' '}
                {d.kind === 'end' ? d.target.split('/')[0] : d.target}
                {d.undone && <span className="text-muted"> (taken back)</span>}
              </p>
              {editable && !d.undone && (d.kind === 'isolate' || d.kind === 'block') && (
                <button type="button" className="link cursor-pointer" disabled={busy} onClick={() => undo(d.id)}>Take back</button>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
