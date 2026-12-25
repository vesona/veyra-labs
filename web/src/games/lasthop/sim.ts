/**
 * Last Hop's rules. A run moves in fixed steps and draws nothing, and the same seed with the same moves gives the
 * same run. The screen reads the run and plays its events; the automatic players use the same moves a player has.
 */
import { CABLE, DEVICES, FIBER, FOES, GROWTH, HEIGHT, LANES, RACKS, SERVER, SOCKETS, START, TAP, WAVES, WIDTH,
  type Foe, type Kind, type LaneName, type Spot } from './level.ts'

export const STEP = 1 / 30
const PACKET_SPEED = 6
/** A tap waits while this many of its packets are still at its door. */
const QUEUE = 3

export type Cable = { fiber: boolean; health: number; tokens: number; load: number }
export type Built = { id: number; kind: Kind | 'tap'; x: number; y: number; level: 0 | 1; first: boolean; spent: number
  packets: number; coming: number; wait: number; rate: number; aim: number }
export type Packet = { path: number[]; i: number; t: number; to: number; stuck: boolean }
export type Enemy = { id: number; foe: Foe; lane: LaneName; d: number; health: number; full: number; slowed: number; seen: boolean; x: number; y: number }
export type Event =
  | { is: 'shot'; kind: Kind; by: number; from: Spot; to: Spot }
  | { is: 'kill'; at: Spot; foe: Foe }
  | { is: 'leak'; at: Spot; harm: number }
  | { is: 'cut'; at: Spot }
  | { is: 'income'; at: Spot }
  | { is: 'wave' | 'won' | 'lost' }

type Coming = { foe: Foe; lane: LaneName; at: number }

export type Run = {
  seed: number
  random: number
  time: number
  credits: number
  integrity: number
  /** Waves sent so far. */
  wave: number
  /** Seconds until the next wave. Undefined until the first one is called. */
  rest?: number
  /** The order of lanes in this run. */
  lanes: LaneName[]
  cables: (Cable | undefined)[]
  /** Tiles where malware cut the cable and none has been laid since. */
  cut: Set<number>
  built: Built[]
  packets: Packet[]
  enemies: Enemy[]
  coming: Coming[]
  events: Event[]
  state: 'playing' | 'won' | 'lost'
  kills: number
  early: number
  earned: number
  ids: number
}

export const index = (x: number, y: number) => y * WIDTH + x
export const spot = (i: number): Spot => ({ x: i % WIDTH, y: Math.floor(i / WIDTH) })
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT
const around = (x: number, y: number) => [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].filter(([a, b]) => inside(a, b)).map(([a, b]) => index(a, b))

// ---- the lanes

type Lane = { points: Spot[]; lengths: number[]; length: number; tiles: Set<number> }

function lay(points: Spot[]): Lane {
  const lengths = points.slice(1).map((p, i) => Math.abs(p.x - points[i].x) + Math.abs(p.y - points[i].y))
  const tiles = new Set<number>()
  points.slice(1).forEach((to, i) => {
    const from = points[i]
    for (let n = 0; n <= lengths[i]; n++) {
      const x = from.x + Math.sign(to.x - from.x) * n, y = from.y + Math.sign(to.y - from.y) * n
      if (inside(x, y)) tiles.add(index(x, y))
    }
  })
  return { points, lengths, length: lengths.reduce((a, b) => a + b, 0), tiles }
}

export const lanes: Record<LaneName, Lane> = { west: lay(LANES.west), north: lay(LANES.north), south: lay(LANES.south) }

export function along(lane: LaneName, d: number): Spot {
  const { points, lengths } = lanes[lane]
  for (let i = 0; i < lengths.length; i++) {
    if (d <= lengths[i]) {
      const by = Math.max(0, d) / lengths[i]
      return { x: points[i].x + (points[i + 1].x - points[i].x) * by, y: points[i].y + (points[i + 1].y - points[i].y) * by }
    }
    d -= lengths[i]
  }
  return points[points.length - 1]
}

const onLane = new Set(Object.values(lanes).flatMap((l) => [...l.tiles]))
const racks = new Set(RACKS.map((s) => index(s.x, s.y)))
const server = new Set(SERVER.map((s) => index(s.x, s.y)))
const sockets = new Map(SOCKETS.map((s) => [index(s.x, s.y), s.rate]))

export const isLane = (i: number) => onLane.has(i)
export const isRack = (i: number) => racks.has(i)
export const isServer = (i: number) => server.has(i)

// ---- the player's moves. Each returns false, or a reason, when it cannot be done.

