/**
 * The two sides of a job with a terminal: the request on its sheet, and the machine it is about, joined by a cable.
 * What follows from the work stands under the machine, each part in its own panel.
 */
import type { ReactNode } from 'react'
import { Block, cn } from '../components/ui'
import './desk.css'

export const JobDesk = ({ request, children }: { request: ReactNode; children: ReactNode }) => (
  <div className="grid items-start gap-x-8 gap-y-8 lg:grid-cols-[21rem_minmax(0,1fr)] xl:grid-cols-[24rem_minmax(0,1fr)]">
    {/* On a tall window the request comes down to the height of the eyes. */}
    <div className="flex min-w-0 flex-col gap-8 lg:pt-[clamp(0rem,calc(50vh-34rem),12rem)]">{request}</div>
    <div className="flex min-w-0 flex-col gap-8">{children}</div>
  </div>
)

/** The machine that is worked on, with its screen filling the panel. */
export const Machine = ({ name, aside, children }: { name: string; aside?: ReactNode; children: ReactNode }) => (
  <div className="job-machine"><Block title={name} aside={aside} flush>{children}</Block></div>
)

export type Sight = { who: ReactNode; shows: string; good?: boolean }

/** What people outside meet right now, a row each. */
export const Sights = ({ title, list, children }: { title: string; list: Sight[]; children?: ReactNode }) => (
  <Block title={title} flush>
    <dl className="job-sights">
      {list.map((s, i) => (
        <div key={i}>
          <dt>{s.who}</dt>
          <dd>{s.good !== undefined && <span aria-hidden className={cn('mr-1.5 font-sans', s.good ? 'text-good' : 'text-warn')}>{s.good ? '✓' : '✗'}</span>}{s.shows}</dd>
        </div>
      ))}
    </dl>
    {children && <div className="border-t border-line px-[1.125rem] py-4">{children}</div>}
  </Block>
)
