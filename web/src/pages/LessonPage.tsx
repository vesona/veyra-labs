import { terminalJobs } from '../lib/terminalJobs'
import { Check, X } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import BackToProblems from '../components/BackToProblems'
import type { CameFrom } from '../components/LessonLink'
import { useRemembered } from '../lib/remember'
import { useWhere } from '../lib/useWhere'
import CopyButton from '../components/CopyButton'
import { Ask, Code, DoSteps, Goals, Hint, YourTurn } from '../components/LessonBlocks'
import { AskStudy, Recap } from '../components/StudyHelp'
import PracticeDrawer, { TryIt } from '../components/PracticeDrawer'
import { usePracticeOpen } from '../lib/practiceOpen'
import type { Typed } from '../components/Terminal'
import { formatted } from '../components/Debrief'
import Demo from '../components/Demos'
import Figure from '../components/Figures'
import MarkDone from '../components/MarkDone'
import PartList from '../components/PartList'
import Pitfalls from '../components/Pitfalls'
import { Article } from '../components/Prose'
import { commandOf, partsOf, wordsOf } from '../lib/prose'
import { cue } from '../lib/sounds'
import '../components/lesson.css'
import { Port } from '../components/Ports'
import Sheet from '../components/Sheet'
import { Alert, Button, Difficulty, Loading, Note, cn } from '../components/ui'
import { post, skillName, useApi } from '../lib/api'
import { useBelongs } from '../lib/side'
import { askPartner } from '../lib/labContext'
import SourceList from '../components/SourceList'
import HeadFirst from '../components/HeadFirst'
import { saidIn, typedIn, type LessonResult, type LessonView, type WalkStep } from '../lib/lessons'

