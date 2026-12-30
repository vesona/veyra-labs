import { useLocation } from 'react-router'
import { useRemembered } from '../lib/remember'
import { SearchField, cn } from './ui'

/** Below this many entries a list is quicker to read than to filter. */
const worthIt = 8

/** Whether a text has every word typed, in any order. */
export function hasWords(text: string, typed: string) {
  const lower = text.toLowerCase()
  return typed.toLowerCase().split(/\s+/).every((word) => lower.includes(word))
}

/**
 * A box that narrows a long list as you type. `text` is what a person can see of an entry. The entry a link points to
 * stays in view whatever was typed. `wide` fills the row, for a box with its filters beside it.
 */
export function useListFilter<T extends { id: string }>(name: string, all: T[], text: (entry: T) => string, wide = false) {
  const [typed, setTyped] = useRemembered(`${name}.find`, '')
  const linked = useLocation().hash.slice(1)
  const offered = all.length >= worthIt || !!typed
  const shown = typed.trim() ? all.filter((e) => e.id === linked || hasWords(text(e), typed.trim())) : all
  const box = offered && (
    <div className={cn(!wide && 'mb-5')}>
      <SearchField className={wide ? undefined : 'max-w-md'} aria-label={`Filter ${name}`} placeholder={`Filter ${name}`} value={typed}
        onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setTyped('') }} />
      <p className="sr-only" role="status">{typed.trim() ? `${shown.length} of ${all.length} shown` : ''}</p>
      {typed.trim() && shown.length === 0 && (
        <p className="mt-2 text-muted">Nothing matches. <button type="button" className="link cursor-pointer" onClick={() => setTyped('')}>Show all {all.length}</button></p>
      )}
    </div>
  )
  return { shown, box, typed }
}
