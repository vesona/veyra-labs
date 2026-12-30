import { Task } from '../components/Prose'
import { WritingChoice } from '../components/Written'
import { Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { Alert, Button, Difficulty, Loading, Modal, Page } from '../components/ui'
import { Hint } from '../components/disclosure'
import Filters from '../components/Filters'
import { AiNeeded, NeedsLabel, NeedsSelect, meets, needsFilterName, type NeedsFilter, type NeedsKind } from '../components/Needs'
import ListAndSheet, { RowStatus, useWide } from '../components/ListAndSheet'
import Sheet from '../components/Sheet'
import { useListFilter } from '../components/ListFilter'
import MoreDelete from '../components/MoreDelete'
import NewProject from '../components/NewProject'
import { difficultyName, post, request, skillName, useApi, type Attempt, type Lab } from '../lib/api'
import { carried, carrySheet } from '../lib/morph'
import { useAiReady } from '../lib/models'
import { usePrefs } from '../lib/prefs'
import { useRemembered } from '../lib/remember'
import { simulationOf, systemName } from '../lib/systems'

type Project = {
  id: string; title: string; category: string; difficulty: number; estimatedMinutes: number; brief: string
  prerequisites: string[]; requirements: number; skills: string[]; attempts: number; completed: boolean
  bestScore: number | null; openAttemptId: string | null; custom: boolean; wholeVm: boolean; onThisComputer: boolean; program: string | null
  needs?: NeedsKind | null
}

export default function ProjectsPage() {
  const system = usePrefs().prefs.system
  const { ready } = useAiReady()
  const { data, error, reload } = useApi<Project[]>('/api/projects')
  const { data: allLabs } = useApi<Lab[]>('/api/labs')
  const labs = allLabs?.filter((l) => l.os === system)
  const [chosen, setChosen] = useState<Project>()
  const [picked, setLabId] = useState('')
  const simulation = chosen?.needs === 'vm' ? undefined : simulationOf(system)
  // A PowerShell or Python script runs on this computer, so there is nowhere to choose.
  const here = !!chosen?.onThisComputer
  // Without a simulation the only place to build is a VM, so the first one is chosen.
  const labId = here ? '' : picked || (simulation ? '' : labs?.[0]?.id ?? '')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const navigate = useNavigate()
  // Whether the chosen VM can give a project its own container. Unknown (undefined) while it is being asked.
  const [boxes, setBoxes] = useState<{ labId: string; on: boolean }>()
  useEffect(() => {
    if (!labId) return
    let current = true
    request<boolean>(`/api/labs/${labId}/boxes`).then((on) => current && setBoxes({ labId, on }), () => current && setBoxes({ labId, on: false }))
    return () => { current = false }
  }, [labId])
  const boxed = boxes?.labId === labId ? boxes.on : undefined
  // A link with ?start=id (from Ctrl+K) opens that project straight away.
  const [search, setSearch] = useSearchParams()
  const wanted = search.get('start')
  useEffect(() => {
    const project = data?.find((p) => p.id === wanted)
    if (!project) return
    setChosen(project)
    setFailure('')
    setSearch({}, { replace: true })
  }, [data, wanted, setSearch])
  const filter = useListFilter('projects', data ?? [], (p) => `${p.title} ${p.brief} ${p.category} ${p.skills.map(skillName).join(' ')} ${difficultyName(p.difficulty)}`, true)
  const [wantedTopic, setTopic] = useRemembered('projects.topic', '')
  const [wantedLevel, setLevel] = useRemembered('projects.level', 0)
  const [needs, setNeeds] = useRemembered<NeedsFilter>('projects.needs', '')
  const [picks, setPicks] = useRemembered<string | undefined>('projects.sheet', undefined)
  const beside = useWide()
  const { hash } = useLocation()
  if (!data) return <Loading error={error} />

  // A choice that another system had and this one has not narrows nothing.
  const topics = [...new Set(data.map((p) => p.category))].sort()
  const levels = [...new Set(data.map((p) => p.difficulty))].sort()
  const topic = topics.includes(wantedTopic) ? wantedTopic : ''
  const level = levels.includes(wantedLevel) ? wantedLevel : 0
  const shown = filter.shown.filter((p) => (!topic || p.category === topic) && (!level || p.difficulty === level) && meets(p, needs))

  // A link such as /projects#project-team-folder names the one to show, until another is chosen.
  const linked = shown.find((p) => p.id === hash.slice(1))
  const selected = linked ?? shown.find((p) => p.id === picks) ?? (beside ? shown.find((p) => p.openAttemptId) ?? shown.find((p) => !p.completed) ?? shown[0] : undefined)
  const choose = (id: string) => {
    setPicks(id === selected?.id && !beside ? undefined : id)
    if (hash) navigate('/projects', { replace: true, preventScrollReset: true })
    requestAnimationFrame(() => document.getElementById(beside ? 'project' : `row-${id}`)?.scrollIntoView({ block: 'nearest' }))
  }

  const lab = labs?.find((l) => l.id === labId)
  const start = async () => {
    setBusy(true)
    setFailure('')
    try {
      // A project on a VM gets its own container, unless it is about the machine itself.
      const attempt = await post<Attempt>('/api/attempts', { exerciseId: chosen!.id, labId: labId || null, confirmed: !!labId })
      carrySheet(() => navigate(`/attempts/${attempt.id}`))
    } catch (e) {
      setFailure((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Page title="Projects" subtitle="Build something that works. The server is checked against each requirement."
      actions={<Link to="/practice?kind=build&system=any" className="link text-sm">More to build, on every system</Link>}>
      {ready && <NewProject written={reload} />}
      {data.length > 1 && (
        <div className="mb-8">
          <Filters search={(toggle) => <div className="flex items-start gap-2"><div className="flex-1 empty:hidden">{filter.box}</div>{toggle}</div>}
            chosen={[topic, level ? difficultyName(level) : '', needsFilterName(needs)]} clear={() => { setTopic(''); setLevel(0); setNeeds('') }}>
            {topics.length > 1 && (
              <label className="flex items-center gap-2">
                Topic
                <select className="w-44" value={topic} onChange={(e) => setTopic(e.target.value)}>
                  <option value="">Any</option>
                  {topics.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>
            )}
            <label className="flex items-center gap-2">
              Difficulty
              <select className="w-36" value={level} onChange={(e) => setLevel(Number(e.target.value))}>
                <option value={0}>Any</option>
                {levels.map((l) => <option key={l} value={l}>{difficultyName(l)}</option>)}
              </select>
            </label>
            <NeedsSelect entries={data} value={needs} change={setNeeds} />
          </Filters>
        </div>
      )}
      {shown.length === 0 && filter.shown.length > 0 && <p className="text-muted" role="status">No project matches. Set the filters to Any, or look for other kinds of work under <Link to="/practice" className="link">Find practice</Link>.</p>}
      {shown.length > 0 && (
        <ListAndSheet selected={selected?.id} choose={choose}
          groups={levels.map((l) => ({ level: l, all: data.filter((p) => p.difficulty === l), rows: shown.filter((p) => p.difficulty === l) })).filter((g) => g.rows.length).map((g) => ({
            title: difficultyName(g.level), aside: `${g.all.filter((p) => p.completed).length} of ${g.all.length} completed`,
            rows: g.rows.map((p) => ({
              id: p.id, title: p.title, state: p.openAttemptId ? 'open' as const : p.completed ? 'on' as const : p.attempts ? 'open' as const : 'off' as const,
              detail: <>{p.category} · {p.requirements} requirements{p.needs && <span className="block pt-1"><NeedsLabel needs={p.needs} /></span>}</>,
              status: <RowStatus open={!!p.openAttemptId} done={p.completed && 'Completed'} tried={p.attempts > 0} />,
            })),
          }))}
          sheet={(id, titled) => {
            const project = shown.find((p) => p.id === id)!
            return (
              <Sheet key={id} id="project" aria-label={project.title} className="appear" stub={
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {project.openAttemptId
                    ? <Button asChild><Link to={`/attempts/${project.openAttemptId}`} onClick={(e) => carried(e, () => navigate(`/attempts/${project.openAttemptId}`))}>Continue building</Link></Button>
                    : <Button variant={project.completed ? 'secondary' : 'primary'} onClick={() => { setChosen(project); setFailure('') }}>{project.attempts ? 'Build again' : 'Start project'}</Button>}
                  {project.custom && <MoreDelete title={project.title} action={async () => { await request(`/api/exercises/${project.id}`, 'DELETE'); reload() }} />}
                </div>
              }>
                {titled && <h2 className="font-serif text-2xl leading-snug font-semibold">{project.title}</h2>}
                <p className="mt-1 flex flex-wrap items-center gap-x-4 text-sm text-muted">
                  <span>{project.category}</span>
                  <Difficulty level={project.difficulty} />
                  <span>{project.requirements} requirements</span>
                  <NeedsLabel needs={project.needs} />
                  {project.custom && <span className="font-semibold">Written by your model</span>}
                  {project.completed && <span className="font-semibold text-good">Completed · best {project.bestScore}</span>}
                </p>
                <p className="label mt-6 mb-1.5">The brief</p>
                <Task text={project.brief} />
                {project.onThisComputer && <p className="mt-3 text-sm text-muted">A {project.program} script that runs on this computer, whichever system is picked at the top.{project.program === 'Python' && ' It needs Python 3.10 or newer, from python.org.'}</p>}
                <dl className="mt-5 space-y-1 text-sm text-muted">
                  <div><dt className="inline font-semibold">You will practice: </dt><dd className="inline">{project.skills.map(skillName).join(', ')}</dd></div>
                  {project.prerequisites.length > 0 && <div><dt className="inline font-semibold">You should know: </dt><dd className="inline">{project.prerequisites.join(', ')}</dd></div>}
                </dl>
              </Sheet>
            )
          }} />
      )}
      {/* Without a model it can only say so, and the projects that work come first. */}
      {!ready && <NewProject written={reload} />}

      <Modal open={!!chosen} onClose={() => !busy && setChosen(undefined)} title={chosen?.title ?? ''} description={here ? 'Your script runs on this computer.' : 'Choose where to build it.'}>
        <div className="space-y-4">
          {here && <p className="text-sm text-muted">{chosen?.program} on this computer runs it, as you, in a new temporary folder. It can change anything you can.{chosen?.program === 'Python' && ' It needs Python 3.10 or newer, from python.org.'}</p>}
          {!here && <label className="block font-semibold">
            Environment
            <select className="mt-1 font-normal" value={labId} onChange={(e) => setLabId(e.target.value)} disabled={busy}>
              {simulation ? <option value="">Simulated server (no VM needed)</option> : !labs?.length && <option value="">No {systemName(system)} VM registered yet</option>}
              {labs?.map((l) => <option key={l.id} value={l.id}>Real VM: {l.name} ({l.host})</option>)}
            </select>
          </label>}
          {!here && !lab && simulation && (
            <p className="text-sm text-muted">
              A built-in simulation of {simulation} with a limited command set.
            </p>
          )}
          {chosen && <AiNeeded needs={chosen.needs} />}
          {!here && !lab && !simulation && (
            <p className="note appear text-sm [--note:var(--warn)]">
              This project needs your own {systemName(system)} VM. <Link to="/settings" className="link">Set one up in Settings</Link>.
            </p>
          )}
          {lab && !chosen?.wholeVm && boxed === undefined && <p className="delayed text-sm text-muted">Checking {lab.name}…</p>}
          {lab && !chosen?.wholeVm && boxed && (
            <p className="note appear text-sm [--note:var(--accent)]">
              The project gets its own container<Hint about="a container">A walled-off space inside the VM with its own files and services. Deleting it leaves the VM untouched.</Hint> on <b>{lab.name}</b>. The VM and its snapshots are not changed.
            </p>
          )}
          {lab && !chosen?.wholeVm && boxed === false && (
            <p className="note appear text-sm [--note:var(--warn)]">
              Projects on a VM need containers, and {lab.name} has none available. Install the systemd-container package inside it, or use the simulated server.
            </p>
          )}
          {lab && chosen?.wholeVm && (
            <p className="note appear text-sm [--note:var(--warn)]">
              This project is built on <b>{lab.name}</b> itself. When you are done, restore the VM to its snapshot.
            </p>
          )}
          <Alert>{failure}</Alert>
          <WritingChoice />
          <Button size="lg" className="w-full" onClick={start} disabled={busy || (!here && !lab && !simulation) || (!!lab && !chosen?.wholeVm && !boxed)}>
            {busy ? <><Loader2 size={18} className="animate-spin" /> Preparing the environment…</> : 'Start project'}
          </Button>
        </div>
      </Modal>
    </Page>
  )
}
