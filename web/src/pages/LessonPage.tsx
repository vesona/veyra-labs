import { catalog as cloudJobs } from '../cloud/catalog'
import { jobId } from '../cloud/saved'
import { Check, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import CopyButton from '../components/CopyButton'
import { formatted } from '../components/Debrief'
import Demo from '../components/Demos'
import Figure from '../components/Figures'
import { Port } from '../components/Ports'
import Sheet from '../components/Sheet'
import { Alert, Button, Difficulty, Loading, Page, Section, cn } from '../components/ui'
import { post, skillName, useApi } from '../lib/api'
import { askPartner } from '../lib/labContext'
import SourceLink from '../components/SourceLink'
import type { LessonResult, LessonView, WalkStep } from '../lib/lessons'

/** Each line typed at the prompt gets its own $. A script or a line that goes on is one command. */
const prompted = (command: string) => /<<|\\\n|\n\s|^(for|while|if|case) /m.test(command) || (command.match(/'/g)?.length ?? 0) % 2
  ? `$ ${command}` : command.split('\n').map((line) => `$ ${line}`).join('\n')

/** Commands taken one at a time, so there is a moment to guess what each will print. */
function Walk({ steps }: { steps: WalkStep[] }) {
  const [run, setRun] = useState(0)
  return (
    <ol className="mt-4 space-y-4">
      {steps.slice(0, run + 1).map((step, i) => (
        <li key={i} className="appear">
          <div className="flex items-start gap-1 bg-sunk px-3 py-2">
            <code tabIndex={0} className="block min-w-0 flex-1 overflow-x-auto py-1 font-mono text-sm whitespace-pre sm:break-all sm:whitespace-pre-wrap">{step.where ? <><span className="mr-3 font-sans text-muted">{step.where}</span>{step.command}</> : prompted(step.command)}</code>
            {!step.where && <CopyButton text={step.command} />}
          </div>
          {i < run ? (
            <div className="appear">
              {step.output && <pre tabIndex={0} className="overflow-x-auto sm:break-all sm:whitespace-pre-wrap border-x border-b border-line px-3 py-2 font-mono text-sm">{step.output}</pre>}
              <p className="reading mt-2">{formatted(step.note)}</p>
            </div>
          ) : (
            <Button size="sm" variant="secondary" className="mt-2" onClick={() => setRun(run + 1)}>{step.where ? 'Show what happens' : 'Show what it prints'}</Button>
          )}
        </li>
      ))}
    </ol>
  )
}

/** One choice of a check, marked after checking as the answer or as the learner's miss. */
function Option({ name, text, chosen, locked, isAnswer, isMiss, choose }:
  { name: string; text: string; chosen: boolean; locked: boolean; isAnswer: boolean; isMiss: boolean; choose: () => void }) {
  return (
    <label className={cn('-mx-3 flex cursor-pointer items-start gap-3 rounded-[3px] px-3 py-2 hover:bg-sunk', locked && 'cursor-default', isAnswer && 'text-good', isMiss && 'text-bad')}>
      <input type="radio" name={name} className="mt-1" checked={chosen} onChange={choose} />
      <span className="min-w-0 flex-1 font-serif break-words">{formatted(text)}</span>
      {isAnswer && <span className="inline-flex items-center gap-1 text-sm font-semibold"><Check size={16} strokeWidth={3} aria-hidden /> Answer</span>}
      {isMiss && <span className="inline-flex items-center gap-1 text-sm font-semibold"><X size={16} strokeWidth={3} aria-hidden /> Yours</span>}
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
          <fieldset key={check.id} disabled={busy || !!result} className="mb-6">
            <legend className="reading mb-2 font-semibold">{formatted(check.prompt)}</legend>
            {check.options.map((option) => (
              <Option key={option} name={check.id} text={option} chosen={choices[i] === option} locked={!!result}
                isAnswer={open && option === answer.answer} isMiss={!!answer && !answer.correct && option === choices[i]}
                choose={() => setChoices(choices.map((c, n) => (n === i ? option : c)))} />
            ))}
            {open && <p className={cn('note appear reading mt-2', answer.correct ? '[--note:var(--good)]' : '[--note:var(--warn)]')}>{formatted(answer.why)}</p>}
          </fieldset>
        )
      })}
      <Alert>{failure}</Alert>
      {result ? (
        <div role="status">
          <p className="font-semibold">{passed ? 'Passed. This lesson is complete.' : `${result.right} of ${result.total} right. Get them all to complete the lesson.`}</p>
          {result.before !== result.after && <p className="text-sm text-muted">{skillName(result.skill)}: {result.before} to {result.after}</p>}
          {!passed && !showAnswers && <p className="reading">Look back at the lesson for the ones marked as yours, then try again.</p>}
          {!passed && (
            <p className="mt-3 flex flex-wrap items-center gap-3">
              <Button type="button" onClick={again}>Try the check again</Button>
              {!showAnswers && <Button type="button" variant="ghost" onClick={() => setShowAnswers(true)}>Show the answers</Button>}
            </p>
          )}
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

function Lesson({ id }: { id: string }) {
  const { data: lesson, error, reload } = useApi<LessonView>(`/api/lessons/${id}`)
  const [go, setGo] = useState(0)
  if (!lesson) return <Loading error={error} />
  // The first one still to do is put forward; the rest are listed under it.
  const first = lesson.practice.find((p) => !p.solved)
  // A task on a simulated server has a terminal that anybody can open while reading.
  const tryIn = lesson.practice.find((p) => p.id.startsWith('rhcsa-'))

  return (
    <Page title={lesson.title} subtitle={lesson.summary.replaceAll('`', '')} actions={<span className="flex gap-4 text-sm">
        {lesson.practice.length + (lesson.jobs?.length ?? 0) > 0 && <a href="#practice" className="link">Go to the practice</a>}
        <Link to="/learn" className="link">All lessons</Link>
      </span>}>
      <p className="mb-6 flex flex-wrap items-center gap-x-4 text-sm text-muted">
        <span>{skillName(lesson.skill)}</span>
        <Difficulty level={lesson.difficulty} />
        {lesson.after.length > 0 && <span>Builds on {lesson.after.map((a, i) => <span key={a.id}>{i > 0 && ', '}<Link to={`/learn/${a.id}`} className="link">{a.title}</Link></span>)}</span>}
        {lesson.completed && <span className="inline-flex items-center gap-1 font-semibold text-good"><Check size={14} strokeWidth={3} aria-hidden /> Completed</span>}
      </p>

      {lesson.parts.map((part, i) => (
        <Section key={part.title} title={part.title}>
          <div className="space-y-3">{part.text.map((text) => <p key={text} className="reading">{formatted(text)}</p>)}</div>
          {part.figure && <Figure name={part.figure} />}
          {/* The first lesson says this in its own text. */}
          {lesson.id !== 'first-commands' && part.walk && i === lesson.parts.findIndex((other) => other.walk) && <p className="mt-4 text-sm text-muted">Commands are typed in a terminal, such as the one beside a problem. The $ only marks where you type, so leave it out.{tryIn && <> To try them as you read, open <a href={`/problems?start=${tryIn.id}`} target="_blank" rel="noreferrer" className="link">{tryIn.title}</a> in another tab and use its terminal.</>}</p>}
          {part.walk && <Walk steps={part.walk} />}
          {part.demo && <Demo name={part.demo} />}
          <Button size="sm" variant="ghost" className="mt-3 px-0" onClick={() => askPartner(`In "${lesson.title}", explain "${part.title}" another way, with an example.`)}>
            Ask to have this explained another way
          </Button>
          {i === lesson.parts.length - 1 && <SourceLink url={lesson.source} />}
        </Section>
      ))}

      <Section title="Check yourself" aside={`Pass on your first try to get ${lesson.points} points, or on a later try to get half`}>
        <KnowledgeCheck key={go} lesson={lesson} again={() => { setGo(go + 1); reload() }} />
      </Section>

      <Section id="practice" title={lesson.practice.length || lesson.jobs?.length ? 'Now do it' : 'What next'} aside={lesson.practice.length || lesson.jobs?.length ? 'Where this shows up for real' : undefined}>
        {first && (
          <Sheet tight port="off" className="mb-5">
            <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <div className="min-w-0 flex-1 basis-60">
                <p className="text-sm text-muted">{kindOf(first)}</p>
                <p className="font-serif text-xl leading-snug font-semibold">{first.title}</p>
              </div>
              <Button asChild><Link to={practiceTo(first)}>Start it</Link></Button>
            </div>
          </Sheet>
        )}
        <ul>
          {lesson.practice.filter((p) => p !== first).map((p) => (
            <li key={p.id} className="grid grid-cols-[1.125rem_minmax(0,1fr)_auto] items-baseline gap-x-3 py-2">
              <Port state={p.solved ? 'on' : 'off'} className="translate-y-0.5" />
              <Link to={practiceTo(p)} className="link justify-self-start">{p.title}</Link>
              <span className="text-sm text-muted">{kindOf(p)}{p.solved && ' · solved'}</span>
            </li>
          ))}
        </ul>
        {lesson.jobs?.map((id) => cloudJobs.find((j) => jobId(j.id) === id)).map((job) => job && (
          <p key={job.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5 first:pt-0"><Link to={`/cloud/${job.id}`} className="link">{job.title}</Link> <span className="text-sm text-muted">Job in the practice AWS account</span></p>
        ))}
        {lesson.drills && <p><Link to="/problems?view=networking" className="link">Networking drills</Link> <span className="text-sm text-muted">New numbers every time</span></p>}
        {lesson.builder && <p><Link to="/builder" className="link">Network builder</Link> <span className="text-sm text-muted">Build a network yourself and test it</span></p>}
        <p className="mt-3"><Link to={`/problems?view=questions&topic=${lesson.skill}`} className="link">Questions on {skillName(lesson.skill)}</Link></p>
        {lesson.id.startsWith('rhcsa-') || tryIn ? <p className="mt-3"><Link to="/" className="link">Back to the study plan</Link></p> : null}
        {lesson.following && (
          <Button asChild variant="secondary" className="mt-4 h-auto max-w-full py-1.5 whitespace-normal"><Link to={`/learn/${lesson.following.id}`}>Next lesson: {lesson.following.title}</Link></Button>
        )}
      </Section>
    </Page>
  )
}

export default function LessonPage() {
  const { id = '' } = useParams()
  // A new lesson starts afresh: nothing run, nothing answered.
  return <Lesson key={id} id={id} />
}
