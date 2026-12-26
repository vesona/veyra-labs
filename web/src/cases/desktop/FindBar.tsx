/** Find and replace for the text editor. Matching ignores case. */
import { useState, type RefObject } from 'react'

/** Where the word is in the text, every place. */
function placesOf(text: string, word: string) {
  const all: number[] = []
  if (!word) return all
  const low = text.toLowerCase(), asked = word.toLowerCase()
  for (let at = low.indexOf(asked); at >= 0; at = low.indexOf(asked, at + asked.length)) all.push(at)
  return all
}

export function FindBar({ text, box, change, close }: {
  text: string; box: RefObject<HTMLTextAreaElement | null>
  /** Puts new text in the box. Left out, the file cannot be changed. */
  change?: (to: string) => void
  close: () => void
}) {
  const [word, setWord] = useState('')
  const [other, setOther] = useState('')
  const [at, setAt] = useState(-1)
  const [replacing, setReplacing] = useState(false)
  const found = placesOf(text, word)
  const current = at < found.length ? at : -1
  const show = (to: number) => {
    const area = box.current
    if (!area || !found.length) return
    const next = (to + found.length) % found.length
    setAt(next)
    area.setSelectionRange(found[next], found[next] + word.length)
    // A selection made by code does not scroll the box, so the line is brought to the middle by hand.
    const line = text.slice(0, found[next]).split('\n').length - 1
    area.scrollTo({ top: line * parseFloat(getComputedStyle(area).lineHeight) - area.clientHeight / 2 })
    area.focus({ preventScroll: true })
  }
  const replace = () => {
    if (!change || current < 0) return show(0)
    change(text.slice(0, found[current]) + other + text.slice(found[current] + word.length))
    setAt(current - 1)
  }
  const replaceAll = () => {
    if (!change || !found.length) return
    let out = '', from = 0
    for (const place of found) { out += text.slice(from, place) + other; from = place + word.length }
    change(out + text.slice(from))
    setAt(-1)
  }
  return (
    <form className="os-toolbar !flex-wrap [&>button]:!px-2 [&>button]:!py-1" role="search" onSubmit={(e) => { e.preventDefault(); show(current + 1) }} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close() } }}>
      <input aria-label="Find" className="!w-28" placeholder="Find" data-own-keys autoFocus spellCheck={false} value={word} onChange={(e) => { setWord(e.target.value); setAt(-1) }} />
      <button type="submit" className="os-btn" disabled={!found.length}>Next</button>
      <button type="button" className="os-btn" disabled={!found.length} onClick={() => show(current < 0 ? found.length - 1 : current - 1)}>Previous</button>
      {change && !replacing && <button type="button" className="os-btn" onClick={() => setReplacing(true)}>Replace…</button>}
      {change && replacing && (
        <>
          <input aria-label="Replace with" className="!w-36" placeholder="Replace with" data-own-keys spellCheck={false} value={other} onChange={(e) => setOther(e.target.value)} />
          <button type="button" className="os-btn" disabled={!found.length} onClick={replace}>Replace</button>
          <button type="button" className="os-btn" disabled={!found.length} onClick={replaceAll}>Replace all</button>
        </>
      )}
      <span className="os-file" role="status">{!word ? '' : !found.length ? 'No match' : current < 0 ? `${found.length} found` : `${current + 1} of ${found.length}`}</span>
      <button type="button" className="os-btn" onClick={close}>Close</button>
    </form>
  )
}
