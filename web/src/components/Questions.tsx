import { Check, Volume2, VolumeX, X } from 'lucide-react'
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { post, request, skillName } from '../lib/api'
import { useAiReady } from '../lib/models'
import { usePrefs } from '../lib/prefs'
import { cue } from '../lib/sounds'
import { FilterColumn } from './Filtered'
import HeadFirst from './HeadFirst'
import ListActions, { MakeButton } from './ListActions'
import { ModelNeeded } from './ModelPicker'
import { Port } from './Ports'
import QuestionPicture from './QuestionPicture'
import SectionTabs from './SectionTabs'
import Sheet from './Sheet'
import SourceLink from './SourceLink'
import { AskStudy } from './StudyHelp'
import { Alert, Button, Difficulty, KeepOptions, Modal, Note, Page, Title, Toggle, Waiting, cn } from './ui'
import { AiWaiting } from './Working'

type Question = { id: string; category: string; difficulty: number; prompt: string; options: string[]; reason: string; source: string; hint: string; picture: string }
type QuestionSet = { categories: { id: string; count: number }[]; fromHistory: number; questions: Question[]; answered: number; correct: number; held: number; writing: boolean; every: number; due: number; topic: string }
type Result = { correct: boolean; answer: string; explanation: string; skill: string; before: number; after: number; source: string; picture: string }

const TOPIC = 'veyralabs.questions.topic'
const frequencies = [[5, '5 minutes'], [10, '10 minutes'], [20, '20 minutes'], [60, 'hour'], [240, '4 hours'], [1440, 'day']] as const

