import { WritingChoice } from '../components/Written'
import TimerChoice from '../components/TimerChoice'
import type { LessonList } from '../lib/lessons'
import { Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { Hint } from '../components/disclosure'
import { AiNeeded } from '../components/Needs'
import ListActions, { MakeButton } from '../components/ListActions'
import Filtered, { countOf, useFilters } from '../components/Filtered'
import NewProblem from '../components/NewProblem'
import ProblemSearch from '../components/ProblemSearch'
import Questions from '../components/Questions'
import SectionTabs from '../components/SectionTabs'
import TicketList, { about } from '../components/TicketList'
import { Alert, Button, Field, Loading, Modal, Note, Page, Section, TextButton, Waiting } from '../components/ui'
import { post, request, skillName, useApi, type Attempt, type Exercise, type Lab } from '../lib/api'
import { isExam } from '../lib/rhcsa'
import { carrySheet } from '../lib/morph'
import { usePrefs } from '../lib/prefs'
import { useSystemAsked } from '../lib/side'
import { byLevel, byName, byNeeds, byState, byTopic, easiest, hardest, progressOf, usual } from '../lib/facets'
import { inOrder } from '../lib/problems'
import { useRemembered } from '../lib/remember'
import { simulationOf, systemName } from '../lib/systems'

export default function ProblemsPage() {
  const { prefs } = usePrefs()
  const { system, problemLevel, hideSolved, tabPlaces } = prefs
  const { data, error, reload } = useApi<Exercise[]>('/api/exercises')
  const lessons = useApi<LessonList>('/api/lessons').data?.lessons
  const { data: allLabs } = useApi<Lab[]>('/api/labs')
  const labs = allLabs?.filter((l) => l.os === system)
  const removed = useApi<{ id: string; title: string }[]>('/api/exercises/removed')
  // Ids from a search, best first. Undefined while nothing has been searched for.
  const [found, setFound] = useRemembered<string[] | undefined>('problems.found', undefined)
  // Numbers follow this order, so a problem keeps its number when the list is filtered or sorted.
  const ordered = data ? inOrder(data, lessons) : []
  const filters = useFilters('problems', ordered, [
    { id: 'topic', name: 'Topic', of: about }, byLevel(), byState(progressOf, 'Solved'), { id: 'tool', name: 'Command', of: (e) => e.tools }, byNeeds(),
  ], {
    text: (e) => `${e.title} ${about(e)} ${e.ticket} ${e.tools.join(' ')} ${e.skills.map(skillName).join(' ')} ${e.keywords.join(' ')}`, found,
    // A search by meaning lists its results in one run, best first.
    sorts: [usual(found ? (entries) => [{ title: 'Search results', entries }] : easiest<Exercise>().groups), easiest(), hardest(), byTopic(about), byName()],
    // Two settings say what the list starts with. They show as chosen filters, so they can be taken off here.
    start: { ...problemLevel ? { level: [String(problemLevel)] } : {}, ...hideSolved ? { state: ['new', 'open', 'tried'] } : {} },
  })
  const [chosen, setChosen] = useState<Exercise>()
  // A few problems of the other systems have a simulation of their own.
  const simulation = chosen?.needs === 'vm' ? undefined : simulationOf(system) ?? (chosen?.simulated ? systemName(system) : undefined)
  // Undefined until something is picked in the window. An empty text is the simulator.
  const [picked, setLabId] = useState<string>()
  const [approved, setApproved] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const navigate = useNavigate()
  useEffect(() => {
    if (localStorage.getItem('veyralabs.problem.where') !== '2d') return
    localStorage.removeItem('veyralabs.problem.where')
    // A link that asks for one problem keeps its place.
    if (tabPlaces && !new URLSearchParams(window.location.search).has('start')) navigate('/places', { replace: true })
  }, [navigate]) // eslint-disable-line react-hooks/exhaustive-deps
  // Create links here with ?start=id to open the new exercise straight away.
  const [search, setSearch] = useSearchParams()
  const asking = search.get('view') === 'questions'
  const settled = useSystemAsked(asking ? search.get('id') : search.get('start') ?? search.get('open'))
  const wanted = settled ? search.get('start') : null
  // What belongs to no system moved to Operations, so old links to it follow.
  const { hash } = useLocation()
  const moved = search.get('view') === 'networking' ? '/operations/drills' : ({ '#investigations': '/soc?view=investigations', '#cloud': '/operations/cloud', '#networks': '/operations/routers', '#security': '/operations/security' } as Record<string, string | undefined>)[hash]
  useEffect(() => {
    if (moved) navigate(moved, { replace: true })
  }, [moved, navigate])
  useEffect(() => {
    const exercise = data?.find((e) => e.id === wanted && !e.comingSoon)
    if (!exercise) return
    setChosen(exercise)
    setApproved(false)
    setFailure('')
    setSearch({}, { replace: true })
  }, [data, wanted, setSearch])
  // A real VM is the closest to the job, so where one can run the problem it is suggested, until the simulator is
  // picked, which is then remembered. Without a simulator there is only the VM.
  const [wantsSimulator, setWantsSimulator] = useState(() => localStorage.getItem('veyralabs.problem.on') === 'simulator')
  const [noVmLine, setNoVmLine] = useState(() => localStorage.getItem('veyralabs.vm.line') === 'off')
  const recommended = simulation && chosen?.onVm ? labs?.[0]?.id ?? '' : ''
  const labId = picked ?? (simulation ? (wantsSimulator ? '' : recommended) : labs?.[0]?.id ?? '')
  // Whether the chosen VM gives each problem its own container. Unknown (undefined) while it is being asked.
  const [boxes, setBoxes] = useState<{ labId: string; on: boolean }>()
  useEffect(() => {
    if (!labId) return
    let current = true
    // A VM that cannot be asked is treated as having none, so starting still reports the real problem.
    request<boolean>(`/api/labs/${labId}/boxes`).then((on) => current && setBoxes({ labId, on }), () => current && setBoxes({ labId, on: false }))
    return () => { current = false }
  }, [labId])
  const boxed = boxes?.labId === labId ? boxes.on : undefined
  // A link can ask for one problem to be opened, as a case in the office does.
  const [query, setQuery] = useSearchParams()
  const asked = settled ? query.get('open') : null
  useEffect(() => {
    const exercise = data?.find((e) => e.id === asked)
    if (!exercise) return
    setChosen(exercise)
    setQuery({}, { replace: true })
  }, [data, asked, setQuery])
  if (asking) return <Questions />
  if (!data) return <Loading error={error} />

  const lab = labs?.find((l) => l.id === labId)
  const open = (exercise: Exercise) => {
    setChosen(exercise)
    setLabId(undefined)
    setApproved(false)
    setFailure('')
  }
  const choose = (id: string) => {
    setLabId(id)
    setApproved(false)
    setWantsSimulator(!id)
    if (id) localStorage.removeItem('veyralabs.problem.on')
    else localStorage.setItem('veyralabs.problem.on', 'simulator')
  }
  const start = async (walk = false) => {
    setBusy(true)
    setFailure('')
    try {
      const attempt = await post<Attempt>('/api/attempts', { exerciseId: chosen!.id, labId: labId || null, confirmed: approved || !!boxed })
      if (walk) {
        await post(`/api/attempts/${attempt.id}/walk`)
        localStorage.setItem(`veyralabs.took.${attempt.id}`, '')
      }
      carrySheet(() => navigate(`/attempts/${attempt.id}`))
    } catch (e) {
      setFailure((e as Error).message)
      setBusy(false)
    }
  }
  // A new problem may be one that needs a VM, which is chosen in the window below.
  const made = (id?: string) => {
    refresh()
    setSearch(id ? { start: id } : {}, { replace: true })
  }
  const refresh = () => { reload(); removed.reload() }
  const remove = async (id: string) => {
    await request(`/api/exercises/${id}`, 'DELETE')
    refresh()
  }
  const restore = async (ids: string[]) => {
    setFailure('')
    try {
      for (const id of ids) await post(`/api/exercises/${id}/restore`)
    } catch (e) {
      setFailure((e as Error).message)
    }
    refresh()
  }
  // Deleted investigations are restored from the SOC page, where they are listed.
  const deleted = removed.data?.filter((r) => !r.id.startsWith('veyra.')) ?? []

  return (
    <Page wide title="Problems" subtitle={system === 'rocky' ? 'Practice tasks and broken things to fix. Do the work on the server, then check it.' : 'Each problem is a ticket: a report of something broken. Find the cause, fix it, explain it.'}
      actions={<ListActions make={<MakeButton to="/problems?make">New problem</MakeButton>} />}>
      <SectionTabs set="Problems" />
      {system === 'linux' && <p className="mb-4 text-sm text-muted"><Link to="/test" className="link">Mixed test</Link>: unseen problems from the areas you have practiced.</p>}
      <Filtered filters={filters.active && found ? { ...filters, clear: () => { filters.clear(); setFound(undefined) } } : filters} what="problems"
        search={(sort) => <ProblemSearch query={filters.typed} setQuery={filters.setTyped} searched={!!found} found={setFound}>{sort}</ProblemSearch>}>
      <TicketList all={data} count={countOf(filters, 'problems')} narrowed={filters.active}
        empty={data.length ? <>No problem matches. Take a filter off, or look under <Link to="/practice" className="link">Find practice</Link>, which has every kind of work.</> : <>No problems left. <Link to="/problems?make" className="link">Make a new one</Link>, or restore a deleted one below.</>}
        groups={filters.groups} number={(e) => ordered.indexOf(e) + 1} suggest={!filters.active && filters.usual} jobs={system === 'windows' && !filters.active} take={open} remove={remove} />
      </Filtered>
      {!filters.active && !!deleted.length && <div className="mt-8" />}
      {!filters.active && !!deleted.length && (
        <Section title="Deleted" aside="Past results and skills are kept." fold={{ id: 'deleted-problems', summary: `${deleted.length} deleted` }}>
          <ul>
            {deleted.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="font-serif">{r.title}</span>
                <Button variant="secondary" size="sm" onClick={() => restore([r.id])}>Restore</Button>
              </li>
            ))}
          </ul>
          {deleted.length > 1 && <Button variant="ghost" size="sm" className="mt-2" onClick={() => restore(deleted.map((r) => r.id))}>Restore all</Button>}
          <Alert>{failure}</Alert>
        </Section>
      )}

      <NewProblem open={search.has('make')} wish={search.get('wish') ?? undefined} close={() => setSearch({}, { replace: true })} made={made} />

      <Modal open={!!chosen} onClose={() => !busy && setChosen(undefined)} title={chosen?.title ?? ''} description="Choose where to work.">
        <div className="space-y-4">
          {chosen && (isExam(chosen.id)
            ? <p className="text-sm">You have {chosen.estimatedMinutes} minutes. The clock starts at once and does not stop. There are no hints and no AI until it ends.</p>
            : <p className="text-sm"><span className="font-semibold">Skills you will practice:</span> {chosen.skills.map(skillName).join(', ')}</p>)}
          <Field>
            Where to practice
            <select value={labId} onChange={(e) => choose(e.target.value)} disabled={busy}>
              {simulation ? <option value="">Simulated server (no VM needed)</option> : !labs?.length && <option value="">No {systemName(system)} VM registered yet</option>}
              {labs?.map((l) => <option key={l.id} value={l.id}>Real VM: {l.name} ({l.host}){l.id === recommended && ' · Recommended'}</option>)}
            </select>
          </Field>
          {simulation && chosen?.onVm && !!labs?.length && (
            <p className="text-sm text-muted">A real VM behaves as a server on the job does. The simulator starts at once, needs no VM and cannot break anything on your computer.</p>
          )}
          {chosen && <AiNeeded needs={chosen.needs} />}
          {!lab && !simulation && (
            <Note tone="warn" className="text-sm">
              This problem needs your own {systemName(system)} VM.{' '}
              <Link to="/settings" className="link">Set one up in Settings</Link>.
            </Note>
          )}
          {!lab && simulation && <p className="text-sm text-muted">A built-in simulation of {simulation} with a limited command set.</p>}
          {!lab && simulation && chosen?.onVm && allLabs && !labs?.length && !noVmLine && (
            <Note as="div" tone="accent" className="text-sm">
              <p>
                A real VM is the closest to the job. It needs VMware Workstation (free), about 2 GB of memory while it is on and
                up to about 25 GB of disk. The simulator is fine to start with.
              </p>
              <p className="mt-1 flex flex-wrap gap-x-4">
                <Link to="/settings#automatic" className="link">Set up a VM</Link>
                <TextButton onClick={() => { setNoVmLine(true); localStorage.setItem('veyralabs.vm.line', 'off') }}>Don't show this again</TextButton>
              </p>
            </Note>
          )}
          {lab && boxed === undefined && <Waiting className="text-sm">Checking {lab.name}…</Waiting>}
          {lab && boxed && (
            <Note tone="accent" className="appear text-sm">
              This problem gets its own container<Hint about="a container">A walled-off space inside the VM with its own files and services. Deleting it leaves the VM untouched.</Hint> on <b>{lab.name}</b>, with its own files and services. Other problems can stay
              open, it saves itself, and the VM and its snapshots are not changed.
            </Note>
          )}
          {lab && boxed === false && (
            <Note as="label" tone="warn" className="appear flex gap-3 text-sm">
              <input type="checkbox" checked={approved} onChange={(e) => setApproved(e.target.checked)} disabled={busy} />
              <span>
                I approve changing <b>{lab.name}</b>. Veyra Labs will install a practice service and deliberately break it.
                Restoring later takes the whole VM back to its baseline snapshot.<Hint about="a baseline snapshot">A saved copy of the VM in its clean state, made from Settings. Restoring returns to it.</Hint>
              </span>
            </Note>
          )}
          {tabPlaces && chosen?.id.startsWith('win-') && (lab ? <Link to={`/case/${chosen.id}`} className="link text-sm">Investigate it in the clinic first</Link>
            : <Button asChild variant="secondary" className="w-full"><Link to={`/case/${chosen.id}`}>Investigate it in the clinic instead</Link></Button>)}
          {chosen?.writingOptional ? <p className="text-sm text-muted">No writing needed. Only what you do on the server is checked.</p> : <WritingChoice />}
          {!isExam(chosen?.id ?? '') && <TimerChoice />}
          <Alert>{failure}</Alert>
          {lab && boxed === false && !approved && <p className="text-sm text-muted">Tick the approval box above to start.</p>}
          <Button size="lg" className="w-full" onClick={() => start()} disabled={busy || (!lab && !simulation) || (!!lab && !boxed && !approved)}>
            {busy ? <><Loader2 size={18} className="animate-spin" /> Preparing the environment…</> : isExam(chosen?.id ?? '') ? 'Start the exam' : 'Start problem'}
          </Button>
          {!lab && simulation && !isExam(chosen?.id ?? '') && (
            <p className="text-center text-sm">
              <TextButton disabled={busy} onClick={() => start(true)}>Walk me through it</TextButton>
              <span className="text-muted"> · the app plays the solution and explains it. Counts as practice.</span>
            </p>
          )}
        </div>
      </Modal>
    </Page>
  )
}
