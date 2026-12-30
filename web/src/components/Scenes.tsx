/**
 * The drawn places on Today, apart from the office (office2d): the clinic for Windows Server, the server room under Wren
 * House for Rocky Linux and the watch room for Operations. Each is 320 by 180. A cable runs from its machine to the sheet.
 */
import type { ReactNode } from 'react'
import { Link } from 'react-router'

/** `lit` says that something is under way: its machine shows amber and the cable is laid in amber. */
function Scene({ about, to, from, lit, cable = true, children }: { about: string; to: string; /** Where the cable leaves the machine. */ from: [x: number, y: number]; lit: boolean; cable?: boolean; children: ReactNode }) {
  const [x, y] = from, paint = { stroke: lit ? '#f0a63a' : '#6fbf8a', strokeWidth: lit ? 2.5 : 1.7 }
  return (
    <Link to={to} aria-label={about} className="absolute inset-0 focus-visible:outline-2 focus-visible:outline-offset-[-3px] focus-visible:outline-accent">
      <svg viewBox="0 0 320 180" aria-hidden className="absolute inset-0 h-full w-full overflow-visible">
        {children}
        {/* To the socket in the sheet: beside the picture in a wide window, below it in a narrow one. */}
        {cable && <path pathLength={1} className="cable max-lg:hidden" style={paint} d={`M${x} ${y}V166q0 6-6 6H-10.7q-6 0-6-6V31q0-6-6-6H-30`} />}
        {cable && <path pathLength={1} className="cable lg:hidden" style={paint} d={`M${x} ${y}V201`} />}
      </svg>
    </Link>
  )
}

const rows = (n: number) => Array.from({ length: n }, (_, i) => i)

/** The front room of the clinic on a winter afternoon: the desk, a bench, and the server in its cupboard. */
export const Clinic = ({ lit, cable }: { lit: boolean; cable: boolean }) => (
  <Scene about="The clinic. Go to its jobs" to="/places#clinic" from={[262, 150]} lit={lit} cable={cable}>
    <path fill="#28343c" d="M0 0h320v112H0z" /><path fill="#1d4a42" d="M0 96h320v62H0z" /><path fill="#2f6a5e" d="M0 94h320v3H0z" />
    <path fill="#3a2c20" d="M0 158h320v22H0z" /><path fill="#4b3929" d="M0 158h320v2H0zM0 168h320v1H0z" />
    {/* The window, with snow on the roofs opposite. */}
    <path fill="#b9c2c0" d="M24 22h84v56H24z" /><path fill="#6f8ba6" d="M28 26h36v48H28zM68 26h36v48H68z" />
    <path fill="#46586b" d="M28 56h14l8-8 8 8h6v18H28zM68 60h10v-8h16v8h10v14H68z" /><path fill="#dfe8ee" d="M42 56l8-8 8 8h-3l-5-5-5 5zM78 50h16v3H78zM28 55h13v2H28zM95 59h9v2h-9z" />
    {[[34, 34], [46, 40], [57, 31], [74, 37], [86, 32], [97, 44], [40, 48], [80, 46]].map(([x, y]) => <path key={`${x}${y}`} fill="#eef3f6" d={`M${x} ${y}h2v2h-2z`} />)}
    <path fill="#8b9490" d="M20 78h92v4H20z" />
    {/* A bench, a plant and the notice board. */}
    <path fill="#8a6a45" d="M22 128h62v5H22z" /><path fill="#5f4930" d="M27 133h4v25h-4zM75 133h4v25h-4z" />
    <path fill="#a5532f" d="M96 144h14l-2 14h-10z" /><path fill="#3f7d4c" d="M101 144q-10-14-7-22 7 6 8 16 0-14 6-20 5 9 0 20 4-6 9-6-2 9-10 12z" />
    <path fill="#8a6a45" d="M128 32h38v26h-38z" /><path fill="#e6e0cf" d="M132 36h12v16h-12zM148 36h14v8h-14z" /><path fill="#7fa8d8" d="M148 47h9v7h-9z" />
    {/* The desk with its computer. */}
    <path fill="#c3ccc6" d="M122 116h74v5h-74z" /><path fill="#2c6156" d="M126 121h66v37h-66z" /><path fill="#1c2024" d="M142 90h32v21h-32zM156 111h4v5h-4z" /><path fill="#2d5f96" d="M144 92h28v17h-28z" />
    <path fill="#a9cbee" d="M153 96h4v4h-4zM158 96h4v4h-4zM153 101h4v4h-4zM158 101h4v4h-4z" />
    {/* The cupboard stands open: the server, its disks and the switch above it. */}
    <path fill="#8f9a96" d="M224 40h72v118h-72z" /><path fill="#12181c" d="M229 45h62v108h-62z" /><path fill="#b4bdb9" d="M296 44l16 7v112l-16-5z" />
    <path fill="#2b353c" d="M233 52h54v12h-54z" />{rows(8).map((i) => <path key={i} fill={i % 3 ? '#6fbf8a' : '#3b474f'} d={`M${237 + i * 6} 57h3v3h-3z`} />)}
    <path fill="#8f9a96" d="M229 72h62v2h-62z" /><path fill="#39454d" d="M241 82h42v68h-42z" />
    {rows(4).map((i) => <g key={i}><path fill="#1b2227" d={`M245 ${88 + i * 11}h34v7h-34z`} /><path fill={lit && i === 1 ? '#f0a63a' : '#6fbf8a'} d={`M273 ${90 + i * 11}h3v3h-3z`} /></g>)}
    <path fill="#7fa8d8" d="M259 136h6v6h-6z" />
  </Scene>
)