/** Multiple-choice review, a few at a time. The server holds the answers until one is given. */
export default function Questions() {
  const [topic, setTopic] = useState(() => new URLSearchParams(window.location.search).get('topic') ?? localStorage.getItem(TOPIC) ?? '')
  const [set, setSet] = useState<QuestionSet>()
  const [at, setAt] = useState(0)
  const [choice, setChoice] = useState('')
  const [result, setResult] = useState<Result>()
  // What came of each answer of this round, in order.
  const [went, setWent] = useState<Went[]>([])
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [writing, setWriting] = useState(false)
  const [making, setMaking] = useState(false)
  const [note, setNote] = useState('')
  const [hinted, setHinted] = useState('')
  const { ready } = useAiReady()
  const { prefs, set: setPrefs } = usePrefs()
  const heard = prefs.sound && prefs.appSounds
  // The finder (Ctrl+K) links to one question, which is then asked first.
  const [search, setSearch] = useSearchParams()
  const wanted = search.get('id') ?? ''
  // A topic changed while loading must not be overwritten by the older reply.
  const turn = useRef(0)

  const load = useCallback((category: string, first = '') => {
    const mine = ++turn.current
    setFailure('')
    request<QuestionSet>(first ? `/api/questions?id=${encodeURIComponent(first)}` : `/api/questions?category=${encodeURIComponent(category)}`).then((next) => {
      if (mine !== turn.current) return
      // A topic remembered from an earlier version may have another name now.
      if (next.topic !== category && !first) {
        localStorage.setItem(TOPIC, next.topic)
        return setTopic(next.topic)
      }
      setSet(next)
      setAt(0)
      setChoice('')
      setResult(undefined)
      setHinted('')
      setWent([])
    }, (e: Error) => mine === turn.current && setFailure(e.message))
  }, [])
  useEffect(() => { load(topic, wanted) }, [load, topic, wanted])

  const change = (next: string) => {
    localStorage.setItem(TOPIC, next)
    setNote('')
    setTopic(next)
    if (wanted) setSearch({ view: 'questions' }, { replace: true })
  }
  const check = async (event: FormEvent) => {
    event.preventDefault()
    const question = set!.questions[at]
    setBusy(true)
    setFailure('')
    try {
      const answered = await post<Result>('/api/questions/answer', { id: question.id, choice, hinted: hinted === question.id })
      setResult(answered)
      setWent((all) => [...all, { right: answered.correct, answer: answered.answer, choice }])
      cue(answered.correct ? 'right' : 'wrong')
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
  const pick = (option: string) => {
    if (option === choice) return
    setChoice(option)
    cue('plug')
  }
  // 1 to 4 choose, as the keys beside the answers say, without a press on the question first.
  const form = useRef<HTMLFormElement>(null)
  const press = useEffectEvent((e: KeyboardEvent) => {
    const option = !result && !busy && !e.ctrlKey && !e.metaKey && !e.altKey ? set?.questions[at]?.options[Number(e.key) - 1] : undefined
    const typing = (e.target as Element).closest('input:not([type=radio]), textarea, select, [contenteditable], [role=dialog], .partner')
    if (!option || typing || document.querySelector('[role=dialog]:not(.partner)')) return
    e.preventDefault()
    pick(option)
    form.current?.querySelectorAll<HTMLInputElement>('input[name="answer"]')[Number(e.key) - 1].focus()
  })
  useEffect(() => {
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [])
  const next = () => {
    if (at + 1 === set!.questions.length) cue('done')
    setAt(at + 1)
    setChoice('')
    setResult(undefined)
  }

  const topics = [
    // Only where a lesson's page linked here.
    ...topic.startsWith('lesson:') ? [{ id: topic, name: 'This lesson' }] : [],
    { id: '', name: 'A mix, chosen for you' }, { id: 'history', name: 'From your history', count: set?.fromHistory },
    ...set?.categories.map((c) => ({ id: c.id, name: skillName(c.id), count: c.count })) ?? [],
  ].map((t) => ({ ...t, on: t.id === topic }))
  const groups = [{ id: 'questions', name: 'Topic', choices: topics, one: true, toggle: (id: string) => !writing && change(id) }]
  const page = (inside: ReactNode) => (
    <Page wide title="Problems" subtitle="Short questions on what you have practiced."
      actions={<ListActions make={<MakeButton onClick={() => setMaking(true)}>New questions</MakeButton>} />}>
      <SectionTabs set="Problems" />
      {inside}
    </Page>
  )

  if (!set) return page(failure ? <Alert>{failure}</Alert> : <Waiting />)
  const question = set.questions[at]
  const done = set.questions.length > 0 && at >= set.questions.length
  return page(
    <FilterColumn groups={groups}>
    <div className="appear">
      <div role="group" aria-label="Choose the questions" className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted">
        <b className="text-base text-ink">{topics.find((t) => t.on)?.name}</b>
        {set.answered > 0 && <span className="tabular-nums">{set.correct} of {set.answered} answered right so far{set.due > 0 && ` · ${set.due} due for review`}</span>}
        <Button type="button" variant="ghost" size="sm" className="ml-auto" aria-pressed={heard} onClick={() => setPrefs(heard ? { appSounds: false } : { sound: true, appSounds: true })}>
          {heard ? <Volume2 size={16} aria-hidden /> : <VolumeX size={16} aria-hidden />} Sounds {heard ? 'on' : 'off'}
        </Button>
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

      {question && at === 0 && <div className="mx-auto max-w-3xl"><HeadFirst questions={set.questions} /></div>}

      {question && (
        <form ref={form} key={question.id} onSubmit={check} className="appear mx-auto max-w-3xl">
          <p className="flex flex-wrap items-center gap-4 text-sm font-semibold text-muted">
            <span>Question {at + 1} of {set.questions.length}</span>
            <Round questions={set.questions} went={went} at={at} />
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
            {/* The lab partner reads which question is still to be answered, and does not answer it for you. */}
            <fieldset disabled={busy || !!result} data-open-question={result ? undefined : question.id}>
              <legend className="mb-4 font-serif text-xl leading-snug font-semibold"><KeepOptions text={question.prompt} /></legend>
              {(result?.picture || question.picture) && <QuestionPicture key={result?.picture || question.picture} spec={result?.picture || question.picture} />}
              <Answers options={question.options} choice={choice} result={result} pick={pick} />
            </fieldset>
            {hinted === question.id && <Note tone="accent" className="appear mt-3 reading" role="status"><KeepOptions text={question.hint} /></Note>}
            {result && (
              <Note as="div" role="status" tone={result.correct ? 'good' : 'warn'} className="cue-after mt-3" style={{ '--i': 3 } as React.CSSProperties}>
                <p className="font-semibold">{result.correct ? 'Right.' : 'Not quite.'}</p>
                <p className="reading"><KeepOptions text={result.explanation} /></p>
                <SourceLink url={result.source} />
                <AskStudy quiet className="mt-1" label="Explain my answer" study={{ kind: 'explain', picks: [{ id: question.id, choice }] }}
                  text={`Why is my answer to “${question.prompt}” ${result.correct ? 'right' : 'wrong'}?`} />
                {result.before !== result.after && <p className="text-sm text-muted">Your {skillName(result.skill)} score went {result.after > result.before ? 'up' : 'down'} a little. <Link to="/skills" className="link">See your scores</Link></p>}
              </Note>
            )}
            {question.id.startsWith('bank.tldr-') && (
              <p className="mt-2 text-sm text-muted">Task and answer adapted from <a className="underline" href="https://github.com/tldr-pages/tldr" target="_blank" rel="noreferrer">tldr-pages</a>, <a className="underline" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.</p>
            )}
            {question.source === 'model' && <p className="mt-2 text-sm text-muted">Situation written by your model. The answers are the app’s own.</p>}
          </Sheet>
        </form>
      )}

      {done && (
        <Sheet aria-label="Done" className="appear mx-auto max-w-3xl" stub={
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => load(topic)}>More questions</Button>
            <AskStudy label="Sum up my answers" text="Sum up how I did on these questions."
              study={{ kind: 'summary', picks: set.questions.map((q, i) => ({ id: q.id, choice: went[i]?.choice ?? '' })) }} />
          </div>
        }>
          <Title size="lg">Done</Title>
          <p className="reading mt-1" role="status">You got {went.filter((w) => w.right).length} of {set.questions.length} right.{toRead(set.questions, went)}</p>
          <ol className="verdicts mt-4">
            {set.questions.map((q, i) => (
              <li key={q.id} className="cue-after flex gap-3 border-t border-line py-2.5" style={{ '--i': i * 2 } as React.CSSProperties}>
                <span className="pt-1"><span className="cue-lit block" style={{ animationDelay: `${i * 140 + 200}ms` }}><Port state={went[i]?.right ? 'on' : 'open'} size={16} /></span></span>
                <span className="min-w-0">
                  <span className="block font-serif break-words"><KeepOptions text={q.prompt} /></span>
                  {went[i]?.right
                    ? <span className="text-sm text-muted">Right</span>
                    : <span className="block text-sm break-words text-muted">Missed. The answer: <span className="text-ink"><KeepOptions text={went[i]?.answer ?? ''} /></span></span>}
                </span>
              </li>
            ))}
          </ol>
        </Sheet>
      )}

      <Alert>{failure}</Alert>
      {set.held > 0 && <p className="mx-auto mt-4 max-w-3xl text-sm text-muted">Some questions are held back while a problem is open, so they cannot give it away.</p>}

      <Modal open={making} onClose={() => !writing && setMaking(false)} title="New questions" description="Written by your AI model.">
        <p>Your model can put the questions of {topic.startsWith('lesson:') ? 'this lesson' : topic && topic !== 'history' ? skillName(topic) : 'any topic'} into new situations. It writes only the situation; the answers stay the ones checked by hand.</p>
        <div className="mt-3"><ModelNeeded /></div>
        <Button className="mt-3" onClick={() => void write()} disabled={!ready || writing}>
          {writing ? <AiWaiting>Writing and checking…</AiWaiting> : 'Write new questions'}
        </Button>
        {note && <p className="mt-2 text-sm text-muted" role="status">{note}</p>}
        <Toggle className="mt-4" label="Add new ones now and then" help="While you practice, using a model that is already loaded. It shows under Activity."
          checked={set.writing} onChange={(on) => void automatic(on, set.every)} />
        <label className="mt-2 ml-7 flex flex-wrap items-center gap-2 text-sm font-semibold text-muted">
          At most once every
          <select className="w-36" value={set.every} disabled={!set.writing} onChange={(e) => void automatic(set.writing, Number(e.target.value))}>
            {frequencies.map(([minutes, label]) => <option key={minutes} value={minutes}>{label}</option>)}
          </select>
        </label>
      </Modal>
    </div>
    </FilterColumn>,
  )
}

type Went = { right: boolean; answer: string; choice: string }

/** The topics of the missed ones, to read up on. Said only where the round had more than one topic. */
function toRead(questions: Question[], went: Went[]) {
  const missed = [...new Set(questions.filter((_, i) => went[i] && !went[i].right).map((q) => skillName(q.category)))]
  return missed.length && new Set(questions.map((q) => q.category)).size > 1 ? ` Read up on ${missed.join(', ')}.` : ''
}

/** The round as a row of ports: each lights as its question is answered. The words beside the answer say the same. */
function Round({ questions, went, at }: { questions: Question[]; went: Went[]; at: number }) {
  return (
    <span aria-hidden className="plate">
      {questions.map((q, i) => (
        <span key={q.id} data-done={went[i] ? true : undefined} data-now={i === at || undefined}>
          {/* A new key when it lights, so that the light comes on after the cable has reached it. */}
          <span key={went[i] ? 'lit' : 'off'} className={went[i] ? 'cue-lit flex' : 'flex'} style={{ animationDelay: '320ms' }}>
            <Port state={went[i] ? (went[i].right ? 'on' : 'open') : 'off'} size={18} />
          </span>
        </span>
      ))}
    </span>
  )
}

/**
 * The answers, each with a socket. A patch lead runs from the question into the one chosen. Once checked, power runs
 * down it: the right socket lights, and a wrong plug comes out.
 */
function Answers({ options, choice, result, pick }: { options: string[]; choice: string; result?: Result; pick: (option: string) => void }) {
  const rows = useRef<(HTMLLabelElement | null)[]>([])
  const [drop, setDrop] = useState(0)
  const at = options.indexOf(choice)
  // The lead ends level with the chosen socket. Measured again whenever the rows change size.
  useLayoutEffect(() => {
    const row = rows.current[at]
    if (!row) return setDrop(0)
    const socket = row.querySelector<HTMLElement>('.jack')!
    const measure = () => setDrop(row.offsetTop + socket.offsetTop + socket.offsetHeight / 2 + 10)
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(row.parentElement!)
    return () => watch.disconnect()
  }, [at, result])
  const went = result ? (result.correct ? 'right' : 'wrong') : undefined
  return (
    <div className="relative pl-8">
      {drop > 0 && <span className="patch" data-went={went} style={{ height: drop }} aria-hidden>{result && <span className="patch-power cue-run" />}</span>}
      {options.map((option, i) => {
        const is = result && option === result.answer
        const missed = result && !result.correct && option === choice
        return (
          <label key={option} ref={(row) => { rows.current[i] = row }} data-picked={option === choice || undefined}
            className={cn('choice relative mb-2 flex cursor-pointer items-start gap-3 rounded-[3px] border border-(--edge) py-2 pr-3 pl-2 last:mb-0 hover:border-rule hover:bg-sunk', result && 'cursor-default', is && 'text-good', missed && 'cue-refuse text-bad')}
            style={missed ? { animationDelay: '300ms' } : undefined}>
            <span className="jack">
              <Port state={is ? 'on' : missed ? 'open' : 'off'} size={18} />
              {is && <span aria-hidden className="cue-ring absolute inset-0" style={{ animationDelay: result.correct ? '300ms' : '480ms' }} />}
              <input type="radio" name="answer" checked={choice === option} onChange={() => pick(option)} />
            </span>
            {/* The words and the mark after them stand on one line, whatever face each is set in. */}
            {/* On a phone a long path takes the whole line, and the mark goes under it instead of on top of it. */}
            <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3">
              <span className="min-w-min flex-1 font-serif break-words"><KeepOptions text={option} /></span>
              {!result && <kbd aria-hidden>{i + 1}</kbd>}
              {is && <span className="inline-flex items-baseline gap-1 text-sm font-semibold"><Check size={16} strokeWidth={3} aria-hidden className="self-center" /> Answer</span>}
              {missed && <span className="inline-flex items-baseline gap-1 text-sm font-semibold"><X size={16} strokeWidth={3} aria-hidden className="self-center" /> Yours</span>}
            </span>
          </label>
        )
      })}
    </div>
  )
}
