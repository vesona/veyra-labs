import { Check, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { post, request, skillName } from '../lib/api'
import { useAiReady } from '../lib/models'
import { ModelNeeded } from './ModelPicker'
import Networking from './Networking'
import Sheet from './Sheet'
import SourceLink from './SourceLink'
import { Alert, Button, Difficulty, Section, cn } from './ui'
import { AiWaiting } from './Working'

type Question = { id: string; category: string; difficulty: number; prompt: string; options: string[]; reason: string; source: string; hint: string }
type QuestionSet = { categories: { id: string; count: number }[]; fromHistory: number; questions: Question[]; answered: number; correct: number; held: number; writing: boolean; every: number; due: number }
type Result = { correct: boolean; answer: string; explanation: string; skill: string; before: number; after: number; source: string }

const TOPIC = 'veyralabs.questions.topic'
const frequencies = [[5, '5 minutes'], [10, '10 minutes'], [20, '20 minutes'], [60, 'hour'], [240, '4 hours'], [1440, 'day']] as const

/** Multiple-choice review, a few at a time. The server holds the answers until one is given. */
export default function Questions() {
  const [topic, setTopic] = useState(() => new URLSearchParams(window.location.search).get('topic') ?? localStorage.getItem(TOPIC) ?? '')
  const [set, setSet] = useState<QuestionSet>()
  const [at, setAt] = useState(0)
  const [choice, setChoice] = useState('')
  const [result, setResult] = useState<Result>()
  // Whether each answer of this round was right, in order.
  const [went, setWent] = useState<boolean[]>([])
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [writing, setWriting] = useState(false)
  const [note, setNote] = useState('')
  const [hinted, setHinted] = useState('')
  const { ready } = useAiReady()
  // The finder (Ctrl+K) links to one question, which is then asked first.
  const [search, setSearch] = useSearchParams()
  const wanted = search.get('id') ?? ''
  // The typed networking drills are one of the topics. The address says so, so a review link never lands in them.
  const drilling = search.get('view') === 'networking'
  // A topic changed while loading must not be overwritten by the older reply.
  const turn = useRef(0)

  const load = useCallback((category: string, first = '') => {
    const mine = ++turn.current
    setFailure('')
    request<QuestionSet>(first ? `/api/questions?id=${encodeURIComponent(first)}` : `/api/questions?category=${encodeURIComponent(category)}`).then((next) => {
      if (mine !== turn.current) return
      setSet(next)
      setAt(0)
      setChoice('')
      setResult(undefined)
      setHinted('')
      setWent([])
    }, (e: Error) => mine === turn.current && setFailure(e.message))
  }, [])
  useEffect(() => { if (!drilling) load(topic, wanted) }, [load, topic, wanted, drilling])

  const change = (next: string) => {
    if (next === 'drills') return setSearch({ view: 'networking' }, { replace: true })
    localStorage.setItem(TOPIC, next)
    setNote('')
    setTopic(next)
    if (wanted || drilling) setSearch({ view: 'questions' }, { replace: true })
  }
  const check = async (event: FormEvent) => {
    event.preventDefault()
    const question = set!.questions[at]
    setBusy(true)
    setFailure('')
    try {
      const answered = await post<Result>('/api/questions/answer', { id: question.id, choice, hinted: hinted === question.id })
      setResult(answered)
      setWent((all) => [...all, answered.correct])
    } catch (e) {
      setFailure((e as Error).message)
    }
    setBusy(false)
  }
  const write = async () => {
    setWriting(true)
    setFailure('')
    setNote('')
    try {
      const made = await post<{ added: number; dropped: number }>('/api/questions/generate', { category: topic })
      setNote(made.added
        ? `Added ${made.added} new ${made.added === 1 ? 'question' : 'questions'}${made.dropped ? `. ${made.dropped} did not pass the check and were left out` : ''}.`
        : 'None of what your model wrote passed the check, so nothing was added. You could try again or load a stronger model.')
      if (made.added) load(topic)
    } catch (e) {
      setFailure((e as Error).message)
    }
    setWriting(false)
  }
  const automatic = async (writing: boolean, every: number) => {
    setFailure('')
    try {
      await request('/api/questions/writing', 'PUT', { automatic: writing, minutes: every })
      setSet((now) => now && { ...now, writing, every })
    } catch (e) {
      setFailure((e as Error).message)
    }
  }
  const next = () => {
    setAt(at + 1)
    setChoice('')
    setResult(undefined)
  }

  const picker = (
    <label className="flex items-center gap-2">
      Topic
      <select className="w-64" value={drilling ? 'drills' : topic} onChange={(e) => change(e.target.value)} disabled={writing}>
        <option value="">A mix, chosen for you</option>
        <option value="history">From your history{set && !drilling ? ` (${set.fromHistory})` : ''}</option>
        {set?.categories.map((c) => <option key={c.id} value={c.id}>{skillName(c.id)} ({c.count})</option>)}
        <option value="drills">Networking drills (typed answers)</option>
      </select>
    </label>
  )
  if (drilling) return (
    <div className="appear">
      <div className="mb-3 flex text-sm font-semibold text-muted">{picker}</div>
      <Networking />
    </div>
  )

  if (!set) return failure ? <Alert>{failure}</Alert> : <p className="delayed font-serif text-muted italic">Loading…</p>
  const question = set.questions[at]
  const done = set.questions.length > 0 && at >= set.questions.length
  return (
    <div className="appear">
      <div className="mb-7 flex flex-wrap items-center justify-between gap-3 text-sm font-semibold text-muted">
        {picker}
        {set.answered > 0 && <span className="tabular-nums">{set.correct} of {set.answered} answered right so far{set.due > 0 && ` · ${set.due} due for review`}</span>}
      </div>

      {set.answered === 0 && (
        <p className="mb-5 text-sm text-muted">New to this? Guessing is fine, or <Link to="/learn" className="link">read a lesson first</Link>.</p>
      )}
      {set.questions.length === 0 && (
        <p className="reading pb-7" role="status">
          No questions in this topic just now.
        </p>
      )}
      {topic === 'history' && set.fromHistory === 0 && set.questions.length > 0 && (
        <p className="mb-5 text-sm text-muted" role="status">Nothing from your history yet, so these are general questions. Finish a problem to get ones about your work.</p>
      )}

      {question && (
        <form key={question.id} onSubmit={check} className="appear max-w-3xl">
          <p className="flex items-center gap-3 text-sm font-semibold text-muted">
            <span>Question {at + 1} of {set.questions.length}</span>
            {/* How this round has gone so far. The words below say it for the one just answered. */}
            <span aria-hidden className="round-line">{set.questions.map((q, i) => <span key={q.id} data-went={went[i] === undefined ? undefined : went[i] ? 'right' : 'wrong'} data-now={i === at || undefined} />)}</span>
          </p>
          <Sheet aria-label={`Question ${at + 1}`} className="mt-3" stub={
            <div>
              {result
                ? <Button key="next" type="button" onClick={next} autoFocus>{at + 1 < set.questions.length ? 'Next question' : 'Finish'}</Button>
                : <Button key="check" type="submit" disabled={!choice || busy}>Check answer</Button>}
              {!result && question.hint && hinted !== question.id && (
                <Button type="button" variant="ghost" className="ml-2" onClick={() => setHinted(question.id)}>Show a hint</Button>
              )}
            </div>
          }>
            <p className="mb-3 flex flex-wrap items-center gap-x-4 text-sm text-muted">
              <span>{skillName(question.category)}</span><Difficulty level={question.difficulty} />
              {question.reason && <span>{question.reason}.</span>}
            </p>
            <fieldset disabled={busy || !!result}>
              <legend className="mb-4 font-serif text-xl leading-snug font-semibold">{question.prompt}</legend>
              {question.options.map((option) => {
                const is = result && option === result.answer
                const missed = result && !result.correct && option === choice
                return (
                  <label key={option} className={cn('-mx-3 flex cursor-pointer items-start gap-3 rounded-[3px] px-3 py-2 hover:bg-sunk', result && 'cursor-default', is && 'text-good', missed && 'text-bad')}>
                    <input type="radio" name="answer" className="mt-1.5" checked={choice === option} onChange={() => setChoice(option)} />
                    <span className="min-w-0 flex-1 font-serif break-words">{option}</span>
                    {is && <span className="inline-flex items-center gap-1 text-sm font-semibold"><Check size={16} strokeWidth={3} aria-hidden /> Answer</span>}
                    {missed && <span className="inline-flex items-center gap-1 text-sm font-semibold"><X size={16} strokeWidth={3} aria-hidden /> Yours</span>}
                  </label>
                )
              })}
            </fieldset>
            {hinted === question.id && <p className="note appear mt-3 reading [--note:var(--accent)]" role="status">{question.hint}</p>}
            {result && (
              <div role="status" className={cn('note appear mt-3', result.correct ? '[--note:var(--good)]' : '[--note:var(--warn)]')}>
                <p className="font-semibold">{result.correct ? 'Right.' : 'Not quite.'}</p>
                <p className="reading">{result.explanation}</p>
                <SourceLink url={result.source} />
                {result.before !== result.after && <p className="text-sm text-muted">{skillName(result.skill)}: {result.before} to {result.after}</p>}
              </div>
            )}
            {question.id.startsWith('bank.tldr-') && (
              <p className="mt-2 text-sm text-muted">Task and answer adapted from <a className="underline" href="https://github.com/tldr-pages/tldr" target="_blank" rel="noreferrer">tldr-pages</a>, <a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.</p>
            )}
            {question.source === 'model' && <p className="mt-2 text-sm text-muted">Situation written by your model. The answers are the app’s own.</p>}
          </Sheet>
        </form>
      )}

      {done && (
        <Sheet aria-label="Done" className="appear max-w-3xl" stub={<Button onClick={() => load(topic)}>More questions</Button>}>
          <h2 className="font-serif text-2xl font-semibold">Done</h2>
          <p className="reading mt-2" role="status">You got {went.filter(Boolean).length} of {set.questions.length} right.</p>
        </Sheet>
      )}

      <Alert>{failure}</Alert>
      {set.held > 0 && <p className="mt-4 text-sm text-muted">Some questions are held back while a problem is open, so they cannot give it away.</p>}

      <Section title="New questions" aside="Optional" className="mt-10">
        <p className="reading">Your loaded model can put this topic’s questions into new situations. It writes only the situation; the answers stay the ones checked by hand.</p>
        <ModelNeeded placement="above" />
        <Button className="mt-3" variant="secondary" onClick={() => void write()} disabled={!ready || writing}>
          {writing ? <AiWaiting>Writing and checking…</AiWaiting> : 'Write new questions'}
        </Button>
        {note && <p className="mt-2 text-sm text-muted" role="status">{note}</p>}
        <label className="mt-4 flex items-start gap-3">
          <input type="checkbox" className="mt-1" checked={set.writing} onChange={(e) => void automatic(e.target.checked, set.every)} />
          <span>
            <span className="font-semibold">Add new ones now and then</span>
            <span className="block text-sm text-muted">While you practice, using a model that is already loaded. It shows under Activity.</span>
          </span>
        </label>
        <label className="mt-2 ml-7 flex flex-wrap items-center gap-2 text-sm font-semibold text-muted">
          At most once every
          <select className="w-36" value={set.every} disabled={!set.writing} onChange={(e) => void automatic(set.writing, Number(e.target.value))}>
            {frequencies.map(([minutes, label]) => <option key={minutes} value={minutes}>{label}</option>)}
          </select>
        </label>
      </Section>
    </div>
  )
}
