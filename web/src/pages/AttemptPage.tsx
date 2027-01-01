import { WhatIsChecked, WritingChoice } from '../components/Written'
import NewHere from '../components/NewHere'
import { preloaded } from '../lib/preload'
import AiModeBadge from '../components/AiModeBadge'
import { Check, Loader2, X } from 'lucide-react'
import { Suspense, useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { jobs, rockyJobs } from '../cases/datacenter/jobs'
import { openedFrom, remember } from '../lib/openedFrom'
import Judgment from '../components/Judgment'
import { CauseMarked, CauseAsk } from '../components/CauseCheck'
import LayerReview from '../components/LayerReview'
import NoteFeedback from '../components/NoteFeedback'
import Recovered from '../components/Recovered'
import { Score, reveal } from '../components/visuals'
import { ScoreLines } from '../components/ScoreLines'
import SkillsLearned from '../components/SkillsLearned'
import { OtherWays, Part, RootCause, WhatYouDid } from '../components/AfterJob'
import { Alert, Badge, Bench, Button, Difficulty, KeepOptions, Loading, Modal, Note, RuledLabel, TextButton, Tick, Title, Waiting, cn } from '../components/ui'
import { useBelongs } from '../lib/side'
import { kindName, statusName, post, request, useApi, when, type Attempt, guessFirst } from '../lib/api'
import { lasting } from '../lib/clock'
import { useDraft } from '../lib/draft'
import { useAway, type Away } from '../lib/away'
import RestoreButton from '../components/RestoreButton'
import SaveControls from '../components/SaveControls'
import SessionControls from '../components/SessionControls'
import { Fold, Hint } from '../components/disclosure'
import { ExplanationReview, TutorChat } from '../components/Debrief'
import ChangeRecord from '../components/ChangeRecord'
import ProjectBrief from '../components/ProjectBrief'
import ScriptEditor from '../components/ScriptEditor'
import { openScript } from '../lib/scriptEditor'
import NextStepAfter from '../components/NextStep'
import AtHand from '../components/AtHand'
import { Task } from '../components/Prose'
import Sheet from '../components/Sheet'
import TicketPeople from '../components/TicketPeople'
import RelatedLessons from '../components/RelatedLessons'
import Walkthrough, { WalkNext } from '../components/Walkthrough'
import ConfirmButton from '../components/ConfirmButton'
import { usePrefs } from '../lib/prefs'
import { isRhcsa } from '../lib/rhcsa'
import ExamSheet from '../components/ExamSheet'
import TestClock from '../components/TestClock'
import InvestigationPage from './InvestigationPage'
import ShiftPage from './ShiftPage'

export const worksheetWidths = {
  narrow: 'lg:w-[22rem] xl:w-[26rem]',
  standard: 'lg:w-[27rem] xl:w-[32rem]',
  wide: 'lg:w-[32rem] xl:w-[42rem]',
}

// Only exercises with a machine need the terminal, so investigations never download it.
const Terminal = preloaded(() => import('../components/Terminal'))
const LinuxDesktop = preloaded(() => import('../cases/desktop/linux/LinuxDesktop'))

/** The last hint of an RHCSA task: the commands that solve it, then how to prove the result. */
const Answer = ({ text }: { text: string }) => {
  const [commands, ...proof] = text.split('\n\n')
  return (
    <>
      <code className="mt-1 block font-mono text-sm break-words">{commands}</code>
      {proof.map((part) => <span key={part} className="mt-2 block"><KeepOptions text={part} /></span>)}
    </>
  )
}

export default function AttemptPage() {
  const { id } = useParams()
  const { data: attempt, error, setData, reload } = useApi<Attempt>(`/api/attempts/${id}`)
  useBelongs(attempt && (attempt.investigation ? 'operations' : 'system'), attempt?.investigation ? '/soc' : attempt?.project ? '/projects' : '/problems', attempt?.os)
  // Unfinished writing is kept in this browser, so leaving the page does not lose it.
  const [hypothesis, setHypothesis] = useDraft(`veyralabs.draft.${id}.hypothesis`, attempt?.hypothesis)
  const [explanation, setExplanation] = useState(() => localStorage.getItem(`veyralabs.draft.${id}`) ?? '')
  const [busy, setBusy] = useState('')
  const [failure, setFailure] = useState('')
  // Set when the result on screen was earned just now, so it is brought into view.
  const [graded, setGraded] = useState(false)
  // Unset until the attempt is here: a problem then opens where the learner last worked, on its desktop or its terminal.
  const [desktop, setDesktop] = useState<boolean>()
  const show = (onDesktop: boolean) => { setDesktop(onDesktop); localStorage.setItem('veyralabs.problem.view', onDesktop ? 'desktop' : 'terminal') }
  // The terminal on the page starts when it is first shown, not behind the desktop, and is then kept.
  const [shownFor, setShownFor] = useState<string>()
  // Set when the learner asks for the terminal of a project that has a desktop of its own.
  const [plain, setPlain] = useState(false)
  const navigate = useNavigate()
  const { prefs } = usePrefs()
  // Which attempt the learner has taken over from the walkthrough, remembered in this browser.
  const [sure, setSure] = useState(false)
  const [took, setTook] = useState(() => localStorage.getItem(`veyralabs.took.${id}`) === 'yes')
  const takeOver = (on: boolean) => { setTook(on); localStorage.setItem(`veyralabs.took.${id}`, on ? 'yes' : '') }
  // Investigations and shifts have pages of their own, which do this themselves.
  const away = useAway(attempt?.investigation ? undefined : attempt)

  if (!attempt) return <Loading error={error} />
  if (attempt.exerciseId === 'soc.shift') return <ShiftPage key={attempt.id} attempt={attempt} onChanged={setData} reload={reload} />
  if (attempt.investigation) return <InvestigationPage key={attempt.id} attempt={attempt} onChanged={setData} reload={reload} />

  const free = !!attempt.writingOptional || prefs.writing === 'optional'
  const guessNeeded = !free && guessFirst(attempt)
  const act = async (name: string, url: string, body: unknown = {}) => {
    setBusy(name)
    setFailure('')
    try {
      if (name === 'submit') await openScript.save()
      const next = await post<Attempt>(`/api/attempts/${attempt.id}/${url}`, body)
      setData(next)
      if (name === 'submit') {
        setGraded(true)
      }
    } catch (e) {
      setFailure((e as Error).message)
    } finally {
      setBusy('')
    }
  }
  // Checking ends a problem, so with the server still as it was, it asks first.
  const checkWork = async () => {
    setBusy('submit')
    const now = await request<Attempt>(`/api/attempts/${attempt.id}`).catch(() => undefined)
    if (now?.untouched && !attempt.project) {
      setBusy('')
      setSure(true)
    } else await submit()
  }
  const submit = () => act('submit', 'submit', { text: explanation, askCause: true })
  const active = attempt.status === 'active'
  const from = openedFrom(attempt.id)
  const test = active ? attempt.test : undefined
  const handInTest = async () => {
    await post('/api/test/hand-in')
    navigate('/test')
  }
  const back = from ?? (test ? { path: '/test', name: 'the test' } : attempt.project ? { path: '/projects', name: 'projects' } : attempt.exerciseId.startsWith('rhcsa-') ? { path: '/', name: 'the study plan' } : { path: '/problems', name: 'problems' })
  const host = from?.server ?? [...jobs, ...rockyJobs].find((j) => j.id === attempt.exerciseId)?.server
  // Simulated servers can be rebuilt at once; a real VM goes through restore and approval first.
  const replay = async (seed: number | null) => {
    setBusy('replay')
    setFailure('')
    try {
      const next = await post<Attempt>('/api/attempts', { exerciseId: attempt.exerciseId, seed })
      if (from) remember(next.id, from)
      navigate(`/attempts/${next.id}`)
    } catch (e) {
      setFailure((e as Error).message)
      setBusy('')
    }
  }
  const card = attempt.debrief?.card
  const project = attempt.project
  const rhcsa = isRhcsa(attempt.exerciseId)
  const walkOpened = attempt.events.some((e) => e.action === 'Walkthrough started')
  // The try is practice only once the app has run part of the solution.
  const walked = attempt.events.some((e) => e.action === 'Walkthrough ran a command')
  const walking = active && walkOpened && !took
  const scripting = active && !!project?.script && attempt.environmentAvailable
  // PowerShell and Python tasks run on this computer, so the Linux terminal has no part in them.
  const terminal = !project?.script || project.script === 'bash'
  // A terminal that started over, or was resumed, is a new one.
  const session = `${attempt.savedAt}-${attempt.events.filter((e) => e.action === 'Started over').length}`
  const desktopHere = !attempt.exam && attempt.environmentAvailable && !attempt.labId && !walking && !attempt.exerciseId.startsWith('win-')
  // A project with a desktop of its own starts there; the terminal is one click away.
  const atDesk = desktopHere && !!project?.desktop && !plain
  const walk = async () => {
    await post(`/api/attempts/${attempt.id}/walk`)
    takeOver(false)
    reload()
  }

  // A problem, unlike a project, has a desktop of its own, on a real VM too.
  // A mock exam is worked in the terminal, as the real one mostly is.
  const problemDesk = !project && !attempt.exam && (!!attempt.labId || !attempt.exerciseId.startsWith('win-'))
  if (desktop === undefined) setDesktop(!project && !attempt.exam && attempt.status === 'active' && localStorage.getItem('veyralabs.problem.view') === 'desktop')
  const ticketWindow = !!desktop && problemDesk
  if (desktop === false && shownFor !== attempt.id) setShownFor(attempt.id)
  // Where to work, on the terminal's own bar, so that the screen under it loses no line to a second one.
  const where = problemDesk && attempt.environmentAvailable ? (
    <span role="group" aria-label="Where to work" className="flex gap-1">
      <Button size="sm" variant="bare" className="aria-pressed:border-current" aria-pressed={!desktop} onClick={() => show(false)}>Terminal</Button>
      <Button size="sm" variant="bare" className="aria-pressed:border-current" aria-pressed={!!desktop} onClick={() => show(true)}>Desktop</Button>
    </span>
  ) : desktopHere && !atDesk && <Button size="sm" variant="bare" onClick={() => setDesktop(true)}>Desktop</Button>
  // What happened and what to take from it. Once the server has ended it stands in its place, beside the score.
  const review = attempt.debrief && card && !attempt.exam && !attempt.debrief.asking && (
    <>
      <WhatYouDid attempt={attempt} />
      <Part title={project ? 'One way to build it' : rhcsa ? 'What the task was' : attempt.job ? 'What the job was' : 'What was wrong'}>
        <RootCause className="reading mt-1" text={attempt.debrief.rootCause} />
        {attempt.debrief.cause && <CauseMarked result={attempt.debrief.cause} />}
        <RelatedLessons exerciseId={attempt.exerciseId} also={attempt.debrief.lessons} />
      </Part>
      <OtherWays attempt={attempt} />
      {!!attempt.debrief.judgment?.length && <Judgment calls={attempt.debrief.judgment} />}
      {attempt.explanation && (
        <Part title={!attempt.ticketNote ? 'Your explanation' : attempt.debrief.note ? 'What you wrote' : 'Your ticket note'}>
          <blockquote className="reading mt-1 border-l-3 border-line pl-4 whitespace-pre-wrap text-muted">{attempt.explanation}</blockquote>
        </Part>
      )}
      {attempt.status !== 'walked' && <SkillsLearned attempt={attempt} />}
      {attempt.debrief.layers && <LayerReview review={attempt.debrief.layers} />}
      {attempt.debrief.note && <NoteFeedback note={attempt.debrief.note} />}
      {attempt.explanation && <ExplanationReview attempt={attempt} onReviewed={(review) => setData({ ...attempt, review })} />}
      {/* An RHCSA task is a job from an exam list, with nobody to hand a change over to. */}
      {attempt.status === 'completed' && !attempt.exerciseId.startsWith('rhcsa-') && <ChangeRecord attempt={attempt.id} />}
      <TutorChat attempt={attempt} onAnswered={reload} />
    </>
  )
  const reviewBeside = !!review && terminal && !attempt.environmentAvailable && !ticketWindow && !atDesk
  const worksheet = attempt.exam ? (
    <ExamSheet attempt={attempt} busy={!!busy} failure={failure} handIn={() => act('submit', 'submit', { text: '' })} again={() => replay(null)} />
  ) : (
    <>
        {from && !test && <Link to={from.path} className="link mb-3 inline-block text-sm">Back to {from.name}</Link>}
        {test && (
          <div className="mb-3">
            <TestClock endsAt={test.endsAt} help={test.help} timeUp={handInTest}>
              Problem {test.number} of {test.count} · <Link to="/test" className="link">Back to the test</Link>
            </TestClock>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Difficulty level={attempt.difficulty} />
          <span className="inline-flex items-center">
            <Badge className={attempt.labId ? 'border-good/60 text-good' : 'border-warn/60 text-warn'}>{terminal ? attempt.environment : 'This computer'}</Badge>
            {!attempt.labId && terminal && <Hint about="a simulated server">A practice machine built into Veyra Labs. It supports a limited set of commands; type help in the terminal.</Hint>}
            {attempt.exerciseId.startsWith('win-') && prefs.tabPlaces && <Link to={`/case/${attempt.exerciseId}`} className="link text-sm">Investigate it in the clinic</Link>}
          </span>
          {active ? prefs.showTimer && !attempt.untimed && <Timer since={attempt.startedAt} away={away} /> : <Badge className="ml-auto">{statusName[attempt.status]}</Badge>}
        </div>
        <Sheet tight className="mt-4 bg-bg" cable={prefs.worksheetSide === 'right' ? 'left' : 'right'} port={card && !attempt.debrief?.asking ? card.resolved ? 'on' : 'off' : active ? 'open' : 'off'}>
          <p className="label">{project ? 'The brief' : rhcsa ? 'The task' : 'The ticket'}</p>
          <Title as="h1" size="lg" className="mt-1 leading-tight">{attempt.title}</Title>
          <Task text={attempt.ticket} className="mt-2.5" />
          {/* Without help, no lesson is pointed to either. */}
          {active && !attempt.withoutHelp && !walking && <AtHand during exercise={attempt.exerciseId} skills={[]} className="mt-4" />}
        </Sheet>
        {project && <ProjectBrief key={attempt.id} attempt={attempt} checkable={active} />}
        {/* A practice task for the exam has nobody behind it to ask. */}
        <div className="mt-3 empty:hidden">{active && !project && !rhcsa && <TicketPeople key={attempt.id} attempt={attempt.id} startOpen={attempt.ticketNote} />}</div>
        {active && !walking && !project && !attempt.labId && !attempt.withoutHelp && !test && (
          <p className="mt-3 text-sm">
            {walkOpened ? <><TextButton onClick={() => takeOver(false)}>Back to the walkthrough</TextButton>{walked && <span className="text-muted"> · this attempt counts as practice</span>}</>
              : <ConfirmButton size="sm" variant="ghost" title="Walk through this problem?" confirm="Walk me through it" action={walk}
                  description="The app plays the tested solution on your simulated server, one step at a time, and says why. Reading it costs nothing. Once it runs a command, this attempt counts as practice. Your next one counts as usual, and you can open the walkthrough again any time.">
                  Walk me through it
                </ConfirmButton>}
          </p>
        )}


        {attempt.debrief?.asking && <CauseAsk attemptId={attempt.id} onAnswered={(next) => { setData(next); setGraded(true) }} />}

        {attempt.debrief && card && !attempt.debrief.asking && (
          <div ref={graded ? reveal : undefined} className="fade-in scroll-mt-5">
            {attempt.status === 'walked' ? (
              <>
                <Title className="mt-6">Walked through</Title>
                <p className="text-muted">{card.resolved ? 'The machine passes every check.' : 'The crosses below show what is still wrong.'} This counts as practice, not as solved.</p>
                <WalkNext attempt={attempt} />
              </>
            ) : <>
            <div className="mt-6 flex items-end justify-between gap-4">
              <div>
                <h2 className={cn('font-serif text-xl font-semibold', card.resolved ? 'text-good' : 'text-warn')}>{project ? card.resolved ? 'Completed' : 'Not complete yet' : card.resolved ? 'Resolved' : 'Not resolved yet'}</h2>
                <p className="text-muted">{card.xp > 0 ? `+${card.xp} XP` : 'No XP this time. It will be worth another try.'}</p>
              </div>
              <Score value={card.score} fresh={graded} />
            </div>
            {card.resolved && <Recovered checks={card.checks} fresh={graded} project={!!project} support={attempt.exerciseId.startsWith('support-')} />}
            {card.resolved ? <NextStepAfter current={attempt.exerciseId} /> : (
              <Note tone="warn" className="mt-6">
                The crosses below show what is still wrong. {rhcsa ? 'Read what the task was' : attempt.job ? 'Read what the job was' : 'Read what was wrong'}, then{' '}
                {attempt.labId ? 'take the ticket again from Problems.' : <><TextButton disabled={!!busy} onClick={() => replay(attempt.seed)}>try this one again</TextButton>.</>}
              </Note>
            )}
            </>}

            <RuledLabel as="h3" className="mt-6">Checked on the machine<Hint about="must still hold">Checks marked “must still hold” already passed when you started. They show your work broke nothing.</Hint></RuledLabel>
            <ul>
              {card.checks.map((c, i) => (
                <li key={c.id} style={{ animationDelay: `${100 + i * 60}ms` }} className="fade-in flex gap-2.5 border-b border-line py-2">
                  {c.passed ? <Check size={18} strokeWidth={3} aria-hidden className="mt-0.5 shrink-0 text-good" /> : <X size={18} strokeWidth={3} aria-hidden className="mt-0.5 shrink-0 text-bad" />}
                  <span className="min-w-0">{c.label}<span className="sr-only">{c.passed ? ': passed' : ': failed'}</span>{(c.collateral || c.metAtStart) && <span className="text-muted"> · must still hold</span>}
                    {!c.passed && c.detail && <span className={`mt-1 block text-sm whitespace-pre-wrap break-words text-muted ${c.detail.includes('\n') ? 'font-mono' : ''}`}><KeepOptions text={c.detail} /></span>}
                  </span>
                </li>
              ))}
            </ul>
            {attempt.status !== 'walked' && (
              <ScoreLines of={card} className="mt-3 text-sm" />
            )}
          </div>
        )}

        {!reviewBeside && review}

        {walking && (
          <Walkthrough key={attempt.events.filter((e) => e.action === 'Started over').length} attempt={attempt}
            onRan={reload} onTakeOver={() => takeOver(true)} onFinished={(next) => { setData(next); setGraded(true) }} />
        )}

        {active && !walking && (
          <ol className="mt-6">
            {!project && !attempt.labId && !attempt.withoutHelp && <NewHere />}
            {!test && <Step number={1} done={!!attempt.hypothesis} title={project || attempt.job ? 'Plan it' : 'Form a hypothesis'} htmlFor="hypothesis"
              help={(project ? 'What will you make, and in what order?' : attempt.job ? 'What will you do first?' : 'What do you think is wrong, and why? A first guess is fine.') + (free ? ' Optional.' : guessNeeded ? ' Required before the first hint.' : ' Optional for a hint.')}>
              <Saved id={`attempt.${attempt.id}.hypothesis`} saved={attempt.hypothesis}>
                <textarea id="hypothesis" rows={3} value={hypothesis} onChange={(e) => setHypothesis(e.target.value)} placeholder={project || attempt.job ? 'First I will … then … and check it by …' : 'I think the problem is … because …'} />
                <p className="text-sm text-muted">{guessNeeded ? toGo(hypothesis) : 'At least 20 characters if you save one.'}</p>
                <Button size="sm" variant="secondary" className="mt-2" disabled={!!busy || hypothesis.trim().length < 20 || hypothesis === attempt.hypothesis}
                  onClick={() => act('hypothesis', 'hypothesis', { text: hypothesis })}>
                  {attempt.hypothesis && hypothesis === attempt.hypothesis ? 'Saved' : project || attempt.job ? 'Save plan' : 'Save hypothesis'}
                </Button>
              </Saved>
            </Step>}

            <Step number={test ? 1 : 2} last={!!test} title={project ? 'Build it' : rhcsa ? 'Do the task' : 'Investigate and repair'} help={test ? 'Work in the terminal. It is checked when you hand in the test.' : !terminal ? 'Write the script in the editor and run it on the sample files.' : project?.script ? 'Write the script in the editor and run it. The terminal is there to try commands.' : `Work ${project?.desktop && desktopHere ? 'on the desktop or ' : ''}in the terminal. ${attempt.withoutHelp ? 'Man pages and --help are there, as in the exam.' : 'A hint is there if you stall.'}`}>
                {attempt.hints.map((h) => (
                  <Note key={h.level} tone="accent" className="unroll mb-2 reading-face whitespace-pre-line">
                    <b className="font-sans text-sm text-accent">Hint {h.level}.</b>{' '}
                    {attempt.exerciseId.startsWith('rhcsa-') && h.level === attempt.hintCount ? <Answer text={h.text} /> : <KeepOptions text={h.text} />}
                  </Note>
                ))}
              {!attempt.withoutHelp && <div className="flex flex-wrap items-center gap-3">
                <Button size="sm" variant="secondary" disabled={!!busy || (guessNeeded && !attempt.hypothesis) || attempt.hints.length >= attempt.hintCount}
                  onClick={() => act('hint', 'hints')}>
                  {/* The last hint of an RHCSA task is the app's tested answer. */}
                  {rhcsa && !attempt.exam && attempt.hints.length === attempt.hintCount - 1 ? 'Show answer' : 'Get a hint'}
                </Button>
                <span className="text-sm text-muted">{guessNeeded && !attempt.hypothesis ? `Save your ${project || attempt.job ? 'plan' : 'hypothesis'} in step 1 to unlock hints.` : `${attempt.hints.length} of ${attempt.hintCount} used`}</span>
              </div>}
              {rhcsa && (
                <Tick className="mt-3 text-sm" checked={!!attempt.withoutHelp} disabled={!!busy} onChange={(e) => act('help', 'without-help', { off: e.target.checked })}>
                  Try it without help
                </Tick>
              )}
            </Step>

            {!test && <Step number={3} title={project ? 'Explain and submit' : attempt.job ? 'Check your work' : attempt.ticketNote ? 'Write the ticket note and check' : 'Explain and check'} htmlFor="explanation" help={project ? 'Say what you built and why it is set up that way.' : attempt.job ? 'Look once more, then press the button. A note is optional.' : attempt.ticketNote ? 'For the next person: who it stopped, what they saw, what you found, what you changed and how you know it works.' : 'Explain the cause and what you changed.'} last>
              <textarea id="explanation" rows={5} value={explanation} onChange={(e) => { setExplanation(e.target.value); localStorage.setItem(`veyralabs.draft.${attempt.id}`, e.target.value) }} placeholder={project ? 'I made … I chose … because … I checked it with …' : attempt.ticketNote ? '… could not … I found … I changed … I checked it by …' : rhcsa ? 'I changed … I checked it with …' : 'The cause was … I fixed it by … I checked it with …'} />
              {!attempt.job && <p className="text-sm text-muted">{walked ? 'Optional after a walkthrough.' : free ? 'Optional.' : toGo(explanation)}</p>}
              <div className="mt-3">
                <div className="mb-3"><WhatIsChecked noWriting={attempt.job} ticketNote={attempt.ticketNote} what={!terminal ? 'what your script does, in a new folder' : project?.script ? 'what your script does, on a fresh server' : 'the state of the machine'} /></div>
                {/* Where writing holds the button back, it can be switched off. */}
                {!attempt.job && !walked && <div className="mb-3"><WritingChoice /></div>}
                <Button disabled={!!busy || (!walked && !free && explanation.trim().length < 20)} onClick={checkWork}>
                  {busy === 'submit' ? <><Loader2 size={16} className="animate-spin" /> Checking…</> : project ? 'Submit project' : 'Check my work'}
                </Button>
                {!project && <p className="mt-2 text-sm text-muted">You can check once. It ends the attempt and shows the answer.</p>}
                <Modal open={sure} onClose={() => setSure(false)} title="Check it already?" description="Nothing on the server has changed yet. Checking ends this attempt and shows the answer.">
                  <div className="mt-3 flex flex-wrap justify-end gap-2">
                    <Button variant="ghost" onClick={() => { setSure(false); void submit() }}>Check anyway</Button>
                    <Button onClick={() => setSure(false)}>Keep working</Button>
                  </div>
                </Modal>
              </div>
            </Step>}
          </ol>
        )}

        <div className="mt-6 space-y-3 empty:hidden">
          <Alert>{failure}</Alert>
          {attempt.status === 'failed' && (
            <Alert>Veyra Labs could not set up this {kindName(attempt)}. {attempt.failure || 'The reason was not recorded.'} This does not count against your skills or XP.{' '}
              {attempt.labId ? <>Check the VM in <Link to="/settings" className="link">Settings</Link>, then start it again.</> : 'Try New variation below.'}</Alert>
          )}
          {attempt.status === 'paused' && (
            <Note tone="accent">Saved and waiting. Resume it to load it back onto the VM.</Note>
          )}
          {active && (
            <p className="text-sm text-muted">
              {!terminal ? 'Your script saves itself as you type.'
                : !attempt.labId ? 'This simulated server saves itself as you work.'
                : attempt.boxed ? 'Your work saves itself, in its own container.'
                : attempt.savedAt ? `Last saved ${when(attempt.savedAt)}.` : 'Not saved yet. The VM keeps your work until it is restored.'}
            </p>
          )}
          <div className="flex flex-wrap gap-2 empty:hidden">
            <SaveControls attempt={attempt} onChanged={setData} />
            <SessionControls attempt={attempt} onChanged={setData} />
            {attempt.labId && attempt.needsRestore && <RestoreButton attempt={attempt} onRestored={setData} />}
          </div>
          {/* While the cause is being asked, the one thing to do is answer. */}
          {!active && attempt.status !== 'paused' && !attempt.debrief?.asking && (
            <div className="flex flex-wrap gap-2">
              {!attempt.labId && (
                <>
                  <Button disabled={!!busy} onClick={() => replay(null)}>New variation</Button>
                  <Button variant="secondary" disabled={!!busy} onClick={() => replay(attempt.seed)}>Replay this one</Button>
                </>
              )}
              <Button asChild variant="ghost"><Link to={back.path}>Back to {back.name}</Link></Button>
            </div>
          )}
        </div>
    </>
  )

  return (
    <Bench>
      <section aria-label="Worksheet" className={cn('relative min-h-0 bg-surface px-5 py-6 sm:px-7 lg:shrink-0 lg:overflow-x-hidden lg:overflow-y-auto lg:border-line',
        worksheetWidths[prefs.worksheetWidth], prefs.worksheetSide === 'right' ? 'lg:order-last lg:border-l' : 'lg:border-r')}>
        {!ticketWindow && worksheet}
      </section>
      {/* Outside the worksheet, so that it stays in place while that scrolls. */}
      {card && !attempt.debrief?.asking && attempt.status !== 'walked' && (
        <span aria-hidden className="relative z-10 w-0 max-lg:hidden"><span className={cn('seam', prefs.worksheetSide === 'right' ? 'left-0' : 'right-0')} data-state={card.resolved ? 'ok' : 'part'} data-fresh={graded} /></span>
      )}

      <div className={cn('flex min-w-0 flex-col lg:min-h-0 lg:flex-1', scripting && 'min-[1440px]:flex-row')}>
      {scripting && (
        <section aria-label="Script" className="flex h-[32rem] min-w-0 flex-col border-b border-line lg:h-auto lg:min-h-0 lg:flex-[3] min-[1440px]:flex-1 min-[1440px]:border-r min-[1440px]:border-b-0">
          <ScriptEditor key={session} attemptId={attempt.id} />
        </section>
      )}
      {reviewBeside && (
        <section aria-label="Review" className={cn('min-w-0 border-line bg-bg p-5 max-lg:border-t sm:p-7 lg:min-h-0 lg:flex-1 lg:overflow-y-auto', scripting && 'lg:flex-[2] min-[1440px]:flex-1')}>
          {rhcsa && <div className="mb-3 empty:hidden"><AiModeBadge key={attempt.status} attemptId={attempt.id} /></div>}
          <div className="review">{review}</div>
        </section>
      )}
      {terminal && !reviewBeside && (
      <section aria-label={atDesk ? 'Desktop' : 'Terminal'} className={cn('flex h-[30rem] min-w-0 flex-col lg:h-auto lg:min-h-0 lg:flex-1', scripting && 'lg:flex-[2] min-[1440px]:flex-1')}>
        {rhcsa && (
          <div className="border-b border-line px-3 py-1.5 empty:hidden"><AiModeBadge key={`${attempt.status} ${attempt.withoutHelp}`} attemptId={attempt.id} /></div>
        )}
        {desktop && (problemDesk || attempt.environmentAvailable) && (
          <Suspense fallback={null}>
            <LinuxDesktop key={attempt.id} attempt={attempt.id} restarts={attempt.events.filter((e) => e.action === 'Started over').length} lasting={project?.desktop} brief={project?.desktop ? attempt : undefined} close={() => (problemDesk ? show(false) : setDesktop(false))}
              problem={problemDesk ? { id: attempt.exerciseId, ticket: worksheet, server: attempt.labId ? attempt.environment : host ?? (attempt.exerciseId.startsWith('rhcsa-') ? 'servera' : 'veyra-sim'), host, real: !!attempt.labId, closed: attempt.environmentAvailable ? undefined : attempt.status === 'paused' ? 'Saved. Resume it in the Ticket window.' : 'This server has ended.' } : undefined} />
          </Suspense>
        )}
        <div className="min-h-0 flex-1">
        {atDesk ? (
          <div className="grid h-full place-content-center justify-items-center gap-3 bg-sunk p-6 text-center">
            <Title>This project has its own desktop</Title>
            <p className="max-w-sm text-muted">Your files, open windows and progress stay as you leave them.</p>
            <Button onClick={() => setDesktop(true)}>Open the desktop</Button>
            <TextButton className="text-sm" onClick={() => setPlain(true)}>Use the terminal here instead</TextButton>
          </div>
        ) : attempt.environmentAvailable ? (!desktop || shownFor === attempt.id) && <Suspense fallback={<Waiting className="p-4">Opening the terminal…</Waiting>}><Terminal key={session} attemptId={attempt.id} host={host} aside={where} /></Suspense> : (
          <div className="grid h-full place-items-center bg-sunk p-6 text-center font-serif text-muted italic">{attempt.status === 'paused' ? 'Saved. Resume to get your terminal back.' : 'This server has ended.'}</div>
        )}
        </div>
      </section>
      )}
      {!terminal && !scripting && (
        <Waiting className="m-0 grid flex-1 place-items-center bg-sunk p-6 text-center">
          {attempt.status === 'paused' ? 'Saved. Resume to get your script back.' : 'This task has ended.'}
        </Waiting>
      )}
      </div>

    </Bench>
  )
}

/** Why the button is still off, in numbers. */
function toGo(text: string) {
  const left = 20 - text.trim().length
  return left === 20 ? 'At least 20 characters.' : left > 0 ? `${left} more ${left === 1 ? 'character' : 'characters'} needed.` : 'Long enough.'
}

/** Writing that has been saved folds to one line, so the next step is what stands out. */
export function Saved({ id, saved, children }: { id: string; saved: string; children: ReactNode }) {
  return saved
    ? <Fold id={id} title="Saved" titleClassName="text-sm" note={saved}>{children}</Fold>
    : <>{children}</>
}

/** One stage of an exercise, numbered down the margin like a worksheet. */
export function Step({ number, title, help, htmlFor, done, last, children }:
  { number: number; title: string; help: string; htmlFor?: string; done?: boolean; last?: boolean; children: ReactNode }) {
  const Title = htmlFor ? 'label' : 'p'
  return (
    <li className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3">
      <div aria-hidden className="flex flex-col items-center">
        <span className={cn('grid h-8 w-8 shrink-0 place-items-center border font-serif font-semibold', done ? 'border-accent bg-accent text-on-accent' : 'border-ink')}>
          {done ? <Check size={16} strokeWidth={3} className="pop" /> : number}
        </span>
        {!last && <span className="lead" data-on={!!done} />}
      </div>
      <div className="min-w-0 pb-7">
        <Title htmlFor={htmlFor} className="block font-serif text-lg leading-8 font-semibold">{title}{done && <span className="sr-only"> (done)</span>}</Title>
        <p className="mb-2 text-sm text-muted">{help}</p>
        {children}
      </div>
    </li>
  )
}

export function Timer({ since, away }: { since: string; away: Away }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const seconds = Math.max(0, Math.floor((now - Date.parse(since)) / 1000) - away.seconds)
  return (
    <span className="relative ml-auto font-mono text-sm text-muted tabular-nums">
      <span className="sr-only">Time on this problem </span>{lasting(seconds)}
      {/* Under the clock and out of the flow, so that nothing moves when it comes and goes. */}
      <span role="status" className="absolute top-full right-0 font-sans text-xs whitespace-nowrap">{away.justBack && 'Paused while you were away'}</span>
    </span>
  )
}