/** The server room in the cellar of Wren House: brick, warm lamps and two old racks. */
export const LowerGround = ({ lit, cable }: { lit: boolean; cable: boolean }) => (
  <Scene about="Wren House Lower Ground. Go to its jobs" to="/places#basement" from={[238, 158]} lit={lit} cable={cable}>
    <path fill="#3a2a22" d="M0 0h320v158H0z" />
    {rows(11).flatMap((r) => rows(10).map((c) => (r * 7 + c * 5) % 4 ? null : <path key={`${r}-${c}`} fill={(r + c) % 2 ? '#49352a' : '#33251e'} d={`M${c * 34 - (r % 2) * 17 + 2} ${20 + r * 12}h30v9h-30z`} />))}
    <path fill="#211914" d="M0 0h320v14H0z" /><path fill="#6b6259" d="M0 22h320v5H0zM40 14h3v8h-3zM280 14h3v8h-3z" />
    <path fill="#2b2623" d="M0 158h320v22H0z" /><path fill="#3d3631" d="M0 158h320v2H0zM60 160l-14 20h2l14-20zM150 160l-4 20h2l4-20zM250 160l8 20h2l-8-20z" />
    {/* Lamps on their leads. */}
    {[84, 178].map((x) => <g key={x}><path fill="#17120f" d={`M${x} 14h2v26h-2zM${x - 9} 40h20l-4-7h-12z`} /><path fill="#ffd694" d={`M${x - 5} 40h12v4h-12z`} /></g>)}
    {/* The stairs up, a workbench, and boxes of tape. */}
    <path fill="#544a42" d="M0 60h14v98H0zM14 80h12v78H14zM26 100h12v58H26zM38 120h12v38H38zM50 140h12v18H50z" />
    <path fill="#7a5a38" d="M84 122h66v5H84z" /><path fill="#543d26" d="M88 127h4v31h-4zM142 127h4v31h-4zM92 144h50v3H92z" />
    <path fill="#1a1d1f" d="M100 98h28v19h-28zM112 117h4v5h-4z" /><path fill="#14281d" d="M102 100h24v15h-24z" /><path fill="#7fc99a" d="M105 103h12v2h-12zM105 107h8v2h-8zM105 111h3v2h-3z" />
    <path fill="#8d6b45" d="M134 110h14v12h-14z" /><path fill="#6d5133" d="M134 114h14v2h-14z" /><path fill="#8d6b45" d="M98 147h20v11H98z" />
    {[180, 244].map((x, r) => (
      <g key={x}>
        <path fill="#171513" d={`M${x} 46h56v112h-56z`} /><path fill="#0e0d0c" d={`M${x + 4} 50h48v104h-48z`} />
        {rows(8).map((i) => {
          const warm = lit && !r && i === 4
          return <g key={i}><path fill={i === 6 - r ? '#0e0d0c' : '#2d2a27'} d={`M${x + 6} ${53 + i * 12.5}h44v9h-44z`} />
            {i !== 6 - r && <><path fill="#191715" d={`M${x + 18} ${55 + i * 12.5}h20v5h-20z`} /><path fill={warm ? '#f0a63a' : '#6fbf8a'} d={`M${x + 10} ${56 + i * 12.5}h3v3h-3z`} /><path fill={(i + r) % 3 ? '#3d3935' : '#c98f4a'} d={`M${x + 42} ${56 + i * 12.5}h4v3h-4z`} /></>}</g>
        })}
      </g>
    ))}
    <path fill="none" stroke="#a5532f" strokeWidth="2" d="M208 46V27M272 46V27" />
  </Scene>
)

const Desk = ({ x }: { x: number }) => (
  <g transform={`translate(${x} 0)`}>
    <path className="t-wall2" d="M0 136h84v5H0zM6 141h4v18H6zM74 141h4v18h-4z" />
    <path className="t-line" d="M25 136v-6M59 136v-6" />
    <path className="t-wall2" d="M10 108h30v22H10zM44 108h30v22H44z" />
    <path className="watch-cool" d="M14 113h14v2H14zM14 118h20v2H14zM14 123h10v2H14zM48 113h20v2H48zM48 118h12v2H48zM48 123h17v2H48z" />
  </g>
)

/** The room where security and the network are watched, at night. */
export const WatchRoom = ({ lit }: { lit: boolean }) => (
  <Scene about="The operations room. Go to the places for networks and security" to="/operations/places" from={[230, 160]} lit={lit}>
    <path className="t-wall2" d="M0 159h320v2H0zM0 8h320v2H0z" />
    <path fill="#cfd8e6" d="M40 10h34v2H40zM144 10h34v2h-34zM246 10h34v2h-34z" />
    <path className="t-wall" d="M16 24h124v74H16zM156 24h148v74H156z" /><path className="watch-screen" d="M20 28h116v66H20zM160 28h140v66H160z" />
    {[52, 66, 40, 60, 48].map((long, i) => (
      <g key={long} className={lit && i === 2 ? 'watch-lit' : 'watch-dim'}>
        <path d={`M28 ${36 + i * 11}h5v5h-5z`} /><path d={`M40 ${37 + i * 11}h${long}v3H40z`} /><path d={`M112 ${37 + i * 11}h16v3h-16z`} />
      </g>
    ))}
    <path className="watch-net" d="M230 44v12M230 56h-42v12M230 56h42v12M188 74h-12v8M188 74h12v8M272 74h-12v8M272 74h12v8" />
    <path className="watch-cool" d="M222 34h16v10h-16zM181 66h14v9h-14zM265 66h14v9h-14zM172 82h9v6h-9zM196 82h9v6h-9zM256 82h9v6h-9z" />
    <path className={lit ? 'watch-lit' : 'watch-cool'} d="M280 82h9v6h-9z" />
    <Desk x={36} /><Desk x={188} />
  </Scene>
)
