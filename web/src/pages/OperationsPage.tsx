/** SOC and NOC: the three kinds of work, each with its own pages. */
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Button, Page } from '../components/ui'
import { tabs } from '../lib/menus'

const AREAS = [
  { title: 'Security operations', note: 'Work a queue of alerts, investigate one case, or tune the rules that raise them.', to: '/soc', open: 'Open the alert queue', more: tabs.SOC.slice(1), room: <Alerts /> },
  { title: 'Network operations', note: 'Keep a company’s network working for a shift, or make one planned change at night.', to: '/noc', open: 'Open network operations', more: [], room: <Board /> },
  { title: 'Network builder', note: 'Set up offices yourself, with cables, VLANs and routes, then test that everyone can work.', to: '/builder', open: 'Open the builder', more: [], room: <Offices /> },
]

export default function OperationsPage() {
  return (
    <Page title="SOC and NOC" subtitle="A SOC (security operations center) watches for attacks. A NOC (network operations center) keeps a network working."
      actions={<Link to="/practice" className="link text-sm">Find practice by topic</Link>}>
      {/* The three share their rows, so the buttons line up whatever the length of the text. Side by side their pictures join into one. */}
      <div className="grid gap-y-10 md:grid-cols-3 md:grid-rows-[auto_auto_auto_auto_auto] md:gap-y-0">
        {AREAS.map((a) => (
          <section key={a.to} aria-label={a.title} className="grid content-start justify-items-start md:row-span-5 md:grid-rows-subgrid">
            {a.room}
            <h2 className="mt-5 font-serif text-xl font-semibold">{a.title}</h2>
            <p className="mt-1 mb-4 text-muted md:pr-8">{a.note}</p>
            <Button asChild><Link to={a.to}>{a.open}</Link></Button>
            {a.more.length > 0 && (
              <ul className="mt-4 w-full text-sm">
                {a.more.map(([label, to]) => <li key={to}><Link to={to} className="block py-1.5 font-semibold hover:text-accent">{label}</Link></li>)}
              </ul>
            )}
          </section>
        ))}
      </div>
    </Page>
  )
}

/** A picture 320 by 180 with the floor at 160. The cable enters and leaves at 170, so it runs on into the next one. */
const Room = ({ cable, children }: { cable: string; children: ReactNode }) => (
  <svg viewBox="0 0 320 180" className="watch" aria-hidden>
    {children}
    <path className="t-wall2" d="M0 159h320v2H0z" />
    <path className="watch-cable" d={cable} />
  </svg>
)

/** A desk with two screens, its left end at x. */
const Desk = ({ x }: { x: number }) => (
  <g transform={`translate(${x} 0)`}>
    <path className="t-wall2" d="M0 136h84v5H0zM6 141h4v18H6zM74 141h4v18h-4z" />
    <path className="t-line" d="M25 136v-6M59 136v-6" />
    <path className="t-wall2" d="M10 108h30v22H10zM44 108h30v22H44z" />
    <path className="watch-cool" d="M14 113h14v2H14zM14 118h20v2H14zM14 123h10v2H14zM48 113h20v2H48zM48 118h12v2H48zM48 123h17v2H48z" />
  </g>
)

/** The watch on alerts: a queue on the wall, one line of it lit. */
function Alerts() {
  const lines = [92, 120, 74, 108, 98]
  return (
    <Room cable="M52 160v10h268">
      <path className="t-wall" d="M60 18h200v78H60z" /><path className="watch-screen" d="M65 23h190v68H65z" />
      {lines.map((long, i) => (
        <g key={long} className={i === 2 ? 'watch-lit' : 'watch-dim'}>
          <path d={`M74 ${32 + i * 11}h5v5h-5z`} /><path d={`M86 ${33 + i * 11}h${long}v3H86z`} /><path d={`M226 ${33 + i * 11}h20v3h-20z`} />
        </g>
      ))}
      <Desk x={46} /><Desk x={190} />
    </Room>
  )
}

/** The network on the wall of its operations room: every line up but one. */
function Board() {
  return (
    <Room cable="M0 170h160v-10M160 170h160">
      <path className="t-wall" d="M36 14h248v84H36z" /><path className="watch-screen" d="M41 19h238v74H41z" />
      <path className="watch-net" d="M160 34v18M160 52H86v18M160 52h74v18M86 70H62v10M86 70h24v10M234 70h-24v10" />
      <path d="M234 70h24v10" fill="none" stroke="#f3c676" strokeWidth="2" strokeDasharray="4 3" />
      <path className="watch-cool" d="M150 28h20v10h-20zM78 60h16v10H78zM226 60h16v10h-16zM57 79h10v7H57zM105 79h10v7h-10zM205 79h10v7h-10z" />
      <path className="watch-lit" d="M253 79h10v7h-10z" />
      <Desk x={118} />
    </Room>
  )
}

/** Two offices, one of them just wired up. */
function Offices() {
  return (
    <Room cable="M0 170h92v-22M92 170h136v-22">
      <path className="t-wall" d="M36 62h92v98H36z" /><path className="t-wall2" d="M31 55h102v8H31z" />
      <path className="t-wall" d="M176 84l58-24 58 24v76H176z" />
      {[0, 1, 2, 3].flatMap((c) => [0, 1, 2].map((r) => <rect key={`${c}${r}`} className="watch-lit" x={45 + c * 20} y={72 + r * 22} width="13" height="12" />))}
      <path className="t-window" d="M188 108h26v52h-26zM254 108h26v52h-26zM220 78h28v9h-28z" />
      <path className="t-wall2" d="M84 138h16v12H84zM220 138h16v12h-16z" />
      <path className="watch-cool" d="M88 142h3v3h-3zM224 142h3v3h-3z" />
      <circle cx="150" cy="150" r="9" className="t-line" /><circle cx="150" cy="150" r="3.5" className="watch-dim" />
    </Room>
  )
}
