/** The model's telling of a job, offered once it is there and always said to be from a model. */
import { useState } from 'react'
import { Button } from '../components/ui'
import { AiWaiting } from '../components/Working'
import { useAiReady } from '../lib/models'
import { tell, useReports } from './reports'

export function Told({ id }: { id: string | undefined }) {
  const kept = useReports().find((r) => r.id === id)
  const ai = useAiReady()
  const [shown, setShown] = useState(false)
  const [busy, setBusy] = useState(false)
  const ask = () => { setShown(true); setBusy(true); void tell(id!, true).finally(() => setBusy(false)) }
  if (!kept) return null
  if (kept.ai && shown) return (
    <div className="appear max-w-2xl border-l-3 border-accent pl-3">
      <p className="whitespace-pre-wrap">{kept.ai}</p>
      <p className="text-sm text-muted">Written by your AI model from the facts below. It can be wrong, and it changes no result.</p>
    </div>
  )
  if (kept.ai) return <Button size="sm" variant="secondary" className="self-start" onClick={() => setShown(true)}>Read the AI version</Button>
  if (!ai.ready) return null
  return <Button size="sm" variant="ghost" className="self-start px-0" disabled={busy} onClick={ask}>{busy ? <AiWaiting>The AI version is being written…</AiWaiting> : 'Ask your AI model to tell it'}</Button>
}
