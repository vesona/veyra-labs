import { useState } from 'react'
import { post } from '../lib/api'
import { useAiReady } from '../lib/models'
import { ModelNeeded } from './ModelPicker'
import { Alert, Button, Modal } from './ui'
import { AiWaiting } from './Working'

/** Asks the loaded model for a new project. It only chooses and words it; the app supplies the checks. */
export default function NewProject({ open, close, written }: { open: boolean; close: () => void; written: () => void }) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [done, setDone] = useState(false)
  const ai = useAiReady()
  const write = async () => {
    setBusy(true)
    setFailure('')
    setDone(false)
    try {
      await post('/api/projects/write', { text })
      setText('')
      setDone(true)
      written()
    } catch (e) {
      setFailure((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal open={open} onClose={() => !busy && close()} title="New project" description="Written by your AI model. The app checks it.">
      <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void write() }}>
        <label className="block font-semibold" htmlFor="new-project">What would you like to build?</label>
        <textarea id="new-project" rows={2} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} disabled={busy}
          placeholder="Something with scheduling, a bit harder than last time. Or leave this empty." />
        <p className="text-sm text-muted">It can combine shared folders, a web page service and scheduled backups.</p>
        <ModelNeeded />
        <Button type="submit" disabled={busy || !ai.ready}>
          {busy ? <AiWaiting>Writing…</AiWaiting> : 'Make me a project'}
        </Button>
        {!ai.ready && <p className="text-sm text-muted">The projects in the list work without a model.</p>}
        <p role="status" className="text-sm font-semibold text-good empty:hidden">{done ? 'Added to the list.' : ''}</p>
        <Alert>{failure}</Alert>
      </form>
    </Modal>
  )
}
