import { createPortal } from 'react-dom'
import { ShiftReport } from '../places/Ending'
import { useReports } from '../places/reports'
import { Told } from '../places/Told'
import { difficultyName, when } from '../lib/api'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { NeedsLabel } from '../components/Needs'
import { Block, Button, Page } from '../components/ui'
import { usePrefs } from '../lib/prefs'
import { ahead } from '../places/ahead'
import { places, placesOf, type PlaceEntry } from '../places/list'
import { useOpenItem } from '../lib/practice'
import { useSide } from '../lib/side'
import { systemName } from '../lib/systems'
import { progressOf } from '../places/progress'

/** The night office keeps its own saved state, so having any of it counts as begun. */
const stateOf = (id: string) => id === 'night' ? (Object.keys(localStorage).some((k) => k.startsWith('veyralabs.night.')) ? 'started' : null) : progressOf(id)

function Place({ place }: { place: PlaceEntry }) {
  const navigate = useNavigate()
  const [chosen, setChosen] = useState(() => place.jobs.find((j) => stateOf(j.id) === 'started') ?? place.jobs.find((j) => !stateOf(j.id)) ?? place.jobs[0])
  return (
    <section id={place.id} aria-label={place.name} onPointerEnter={() => ahead(place.id)} onFocus={() => ahead(place.id)} className="panel mb-8 scroll-mt-20">
      <div className="panel-head">
        <h2 className="font-serif text-xl font-semibold">{place.name}</h2>
        <span className="text-sm text-muted">{place.size} place. {place.note}</span>
      </div>
      <div className="panel-body grid gap-x-6 gap-y-2 md:grid-cols-[18rem_minmax(0,1fr)]">
      <img src={`/places/${place.id}.webp`} alt="" width={480} height={270} loading="lazy" className="block h-auto w-full self-start border border-line" />
      <div>
        {/* A place with many jobs keeps its list to itself, so the next place is not a long way down. */}
        <fieldset className={place.jobs.length > 8 ? 'mt-2 max-h-96 overflow-y-auto border-y border-line pr-3' : ''}>
          <legend className="sr-only">Jobs in {place.name}</legend>
          {place.jobs.map((job) => {
            const progress = stateOf(job.id)
            return (
              <label key={job.id} className="flex cursor-pointer items-baseline gap-3 py-2">
                <input type="radio" name={place.id} checked={chosen.id === job.id} onChange={() => setChosen(job)} />
                <span className="grow"><b>{job.title}</b> <span className="text-sm text-muted">{job.brief}</span>
                  {(job.level || job.vm === 'needed') && <span className="block text-sm text-muted">{job.level && difficultyName(job.level)}{job.level && job.vm === 'needed' && ' · '}{job.vm === 'needed' && <NeedsLabel needs="vm" />}</span>}</span>
                <span className={progress === 'done' ? 'shrink-0 text-sm font-semibold text-good' : 'shrink-0 text-sm text-muted'}>{progress === 'done' ? 'Done' : progress ? 'In progress' : 'Not started'}</span>
              </label>
            )
          })}
        </fieldset>
        <Button size="sm" className="mt-2 mb-1" onClick={() => navigate(chosen.to)}>Start: {chosen.title}</Button>
      </div>
      </div>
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
    <Page title="Places" subtitle={`${operations ? 'Places for work on networks and security.' : `Where the ${systemName(prefs.system)} work is.`} Choose a job, then press Start. Your progress is kept for each one.`}
      actions={<Link to="/building" className="link text-sm">The building, floor by floor</Link>}>
      {open.length > 0 && (
        <nav aria-label="Continue" className="flex flex-wrap items-baseline gap-x-4 gap-y-1 pb-4 text-sm">
          <b>Continue:</b>
          {open.map(({ place, job }) => <a key={job.id} href={job.to} className="link" onClick={(e) => void go({ to: job.to, os: place.system ?? null }, e)}>{job.title} <span className="text-muted">({place.name}{(place.system ?? null) !== os && `, under ${place.system ? systemName(place.system) : 'Operations'}`})</span></a>)}
        </nav>
      )}
      {list.map((place) => <Place key={place.id} place={place} />)}
      <Past list={list} />
    </Page>
  )
}