/** A number from 0 to 1 that depends only on the run so far. */
function roll(run: Run) {
  let t = (run.random = (run.random + 0x6d2b79f5) | 0)
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export function start(seed: number): Run {
  const run: Run = {
    seed, random: seed | 0, time: 0, credits: START.credits, integrity: START.integrity, wave: 0, lanes: ['west', 'north', 'south'],
    cables: Array(WIDTH * HEIGHT).fill(undefined), cut: new Set(), built: [], packets: [], enemies: [], coming: [], events: [], state: 'playing',
    kills: 0, early: 0, earned: 0, ids: 1,
  }
  if (roll(run) < 0.5) run.lanes = ['west', 'south', 'north']
  return run
}

export const builtAt = (run: Run, i: number) => run.built.find((b) => index(b.x, b.y) === i)

export function canCable(run: Run, i: number) {
  return !racks.has(i) && !server.has(i) && !sockets.has(i) && !builtAt(run, i)
}

export function addCable(run: Run, i: number) {
  if (run.state !== 'playing' || run.cables[i] || !canCable(run, i) || run.credits < CABLE.cost) return false
  run.credits -= CABLE.cost
  run.cut.delete(i)
  run.cables[i] = { fiber: false, health: CABLE.health, tokens: 1, load: 0 }
  return true
}

export function addFiber(run: Run, i: number) {
  const cable = run.cables[i]
  if (run.state !== 'playing' || !cable || cable.fiber || run.credits < FIBER.cost) return false
  run.credits -= FIBER.cost
  run.cables[i] = { fiber: true, health: FIBER.health, tokens: 1, load: cable.load }
  return true
}

export function canBuild(run: Run, kind: Kind | 'tap', i: number) {
  if (run.state !== 'playing' || builtAt(run, i)) return false
  if (kind === 'tap') return sockets.has(i)
  return !onLane.has(i) && !racks.has(i) && !server.has(i) && !sockets.has(i) && !run.cables[i]
}

export function build(run: Run, kind: Kind | 'tap', i: number) {
  const cost = kind === 'tap' ? TAP.cost : DEVICES[kind].cost
  if (!canBuild(run, kind, i) || run.credits < cost) return false
  run.credits -= cost
  run.built.push({ id: run.ids++, kind, ...spot(i), level: 0, first: false, spent: cost, packets: 0, coming: 0, wait: 0, rate: sockets.get(i) ?? 0, aim: 0 })
  return true
}

export const upgradeCost = (b: Built) => (b.kind === 'tap' ? TAP.upgrade : DEVICES[b.kind].upgrade)

export function upgrade(run: Run, b: Built) {
  if (run.state !== 'playing' || b.level || run.credits < upgradeCost(b)) return false
  run.credits -= upgradeCost(b)
  b.spent += upgradeCost(b)
  b.level = 1
  if (b.kind === 'tap') b.rate *= TAP.faster
  return true
}

/** Whether a device gets packets before the others. */
export function prefer(b: Built) {
  b.first = !b.first
}

/** Takes away what stands on a tile, or else the cable there, and pays most of it back. */
export function remove(run: Run, i: number) {
  if (run.state !== 'playing') return false
  const b = builtAt(run, i)
  if (b) {
    run.credits += Math.floor(b.spent * 0.75)
    run.built.splice(run.built.indexOf(b), 1)
    return true
  }
  const cable = run.cables[i]
  if (!cable) return false
  run.credits += cable.fiber ? 5 : 1
  run.cables[i] = undefined
  return true
}

/** Whether there is a next wave to send now. */
export const canCall = (run: Run) => run.state === 'playing' && run.wave < WAVES.length && !run.coming.length

/** Sends the next wave. Calling it before its time pays a credit for every second saved. */
export function call(run: Run) {
  if (!canCall(run)) return false
  const saved = run.wave ? Math.floor(run.rest ?? 0) : 0
  run.credits += saved
  run.early += saved
  for (const g of WAVES[run.wave]) {
    for (let n = 0; n < g.count; n++) {
      run.coming.push({ foe: g.foe, lane: run.lanes[g.lane], at: run.time + (g.after ?? 0) + n * g.gap + roll(run) * g.gap * 0.4 })
    }
  }
  run.coming.sort((a, b) => a.at - b.at)
  run.wave++
  run.rest = START.rest
  run.events.push({ is: 'wave' })
  return true
}

// ---- the network

/** The cable tiles a tap or device touches. */
export const ports = (run: Run, s: Spot) => around(s.x, s.y).filter((i) => run.cables[i])

/** The cable tiles that a tap already feeds. A device has to touch one of these. */
export function fed(run: Run) {
  const seen = new Set(run.built.filter((b) => b.kind === 'tap').flatMap((b) => ports(run, b)))
  for (const i of seen) for (const next of around(i % WIDTH, Math.floor(i / WIDTH))) if (run.cables[next]) seen.add(next)
  return seen
}

/** The quickest way through the cable from one place to the nearest of the goals. Busy tiles count as longer. */
function routes(run: Run, from: number[]) {
  const cost = new Map<number, number>(), back = new Map<number, number>()
  const open: [number, number][] = []
  for (const i of from) { cost.set(i, 1); open.push([1, i]) }
  while (open.length) {
    let best = 0
    for (let n = 1; n < open.length; n++) if (open[n][0] < open[best][0]) best = n
    const [c, i] = open[best]
    open[best] = open[open.length - 1]
    open.pop()
    if (c > cost.get(i)!) continue
    for (const next of around(i % WIDTH, Math.floor(i / WIDTH))) {
      const cable = run.cables[next]
      if (!cable) continue
      const step = 1 + (cable.load / (cable.fiber ? FIBER.rate : CABLE.rate)) * 3
      if (c + step < (cost.get(next) ?? Infinity)) {
        cost.set(next, c + step)
        back.set(next, i)
        open.push([c + step, next])
      }
    }
  }
  return { cost, back }
}

const hunger = (b: Built) => (b.packets + b.coming) / DEVICES[b.kind as Kind].holds

/** Sends one packet from a tap: to the hungriest device it reaches, or else to the server. */
function send(run: Run, tap: Built) {
  const from = ports(run, tap)
  if (!from.length) return false
  const { cost, back } = routes(run, from)
  const reach = (tiles: number[]) => tiles.filter((i) => cost.has(i)).sort((a, b) => cost.get(a)! - cost.get(b)!)[0]
  let to = 0, end: number | undefined
  const wanting = run.built
    .filter((b) => b.kind !== 'tap' && b.packets + b.coming < DEVICES[b.kind].holds)
    .sort((a, b) => Number(b.first) - Number(a.first) || hunger(a) - hunger(b) || a.id - b.id)
  for (const b of wanting) {
    end = reach(ports(run, b))
    if (end !== undefined) { to = b.id; b.coming++; break }
  }
  end ??= reach(SERVER.flatMap((s) => around(s.x, s.y)).filter((i) => run.cables[i]))
  if (end === undefined) return false
  const path = [end]
  while (back.has(path[0])) path.unshift(back.get(path[0])!)
  const door = index(tap.x, tap.y)
  if (run.packets.filter((p) => p.i === 0 && p.path[0] === door).length >= QUEUE) {
    if (to) run.built.find((b) => b.id === to)!.coming--
    return false
  }
  run.packets.push({ path: [door, ...path], i: 0, t: 0, to, stuck: false })
  return true
}

function drop(run: Run, p: Packet) {
  const b = p.to && run.built.find((b) => b.id === p.to)
  if (b) b.coming--
}

function movePackets(run: Run) {
  for (const cable of run.cables) {
    if (!cable) continue
    cable.tokens = Math.min(1, cable.tokens + (cable.fiber ? FIBER.rate : CABLE.rate) * STEP)
    cable.load *= 1 - STEP / 1.5
  }
  const left: Packet[] = []
  for (const p of run.packets) {
    const next = p.path[p.i + 1]
    if (next !== undefined) {
      const cable = run.cables[next]
      if (!cable) { drop(run, p); continue }
      // A packet enters the next tile only when that cable has room for it.
      if (p.t === 0) {
        if (cable.tokens < 1) { p.stuck = true; cable.load += STEP; left.push(p); continue }
        cable.tokens--
        cable.load += 0.67
      }
    }
    p.stuck = false
    p.t += PACKET_SPEED * STEP
    if (p.t < 1) { left.push(p); continue }
    p.t = 0
    p.i++
    if (p.i < p.path.length - 1) { left.push(p); continue }
    // At the last cable tile: into the device, or into the server.
    if (p.to) {
      const b = run.built.find((b) => b.id === p.to)
      if (b) { b.coming--; b.packets++ }
    } else {
      run.credits++
      run.earned++
      run.events.push({ is: 'income', at: spot(p.path[p.i]) })
    }
  }
  run.packets = left
}

// ---- the fight

const near = (a: Spot, b: Spot, range: number) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= range * range
const left = (e: Enemy) => lanes[e.lane].length - e.d

function spawn(run: Run, c: Coming) {
  const health = FOES[c.foe].health * (1 + GROWTH * (run.wave - 1))
  const e: Enemy = { id: run.ids++, foe: c.foe, lane: c.lane, d: 0, health, full: health, slowed: 0, seen: c.foe !== 'rootkit', ...along(c.lane, 0) }
  run.enemies.push(e)
  return e
}

function moveEnemies(run: Run) {
  for (const e of run.enemies) {
    e.d += FOES[e.foe].speed * (1 - e.slowed) * STEP
    Object.assign(e, along(e.lane, e.d))
    e.slowed = 0
    e.seen = e.foe !== 'rootkit'
    if (e.foe === 'sniffer') {
      const x = Math.round(e.x), y = Math.round(e.y), cable = inside(x, y) ? run.cables[index(x, y)] : undefined
      if (cable && (cable.health -= STEP * 2.5) <= 0) {
        run.cables[index(x, y)] = undefined
        run.cut.add(index(x, y))
        run.events.push({ is: 'cut', at: { x, y } })
      }
    }
  }
  run.enemies = run.enemies.filter((e) => {
    if (e.d < lanes[e.lane].length) return true
    const harm = FOES[e.foe].harm
    run.integrity = Math.max(0, run.integrity - harm)
    run.events.push({ is: 'leak', at: { x: e.x, y: e.y }, harm })
    return false
  })
}

function defend(run: Run) {
  // Scanners and limiters act first, so that a shot in the same step sees what they found.
  const devices = run.built.filter((b) => b.kind !== 'tap').sort((a, b) => Number(a.kind === 'firewall') - Number(b.kind === 'firewall'))
  for (const b of devices) {
    const kind = b.kind as Kind, d = DEVICES[kind], range = d.range[b.level]
    b.wait = Math.max(0, b.wait - STEP)
    if (kind === 'scanner' && b.packets > 0) for (const e of run.enemies) if (near(b, e, range)) e.seen = true
    if (kind === 'limiter') {
      const slow = run.enemies.filter((e) => near(b, e, range))
      if (!slow.length || b.packets <= 0) continue
      b.packets = Math.max(0, b.packets - d.uses * STEP)
      for (const e of slow) e.slowed = Math.max(e.slowed, d.slow[b.level] * (e.foe === 'zeroday' ? 0.4 : 1))
      continue
    }
    if (b.wait > 0 || b.packets < d.uses) continue
    const targets = run.enemies.filter((e) => e.seen && e.health > 0 && near(b, e, range))
    if (!targets.length) continue
    // A firewall stops whatever is nearest the server, a scanner goes for the toughest.
    const e = targets.reduce((a, c) => (kind === 'scanner' ? c.health > a.health : left(c) < left(a)) ? c : a)
    e.health -= d.damage[b.level]
    b.packets -= d.uses
    b.wait = d.every
    b.aim = Math.atan2(e.y - b.y, e.x - b.x)
    run.events.push({ is: 'shot', kind, by: b.id, from: { x: b.x, y: b.y }, to: { x: e.x, y: e.y } })
  }
  const dead = run.enemies.filter((e) => e.health <= 0)
  if (!dead.length) return
  run.enemies = run.enemies.filter((e) => e.health > 0)
  for (const e of dead) {
    run.kills++
    run.credits += FOES[e.foe].pays
    run.events.push({ is: 'kill', at: { x: e.x, y: e.y }, foe: e.foe })
    // The zero-day comes apart into bots where it falls.
    if (e.foe === 'zeroday') {
      for (let n = 0; n < 12; n++) {
        const bot = spawn(run, { foe: 'bot', lane: e.lane, at: run.time })
        bot.d = Math.max(0, e.d - n * 0.18)
        Object.assign(bot, along(bot.lane, bot.d))
      }
    }
  }
}

/** Moves the run on by one fixed step. */
export function step(run: Run) {
  if (run.state !== 'playing') return
  run.time += STEP
  if (run.rest !== undefined && !run.coming.length && run.wave < WAVES.length) {
    run.rest -= STEP
    if (run.rest <= 0) { run.rest = 0; call(run) }
  }
  while (run.coming.length && run.coming[0].at <= run.time) spawn(run, run.coming.shift()!)
  for (const tap of run.built) {
    if (tap.kind !== 'tap') continue
    tap.wait -= STEP
    if (tap.wait <= 0 && send(run, tap)) tap.wait += 1 / tap.rate
    tap.wait = Math.max(tap.wait, 0)
  }
  movePackets(run)
  moveEnemies(run)
  defend(run)
  if (run.integrity <= 0) { run.state = 'lost'; run.events.push({ is: 'lost' }) }
  else if (run.wave === WAVES.length && !run.coming.length && !run.enemies.length) { run.state = 'won'; run.events.push({ is: 'won' }) }
}

export const score = (run: Run) =>
  run.state === 'won' ? run.integrity * 100 + run.kills * 5 + run.early * 4 + Math.floor(run.credits) : run.kills * 5 + (run.wave - 1) * 50

/** What the next wave brings, by lane. */
export function preview(run: Run, wave = run.wave) {
  return (WAVES[wave] ?? []).map((g) => ({ foe: g.foe, count: g.count, lane: run.lanes[g.lane] }))
}
