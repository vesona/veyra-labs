import { createPortal } from 'react-dom'
import { ShiftReport } from '../places/Ending'
import { useReports } from '../places/reports'
import { Told } from '../places/Told'
import { difficultyName, useApi, when, type Exercise } from '../lib/api'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { KEY } from '../components/GraphicsNotice'
import { NeedsLabel } from '../components/Needs'
import { Block, Button } from '../components/ui'
import { usePrefs } from '../lib/prefs'
import { ahead } from '../places/ahead'
import { places, placesOf, type PlaceEntry } from '../places/list'
import { useOpenItem } from '../lib/practice'
import { useSide } from '../lib/side'
import { machines, rackProblems, realMachines, suits } from '../night/rackList'
import { systemName } from '../lib/systems'
import { progressOf } from '../places/progress'
import './places.css'

/** The night office keeps its own saved state, so having any of it counts as begun. */
const stateOf = (id: string) => id === 'night' ? (Object.keys(localStorage).some((k) => k.startsWith('veyralabs.night.')) ? 'started' : null) : progressOf(id)

/** What the 3D places ask of a computer, said once: a quiet line under the rooms, not a box over them. */
function Demanding() {
  const { prefs } = usePrefs()
  const [read, setRead] = useState(() => !!localStorage.getItem(KEY))
  if (read) return null
  const done = () => { localStorage.setItem(KEY, 'general'); setRead(true) }
  return (
    <p className="mt-2 text-sm text-muted">The 3D places are demanding. The rest of Veyra Labs, terminals included, does not need a graphics card.{' '}
      {prefs.tabPlaces && <><Link to="/settings/appearance#tabs" className="link" onClick={done}>Hide the Places tab</Link>{' '}</>}
      <Button type="button" size="sm" variant="ghost" className="ml-1" onClick={done}>OK</Button>
    </p>
  )
}

/** A room of the building, seen from the front: its light says whether work waits there. */
function RoomFloor({ place, picked, pick, fixed }: { place: PlaceEntry; picked: boolean; pick: () => void; /** For the office: its servers' problems, solved and in all. */ fixed?: [number, number] }) {
  // The night shift never ends, so the office counts the problems of its servers, which do.
  const [done, all] = place.id === 'office' ? fixed ?? [0, 0] : [place.jobs.filter((j) => stateOf(j.id) === 'done').length, place.jobs.length]
  const work = done < all || place.id === 'office' && !all
  const lamp = work ? 'Work is waiting here' : 'All done here'
  return (
    <button type="button" className="cutaway-room" aria-pressed={picked} data-work={work} onClick={pick}
      onPointerEnter={() => ahead(place.id)} onFocus={() => ahead(place.id)}>
      <img src={`/places/${place.id}.webp`} alt="" width={960} height={540} />
      <span className="cutaway-lamp" title={lamp}><span className="sr-only">{lamp}</span></span>
      <span className="cutaway-name">
        <b className="font-serif text-lg leading-tight">{place.name}</b>
        {all > 0 && <span className="text-sm text-muted">{done} of {all} {place.id === 'office' ? 'problems solved' : 'done'}</span>}
      </span>
    </button>
  )
}

/** The jobs of the chosen room: the picked one with its Start button, and all of them in a tight list. */
function Jobs({ place }: { place: PlaceEntry }) {
  const navigate = useNavigate()
  const [chosen, setChosen] = useState(() => place.jobs.find((j) => stateOf(j.id) === 'started') ?? place.jobs.find((j) => !stateOf(j.id)) ?? place.jobs[0])
  return (
    <section id={place.id} aria-label={place.name} className="min-w-0 scroll-mt-20">
      <div className="flex flex-wrap items-baseline gap-x-4">
        <h2 className="font-serif text-2xl font-semibold">{place.name}</h2>
        <p className="text-sm text-muted">{place.size} place. {place.note}</p>
      </div>
      <div className="job-picked mt-2">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-4 text-sm text-muted">
            <span className="label text-accent">{stateOf(chosen.id) === 'started' ? 'Where you left off' : 'The job you picked'}</span>
            {chosen.level && <span>{difficultyName(chosen.level)}</span>}
            {chosen.vm === 'needed' && <NeedsLabel needs="vm" />}
          </p>
          <h3 className="mt-1 font-serif text-2xl leading-tight font-semibold">{chosen.title}</h3>
          <p className="reading mt-1">{chosen.brief}</p>
        </div>
        <Button size="lg" aria-label={`Start: ${chosen.title}`} onClick={() => navigate(chosen.to)}>Start</Button>
      </div>
      {/* The night shift is one job over five servers, so the room says what stands in it. */}
      {place.id === 'office' && (
        <ul aria-label="Servers in this room" className="job-plates mt-3">
          {machines.map((m) => <li key={m.name} className="server-plate"><b>{m.name}</b><span className="text-sm text-muted">{m.job}</span></li>)}
        </ul>
      )}
      {place.jobs.length > 1 && (
        <fieldset>
          <legend className="sr-only">Jobs in {place.name}</legend>
          <div className="job-plates mt-3">
            {place.jobs.map((job) => {
              const progress = stateOf(job.id)
              return (
                <label key={job.id} className="job-plate" data-state={progress === 'done' ? 'done' : progress ? 'started' : 'new'}>
                  <input type="radio" className="sr-only" name={place.id} checked={chosen.id === job.id} onChange={() => setChosen(job)} />
                  <span aria-hidden className="job-lamp" />
                  <span className="min-w-0">
                    <span className="block text-[0.9375rem] leading-snug font-semibold">{job.title}</span>
                    <span className="sr-only">. {progress === 'done' ? 'Done' : progress ? 'In progress' : 'Not started'}</span>
                    {job.vm === 'needed' && <span className="block text-sm text-muted">Needs a VM</span>}
                  </span>
                </label>
              )
            })}
          </div>
          <p className="job-key mt-2 text-sm text-muted"><span data-state="new" /> not started <span data-state="started" /> in progress <span data-state="done" /> done</p>
        </fieldset>
      )}
    </section>
  )
}

