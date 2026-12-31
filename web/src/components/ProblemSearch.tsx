import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import { post } from '../lib/api'
import { useRemembered } from '../lib/remember'
import { Alert, Button, SearchField } from './ui'
import { AiWaiting } from './Working'

/**
 * The search box of the problems. The list narrows by the words as they are typed. Enter searches by meaning: the local
 * model reads the request, and without one the server matches words and says so.
 */
export default function ProblemSearch({ query, setQuery, searched, found, children }: { /** After the field. */ children?: ReactNode; /** The list shows a search's results. */ searched: boolean; query: string; setQuery: (text: string) => void; found: (ids?: string[]) => void }) {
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
        <SearchField className="min-w-0 flex-1 basis-40" aria-label="Search problems" maxLength={300} value={query}
          onChange={(e) => { clear(); setQuery(e.target.value) }} placeholder="Search problems, such as: backups" />
        {children}
        {/* The buttons come when there is something for them to do. Enter searches too. */}
        {(query.trim() && !searched || busy) && (
          <Button type="submit" variant="secondary" disabled={busy}>
            {busy ? <AiWaiting>Searching…</AiWaiting> : 'Search by meaning'}
          </Button>
        )}
        {busy && <Button type="button" variant="ghost" onClick={clear}>Stop</Button>}
      </div>
      {asked && searched && <p className="mt-1.5 text-sm text-muted" role="status">{note || `Results for "${asked}".`}</p>}
      <Alert>{failure}</Alert>
    </form>
  )
}
