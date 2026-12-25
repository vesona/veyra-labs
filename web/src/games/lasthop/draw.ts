/**
 * The picture of a run. Everything is drawn here with lines and shapes, in the desktop's colours. Positions are moved
 * on by the part of a step that has passed, so that it is smooth at any screen rate.
 */
import { DEVICES, FOES, HEIGHT, RACKS, SERVER, SOCKETS, WAVES, WIDTH, type Foe, type Kind, type LaneName } from './level.ts'
import { along, fed, index, lanes, ports, preview, spot, STEP, type Run } from './sim.ts'
import type { Effects } from './effects.ts'

export type Colors = { floor: string; face: string; alt: string; line: string; ink: string; dim: string; accent: string; danger: string }

/** Malware keeps its own muted colours, and each also has its own shape. */
export const FOE_COLORS: Record<Foe, string> = { worm: '#c25a4a', bot: '#c98a3c', ransom: '#a8456a', rootkit: '#8a68b8', sniffer: '#b39b32', zeroday: '#b3362b' }

export type View = { tile: number; tool?: string; over?: number; selected?: number; fits: boolean }

type Pen = CanvasRenderingContext2D

const rounded = (pen: Pen, x: number, y: number, w: number, h: number, r: number) => { pen.beginPath(); pen.roundRect(x, y, w, h, r) }
const disc = (pen: Pen, x: number, y: number, r: number) => { pen.beginPath(); pen.arc(x, y, r, 0, Math.PI * 2) }
const path = (pen: Pen, points: [number, number][], closed = true) => {
  pen.beginPath()
  points.forEach(([x, y], n) => (n ? pen.lineTo(x, y) : pen.moveTo(x, y)))
  if (closed) pen.closePath()
}
const sides = (pen: Pen, x: number, y: number, r: number, n: number, turn = 0) =>
  path(pen, Array.from({ length: n }, (_, i) => [x + Math.cos(turn + (i / n) * Math.PI * 2) * r, y + Math.sin(turn + (i / n) * Math.PI * 2) * r] as [number, number]))

/** The floor changes only with the size and the colours, so it is drawn once and copied. */
export function drawFloor(pen: Pen, t: number, c: Colors) {
  pen.fillStyle = c.floor
  pen.fillRect(0, 0, WIDTH * t, HEIGHT * t)
  pen.fillStyle = c.line
  pen.globalAlpha = 0.6
  for (let y = 1; y < HEIGHT; y++) for (let x = 1; x < WIDTH; x++) pen.fillRect(x * t - 1, y * t - 1, 2, 2)
  pen.globalAlpha = 1

  // The lanes: a sunken channel with marks that point the way.
  pen.lineCap = 'butt'
  pen.lineJoin = 'round'
  for (const lane of Object.values(lanes)) {
    path(pen, lane.points.map((p) => [(p.x + 0.5) * t, (p.y + 0.5) * t]), false)
    pen.strokeStyle = c.line
    pen.lineWidth = t * 0.92
    pen.stroke()
  }
  for (const lane of Object.values(lanes)) {
    path(pen, lane.points.map((p) => [(p.x + 0.5) * t, (p.y + 0.5) * t]), false)
    pen.strokeStyle = c.alt
    pen.lineWidth = t * 0.8
    pen.stroke()
  }
  pen.strokeStyle = c.dim
  pen.globalAlpha = 0.35
  pen.lineWidth = Math.max(1, t * 0.06)
  pen.lineCap = 'round'
  for (const name of Object.keys(lanes) as LaneName[]) {
    for (let d = 2; d < lanes[name].length - 2; d += 3) {
      const at = along(name, d), to = along(name, d + 0.1), angle = Math.atan2(to.y - at.y, to.x - at.x)
      pen.save()
      pen.translate((at.x + 0.5) * t, (at.y + 0.5) * t)
      pen.rotate(angle)
      path(pen, [[-t * 0.08, -t * 0.14], [t * 0.08, 0], [-t * 0.08, t * 0.14]], false)
      pen.stroke()
      pen.restore()
    }
  }
  pen.globalAlpha = 1

  for (const r of RACKS) {
    pen.fillStyle = c.face
    pen.strokeStyle = c.line
    pen.lineWidth = 1
    rounded(pen, r.x * t + t * 0.1, r.y * t + t * 0.05, t * 0.8, t * 0.9, t * 0.08)
    pen.fill()
    pen.stroke()
    pen.fillStyle = c.dim
    pen.globalAlpha = 0.45
    for (let n = 0; n < 4; n++) pen.fillRect(r.x * t + t * 0.2, r.y * t + t * (0.18 + n * 0.19), t * 0.6, Math.max(1, t * 0.06))
    pen.globalAlpha = 1
  }
  // Sockets for taps: a ring, with a second one for the faster ones.
  for (const s of SOCKETS) {
    const x = (s.x + 0.5) * t, y = (s.y + 0.5) * t
    pen.strokeStyle = c.accent
    pen.lineWidth = Math.max(1, t * 0.07)
    pen.setLineDash([t * 0.14, t * 0.1])
    disc(pen, x, y, t * 0.36)
    pen.stroke()
    pen.setLineDash([])
    pen.fillStyle = c.accent
    const pips = s.rate >= 3 ? 3 : s.rate >= 2 ? 2 : 1
    for (let n = 0; n < pips; n++) { disc(pen, x + (n - (pips - 1) / 2) * t * 0.17, y, t * 0.055); pen.fill() }
  }
}

