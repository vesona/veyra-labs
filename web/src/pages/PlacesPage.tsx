import { createPortal } from 'react-dom'
import { ShiftReport } from '../places/Ending'
import { useReports } from '../places/reports'
import { Told } from '../places/Told'
import { difficultyName, when } from '../lib/api'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { NeedsLabel } from '../components/Needs'
import RoomPicture, { type Room } from '../components/RoomPicture'
import { Block, Button, cn } from '../components/ui'
import '../components/today.css'
import { usePrefs } from '../lib/prefs'
import { ahead } from '../places/ahead'
import { places, placesOf, type PlaceEntry } from '../places/list'
import { useOpenItem } from '../lib/practice'
import { useSide } from '../lib/side'
import { systemName } from '../lib/systems'
import { progressOf } from '../places/progress'

const column = 'mx-auto w-full max-w-6xl px-5 sm:px-8'

/** The night office keeps its own saved state, so having any of it counts as begun. */
const stateOf = (id: string) => id === 'night' ? (Object.keys(localStorage).some((k) => k.startsWith('veyralabs.night.')) ? 'started' : null) : progressOf(id)

function Place({ place }: { place: PlaceEntry }) {
  const navigate = useNavigate()
  const [chosen, setChosen] = useState(() => place.jobs.find((j) => stateOf(j.id) === 'started') ?? place.jobs.find((j) => !stateOf(j.id)) ?? place.jobs[0])
  const done = place.jobs.filter((j) => stateOf(j.id) === 'done').length
  return (
    <section id={place.id} aria-label={place.name} onPointerEnter={() => ahead(place.id)} onFocus={() => ahead(place.id)} className="mb-20 scroll-mt-20">
      <div className="today-scene">
        <div className="today-picture"><RoomPicture room={place.id as Room} /></div>
        <div className={cn(column, 'today-lead py-8 lg:py-14')}>
          <div className="lg:max-w-[28rem]">
            <h2 className="font-serif text-3xl font-semibold text-balance">{place.name}</h2>
            <p className="mt-1 text-sm text-muted">{place.size} place. {place.note}</p>
            <p className="label mt-8 text-accent">{stateOf(chosen.id) === 'started' ? 'Where you left off' : 'The job you picked'}</p>
            <h3 className="mt-2 font-serif text-4xl leading-[1.1] font-semibold text-balance">{chosen.title}</h3>
            <p className="reading mt-3">{chosen.brief}</p>
            {(chosen.level || chosen.vm === 'needed') && <p className="mt-2 text-sm text-muted">{chosen.level && difficultyName(chosen.level)}{chosen.level && chosen.vm === 'needed' && ' · '}{chosen.vm === 'needed' && <NeedsLabel needs="vm" />}</p>}
            <Button size="lg" className="mt-5" onClick={() => navigate(chosen.to)}>Start: {chosen.title}</Button>
          </div>
        </div>
      </div>
      {place.jobs.length > 1 && (
        <fieldset className={column}>
          <legend className="float-left mb-3 flex w-full items-baseline justify-between gap-4">
            <span className="font-serif text-xl font-semibold">Jobs in this room</span>
            <span className="text-sm text-muted">{done} of {place.jobs.length} done</span>
          </legend>
          <div className="job-plates clear-both">
            {place.jobs.map((job) => {
              const progress = stateOf(job.id)
              return (
                <label key={job.id} className="job-plate" data-state={progress === 'done' ? 'done' : progress ? 'started' : 'new'}>
                  <input type="radio" className="sr-only" name={place.id} checked={chosen.id === job.id} onChange={() => setChosen(job)} />
                  <span aria-hidden className="job-lamp" />
                  <span>
                    <span className="block leading-snug font-semibold">{job.title}</span>
                    <span className="block text-sm text-muted">{progress === 'done' ? 'Done' : progress ? 'In progress' : 'Not started'}{job.vm === 'needed' && ' · Needs a VM'}</span>
                  </span>
                </label>
              )
            })}
          </div>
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
  // A link to one place brings its jobs into view.
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView() }, [hash])
  const operations = useSide() === 'operations'
  const os = operations ? null : prefs.system
  const list = placesOf(os)
  // The first on the page, which brings the code every place shares with it.
  const first = list[0].id
  const away = wanted && !list.includes(wanted)
  useEffect(() => { if (away) void go({ to: `${wanted.system ? '/places' : '/operations/places'}${hash}`, os: wanted.system ?? null }) }, [away]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => ahead(first), [first])
  // Places of the other systems too: a job half done is never out of reach. Those here come first.
  const open = [...list, ...places.filter((p) => !list.includes(p))].flatMap((place) => place.jobs.filter((j) => stateOf(j.id) === 'started').map((job) => ({ place, job })))
  return (
    <main id="main" className="appear pb-20">
      <header className={cn(column, 'flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-8')}>
        <div>
          <h1 className="font-serif text-[2rem] leading-tight font-semibold">Places</h1>
          <p className="mt-1.5 text-muted">{operations ? 'Places for work on networks and security.' : `Where the ${systemName(prefs.system)} work is.`} Choose a job, then press Start. Your progress is kept for each one.</p>
        </div>
        <Link to="/building" className="link text-sm">The building, floor by floor</Link>
      </header>
      {open.length > 0 && (
        <nav aria-label="Continue" className={cn(column, 'flex flex-wrap items-baseline gap-x-4 gap-y-1 pb-4 text-sm')}>
          <b>Continue:</b>
          {open.map(({ place, job }) => <a key={job.id} href={job.to} className="link" onClick={(e) => void go({ to: job.to, os: place.system ?? null }, e)}>{job.title} <span className="text-muted">({place.name}{(place.system ?? null) !== os && `, under ${place.system ? systemName(place.system) : 'Operations'}`})</span></a>)}
        </nav>
      )}
      {list.map((place) => <Place key={place.id} place={place} />)}
      <div className={column}><Past list={list} /></div>
    </main>
  )
}
