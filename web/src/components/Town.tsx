import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { practiceLink } from '../lib/practice'
import { lights, type TopicProgress } from '../lib/topics'

type Pane = [x: number, y: number, w: number, h: number]
const rows = (x: number, y: number, cols: number, rows: number, w = 7, h = 8, gx = 11, gy = 13): Pane[] =>
  Array.from({ length: cols * rows }, (_, i) => [x + (i % cols) * gx, y + Math.floor(i / cols) * gy, w, h])

/** Each topic has a building of its own, 120 by 96, standing on the ground at 96. */
const buildings: Record<string, { walls: ReactNode; windows: Pane[]; front?: ReactNode }> = {
  networking: { walls: <><path className="t-wall" d="M22 50h50v46H22z" /><path className="t-line" d="M88 96 95 12l7 84M90 74h10M91.5 56h7M93 38h4M95 12V4M89 14q-4 5 0 10M101 14q4 5 0 10" /></>, windows: rows(28, 57, 4, 3) },
  servers: { walls: <><path className="t-wall" d="M8 54h104v42H8z" /><path className="t-wall2" d="M16 44h18v10H16zM42 44h18v10H42zM68 44h18v10H68z" /></>, windows: rows(14, 62, 8, 2, 8, 5, 12.2, 12) },
  storage: { walls: <><path className="t-wall" d="M8 60 60 40l52 20v36H8z" /></>, windows: [[16, 70, 20, 26], [42, 70, 20, 26], [68, 70, 20, 26], [94, 74, 10, 8], [50, 52, 20, 7]] },
  access: { walls: <><path className="t-wall" d="M20 52h40v44H20z" /><path className="t-wall2" d="M15 46h50v7H15z" /><path className="t-line" d="M70 96V74M70 78l42-6M80 76v3M92 74v3M104 73v3" /></>, windows: [[26, 60, 12, 10], [42, 60, 12, 10], [26, 76, 12, 20], [44, 76, 10, 10]] },
  security: { walls: <><path className="t-wall" d="M30 40h60v56H30z" /><path className="t-wall2" d="M24 34h72v7H24zM36 34q24-26 48 0z" /><path className="t-line" d="M60 20V8h10l-3 3 3 3H60" /></>, windows: [...rows(37, 48, 5, 2, 5, 14, 10.3, 20), [54, 86, 12, 10]] },
  automation: { walls: <><path className="t-wall" d="M10 60 30 46v14l20-14v14l20-14v14l20-14v50H10z" /><path className="t-wall2" d="M96 26h9v70h-9z" /></>, windows: rows(16, 68, 6, 2, 8, 8, 12, 13) },
  commands: { walls: <><path className="t-wall" d="M14 58h92v38H14z" /><path className="t-wall2" d="M48 28h24v68H48zM44 28 60 12l16 16z" /></>, windows: [[54, 34, 12, 12], ...rows(20, 66, 2, 2, 8, 9, 13, 14), ...rows(79, 66, 2, 2, 8, 9, 13, 14), [55, 80, 10, 16]] },
  web: { walls: <><path className="t-wall" d="M24 44h72v52H24z" /><path className="t-wall2" d="M20 66h80l5 9H15z" /></>, windows: [[31, 51, 14, 9], [53, 51, 14, 9], [75, 51, 14, 9], [30, 79, 26, 17], [64, 79, 24, 17]] },
  logs: { walls: <><path className="t-wall" d="M46 30h22l6 66H40z" /><path className="t-wall2" d="M43 26h28v5H43zM48 14h18v12H48zM46 14 57 6l11 8z" /><path className="t-wall" d="M76 76h30v20H76z" /></>, windows: [[50, 16, 14, 9], [54, 38, 6, 8], [53, 54, 7, 8], [52, 70, 8, 8], [82, 82, 8, 8], [94, 82, 8, 8]] },
  software: { walls: <><path className="t-wall" d="M12 56h66v40H12z" /><path className="t-wall2" d="M10 50h70v7H10zM86 82h11v14H86zM99 86h9v10h-9zM89 72h9v9h-9z" /></>, windows: [[18, 64, 14, 10], [38, 64, 14, 10], [58, 64, 14, 10], [18, 80, 14, 16], [38, 80, 34, 16]] },
  support: { walls: <><path className="t-wall" d="M18 48h84v48H18z" /><path className="t-wall2" d="M46 36h28v60H46z" /></>, windows: [...rows(24, 56, 2, 3, 7, 8, 11, 13), ...rows(80, 56, 2, 3, 7, 8, 11, 13), [52, 56, 16, 8], [52, 78, 16, 18]] },
  vulnerabilities: { walls: <><path className="t-wall" d="M26 36h50v60H26z" /><path className="t-line" d="M82 96V28M94 96V28M80 40h16M80 58h16M80 76h16M82 58l12-18M82 76l12-18M82 94l12-18" /></>, windows: rows(33, 44, 4, 4, 6, 8, 10.7, 12.5) },
  containers: { walls: <><path className="t-wall" d="M10 78h34v18H10zM48 78h34v18H48zM28 59h34v18H28z" /><path className="t-line" d="M96 96V20M70 26h40M96 20 78 26M76 26v20" /></>, windows: [[14, 83, 6, 8], [24, 83, 6, 8], [34, 83, 6, 8], [52, 83, 6, 8], [62, 83, 6, 8], [72, 83, 6, 8], [33, 64, 6, 8], [43, 64, 6, 8], [53, 64, 6, 8]] },
  cloud: { walls: <><path className="t-wall" d="M16 66h60v30H16z" /><path className="t-wall2" d="M66 30q4 26 34 26z" /><path className="t-line" d="M84 46l10-12M88 56l-4 40M84 56l8 40" /></>, windows: rows(22, 72, 5, 2, 7, 7, 10.5, 11) },
  databases: { walls: <><path className="t-wall" d="M14 44h26v52H14zM47 44h26v52H47zM80 44h26v52H80z" /><path className="t-wall2" d="M14 44q13-10 26 0zM47 44q13-10 26 0zM80 44q13-10 26 0z" /></>, windows: [0, 1, 2].flatMap((k) => rows(18 + k * 33, 52, 1, 3, 18, 6, 0, 14)) },
}
const plain = { walls: <path className="t-wall" d="M28 40h64v56H28z" />, windows: rows(35, 48, 5, 3) }
/** The order the windows of a building light in: scattered, as in any street, and always the same. */
const scattered = (panes: Pane[]) => panes.map((_, i) => i).sort((a, b) => ((a * 7 + 3) % 11) - ((b * 7 + 3) % 11) || a - b)

/** A town at night with a building for every topic. A light goes on in it as its work is done. */
export default function Town({ topics }: { topics: TopicProgress[] }) {
  return (
    <ul className="town">
      {topics.map((t) => {
        const b = buildings[t.id] ?? plain
        const order = scattered(b.windows), lit = lights(t, b.windows.length)
        return (
          <li key={t.id}>
            <Link to={practiceLink(t.id)} className="town-building">
              <svg viewBox="0 0 120 97" aria-hidden>
                {b.walls}
                {b.windows.map(([x, y, w, h], i) => <rect key={i} className="t-window" data-on={on(order.indexOf(i), lit)} x={x} y={y} width={w} height={h} />)}
              </svg>
              <span className="town-label"><span>{t.name}</span><span className="tabular-nums">{t.done} of {t.total}<span className="sr-only"> done</span></span></span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
const on = (i: number, lit: number) => (i < lit ? 'true' : undefined)
