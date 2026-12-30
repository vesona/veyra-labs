/** A plain editor in the terminal's place, for files that are too long for one line. */
import { useState } from 'react'
import './desk.css'

export default function Editor({ name, text, where, close }: { name: string; text: string; where: string; close: (text?: string) => void }) {
  const [draft, setDraft] = useState(text)
  return (
    <div className="desk-term term term-appliance job-editor text-sm">
      <div className="term-main">
        <div className="term-tools">
          <span>{name} on {where}</span>
          <button type="button" data-main onClick={() => close(draft)}>Save and close</button>
          <button type="button" onClick={() => close()}>Close without saving</button>
        </div>
        <textarea autoFocus aria-label={name} value={draft} spellCheck={false} onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && ['s', 'x'].includes(e.key.toLowerCase()) && (e.key.toLowerCase() === 's' || e.currentTarget.selectionStart === e.currentTarget.selectionEnd)) { e.preventDefault(); close(draft) } }} />
      </div>
    </div>
  )
}
