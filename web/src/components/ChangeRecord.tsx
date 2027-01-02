/** After a job: write down your own change, then set it beside a good one. Nothing here is scored. */
import { useSharing } from '../lib/aiSharing'
import { SharingQuestion, SharingSwitch } from './AiSharing'
import { useState } from 'react'
import { Link } from 'react-router'
import { Alert, Button, Field, Loading, Title } from './ui'
import { AiWaiting } from './Working'
import { post, request, useApi } from '../lib/api'
import { useAiReady } from '../lib/models'
import { useDraft } from '../lib/draft'

export type ChangeText = { wrong: string; changed: string; checked: string; undo: string; savedAt: string }
type Field = 'wrong' | 'changed' | 'checked' | 'undo'

export const fields: { id: Field; label: string; help: string }[] = [
  { id: 'wrong', label: 'What was wrong', help: 'Who noticed, what they saw and what caused it.' },
  { id: 'changed', label: 'What you changed', help: 'Which machine, which file or service, the old value and the new one.' },
  { id: 'checked', label: 'How you checked it', help: 'What you did to see that it works for the people who use it.' },
  { id: 'undo', label: 'How to undo it', help: 'The steps someone else would take to put it back.' },
]

/** A made-up job, so it gives no answer away. */
const good: { [K in Field]: string } = {
  wrong: 'Since Monday morning nobody could sign in on the computer in meeting room 1. Its clock was seven minutes slow, because time sync was turned off.',
  changed: 'On meeting-01, turned time sync on with "sudo timedatectl set-ntp true". It was off before.',
  checked: '"timedatectl" shows that the clock is synchronized. I asked Dana to sign in again, and it worked.',
  undo: 'Run "sudo timedatectl set-ntp false". The clock will drift again, so only do this to test.',
}

type Asked = { questions: string[]; changes: string[] }

/** What a manager would still ask, when a model is loaded. */
function Questions({ attempt, unsaved }: { attempt: string; unsaved: boolean }) {
  const { ready } = useAiReady()
  const [asked, setAsked] = useState<Asked>()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const { data: ai, reload } = useApi<{ server: string; local: boolean }>('/api/helper/context')
  const remote = !!ai && !ai.local
  const sharing = useSharing(ai?.server)
  const waiting = !ai || (remote && sharing !== true)

  if (!ready && !asked) return <p className="mt-2">There is no review without an AI model. Read your record again beside a good example.</p>

  const ask = async () => {
    setBusy(true)
    setFailed('')
    try {
      setAsked(await post<Asked>(`/api/attempts/${attempt}/record/questions?allowServer=${encodeURIComponent(remote && sharing ? ai.server : '')}`))
    } catch (e) {
      setFailed((e as Error).message)
      reload() // The server may have changed in Settings since this page was opened.
    }
    setBusy(false)
  }

  return (
    <div className="mt-3">
      {remote && sharing === undefined && <SharingQuestion server={ai.server} className="mb-3" />}
      {remote && sharing === false && (
        <div className="mb-2">
          <p className="text-sm text-muted">The review sends your record and the list of changes, which you chose not to send to this AI.</p>
          <SharingSwitch server={ai.server} className="mt-1" />
        </div>
      )}
      <Button type="button" size="sm" variant="secondary" disabled={busy || !ready || unsaved || waiting} onClick={() => void ask()}>
        {busy ? <AiWaiting>Reading your record…</AiWaiting> : asked ? 'Ask again' : 'Ask what is unclear'}
      </Button>
      {unsaved && <span className="ml-3 text-sm text-muted">Save your changes first.</span>}
      {failed && <Alert>{failed}</Alert>}
      {asked && (
        <div className="mt-3" role="status">
          <h4 className="font-semibold">Questions to think about</h4>
          {asked.questions.length
            ? <ul className="list-disc pl-5">{asked.questions.map((q) => <li key={q}>{q}</li>)}</ul>
            : <p>The model has no questions.</p>}
          <p className="text-sm text-muted">The model can miss things or ask about something you already wrote.</p>
          {asked.changes.length > 0 && (
            <>
              <h4 className="mt-3 font-semibold">What the app saw change</h4>
              <ul className="list-disc pl-5">{asked.changes.map((c) => <li key={c} className="break-words">{c}</li>)}</ul>
              <p className="text-sm text-muted">Is each of these in your record? Restarts are not listed.</p>
            </>
          )}
        </div>
      )}
    </div>
  )
}