const center = (i: number, t: number): [number, number] => [((i % WIDTH) + 0.5) * t, (Math.floor(i / WIDTH) + 0.5) * t]

function drawCables(pen: Pen, run: Run, t: number, c: Colors) {
  const next = (i: number) => [i % WIDTH < WIDTH - 1 ? i + 1 : -1, i + WIDTH < WIDTH * HEIGHT ? i + WIDTH : -1]
  // Ends reach into whatever they plug into.
  const plugs: [number, number, boolean][] = []
  for (const b of run.built) for (const i of ports(run, b)) plugs.push([i, index(b.x, b.y), run.cables[i]!.fiber])
  for (const s of SERVER) {
    const to = index(s.x, s.y)
    for (const i of ports(run, s)) plugs.push([i, to, run.cables[i]!.fiber])
  }
  const links: [number, number, boolean, number][] = plugs.map(([a, b, fiber]) => [a, b, fiber, 0])
  run.cables.forEach((cable, i) => {
    if (!cable) return
    for (const j of next(i)) {
      const other = j >= 0 && run.cables[j]
      if (other) links.push([i, j, cable.fiber && other.fiber, Math.max(cable.load / (cable.fiber ? 11 : 4), other.load / (other.fiber ? 11 : 4))])
    }
  })
  pen.lineCap = 'round'
  const stroke = (a: number, b: number) => { pen.beginPath(); pen.moveTo(...center(a, t)); pen.lineTo(...center(b, t)); pen.stroke() }
  for (const pass of [0, 1]) {
    for (const [a, b, fiber, load] of links) {
      pen.strokeStyle = pass === 0 ? c.floor : load > 0.85 ? '#c98a3c' : fiber ? c.accent : c.dim
      pen.lineWidth = t * (fiber ? 0.24 : 0.16) + (pass === 0 ? 3 : 0)
      stroke(a, b)
    }
  }
  run.cables.forEach((cable, i) => {
    if (!cable) return
    const [x, y] = center(i, t)
    pen.fillStyle = cable.fiber ? c.accent : c.dim
    disc(pen, x, y, t * (cable.fiber ? 0.13 : 0.09))
    pen.fill()
    // A chewed cable shows it.
    if (cable.health < (cable.fiber ? 2.5 : 1) - 0.05) { pen.strokeStyle = c.danger; pen.lineWidth = 2; disc(pen, x, y, t * 0.24); pen.stroke() }
  })
}

