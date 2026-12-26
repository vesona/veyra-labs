import { Loader2, Search } from 'lucide-react'
import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { post } from '../lib/api'
import { useRemembered } from '../lib/remember'
import { Alert, Button } from './ui'

/** Plain-words search. The local model reads the request; without one the server matches words and says so. */
export default function ProblemSearch({ found, children }: { found: (ids?: string[]) => void; children?: ReactNode }) {
  const [query, setQuery] = useRemembered('problems.search', '')
  const [asked, setAsked] = useRemembered('problems.asked', '')
  const [note, setNote] = useRemembered('problems.note', '')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  // A model can take a while, so an answer to an abandoned search is ignored.
  const turn = useRef(0)

  const clear = () => {
    turn.current++
    setQuery('')
    setAsked('')
    setNote('')
    setFailure('')
    setBusy(false)
    found(undefined)
  }
  const search = async (event: FormEvent) => {
    event.preventDefault()
    if (!query.trim()) return clear()
    const mine = ++turn.current
    setBusy(true)
    setFailure('')
    try {
      const result = await post<{ ids: string[]; note: string; ai: boolean }>('/api/problems/search', { query })
      if (mine !== turn.current) return
      setAsked(query.trim())
      setNote(result.ai && result.note ? `Your model: ${result.note}` : result.note)
      found(result.ids)
    } catch (e) {
      if (mine === turn.current) setFailure((e as Error).message)
    }
    if (mine === turn.current) setBusy(false)
  }

  return (
    <form role="search" onSubmit={search}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Search size={16} aria-hidden className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
          <input type="search" aria-label="Search problems" maxLength={300} className="w-full !pl-9" value={query}
            onChange={(e) => (e.target.value ? setQuery(e.target.value) : clear())}
            placeholder="Describe what you want" />
        </div>
        {/* The buttons come when there is something for them to do. Enter searches too. */}
        {(query.trim() || busy) && (
          <Button type="submit" variant="secondary" disabled={busy}>
            {busy && <Loader2 size={16} className="animate-spin" />} Search
          </Button>
        )}
        {(asked || busy) && <Button type="button" variant="ghost" onClick={clear}>Clear search</Button>}
        {children}
      </div>
      {asked && <p className="mt-1 text-sm text-muted" role="status">{note || `Results for "${asked}".`}</p>}
      <Alert>{failure}</Alert>
    </form>
  )
}
