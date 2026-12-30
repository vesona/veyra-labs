/**
 * Network equipment, drawn small: what it looks like from the front, so that a drawing of a network reads as things and
 * not as boxes. Each is drawn around its middle and about 44 by 34. The colors follow the theme (equipment.css).
 */
import './equipment.css'

export type EquipmentKind = 'server' | 'pc' | 'printer' | 'ap' | 'camera' | 'router' | 'firewall' | 'provider'

const drawn: Record<EquipmentKind, React.ReactNode> = {
  pc: <>
    <rect className="eq-case" x={-20} y={-17} width={40} height={26} rx={2} /><rect className="eq-screen" x={-17} y={-14} width={34} height={20} />
    <path className="eq-line" d="M-13 -9h14M-13 -5h20M-13 -1h9" /><path className="eq-case" d="M-4 9h8v4h-8z" /><path className="eq-edge" d="M-11 15h22" />
  </>,
  server: <>
    <rect className="eq-case" x={-16} y={-17} width={32} height={34} rx={2} />
    {[-14, -4, 6].map((y) => <g key={y}><rect className="eq-screen" x={-13} y={y} width={26} height={8} /><path className="eq-line" d={`M-10 ${y + 4}h11`} /><circle className="eq-light" cx={9} cy={y + 4} r={1.6} /></g>)}
  </>,
  printer: <>
    <path className="eq-paper" d="M-11 -17h22v12h-22z" /><path className="eq-line" d="M-7 -13h14M-7 -9h10" />
    <rect className="eq-case" x={-20} y={-6} width={40} height={16} rx={2} /><circle className="eq-light" cx={14} cy={-1} r={1.6} /><path className="eq-paper" d="M-12 5h24v11h-24z" />
  </>,
  ap: <>
    <path className="eq-edge" d="M-12 -7a17 17 0 0 1 24 0M-7 -1a10 10 0 0 1 14 0" /><rect className="eq-case" x={-17} y={6} width={34} height={9} rx={4.5} /><circle className="eq-light" cx={0} cy={10.5} r={1.6} />
  </>,
  camera: <>
    <path className="eq-case" d="M-18 -10l28 -4 3 12 -28 6z" /><circle className="eq-screen" cx={11} cy={-7} r={4} /><path className="eq-edge" d="M-6 3v9M-14 14h16" /><circle className="eq-light" cx={-12} cy={-4} r={1.6} />
  </>,
  router: <>
    <path className="eq-edge" d="M-14 -2v-14M14 -2v-14" /><rect className="eq-case" x={-21} y={-3} width={42} height={16} rx={2} />
    {[-15, -9, -3].map((x) => <circle key={x} className="eq-light" cx={x} cy={5} r={1.6} />)}<path className="eq-line" d="M5 5h11" />
  </>,
  firewall: <>
    <rect className="eq-case" x={-20} y={-14} width={40} height={28} rx={2} /><path className="eq-line" d="M-20 -5h40M-20 4h40M-6 -14v9M8 -14v9M-12 -5v9M2 -5v9M14 -5v9M-6 4v10M8 4v10" />
  </>,
  provider: <>
    <path className="eq-edge" d="M0 -8L-10 16M0 -8L10 16M-6 6h12M-8.5 12h17M-3 -1h6" /><circle className="eq-light" cx={0} cy={-10} r={2.2} /><path className="eq-line" d="M-8 -16a10 10 0 0 0 0 12M8 -16a10 10 0 0 1 0 12M-13 -19a16 16 0 0 0 0 18M13 -19a16 16 0 0 1 0 18" />
  </>,
}

/** `off` is a thing with no link: its lights are out. */
export default function Equipment({ kind, x, y, scale = 1, off }: { kind: EquipmentKind; x: number; y: number; scale?: number; off?: boolean }) {
  return <g className="equipment" data-off={off || undefined} transform={`translate(${x} ${y}) scale(${scale})`} aria-hidden>{drawn[kind]}</g>
}