function drawPackets(pen: Pen, run: Run, t: number, c: Colors, ahead: number) {
  for (const p of run.packets) {
    const from = center(p.path[p.i], t), to = p.path[p.i + 1] === undefined ? from : center(p.path[p.i + 1], t)
    const by = p.stuck ? 0 : Math.min(1, p.t + 6 * ahead * STEP)
    const x = from[0] + (to[0] - from[0]) * by, y = from[1] + (to[1] - from[1]) * by
    pen.fillStyle = p.stuck ? '#c98a3c' : p.to ? c.ink : c.accent
    pen.strokeStyle = c.floor
    pen.lineWidth = 1.5
    rounded(pen, x - t * 0.14, y - t * 0.14, t * 0.28, t * 0.28, t * 0.07)
    pen.stroke()
    pen.fill()
  }
}

/** One device, as it stands on the floor or in the toolbar. */
export function drawDevice(pen: Pen, kind: Kind | 'tap', x: number, y: number, t: number, c: Colors, aim = -Math.PI / 2, level = 0) {
  pen.save()
  pen.translate(x, y)
  pen.lineJoin = 'round'
  pen.lineCap = 'round'
  pen.fillStyle = c.face
  pen.strokeStyle = c.ink
  pen.lineWidth = Math.max(1, t * 0.06)
  if (kind === 'tap') {
    disc(pen, 0, 0, t * 0.4); pen.fill(); pen.stroke()
    pen.fillStyle = c.accent
    disc(pen, 0, 0, t * 0.2); pen.fill()
    pen.fillStyle = c.face
    path(pen, [[-t * 0.08, t * 0.03], [0, -t * 0.11], [t * 0.08, t * 0.03]]); pen.fill()
  } else {
    rounded(pen, -t * 0.4, -t * 0.4, t * 0.8, t * 0.8, t * 0.14); pen.fill(); pen.stroke()
    pen.fillStyle = c.accent
    if (kind === 'firewall') {
      pen.rotate(aim)
      pen.fillRect(0, -t * 0.08, t * 0.42, t * 0.16)
      disc(pen, 0, 0, t * 0.2); pen.fill()
    } else if (kind === 'scanner') {
      pen.rotate(aim)
      pen.strokeStyle = c.accent
      pen.lineWidth = t * 0.09
      pen.beginPath(); pen.arc(-t * 0.02, 0, t * 0.26, -1.1, 1.1); pen.stroke()
      pen.beginPath(); pen.moveTo(-t * 0.02, 0); pen.lineTo(t * 0.3, 0); pen.stroke()
      disc(pen, -t * 0.02, 0, t * 0.11); pen.fill()
    } else {
      pen.strokeStyle = c.accent
      pen.lineWidth = t * 0.09
      for (const n of [-1, 0, 1]) { pen.beginPath(); pen.moveTo(-t * 0.22, n * t * 0.16); pen.lineTo(t * (0.22 - Math.abs(n) * 0.14), n * t * 0.16); pen.stroke() }
    }
  }
  pen.restore()
  if (level) {
    pen.fillStyle = c.ink
    for (const n of [-1, 1]) { disc(pen, x + n * t * 0.1, y + t * 0.3, t * 0.05); pen.fill() }
  }
}

export function drawFoe(pen: Pen, foe: Foe, x: number, y: number, t: number, turn: number, c: Colors) {
  const r = FOES[foe].size * t
  pen.fillStyle = FOE_COLORS[foe]
  pen.strokeStyle = c.floor
  pen.lineWidth = 1.5
  if (foe === 'worm') {
    for (const n of [2, 1, 0]) {
      disc(pen, x - Math.cos(turn) * n * r * 0.9, y - Math.sin(turn) * n * r * 0.9, r * (1 - n * 0.18))
      pen.fill(); pen.stroke()
    }
    return
  }
  if (foe === 'bot') sides(pen, x, y, r * 1.3, 3, turn)
  else if (foe === 'ransom') rounded(pen, x - r, y - r * 0.7, r * 2, r * 1.6, r * 0.3)
  else if (foe === 'rootkit') sides(pen, x, y, r * 1.15, 6, turn)
  else if (foe === 'sniffer') sides(pen, x, y, r * 1.2, 4, turn)
  else sides(pen, x, y, r, 8, turn * 0.3)
  pen.fill()
  pen.stroke()
  pen.fillStyle = pen.strokeStyle = c.floor
  if (foe === 'ransom') {
    pen.lineWidth = r * 0.22
    pen.beginPath(); pen.arc(x, y - r * 0.05, r * 0.34, Math.PI, 0); pen.stroke()
    pen.fillRect(x - r * 0.48, y - r * 0.05, r * 0.96, r * 0.66)
  } else if (foe === 'rootkit' || foe === 'sniffer' || foe === 'zeroday') {
    disc(pen, x, y, r * 0.28); pen.fill()
  }
}

