import { WritingChoice } from './Written'
import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { post, skillName, useApi, type Attempt } from '../lib/api'
import type { InvestigationList } from '../lib/investigation'
import { byLevel, byName, byState, easiest, hardest, progressOf } from '../lib/facets'
import { useRemembered } from '../lib/remember'
import ListAndSheet, { RowStatus, useWide } from './ListAndSheet'
import Filtered, { countOf, useFilters } from './Filtered'
import MoreDelete from './MoreDelete'
import Sheet from './Sheet'
import { Alert, Button, Difficulty } from './ui'

/** The log investigations on the SOC page. Without Veyra they are shown greyed out, with how to turn them on. */
export default function Investigations({ deleted, remove, shown }:
  { deleted: string[]; remove: (id: string) => Promise<void>; shown: (i: { id: string; difficulty: number; estimatedMinutes: number }) => boolean }) {
  const { data, error } = useApi<InvestigationList>('/api/investigations')
  const [busy, setBusy] = useState('')
  const [failure, setFailure] = useState('')
  const navigate = useNavigate()
  const { hash } = useLocation()
  const beside = useWide()
  const [picked, setPicked] = useRemembered<string | undefined>('investigations.sheet', undefined)
  const listed = data?.investigations.filter((i) => !deleted.includes(i.id) && shown(i)) ?? []
  const filter = useFilters('investigations', listed, [{ id: 'topic', name: 'Topic', of: (i) => i.skills.map(skillName) }, byLevel(), byState(progressOf, 'Solved')],
    { sorts: [easiest(), hardest(), byName()], text: (i) => `${i.title} ${i.teaser} ${i.skills.map(skillName).join(' ')}` })
  if (!data) return <Alert>{error}</Alert>
  if (listed.length === 0) return null

  const levels = [...new Set(listed.map((i) => i.difficulty))].sort()
  // The easiest first, as they are listed.
  const inOrder = levels.flatMap((level) => filter.shown.filter((i) => i.difficulty === level))
  // A link such as #veyra.brute-force names the one to show, until another is chosen.
  const selected = inOrder.find((i) => i.id === hash.slice(1)) ?? inOrder.find((i) => i.id === picked)
    ?? (beside ? inOrder.find((i) => i.openAttemptId) ?? inOrder.find((i) => !i.solved) ?? inOrder[0] : undefined)
  const choose = (id: string) => {
    setPicked(id === selected?.id && !beside ? undefined : id)
    if (hash) navigate('/soc?view=investigations', { replace: true, preventScrollReset: true })
    requestAnimationFrame(() => document.getElementById(beside ? id : `row-${id}`)?.scrollIntoView({ block: 'nearest' }))
  }

  const start = async (id: string) => {
    setBusy(id)
    setFailure('')
    try {
      const attempt = await post<Attempt>('/api/investigations', { id })
      navigate(`/attempts/${attempt.id}`)
    } catch (e) {
      setFailure((e as Error).message)
      setBusy('')
    }
  }

  return (
    <section id="investigations" aria-label="Investigations">
      {!data.available && (
        <p className="note mb-4 text-sm [--note:var(--warn)]">
          Investigations need Veyra, which this copy of Veyra Labs was built without. Put a Veyra checkout in a folder named
          <code> Veyra</code> next to the Veyra Labs folder, then restart with <code>start.ps1</code>.
        </p>
      )}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-2">
        <p>Read the logs and work out what happened. No VM needed.</p>
        {data.available && <WritingChoice />}
      </div>
      <Alert>{failure}</Alert>
      <Filtered filters={filter} what="investigations">
      <ListAndSheet name="investigations" all={filter.active} count={countOf(filter, 'investigations')} empty="No investigation matches. Take a filter off."
        selected={selected?.id} choose={choose}
        groups={filter.groups.map((g) => ({
          title: g.title, aside: `${g.entries.filter((i) => i.solved).length} of ${g.entries.length} solved`,
          rows: g.entries.map((i) => ({
            id: i.id, title: i.title, state: i.openAttemptId ? 'open' as const : i.solved ? 'on' as const : i.attempts ? 'open' as const : 'off' as const,
            detail: i.skills.map(skillName).join(', '),
            status: <RowStatus open={!!i.openAttemptId} done={i.solved && 'Solved'} tried={i.attempts > 0} />,
          })),
        }))}
        sheet={(id, titled) => {
          const i = filter.shown.find((x) => x.id === id)!
          return (
            <Sheet key={id} id={id} aria-label={i.title} className="appear" stub={
              <div className="flex flex-wrap items-center gap-2">
                {i.openAttemptId && <Button onClick={() => navigate(`/attempts/${i.openAttemptId}`)}>Continue</Button>}
                <Button variant={i.openAttemptId || i.solved ? 'secondary' : 'primary'} disabled={!data.available || !!busy} onClick={() => start(id)}>
                  {busy === id ? <><Loader2 size={16} className="animate-spin" /> Generating the logs…</> : i.openAttemptId || i.attempts ? 'Start a new one' : 'Investigate'}
                </Button>
                <span className="ml-auto"><MoreDelete title={i.title} action={() => remove(id)} /></span>
              </div>
            }>
              {titled && <h2 className="font-serif text-2xl leading-snug font-semibold">{i.title}</h2>}
              <p className="mt-1 flex flex-wrap items-center gap-x-4 text-sm text-muted">
                <Difficulty level={i.difficulty} />
                {i.solved && <span className="font-semibold text-good">Solved · best {i.bestScore}</span>}
              </p>
              <p className="label mt-6 mb-1.5">What is known</p>
              <p className="reading">{i.teaser}</p>
              <p className="mt-5 text-sm text-muted"><span className="font-semibold">You will practice:</span> {i.skills.map(skillName).join(', ')}</p>
            </Sheet>
          )
        }} />
      </Filtered>
    </section>
  )
}
