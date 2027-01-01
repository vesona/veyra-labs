import { useState } from 'react'
import { post } from '../lib/api'
import { Alert, Button } from './ui'

/** Marks a lesson as done without its check, or takes that back. A lesson whose check is passed has no use for it. */
export default function MarkDone({ id, marked, changed, className }:
  { id: string; marked: boolean; /** Told what the lesson is now. */ changed: (marked: boolean) => void; className?: string }) {
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const mark = async () => {
    setBusy(true)
    setFailure('')
    try {
      await post(`/api/lessons/${id}/done`, { done: !marked })
      changed(!marked)
    } catch (e) {
      setFailure((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className={className}>
      <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={mark}>{marked ? 'Mark as not done' : 'Mark as done'}</Button>
      <Alert>{failure}</Alert>
    </div>
  )
}
