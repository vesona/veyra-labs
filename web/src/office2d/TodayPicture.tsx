import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useWide } from '../components/ListAndSheet'
import type { Attempt } from '../lib/api'
import { usePrefs } from '../lib/prefs'
import { realMachines, suits } from '../night/rackList'
import { createFlatOffice, lookOf, spots, type Fit, type FlatOffice, type FlatServer } from './draw'

/** Each system has its own evening, so changing over is felt before anything is read. */
const evenings: Record<string, 'rain' | 'snow' | 'dusk'> = { linux: 'rain', windows: 'snow', rocky: 'dusk' }

/** The foot of the network switch on the wall, in the drawing's own units. */
const SWITCH = { x: 1512, y: 168 }

/** The way to the socket in the sheet beside the picture: along the floor, up between the two, and in. In pixels. */
const RUN = { floor: 9, up: -20, socket: 30, end: -36, bend: 7 }
/** Where the sheet lies below instead, it is this far down. */
const BELOW = 17

/**
 * The office beside the sheet on Today, or above it in a narrow window. A rack with an open problem is lit, and a cable runs from it to the sheet.
 * `next` is the problem suggested: its rack is joined by a thin line, as nothing is wrong there yet.
 */
export default function TodayPicture({ attempts, next, sheet }: { attempts: Attempt[]; next?: string; /** Whether the sheet beneath is about a server at all. */ sheet: boolean }) {
  const { prefs } = usePrefs()
  const reduced = prefs.reduceMotion || matchMedia('(prefers-reduced-motion: reduce)').matches
  const open = attempts.filter((attempt) => attempt.status === 'active' || attempt.status === 'paused')
  const racks = realMachines.map((machine) => {
    const attempt = open.find((candidate) => suits(machine, candidate.exerciseId))
    return { machine, attempt }
  })
  const servers: FlatServer[] = racks.map(({ machine, attempt }) => ({ name: machine.name, state: attempt ? 'trouble' : 'well' }))
  const rackStates = servers.map((server) => server.state).join(',')
  const [fit, setFit] = useState<Fit>()
  const host = useRef<HTMLDivElement>(null)
  const office = useRef<FlatOffice>(undefined)
  const latest = useRef({ servers, still: reduced })
  useEffect(() => { latest.current = { servers, still: reduced } }, [rackStates, reduced])
  const [look] = useState(() => ({ ...lookOf(1907), weather: evenings[prefs.system] ?? 'rain' }))

  useEffect(() => {
    office.current = createFlatOffice(host.current!, { ...latest.current, look, onFit: setFit })
    return () => office.current?.dispose()
  }, [look])
  useEffect(() => office.current?.update(servers), [rackStates])
  useEffect(() => office.current?.still(reduced), [reduced])

  // The sheet is about the newest open problem, or else about the one suggested.
  const about = open[0]?.exerciseId ?? next
  const joined = sheet && about ? realMachines.find((m) => suits(m, about)) : undefined
  const rack = joined && spots(servers).find((s) => s.id === joined.name)
  // Work on something with no rack of its own comes in through the switch on the wall.
  const from = rack ? { x: rack.x + rack.width / 2, y: rack.y + rack.height } : SWITCH
  // The racks stand too close together here for each to be a button: the newest opens, the rest are listed under the sheet.
  const door = racks.find((r) => r.attempt && r.attempt === open.find((a) => racks.some((other) => other.attempt === a)))
  const spot = door && spots(servers).find((s) => s.id === door.machine.name)
  const beside = useWide()
  const height = host.current?.clientHeight ?? 0
  const { floor, up, socket, end, bend } = RUN
  const path = (x: number, y: number) => `M${x} ${y}` + (beside
    ? `V${height - floor - bend}q0 ${bend} ${-bend} ${bend}H${up + bend}q${-bend} 0 ${-bend} ${-bend}V${socket + bend}q0 ${-bend} ${-bend} ${-bend}H${end}`
    : `V${height + BELOW}`)

  return (
    <section aria-label="Office picture" className="absolute inset-0">
      <Link to="/places" aria-label="Go to places and jobs" aria-describedby="today-office-description" className="absolute inset-0 z-0 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-accent">
        <span ref={host} aria-hidden="true" className="fade-in absolute inset-0" />
      </Link>
      <p id="today-office-description" className="sr-only">A drawn office in the evening: a lit city outside, a clock that shows the current time, and a cat by the server racks. The five racks show whether their matching problems are open. Select the rack with the newest open problem to resume it, or select elsewhere to visit places and jobs.</p>
      {fit && sheet && about && (
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 h-full w-full overflow-visible">
          <path key={`${joined?.name} ${open.length > 0}`} pathLength={1} className="cable" style={{ stroke: open.length ? '#f0a63a' : '#6fbf8a', strokeWidth: open.length ? 3 : 2 }}
            d={path(fit.x + from.x * fit.scale, fit.y + from.y * fit.scale)} />
        </svg>
      )}
      {fit && door && spot && (
        <Link to={`/attempts/${door.attempt!.id}`} aria-label={`Resume ${door.attempt!.title} at ${door.machine.name}`} title={door.attempt!.title}
          className="absolute z-20 min-w-7 -translate-x-1/2 cursor-pointer border border-transparent hover:border-accent focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-accent"
          style={{ left: fit.x + (spot.x + spot.width / 2) * fit.scale, top: fit.y + spot.y * fit.scale, width: spot.width * fit.scale, height: spot.height * fit.scale }} />
      )}
    </section>
  )
}