/** Draws one frame over a floor that was drawn before. `ahead` is the part of a step since the last one, 0 to 1. */
export function draw(pen: Pen, floor: CanvasImageSource, run: Run, view: View, c: Colors, effects: Effects, ahead: number, clock: number) {
  const t = view.tile
  pen.drawImage(floor, 0, 0, WIDTH * t, HEIGHT * t)

  // Where the next wave comes in.
  if (run.wave < WAVES.length && !run.coming.length && run.state === 'playing') {
    for (const lane of new Set(preview(run).map((p) => p.lane))) {
      const at = along(lane, 1.2)
      pen.strokeStyle = c.danger
      pen.lineWidth = Math.max(1.5, t * 0.08)
      pen.globalAlpha = 0.55 + Math.sin(clock / 260) * 0.35
      disc(pen, (at.x + 0.5) * t, (at.y + 0.5) * t, t * 0.55)
      pen.stroke()
      pen.globalAlpha = 1
    }
  }

  for (const i of run.cut) {
    const [x, y] = center(i, t)
    pen.strokeStyle = c.danger
    pen.globalAlpha = 0.75
    pen.lineWidth = Math.max(1.5, t * 0.07)
    pen.beginPath()
    for (const turn of [-1, 1]) { pen.moveTo(x - t * 0.16, y - t * 0.16 * turn); pen.lineTo(x + t * 0.16, y + t * 0.16 * turn) }
    pen.stroke()
    pen.globalAlpha = 1
  }
  drawCables(pen, run, t, c)
  drawPackets(pen, run, t, c, ahead)

  // The server: a rack of its own, with a light for every part of its integrity left.
  const sx = 21 * t, sy = 6 * t
  pen.fillStyle = c.face
  pen.strokeStyle = run.integrity > 6 ? c.ink : c.danger
  pen.lineWidth = Math.max(1.5, t * 0.08)
  rounded(pen, sx + 2, sy + 2, t * 2 - 4, t * 3 - 4, t * 0.18)
  pen.fill()
  if (effects.hurt > 0) { pen.fillStyle = c.danger; pen.globalAlpha = effects.hurt * 0.55; pen.fill(); pen.globalAlpha = 1 }
  pen.stroke()
  for (let n = 0; n < 20; n++) {
    pen.fillStyle = n < run.integrity ? (run.integrity > 6 ? c.accent : c.danger) : c.line
    pen.fillRect(sx + t * 0.3 + (n % 4) * t * 0.38, sy + t * 0.35 + Math.floor(n / 4) * t * 0.5, t * 0.24, t * 0.3)
  }

  const supplied = fed(run)
  for (const b of run.built) {
    const x = (b.x + 0.5) * t, y = (b.y + 0.5) * t
    const pose = effects.pose(b.id, b.aim)
    pen.save()
    pen.translate(x, y)
    pen.scale(pose.size, pose.size)
    drawDevice(pen, b.kind, 0, 0, t, c, b.kind === 'tap' ? 0 : pose.aim, b.level)
    pen.restore()
    if (b.first) { pen.fillStyle = c.accent; path(pen, [[x + t * 0.16, y - t * 0.46], [x + t * 0.46, y - t * 0.46], [x + t * 0.46, y - t * 0.16]]); pen.fill() }
    const plugged = b.kind === 'tap' ? ports(run, b).length > 0 : ports(run, b).some((i) => supplied.has(i))
    if (!plugged) {
      // No cable from a tap reaches it.
      pen.fillStyle = c.danger
      disc(pen, x - t * 0.32, y - t * 0.32, t * 0.17); pen.fill()
      pen.fillStyle = c.floor
      pen.fillRect(x - t * 0.345, y - t * 0.42, t * 0.05, t * 0.12)
      pen.fillRect(x - t * 0.345, y - t * 0.26, t * 0.05, t * 0.05)
    } else if (b.kind !== 'tap') {
      // How many packets it holds.
      const full = b.packets / DEVICES[b.kind].holds
      pen.fillStyle = c.line
      pen.fillRect(x - t * 0.36, y + t * 0.38, t * 0.72, Math.max(2, t * 0.08))
      pen.fillStyle = full < 0.17 ? c.danger : c.accent
      pen.fillRect(x - t * 0.36, y + t * 0.38, t * 0.72 * Math.min(1, full), Math.max(2, t * 0.08))
    }
    if (b.kind === 'limiter' && b.packets > 0.05) {
      pen.strokeStyle = c.accent
      pen.globalAlpha = 0.14 + Math.sin(clock / 400) * 0.06
      pen.lineWidth = 2
      disc(pen, x, y, DEVICES.limiter.range[b.level] * t)
      pen.stroke()
      pen.globalAlpha = 1
    }
  }

  for (const e of run.enemies) {
    const d = e.d + FOES[e.foe].speed * ahead * STEP
    const at = along(e.lane, d), to = along(e.lane, d + 0.05)
    const x = (at.x + 0.5) * t, y = (at.y + 0.5) * t
    // It fades in at the edge.
    pen.globalAlpha = (e.seen ? 1 : 0.16) * Math.min(1, 0.2 + e.d / 1.5)
    drawFoe(pen, e.foe, x, y, t, Math.atan2(to.y - at.y, to.x - at.x) || 0, c)
    pen.globalAlpha = 1
    if (e.seen && e.health < e.full) {
      const w = t * Math.max(0.6, FOES[e.foe].size * 2)
      pen.fillStyle = c.floor
      pen.fillRect(x - w / 2 - 1, y - t * 0.52 - 1, w + 2, 5)
      pen.fillStyle = c.danger
      pen.fillRect(x - w / 2, y - t * 0.52, w * Math.max(0, e.health / e.full), 3)
    }
  }

  effects.draw(pen, t, c)

  // What the chosen tool would do on the tile under the pointer, and the reach of what is selected.
  const reach = (x: number, y: number, r: number, color: string) => {
    disc(pen, x, y, r * t)
    pen.fillStyle = color
    pen.globalAlpha = 0.09
    pen.fill()
    pen.globalAlpha = 0.7
    pen.strokeStyle = color
    pen.lineWidth = 1.5
    pen.stroke()
    pen.globalAlpha = 1
  }
  const chosen = run.built.find((b) => b.id === view.selected)
  if (chosen) {
    if (chosen.kind !== 'tap') reach((chosen.x + 0.5) * t, (chosen.y + 0.5) * t, DEVICES[chosen.kind].range[chosen.level], c.accent)
    pen.strokeStyle = c.accent
    pen.lineWidth = 2
    rounded(pen, chosen.x * t + 1, chosen.y * t + 1, t - 2, t - 2, t * 0.16)
    pen.stroke()
  }
  const taken = run.built.some((b) => index(b.x, b.y) === view.over)
  if (view.over !== undefined && view.tool && (!taken || view.tool === 'remove')) {
    const s = spot(view.over), x = (s.x + 0.5) * t, y = (s.y + 0.5) * t, color = view.fits ? c.accent : c.danger
    if (view.tool === 'firewall' || view.tool === 'scanner' || view.tool === 'limiter') {
      reach(x, y, DEVICES[view.tool].range[0], color)
      pen.globalAlpha = 0.6
      drawDevice(pen, view.tool, x, y, t, c)
      pen.globalAlpha = 1
    }
    pen.strokeStyle = color
    pen.lineWidth = 2
    rounded(pen, s.x * t + 1, s.y * t + 1, t - 2, t - 2, t * 0.16)
    pen.stroke()
  }
}
