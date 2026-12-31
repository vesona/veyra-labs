import { Loader2, Settings as Gear } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import Investigations from '../components/Investigations'
import { ModelNeeded } from '../components/ModelPicker'
import SectionTabs from '../components/SectionTabs'
import { WritingChoice } from '../components/Written'
import Tuning from '../components/Tuning'
import Sheet from '../components/Sheet'
import { Alert, Block, Button, Difficulty, Loading, Page, Section, cn } from '../components/ui'
import { post, request, skillName, useApi, when, type Attempt } from '../lib/api'
import type { InvestigationList } from '../lib/investigation'
import { useAiReady } from '../lib/models'
import { usePrefs, type Prefs } from '../lib/prefs'
import { optionsOf, type ShiftOptions, type SocOverview } from '../lib/soc'

/** How many past shifts are listed before History has the rest. */
const listed = 12

/** Every finished shift with how it went, newest first. */
function PastShifts({ shifts }: { shifts: Attempt[] }) {
  const best = Math.max(...shifts.map((a) => a.debrief?.card.score ?? 0))
  return (
    <Section title="Past shifts" aside={shifts.length > listed && <Link to="/operations/history" className="link">All {shifts.length} in History</Link>}>
      {shifts.length === 0 && <p className="text-muted">None yet. When you finish a shift, its result stays here and you can read its report again.</p>}
      {shifts.length > 0 && (
        <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Past shifts">
          <table className="w-full text-left tabular-nums">
            <thead className="text-sm text-muted">
              <tr>
                <th scope="col" className="pr-6 pb-2 font-semibold">Started</th>
                <th scope="col" className="pr-6 pb-2 font-semibold">Result</th>
                <th scope="col" className="pr-6 pb-2 font-semibold">Checks passed</th>
                <th scope="col" className="pb-2 font-semibold">Score</th>
              </tr>
            </thead>
            <tbody>
              {shifts.slice(0, listed).map((a) => {
                const card = a.debrief?.card
                return (
                  <tr key={a.id}>
                    <td className="py-1.5 pr-6 whitespace-nowrap"><Link to={`/attempts/${a.id}`} className="link">{when(a.startedAt)}</Link></td>
                    <td className={cn('py-1.5 pr-6 font-semibold whitespace-nowrap', card?.resolved ? 'text-good' : 'text-warn')}>{card?.resolved ? 'Solved' : 'Not solved'}</td>
                    <td className="py-1.5 pr-6 whitespace-nowrap">{card && `${card.checks.filter((c) => c.passed).length} of ${card.checks.length}`}</td>
                    <td className="py-1.5"><span className="flex items-center gap-3">
                      <b className="w-8">{card?.score}</b>
                      <span aria-hidden className="h-1.5 min-w-16 flex-1 bg-line max-sm:hidden"><span className="block h-full bg-accent" style={{ width: `${card?.score ?? 0}%` }} /></span>
                      <span className="w-10 text-sm text-muted">{shifts.length > 1 && card?.score === best && best > 0 && 'Best'}</span>
                    </span></td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  )
}

/** Everything about security operations: the alert queue and its settings, past shifts and single investigations. */
export default function SocPage() {
  const { data, error } = useApi<SocOverview>('/api/soc')
  const { data: attempts } = useApi<Attempt[]>('/api/attempts')
  const { prefs, set } = usePrefs()
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  // A trial: kept on this computer, apart from the other shift settings.
  const [respond, setRespond] = useState(() => localStorage.getItem('veyralabs.soc.respond') === 'true')
  const [clock, setClock] = useState(() => localStorage.getItem('veyralabs.soc.clock') !== 'false')
  // An opening the model wrote for the next shift.
  const [story, setStory] = useState('')
  const [small, setSmall] = useState(true)
  const navigate = useNavigate()
  // Which tab is showing. The tabs are listed in lib/menus.ts.
  const view = useSearchParams()[0].get('view') ?? 'queue'
  if (!data) return <Loading error={error} />

  // A first shift starts small unless the learner says otherwise or has chosen settings of their own.
  const defaults = prefs.socCompanies === 4 && prefs.socHardest === 3 && !story
  const first = data.completed === 0 && defaults
  const easy = first && small
  const past = attempts?.filter((a) => a.exerciseId === 'soc.shift' && a.status === 'completed')
  const start = async () => {
    setBusy(true)
    setFailure('')
    try {
      const attempt = await post<Attempt>('/api/soc/shifts', { options: { ...optionsOf(prefs), ...(easy ? { companies: 2, hardest: 1 as const } : {}), respond, clock }, story })
      navigate(`/attempts/${attempt.id}`)
    } catch (e) {
      setFailure((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <Page wide title="Security" subtitle="The daily work of a SOC (security operations center): Windows, network and cloud logs, and the rules that watch them.">
      <SectionTabs set="Security" />

      {view === 'queue' && <div className="grid items-start gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-10">
        <Sheet aria-labelledby="queue-title" stub={
          <div className="flex flex-wrap items-center justify-between gap-3">
          {data.openAttemptId ? (
            <Button asChild><Link to={`/attempts/${data.openAttemptId}`}>Continue your shift</Link></Button>
          ) : (
            <Button disabled={!data.available || busy} onClick={start}>
              {busy ? <><Loader2 size={16} className="animate-spin" /> Generating the logs…</> : 'Start a shift'}
            </Button>
          )}
            <Button asChild variant="secondary"><Link to="/soc?view=settings"><Gear size={15} aria-hidden />Shift settings</Link></Button>
          </div>
        }>
          <h2 id="queue-title" className="font-serif text-2xl leading-snug font-semibold">Alert queue</h2>
          <p className="reading mt-3">
            A shift puts alerts from several companies in one queue. Some are attacks and some only look like one. Search each
            company's logs (records of what its computers did), close the false alarms and escalate the rest (report them as real).
            Then build a timeline and write up what you found.
          </p>
          {story && !data.openAttemptId && <p className="reading mt-3 border-l-3 border-accent pl-4">{story}</p>}
          <Alert>{failure}</Alert>
          {!data.available && <p className="note mt-3 text-sm [--note:var(--warn)]">The alert queue needs Veyra, which this copy of Veyra Labs was built without. To add it, clone Veyra beside Veyra Labs and build again, as the README describes. Lessons and problems work without it.</p>}
        {data.available && !data.openAttemptId && (
          <fieldset className="mt-5 max-w-[65ch] space-y-3 border border-(--edge) px-4 pt-1 pb-4">
            <legend className="label px-1.5">For this shift</legend>
            <WritingChoice plain label="Require a written handover note" />
            {first && (
              <label className="flex items-start gap-2.5">
                <input type="checkbox" className="mt-1" checked={small} onChange={(e) => setSmall(e.target.checked)} />
                <span><span className="font-semibold">Start with a small shift</span>
                  <span className="block text-sm text-muted">Two companies and the easiest cases, for your first shift. It earns less XP. Untick it to use your shift settings.</span></span>
              </label>
            )}
            <label className="flex items-start gap-2.5">
              <input type="checkbox" className="mt-1" checked={respond}
                onChange={(e) => { setRespond(e.target.checked); localStorage.setItem('veyralabs.soc.respond', String(e.target.checked)) }} />
              <span><span className="font-semibold">Respond to what you find (trial)</span>
                <span className="block text-sm text-muted">Isolate computers, block addresses and more, and see what it changes. Two or three companies.</span></span>
            </label>
            {respond && (
              <label className="ml-6 flex items-start gap-2.5">
                <input type="checkbox" className="mt-1" checked={clock}
                  onChange={(e) => { setClock(e.target.checked); localStorage.setItem('veyralabs.soc.clock', String(e.target.checked)) }} />
                <span><span className="font-semibold">Run a clock</span>
                  <span className="block text-sm text-muted">Time passes and the attack can get further. Off, all the logs are there from the start and you only choose what to do.</span></span>
              </label>
            )}
          </fieldset>
        )}
        </Sheet>
        {past && <PastShifts shifts={past} />}
        </div>
        <aside aria-label="About this shift" className="space-y-10">
          <Block title="This shift">
            <ul className="space-y-1.5 text-muted">
              {!easy && <li><Difficulty level={data.difficulty} /></li>}
              <li>{easy ? 'Two companies, the easiest cases' : respond ? 'Two or three companies' : `${prefs.socCompanies} ${prefs.socCompanies === 1 ? 'company' : 'companies'}`}</li>
              <li>{data.skills.map(skillName).join(', ')}</li>
              <li>No virtual machine (VM) needed</li>
            </ul>
          </Block>
        </aside>
      </div>}

      {view === 'settings' && <Settings prefs={prefs} set={set} planned={(options, written) => {
        set({
          socCompanies: options.companies, socMix: options.mix, socHardest: options.hardest, socAlerts: options.maxAlerts,
          socHints: options.hints, socGuidance: options.guidance,
        })
        setStory(written)
      }} />}

      {view === 'investigations' && <SingleCases />}
      {view === 'tuning' && <Tuning />}
    </Page>
  )
}

const choice = 'block text-sm font-semibold'

function Settings({ prefs, set, planned }:
  { prefs: Prefs; set: (patch: Partial<Prefs>) => void; planned: (options: ShiftOptions, story: string) => void }) {
  const { data } = useApi<InvestigationList>('/api/investigations')
  const skipped = prefs.socSkip.split(' ').filter(Boolean)
  const tick = (id: string, on: boolean) => set({ socSkip: (on ? skipped.filter((s) => s !== id) : [...skipped, id]).join(' ') })
  const toggle = (key: 'socHints' | 'socGuidance' | 'socAi', label: string, note: string) => (
    <label className="flex items-start gap-2.5">
      <input type="checkbox" className="mt-1" checked={prefs[key]} onChange={(e) => set({ [key]: e.target.checked })} />
      <span><span className="font-semibold">{label}</span><span className="block text-sm text-muted">{note}</span></span>
    </label>
  )
  return (
    <Section id="settings" title="Shift settings" aside="Used for your next shift and saved.">
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className={choice}>Companies
          <select className="mt-1 w-full font-normal" value={prefs.socCompanies} onChange={(e) => set({ socCompanies: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label className={choice}>Longest queue
          <select className="mt-1 w-full font-normal" value={prefs.socAlerts} onChange={(e) => set({ socAlerts: Number(e.target.value) })}>
            <option value={0}>Every alert</option>
            {[...new Set([5, 8, 12, 20, prefs.socAlerts])].filter(Boolean).sort((a, b) => a - b).map((n) => <option key={n} value={n}>{n} alerts</option>)}
          </select>
        </label>
        <label className={choice}>Companies under attack
          <select className="mt-1 w-full font-normal" value={prefs.socMix} onChange={(e) => set({ socMix: e.target.value as Prefs['socMix'] })}>
            <option value="fewer">About a quarter</option>
            <option value="some">About half</option>
            <option value="more">About three quarters</option>
          </select>
        </label>
        <label className={choice}>Hardest case
          <select className="mt-1 w-full font-normal" value={prefs.socHardest} onChange={(e) => set({ socHardest: Number(e.target.value) as Prefs['socHardest'] })}>
            <option value={1}>Easy only</option>
            <option value={2}>Up to medium</option>
            <option value={3}>Any</option>
          </select>
        </label>
      </div>
      {prefs.socCompanies < 4 && <p className="mt-2 text-sm text-muted">A shift with fewer than 4 companies earns less XP and counts for less toward your skills.</p>}

      <div className="mt-5 space-y-2 border-t border-line pt-5">
        {toggle('socHints', 'Hints', 'Advice on an alert, for 10 points each.')}
        {toggle('socGuidance', 'Guidance', 'Says what each rule looks for and starts the log search on its records. Turn it off to find them yourself.')}
        {toggle('socAi', 'AI help', 'Your model can explain records and alerts and review your handover. It is never told the answers.')}
      </div>

      {!!data?.investigations.length && (
        <fieldset className="mt-5 border-t border-line pt-5">
          <legend className="label pr-3">Cases a shift can draw from</legend>
          <ul className="mt-1 grid gap-x-10 sm:grid-cols-2">
            {data.investigations.map((i) => (
              <li key={i.id}>
                <label className="flex items-center gap-2.5 py-0.5">
                  <input type="checkbox" checked={!skipped.includes(i.id)} onChange={(e) => tick(i.id, e.target.checked)} /> {i.title}
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}

      {prefs.socAi && <Describe planned={planned} />}
    </Section>
  )
}

/** Plain words to settings, with a short opening, by the loaded model. */
function Describe({ planned }: { planned: (options: ShiftOptions, story: string) => void }) {
  const ai = useAiReady()
  const [wanted, setWanted] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const ask = async (event: FormEvent) => {
    event.preventDefault()
    if (!wanted.trim() || !ai.ready) return
    setBusy(true)
    setFailure('')
    setNote('')
    try {
      const plan = await post<{ options: ShiftOptions; story: string; note: string }>('/api/soc/plan', { request: wanted })
      planned(plan.options, plan.story)
      setNote(plan.note || 'The settings above are changed.')
    } catch (e) {
      setFailure((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={ask} className="mt-5 border-t border-line pt-4">
      <label htmlFor="describe" className="block font-semibold">Or describe the shift you want</label>
      <p className="text-sm text-muted">Your model sets the choices above and writes a short opening.</p>
      <div className="mt-2 flex gap-2">
        <input id="describe" maxLength={400} placeholder="A short, gentle one before work" value={wanted} onChange={(e) => setWanted(e.target.value)} />
        <Button type="submit" variant="secondary" disabled={busy || !wanted.trim() || !ai.ready}>
          {busy ? <><Loader2 size={16} className="animate-spin" /> Planning…</> : 'Plan it'}
        </Button>
      </div>
      {note && <p className="mt-2 text-sm" role="status">Your model: {note}</p>}
      <Alert>{failure}</Alert>
      <ModelNeeded />
    </form>
  )
}

/** One incident at a time, with questions and hints. Deleted ones are restored here. */
function SingleCases() {
  const removed = useApi<{ id: string; title: string }[]>('/api/exercises/removed')
  // Changing the key lists the investigations again after a restore.
  const [turn, setTurn] = useState(0)
  const [failure, setFailure] = useState('')
  const deleted = removed.data?.filter((r) => r.id.startsWith('veyra.')) ?? []
  const act = async (action: () => Promise<unknown>) => {
    setFailure('')
    try {
      await action()
    } catch (e) {
      setFailure((e as Error).message)
    }
    removed.reload()
    setTurn((n) => n + 1)
  }
  return (
    <>
      <Investigations key={turn} deleted={deleted.map((r) => r.id)} shown={() => true}
        remove={(id) => act(() => request(`/api/exercises/${id}`, 'DELETE'))} />
      {!!deleted.length && (
        <Section title="Deleted" aside="Past results and skills are kept." fold={{ id: 'deleted-investigations', summary: `${deleted.length} deleted` }}>
          <ul>
            {deleted.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span className="font-serif">{r.title}</span>
                <Button variant="secondary" size="sm" onClick={() => act(() => post(`/api/exercises/${r.id}/restore`))}>Restore</Button>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Alert>{failure}</Alert>
    </>
  )
}