export default function ChangeRecord({ attempt }: { attempt: string }) {
  const { data, error, setData } = useApi<{ record: ChangeText | null }>(`/api/attempts/${attempt}/record`)
  return (
    <section className="mt-6" aria-labelledby="change-record">
      <Title as="h3" id="change-record" size="sm">Change record</Title>
      <p className="text-sm text-muted">Write down your change, so the next person can follow it or undo it. It is not scored. <Link to="/learn/planned-changes" className="link">What belongs in one</Link></p>
      {data ? <Form attempt={attempt} saved={data.record} onSaved={(record) => setData({ record })} /> : <Loading error={error} />}
    </section>
  )
}

function Form({ attempt, saved, onSaved }: { attempt: string; saved: ChangeText | null; onSaved: (record: ChangeText) => void }) {
  const draft = `veyralabs.draft.record.${attempt}.`
  const texts = {
    wrong: useDraft(`${draft}wrong`, saved?.wrong),
    changed: useDraft(`${draft}changed`, saved?.changed),
    checked: useDraft(`${draft}checked`, saved?.checked),
    undo: useDraft(`${draft}undo`, saved?.undo),
  }
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const written = fields.some((f) => texts[f.id][0].trim())
  const unsaved = fields.some((f) => texts[f.id][0].trim() !== (saved?.[f.id] ?? ''))

  const save = async () => {
    setBusy(true)
    setFailed('')
    try {
      const body = Object.fromEntries(fields.map((f) => [f.id, texts[f.id][0].trim()]))
      const { record } = await request<{ record: ChangeText }>(`/api/attempts/${attempt}/record`, 'PUT', body)
      for (const f of fields) texts[f.id][1](record[f.id])
      onSaved(record)
    } catch (e) {
      setFailed((e as Error).message)
    }
    setBusy(false)
  }

  return (
    <form className="mt-3" onSubmit={(e) => { e.preventDefault(); void save() }}>
      {fields.map((f) => (
        <Field key={f.id} className="mb-3">
          <span className="font-semibold">{f.label}</span>
          <span className="block text-sm text-muted">{f.help}</span>
          <textarea rows={3} maxLength={4000} value={texts[f.id][0]} onChange={(e) => texts[f.id][1](e.target.value)} />
        </Field>
      ))}
      {failed && <Alert>{failed}</Alert>}
      <Button type="submit" size="sm" variant="secondary" disabled={busy || !written || !unsaved}>{saved && !unsaved ? 'Saved' : 'Save record'}</Button>
      {saved && (
        <div className="mt-4">
          <p role="status">Saved. See <Link to="/history?view=records" className="link">all your records</Link>.</p>
          {fields.some((f) => !saved[f.id]) && <p className="mt-1 text-warn">Still empty: {fields.filter((f) => !saved[f.id]).map((f) => f.label).join(', ')}.</p>}
          <Questions attempt={attempt} unsaved={unsaved} />
          <details className="mt-2">
            <summary className="cursor-pointer">A good example</summary>
            <dl className="reading mt-1 border-l-3 border-line pl-4 text-muted">
              {fields.map((f) => (
                <div key={f.id} className="mt-2"><dt className="font-semibold">{f.label}</dt><dd>{good[f.id]}</dd></div>
              ))}
            </dl>
          </details>
        </div>
      )}
    </form>
  )
}