/** What the shell writes in front of what is typed. */
// A query is not typed at a prompt, so a lesson of queries has none.
const promptOf = (lesson: LessonView) => lesson.logSearch ? '' : lesson.id.startsWith('windows-') ? 'PS>' : '$'
/** Each line typed at the prompt gets its own. A script or a line that goes on is one command. */
const linesOf = (command: string) => /<<|\\\n|\n\s|^(for|while|if|case) /m.test(command) || (command.match(/'/g)?.length ?? 0) % 2 ? [command] : command.split('\n')

/** Each command of a part, with what it prints held back until it is asked for, so there is a moment to guess. */
function Walk({ id, steps, prompt, works, type }: { /** Under which what has been shown is kept, for a reader who looks something up and comes back. */ id: string; steps: WalkStep[]; prompt: string
  /** Which of them the practice machine knows. */ works?: boolean[]; /** Puts a line in its terminal. */ type: (line: string) => void }) {
  const [shown, setShown] = useRemembered<number[]>(`shown.${id}`, [])
  return (
    <ol aria-label="Commands" className="walk">
      {steps.map((step, i) => {
        const lines = step.where || !prompt ? [step.command] : linesOf(step.command)
        const tries = !!works?.[i] && !step.where
        return (
          <li key={i} className="shown">
            <Code name={step.where ?? (!prompt ? 'KQL' : prompt === '$' ? 'Bash' : 'PowerShell')} actions={<>
              {tries && step.builds && <span className="code-why">Try the ones above first</span>}
              {tries && lines.length === 1 && !lines[0].includes('\n') && <TryIt line={lines[0]} type={type} />}
              {/* A block with no Try it says why, where the button would be. */}
              {works && !(tries && (lines.length > 1 || !lines[0].includes('\n'))) && <span className="code-why">{step.where ? 'Typed inside the program' : step.noTry ?? 'Type this one yourself'}</span>}
              {!step.where && <CopyButton label text={step.command} />}
            </>}>
              <div className="code-body space-y-1.5">
                {lines.map((line, n) => (
                  <div key={n} className="flex items-center gap-2">
                    <code tabIndex={0}>{!step.where && prompt && <span className="code-mark">{prompt} </span>}{line}</code>
                    {tries && lines.length > 1 && !line.includes('\n') && <TryIt line={line} type={type} />}
                  </div>
                ))}
              </div>
            </Code>
            {shown.includes(i) ? (
              <div className="appear">
                {step.output && <Code name="Output" actions={<CopyButton label what="output" text={step.output} />}><pre tabIndex={0} className="code-body">{step.output}</pre></Code>}
                <p className="code-note reading-face">{formatted(step.note)}</p>
              </div>
            ) : (
              <Ask question={step.where ? 'What do you think happens?' : 'What do you think it prints?'} show={step.where ? 'Show what happens' : 'Show what it prints'}
                onShow={() => setShown([...shown, i])} />
            )}
          </li>
        )
      })}
    </ol>
  )
}

/** A part of the article: a clear heading, and what belongs to it on the same left edge. */
function Part({ id, title, aside, children }: { id: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-label={title} className="lesson-part">
      <h2>{title}</h2>
      {children}
      {aside && <div className="mt-5">{aside}</div>}
    </section>
  )
}

/** What the lesson relies on, each brought back in a sentence, with the lesson that teaches it. */
function BeforeYouStart({ lessons }: { lessons: NonNullable<LessonView['before']> }) {
  return (
    <section aria-label="Before you start" className="before-start">
      <h2>Before you start</h2>
      {lessons.length === 0 ? <p className="reading-face">You need nothing from another lesson.</p> : (
        <dl>
          {lessons.map((l) => <div key={l.id}><dt><Link to={`/learn/${l.id}`} className="link">{l.title}</Link></dt><dd className="reading-face">{formatted(l.need)}</dd></div>)}
        </dl>
      )}
    </section>
  )
}

/** What the lesson holds, gathered from its own text and commands. */
function Overview({ lesson }: { lesson: LessonView }) {
  const words = wordsOf(lesson.parts.flatMap(saidIn))
  const commands = [...new Set(lesson.parts.flatMap((p) => [...typedIn(p), ...(p.walk ?? []).filter((s) => !s.where)].map((s) => commandOf(s.command))).filter(Boolean))]
  return (
    <section aria-label="Lesson overview" className="overview">
      <h2>Lesson overview</h2>
      <p className="reading-face">{formatted(lesson.summary)}</p>
      <dl>
        {words.length > 0 && <div><dt>Key words</dt><dd>{words.join(', ')}</dd></div>}
        {commands.length > 0 && <div><dt>Commands you will use</dt><dd>{commands.map((c) => <code key={c}>{c}</code>)}</dd></div>}
      </dl>
    </section>
  )
}

/** The text gets narrower or wider as the drawer opens and shuts. The line being read, or the command just sent over, stays where it was. */
function useSteady(open: boolean, set: (open: boolean) => void) {
  const held = useRef<{ line: Element; top: number; sent: boolean }>(null)
  useLayoutEffect(() => {
    if (held.current?.line.isConnected) {
      const line = held.current.line.getBoundingClientRect(), drawer = document.querySelector('.drawer')!.getBoundingClientRect()
      // At the foot of a small window the drawer would cover it, so it moves up to stay in sight.
      const covered = drawer.left < line.right
      const top = covered ? Math.min(held.current.top, innerHeight - drawer.height - line.height - 8)
        // Beside it, a command sent over from the very top comes down to where the cable reaches it.
        : held.current.sent ? Math.max(held.current.top, drawer.top + 8) : held.current.top
      scrollBy({ top: line.top - top, behavior: 'instant' })
    }
    held.current = null
  }, [open])
  return (next: boolean) => {
    const pressed = document.activeElement?.closest('.shown')
    const lines = [...document.querySelectorAll('.lesson-article :is(.prose > *, .shown, fieldset)')]
    // At the head of the page there is nothing to hold.
    const line = pressed ?? (scrollY > 0 ? lines.find((l) => l.getBoundingClientRect().top > 60) : undefined)
    if (line && next !== open) held.current = { line, top: line.getBoundingClientRect().top, sent: !!pressed }
    set(next)
  }
}

/** One choice of a check, marked after checking as the answer or as the learner's miss. */
function Option({ name, text, chosen, locked, isAnswer, isMiss, choose }:
  { name: string; text: string; chosen: boolean; locked: boolean; isAnswer: boolean; isMiss: boolean; choose: () => void }) {
  return (
    <label className={cn('-mx-3 flex cursor-pointer items-start gap-3 rounded-[3px] px-3 py-2 hover:bg-sunk', locked && 'cursor-default', isAnswer && 'text-good', isMiss && 'text-bad')}>
      <input type="radio" name={name} className="mt-1" checked={chosen} onChange={choose} />
      <span className="min-w-0 flex-1 font-serif break-words">{formatted(text)}</span>
      {isAnswer && <span className="inline-flex items-baseline gap-1 text-sm font-semibold"><Check size={16} strokeWidth={3} aria-hidden className="self-center" /> Answer</span>}
      {isMiss && <span className="inline-flex items-baseline gap-1 text-sm font-semibold"><X size={16} strokeWidth={3} aria-hidden className="self-center" /> Yours</span>}
    </label>
  )
}

function KnowledgeCheck({ lesson, again }: { lesson: LessonView; again: () => void }) {
  const [choices, setChoices] = useState<string[]>(() => lesson.checks.map(() => ''))
  const [result, setResult] = useState<LessonResult>()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  // A missed answer is not shown unless asked for: seeing it turns the next go into copying.
  const [showAnswers, setShowAnswers] = useState(false)
  const passed = !!result && result.right === result.total
  const { state } = useLocation()
  // The parts that the missed questions' hints name, to read again.
  const reread = [...new Set(lesson.checks.flatMap((c, i) => (result && !result.answers[i].correct ? partsOf(c.hint ?? '') : [])))]
    .map(Number).filter((n) => n >= 1 && n <= lesson.parts.length).sort((a, b) => a - b)
  const picks = lesson.checks.map((c, i) => ({ id: c.id, choice: choices[i] }))

  const send = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setFailure('')
    try {
      setResult(await post<LessonResult>(`/api/lessons/${lesson.id}/check`, { choices }))
    } catch (e) {
      setFailure((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={send}>
      {lesson.checks.map((check, i) => {
        const answer = result?.answers[i]
        const open = !!answer && (answer.correct || showAnswers)
        return (
          <div key={check.id} className="mb-6">
          <fieldset disabled={busy || !!result} data-open-question={open ? undefined : check.id}>
            <legend className="reading mb-2 font-semibold">{formatted(check.prompt)}</legend>
            {check.options.map((option) => (
              <Option key={option} name={check.id} text={option} chosen={choices[i] === option} locked={!!result}
                isAnswer={open && option === answer.answer} isMiss={!!answer && !answer.correct && option === choices[i]}
                choose={() => setChoices(choices.map((c, n) => (n === i ? option : c)))} />
            ))}
            {check.hint && !result && <Hint text={check.hint} />}
            {open && <Note tone={answer.correct ? 'good' : 'warn'} className="appear reading mt-2">{formatted(answer.why)}</Note>}
          </fieldset>
          {/* Outside the fieldset, which is shut once checked. */}
          {answer && (
            <AskStudy quiet className="mt-2" label={open ? 'Explain my answer' : 'Why is mine wrong?'}
              text={answer.correct ? `Why is my answer to “${check.prompt}” right?` : `Why is my answer to “${check.prompt}” wrong?`}
              study={{ kind: 'explain', picks: [picks[i]], revealed: showAnswers }} />
          )}
          </div>
        )
      })}
      <Alert>{failure}</Alert>
      {result ? (
        <div role="status">
          <p className="font-semibold">{passed ? 'Passed. This lesson is complete.' : `${result.right} of ${result.total} right. Get them all to complete the lesson.`}</p>
          {result.before !== result.after && <p className="text-sm text-muted">{skillName(result.skill)}: {result.before} to {result.after}</p>}
          {!passed && (reread.length > 0 ? (
            <p className="reading">
              Read again:{reread.map((n, i) => <span key={n}>{i > 0 && ';'} <Link to={`#part-${n}`} replace state={state} className="link">{lesson.parts[n - 1].title}</Link></span>)}.
              {!showAnswers && ' Then try again.'}
            </p>
          ) : !showAnswers && <p className="reading">Look back at the lesson for the ones marked as yours, then try again.</p>)}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {!passed && <Button type="button" onClick={again}>Try the check again</Button>}
            {!passed && !showAnswers && <Button type="button" variant="ghost" onClick={() => setShowAnswers(true)}>Show the answers</Button>}
            <AskStudy label="Sum up my answers" text={`Sum up how I did on the check of “${lesson.title}”.`} study={{ kind: 'summary', picks, revealed: showAnswers }} />
          </div>
        </div>
      ) : (
        <>
          <Button type="submit" disabled={busy || choices.some((c) => !c)}>Check my answers</Button>
          {choices.some((c) => !c) && <p className="mt-2 text-sm text-muted">Answer every question to check them.</p>}
        </>
      )}
    </form>
  )
}

type Practice = LessonView['practice'][number]
const kindOf = (p: Practice) => p.investigation ? 'Investigation' : p.project ? 'Project' : 'Problem'
const practiceTo = (p: Practice) => p.investigation ? `/soc?view=investigations#${p.id}` : p.project ? `/projects#${p.id}` : `/problems?start=${p.id}`
/** Everything to do after the lesson, the jobs with a terminal of their own among it. */
const workOf = (lesson: LessonView) => [
  ...lesson.practice.map((p) => ({ id: p.id, title: p.title, solved: p.solved, kind: kindOf(p), to: practiceTo(p) })),
  ...(lesson.jobs ?? []).flatMap(({ id, solved }) => terminalJobs.filter((j) => j.id === id).map((j) => ({ id, title: j.title, solved, kind: j.where, to: j.to }))),
  ...(lesson.real ?? []).map(({ id, title, solved }) => ({ id, title, solved, kind: 'Real machine', to: `/real/${id}` })),
]

function Lesson({ id }: { id: string }) {
  const { data: lesson, error, reload } = useApi<LessonView>(`/api/lessons/${id}`)
  const half = lesson && (lesson.operations ? 'operations' : 'system')
  useBelongs(half, half === 'operations' ? '/operations/learn' : '/learn', lesson?.os)
  const [go, setGo] = useState(0)
  // Kept here: asking the server for the lesson again would shuffle the choices of a check being answered.
  const [mark, setMark] = useState<boolean>()
  const [open, keepOpen] = usePracticeOpen()
  const setOpen = useSteady(open, keepOpen)
  const [typed, setTyped] = useState<Typed>()
  const places = [...(lesson?.parts ?? []).map((part, i) => ({ id: `part-${i + 1}`, title: part.title })),
    { id: 'check', title: 'Check yourself' }, ...(lesson?.pitfalls?.length ? [{ id: 'pitfalls', title: 'Common pitfalls' }] : []), { id: 'practice', title: lesson && workOf(lesson).length ? 'Now do it' : 'What next' },
    ...(lesson?.sources.length ? [{ id: 'sources', title: 'Sources' }] : [])]
  const here = useLocation()
  const from = (here.state as { from?: CameFrom } | null)?.from
  const at = useWhere(places.map((p) => p.id))
  if (!lesson) return <Loading error={error} />
  const marked = mark ?? lesson.marked
  const passed = lesson.completed && !lesson.marked
  // The first one still to do is put forward; the rest are listed under it.
  const work = workOf(lesson)
  const first = work.find((w) => !w.solved)
  // A task on a simulated server has a terminal that anybody can open while reading.
  const prompt = promptOf(lesson)
  const machine = lesson.machine
  // Either has a terminal beside the text: a machine, or the simulated Windows Server.
  const practice = !!machine || !!lesson.practiceServer
  // The first box with something to type says where to type it in full.
  const firstTyped = lesson.parts.findIndex((p) => p.exercise || p.goals?.some((goal) => goal.command))
  const beside = practice && open
  const type = (line: string) => {
    setOpen(true)
    setTyped({ text: Object.entries(machine?.names ?? {}).reduce((text, [said, here]) => text.replaceAll(said, here), line), at: Date.now() })
  }
  const tryIn = lesson.practice.find((p) => p.id.startsWith('rhcsa-'))

  return (
    <main id="main" className="lesson-room appear">
      {!beside && <div className="lesson-place lg:hidden" style={{ '--read': `${(at + 1) / places.length * 100}%` } as CSSProperties}>
        <span className="text-muted tabular-nums">{at + 1} of {places.length}</span> <b className="ml-2">{places[at].title}</b>
      </div>}
      <div className="lesson-desk" data-machine={practice || undefined} data-open={beside || undefined}>
      <aside className="lesson-side">
        <nav aria-label="In this lesson" className="max-lg:hidden">
          <p className="label mb-2">In this lesson</p>
          <PartList parts={places} at={at} numbered={lesson.parts.length} />
        </nav>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-muted lg:mt-5 lg:flex-col lg:items-start">
          <span className="max-lg:hidden">{skillName(lesson.skill)}</span>
          <Difficulty level={lesson.difficulty} />
          {(passed || marked) && <span className="inline-flex items-center gap-1 font-semibold text-good"><Check size={14} strokeWidth={3} aria-hidden /> {passed ? 'Completed' : 'Marked done'}</span>}
          {!lesson.before && lesson.after.length > 0 && <span>Builds on {lesson.after.map((a, i) => <span key={a.id}>{i > 0 && ', '}<Link to={`/learn/${a.id}`} className="link">{a.title}</Link></span>)}</span>}
        </div>
        {/* Beside each other on a phone, one under the other and as wide as the list on a computer. */}
        <div className="mt-4 flex flex-wrap gap-3 lg:grid lg:gap-4">
          {!passed && <MarkDone id={lesson.id} marked={marked} changed={setMark} className="lg:grid" />}
          <Recap lesson={lesson} />
        </div>
        {practice && !open && (
          <Button type="button" variant="secondary" className="open-practice mt-5" onClick={() => { cue('plug'); setOpen(true) }}>
            <Port state="off" size={18} /> Open the practice terminal
          </Button>
        )}
        {/* The first lesson says this in its own text. */}
        {!machine && !lesson.ownPc && !lesson.real?.length && prompt && lesson.id !== 'first-commands' && lesson.parts.some((p) => p.walk) && (
          <div className="mt-5 border-t border-line pt-3 text-muted">
            <p className="font-semibold text-ink">Type along</p>
            <p className="mt-1">You type what follows <code className="font-mono">{prompt}</code>, in a terminal. Every problem has one.</p>
          </div>
        )}
      </aside>
      <article className="lesson-article">
      <header className="lesson-head">
        {from && <BackToProblems to={from.to} name={`Back to ${from.title}`} />}
        <p className="crumbs"><Link to={lesson.operations ? '/operations/learn' : '/learn'} className="link">All lessons</Link><span aria-hidden>/</span>{skillName(lesson.skill)}</p>
        <h1>{lesson.title}</h1>
      </header>
      {lesson.before && <BeforeYouStart lessons={lesson.before} />}
      <Overview lesson={lesson} />
      {lesson.parts.map((part, i) => (
        <Part key={part.title} id={`part-${i + 1}`} title={part.title} aside={
          <Button size="sm" variant="ghost" className="px-2.5 text-muted" title="Ask the lab partner to explain this part with an example"
            onClick={() => askPartner(`In "${lesson.title}", explain "${part.title}" another way, with an example.`)}>
            Explain it another way
          </Button>}>
          <Article text={part.text} />
          {part.list && <div className="mt-4"><Article text={part.list} /></div>}
          {part.steps && <DoSteps id={`${lesson.id}.${i}`} steps={part.steps} prompt={prompt} type={practice ? type : undefined} />}
          {part.figure && <Figure name={part.figure} />}
          {part.walk && <Walk id={`${lesson.id}.${i}`} steps={part.walk} prompt={prompt} works={machine?.works[i]} type={type} />}
          {/* The short list to look back at comes after the examples and the questions on them. */}
          {part.then && <div className="mt-6"><Article text={part.then} /></div>}
          {part.demo && <Demo name={part.demo} />}
          {part.goals && <Goals id={`${lesson.id}.${i}`} goals={part.goals} prompt={prompt} ownPc={lesson.ownPc ? (i === firstTyped ? 'whole' : 'short') : undefined} server={lesson.practiceServer}
            open={practice && !open ? () => { cue('plug'); setOpen(true) } : undefined} />}
          {part.exercise && <YourTurn id={`${lesson.id}.${i}`} exercise={part.exercise} prompt={prompt} ownPc={lesson.ownPc ? (i === firstTyped ? 'whole' : 'short') : undefined} server={lesson.practiceServer}
            open={practice && !open ? () => { cue('plug'); setOpen(true) } : undefined} />}
          {part.more && <details className="part-more"><summary>More about this</summary><Article text={part.more} /></details>}
        </Part>
      ))}
      <Part id="check" title="Check yourself">
        <p className="mb-4 text-sm text-muted">Pass on your first try to get {lesson.points} points, or on a later try to get half.</p>
        {machine && <HeadFirst questions={lesson.checks} />}
        <KnowledgeCheck key={go} lesson={lesson} again={() => { setGo(go + 1); reload() }} />
      </Part>

      {!!lesson.pitfalls?.length && (
        <Part id="pitfalls" title="Common pitfalls">
          <Pitfalls pitfalls={lesson.pitfalls} practice={lesson.practice} />
          <p className="mt-5"><Link to="/learn/pitfalls" className="link">All pitfalls on one page</Link></p>
        </Part>
      )}
      <Part id="practice" title={work.length ? 'Now do it' : 'What next'}>
        {work.length > 0 && <p className="mb-4 text-sm text-muted">Where this shows up for real.</p>}
        {first && (
          <Sheet tight port="off" className="mb-5">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <div className="min-w-0 flex-1 basis-60">
                <p className="text-sm text-muted">{first.kind}</p>
                <p className="font-serif text-xl leading-snug font-semibold">{first.title}</p>
              </div>
              <Button asChild><Link to={first.to}>Start it</Link></Button>
            </div>
          </Sheet>
        )}
        <ul>
          {work.filter((w) => w !== first).map((p) => (
            <li key={p.id} className="grid grid-cols-[1.125rem_minmax(0,1fr)_auto] items-baseline gap-x-3 py-2">
              <Port state={p.solved ? 'on' : 'off'} className="translate-y-0.5" />
              <Link to={p.to} className="link justify-self-start">{p.title}</Link>
              <span className="text-sm text-muted">{p.kind}{p.solved && ' · solved'}</span>
            </li>
          ))}
        </ul>
        {lesson.drills && <p><Link to={lesson.drills === 'networking' ? '/operations/drills' : '/learn/drills'} className="link">{lesson.drills === 'networking' ? 'Networking drills' : 'Permission drills'}</Link> <span className="text-sm text-muted">New numbers every time</span></p>}
        {lesson.logSearch && <p><Link to="/soc?view=logs" className="link">Log search</Link> <span className="text-sm text-muted">Run these queries, then the exercises and alert rules</span></p>}
        {lesson.builder && <p><Link to="/builder" className="link">Network builder</Link> <span className="text-sm text-muted">Build a network yourself and test it</span></p>}
        <p className="mt-3"><Link to={`/problems?view=questions&topic=lesson:${lesson.id}`} className="link">Practice questions</Link></p>
        {lesson.id.startsWith('rhcsa-') || tryIn ? <p className="mt-3"><Link to="/" className="link">Back to the study plan</Link></p> : null}
        {lesson.following && (
          <Button asChild variant="secondary" className="mt-4 h-auto max-w-full py-1.5 whitespace-normal"><Link to={`/learn/${lesson.following.id}`}>Next lesson: {lesson.following.title}</Link></Button>
        )}
      </Part>

      {lesson.sources.length > 0 && (
        <Part id="sources" title="Sources">
          <p className="mb-4 text-sm text-muted">AI checked this lesson’s facts against pages like these. They need the internet.</p>
          <SourceList pages={lesson.sources} />
        </Part>
      )}
      </article>
      {practice && <PracticeDrawer id={lesson.id} machine={machine ?? undefined} pc={lesson.practicePc} open={open} setOpen={setOpen} typed={typed} />}
      </div>
    </main>
  )
}

export default function LessonPage() {
  const { id = '' } = useParams()
  // A new lesson starts afresh: nothing run, nothing answered.
  return <Lesson key={id} id={id} />
}
