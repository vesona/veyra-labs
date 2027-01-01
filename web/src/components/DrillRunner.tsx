import { Check, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { post, request, useApi } from '../lib/api'
import { answered as counted, beats, clock, emptyRound, finished, ROUND, type Round } from '../lib/drillRound'
import { FilterColumn } from './Filtered'
import Sheet from './Sheet'
import { Alert, Button, Choice, Field, Note, Title, Waiting, cn } from './ui'

/** The skill the drills count for, which also tells the two sets apart. */
export type DrillSkill = 'networking' | 'linux-permissions'
type Kind = { id: string; topic: string; title: string; skill: DrillSkill }
type Field = { label: string; kind: 'text' | 'number' | 'ipv4' | 'mode' | 'choice'; choices: string[] | null }
type Drill = { id: string; seed: number; topic: string; title: string; prompt: string; output: string; fields: Field[] }
type Result = { correct: boolean; fields: { correct: boolean; answer: string }[]; explanation: string }

const KEYS = {
  networking: { pick: 'veyralabs.networking.pick', best: 'veyralabs.networking.best' },
  'linux-permissions': { pick: 'veyralabs.linux-permissions.pick', best: 'veyralabs.linux-permissions.best' },
} as const
const bests = (skill: DrillSkill): Record<string, Round> => {
  try { return JSON.parse(localStorage.getItem(KEYS[skill].best) ?? '{}') as Record<string, Round> } catch { return {} }
}
// Kept outside the page, so that moving between the tabs does not start the count again.
const tallies = { networking: { right: 0, done: 0 }, 'linux-permissions': { right: 0, done: 0 } }

/** One of the chosen drills, and not the one just done when there is another. */
function choose(kinds: Kind[], pick: string, last?: string) {
  const chosen = kinds.filter((k) => !pick || k.id === pick || `topic:${k.topic}` === pick)
  const from = chosen.length ? chosen : kinds
  const others = from.filter((k) => k.id !== last)
  const pool = others.length ? others : from
  return pool[Math.floor(Math.random() * pool.length)]
}

/**
 * Short exercises with new numbers every time. The server holds the answers.
 */
export default function DrillRunner({ skill }: { skill: DrillSkill }) {
  const { data: every, error } = useApi<Kind[]>('/api/drills')
  const kinds = useMemo(() => every?.filter((k) => k.skill === skill), [every, skill])
  const [pick, setPick] = useState(() => new URLSearchParams(window.location.search).get('drill') ?? localStorage.getItem(KEYS[skill].pick) ?? '')
  const [drill, setDrill] = useState<Drill>()
  const [answers, setAnswers] = useState<string[]>([])
  const [result, setResult] = useState<Result>()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  // A newer drill must not be overwritten by the reply for an older one.
  const turn = useRef(0)
  const last = useRef('')
  // After Next the keyboard goes to the first field. The page must not jump past the question to get there.
  const form = useRef<HTMLFormElement>(null)
  const moved = useRef(false)
  useEffect(() => {
    if (!moved.current || !drill) return
    form.current?.querySelector('input')?.focus({ preventScroll: true })
    form.current?.closest('section')?.scrollIntoView({ block: 'nearest' })
  }, [drill])
  // A timed round, when one is on. The clock runs only while a question is waiting for its answer.
  const [round, setRound] = useState<Round & { record?: boolean }>()
  const [shown, setShown] = useState(0)
  const [now, setNow] = useState(0)
  const timing = !!round && !finished(round) && !!drill && !result
  useEffect(() => {
    if (!timing) return
    const tick = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(tick)
  }, [timing])

  const load = useCallback((from: Kind[], wanted: string) => {
    const kind = choose(from, wanted, last.current)
    if (!kind) return
    const mine = ++turn.current
    setBusy(true)
    setFailure('')
    request<Drill>(`/api/drills/${encodeURIComponent(kind.id)}`).then((next) => {
      if (mine !== turn.current) return
      last.current = next.id
      setDrill(next)
      setShown(Date.now())
      setAnswers(next.fields.map(() => ''))
      setResult(undefined)
      setBusy(false)
    }, (e: Error) => {
      if (mine !== turn.current) return
      setFailure(e.message)
      setBusy(false)
    })
  }, [])
  useEffect(() => { if (kinds) load(kinds, pick) }, [kinds, pick, load])

  const all = kinds ?? []
  const topics = [...new Set(all.map((k) => k.topic))]
  // A saved choice that no longer exists means a mix.
  const picked = all.some((k) => k.id === pick || `topic:${k.topic}` === pick) ? pick : ''
  const change = (next: string) => {
    localStorage.setItem(KEYS[skill].pick, next)
    setRound(undefined)
    setPick(next)
  }
  const groups = [
    ...(topics.length > 1 ? [{ id: 'drill-topic', name: 'Topic', one: true, toggle: change, choices: [{ id: '', name: 'Mixed' }, ...topics.map((t) => ({ id: `topic:${t}`, name: t, count: all.filter((k) => k.topic === t).length }))].map((c) => ({ ...c, on: c.id === picked })) }] : []),
    { id: 'drill-one', name: 'One kind of drill', one: true, toggle: change, choices: [...(topics.length > 1 ? [] : [{ id: '', name: 'Mixed', on: !picked }]), ...all.map((k) => ({ id: k.id, name: k.title, on: k.id === picked }))] },
  ]
  if (!kinds) return error ? <Alert>{error}</Alert> : <Waiting />
  if (!kinds.length) return <p className="reading" role="status">No drills are available.</p>

  const answer = (at: number, value: string) => setAnswers((now) => now.map((a, i) => (i === at ? value : a)))
  const complete = answers.every((a) => a.trim())
  const check = async (event: FormEvent) => {
    event.preventDefault()
    if (!drill || result || busy || !complete) return
    const mine = turn.current, took = Date.now() - shown
    setBusy(true)
    setFailure('')
    try {
      const answered = await post<Result>('/api/drills/answer', { id: drill.id, seed: drill.seed, answers: answers.map((a) => a.trim()) })
      if (mine !== turn.current) return
      tallies[skill].done++
      if (answered.correct) tallies[skill].right++
      setResult(answered)
      if (round && !finished(round)) {
        const next = counted(round, answered.correct, took)
        // Each choice of drills keeps its own best round.
        const key = picked || 'mixed', kept = bests(skill)
        const record = finished(next) && beats(next, kept[key])
        if (record) localStorage.setItem(KEYS[skill].best, JSON.stringify({ ...kept, [key]: next }))
        setRound({ ...next, record })
      }
    } catch (e) {
      if (mine !== turn.current) return
      setFailure((e as Error).message)
    }
    setBusy(false)
  }

  const startRound = () => {
    moved.current = true
    setRound(emptyRound)
    load(kinds, picked)
  }
  // The Stop button goes away, so the keyboard returns to the question.
  const stopRound = () => {
    setRound(undefined)
    form.current?.querySelector<HTMLElement>('input:enabled, button:enabled')?.focus({ preventScroll: true })
  }
  const best = bests(skill)[picked || 'mixed']

  return (
    <FilterColumn groups={groups}>
    <div className="appear">
      <div className="mb-7 flex flex-wrap items-center justify-between gap-3 text-sm font-semibold text-muted">
        <span className="flex items-center gap-4"><b className="text-base text-ink">{picked.startsWith('topic:') ? picked.slice(6) : kinds.find((k) => k.id === picked)?.title ?? 'Mixed'}</b></span>
        <span className="flex flex-wrap items-center gap-3">
          {tallies[skill].done > 0 && <span className="tabular-nums">{tallies[skill].right} of {tallies[skill].done} right this session</span>}
          {round && !finished(round)
            ? <>
              <span className="tabular-nums">Question {Math.min(ROUND, round.asked + (result ? 0 : 1))} of {ROUND}, {clock(round.ms + (timing ? Math.max(0, now - shown) : 0))}</span>
              <Button variant="ghost" size="sm" onClick={stopRound}>Stop</Button>
            </>
            : <Button variant="secondary" size="sm" disabled={busy} onClick={startRound}>Time {ROUND} questions</Button>}
        </span>
      </div>

      {drill && (
        <form key={`${drill.id} ${drill.seed}`} ref={form} onSubmit={check} className={cn('appear', drill.output ? 'max-w-6xl' : 'max-w-3xl')}>
          <Sheet aria-label={drill.title} stub={<>
              {result
                ? <Button key="next" type="button" onClick={() => { moved.current = true; load(kinds, picked) }} disabled={busy} autoFocus>Next</Button>
                : <Button key="check" type="submit" disabled={!complete || busy}>Check</Button>}
          </>}>
            <p className="label">{drill.topic}</p>
            <Title size="lg" className="mt-1 mb-3">{drill.title}</Title>
            {/* What the machine says and what is asked about it are side by side, so neither has to be remembered. */}
            <div className={cn(drill.output && 'grid items-start gap-x-10 xl:grid-cols-[minmax(0,1fr)_20rem]')}>
            <div>
            <p id="drill-prompt" className="reading font-semibold whitespace-pre-line">{drill.prompt}</p>
            {drill.output && (
              <pre tabIndex={0} aria-label="Command output" className="mt-3 overflow-x-auto border border-line bg-sunk p-3 font-mono text-sm leading-relaxed break-words whitespace-pre-wrap">{drill.output}</pre>
            )}
            </div>
            <div className={cn('mt-4 space-y-4', drill.output && 'xl:mt-0')}>
              {drill.fields.map((field, i) => {
                const marked = result?.fields[i]
                const mark = marked && (
                  <p className={cn('mt-1 flex items-start gap-1.5 text-sm font-semibold', marked.correct ? 'text-good' : 'text-bad')}>
                    {marked.correct ? <Check size={16} strokeWidth={3} aria-hidden /> : <X size={16} strokeWidth={3} aria-hidden />}
                    <span className="min-w-0 break-words">{marked.correct ? 'Right' : <>Wrong. Answer: <span className={field.kind === 'choice' ? undefined : 'font-mono'}>{marked.answer}</span></>}</span>
                  </p>
                )
                return field.kind === 'choice' ? (
                  <fieldset key={i} aria-describedby="drill-prompt" className="max-w-md">
                    <legend className="mb-2 font-semibold">{field.label}</legend>
                    {field.choices?.map((option) => (
                      <Choice key={option} name={`field-${i}`} checked={answers[i] === option} locked={!!result} onChoose={() => answer(i, option)}>{option}</Choice>
                    ))}
                    {mark}
                  </fieldset>
                ) : (
                  <div key={i} className="max-w-md">
                    <Field>
                      {field.label}
                      <input aria-describedby="drill-prompt" className="font-mono" value={answers[i] ?? ''} readOnly={!!result}
                        inputMode={field.kind === 'number' ? 'numeric' : field.kind === 'ipv4' ? 'decimal' : 'text'}
                        autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={(e) => answer(i, e.target.value)} />
                    </Field>
                    {mark}
                  </div>
                )
              })}
            </div>
            </div>
            {result && (
              <Note as="div" role="status" tone={result.correct ? 'good' : 'warn'} className="appear mt-4">
                <p className="font-semibold">{result.correct ? 'Right.' : 'Not quite.'}</p>
                <p className="reading whitespace-pre-line">{result.explanation}</p>
              </Note>
            )}
            {round && finished(round) && result && (
              <Note role="status" className="appear mt-4">
                <span className="font-semibold">{round.right} of {ROUND} right in {clock(round.ms)}.</span>{' '}
                {round.record ? 'Your best so far.' : best ? `Your best is ${best.right} of ${ROUND} in ${clock(best.ms)}.` : ''}
              </Note>
            )}
          </Sheet>
        </form>
      )}

      <Alert>{failure}</Alert>
      {failure && !result && <Button variant="secondary" size="sm" className="mt-3" onClick={() => load(kinds, picked)}>Try another</Button>}
      {!drill && !failure && <Waiting />}
    </div>
    </FilterColumn>
  )
}