/** The reports of jobs that have ended, newest first. */
function Past({ list }: { list: PlaceEntry[] }) {
  const here = new Set(list.flatMap((p) => p.jobs.map((j) => j.title)))
  const elsewhere = new Set(places.flatMap((p) => p.jobs.map((j) => j.title)).filter((t) => !here.has(t)))
  // A report whose job is not in the lists any more is shown everywhere, so that none is lost.
  const reports = useReports().filter((r) => !elsewhere.has(r.job))
  const [open, setOpen] = useState<string>()
  const report = reports.find((r) => r.id === open)
  if (!reports.length) return null
  return (
    <Block title="Your reports">
      <ul className="flex flex-col gap-1">
        {reports.map((r) => <li key={r.id}><button type="button" className="link cursor-pointer" onClick={() => setOpen(r.id)}>{r.title}</button> <span className="text-sm text-muted">{r.job} · {when(r.when)}</span></li>)}
      </ul>
      {report && createPortal(
        <div className="fixed inset-0 z-50">
          <ShiftReport {...report} ai={<Told id={report.id} />} close={() => setOpen(undefined)} actions={<Button size="sm" variant="secondary" onClick={() => setOpen(undefined)}>Close</Button>} />
        </div>, document.body)}
    </Block>
  )
}

export default function PlacesPage() {
  const { prefs } = usePrefs()
  const { hash } = useLocation()
  const go = useOpenItem()
  // A link to a place that has moved to the other menu, or that belongs to another system, still finds it.
  const wanted = places.find((p) => p.id === hash.slice(1))
  const operations = useSide() === 'operations'
  const os = operations ? null : prefs.system
  const list = placesOf(os)
  const problems = useApi<Exercise[]>(os === 'linux' ? rackProblems : null).data?.filter((e) => realMachines.some((m) => suits(m, e.id)) && !e.comingSoon)
  const fixed: [number, number] | undefined = problems && [problems.filter((e) => e.solved).length, problems.length]
  // The room that is shown: the one a link names, or else one with a job under way.
  const [picked, setPicked] = useState<string>()
  const shown = list.find((p) => p.id === picked) ?? list.find((p) => p === wanted) ?? list.find((p) => p.jobs.some((j) => stateOf(j.id) === 'started')) ?? list[0]
  // The first on the page, which brings the code every place shares with it.
  const first = list[0].id
  const away = wanted && !list.includes(wanted)
  useEffect(() => { if (away) void go({ to: `${wanted.system ? '/places' : '/operations/places'}${hash}`, os: wanted.system ?? null }) }, [away]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => ahead(first), [first])
  // Places of the other systems too: a job half done is never out of reach. Those here come first.
  const open = [...list, ...places.filter((p) => !list.includes(p))].flatMap((place) => place.jobs.filter((j) => stateOf(j.id) === 'started').map((job) => ({ place, job })))
  return (
    <main id="main" className="places appear mx-auto w-full max-w-[96rem] px-5 pt-5 pb-16 sm:px-8">
      <header className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
        <h1 className="font-serif text-5xl leading-tight font-semibold">Places</h1>
        <p className="min-w-60 flex-1 text-muted">{operations ? 'Places for work on networks and security.' : `Where the ${systemName(prefs.system)} work is.`} Choose a job, then press Start.</p>
        <Link to="/building" className="link text-sm">The building, floor by floor</Link>
      </header>
      {open.length > 0 && (
        <nav aria-label="Continue" className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
          <b>Continue:</b>
          {open.map(({ place, job }) => <a key={job.id} href={job.to} className="link" onClick={(e) => void go({ to: job.to, os: place.system ?? null }, e)}>{job.title} <span className="text-muted">({place.name}{(place.system ?? null) !== os && `, under ${place.system ? systemName(place.system) : 'Operations'}`})</span></a>)}
        </nav>
      )}
      <div className="mt-4 grid items-start gap-8 lg:grid-cols-[minmax(20rem,28rem)_minmax(0,1fr)]">
        <div>
        <div className="cutaway" role="group" aria-label="The building">
          {list.map((place) => <RoomFloor key={place.id} place={place} picked={place === shown} fixed={fixed} pick={() => setPicked(place.id)} />)}
        </div>
        <Demanding />
        </div>
        <Jobs key={shown.id} place={shown} />
      </div>
      <div className="mt-10"><Past list={list} /></div>
    </main>
  )
}
