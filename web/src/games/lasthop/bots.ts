/**
 * Automatic players, used to test the balance without a screen. They make only the moves a player can make. Each has
 * a shopping list it follows in order, picks the spot that watches the most lane, lays cable to it and repairs what
 * sniffers cut.
 */
import { CABLE, DEVICES, HEIGHT, SERVER, SOCKETS, TAP, WIDTH, type Kind, type LaneName } from './level.ts'
import { addCable, addFiber, build, builtAt, call, canBuild, canCable, canCall, fed, index, lanes, preview, spot, start, step, STEP, upgrade, upgradeCost, type Run } from './sim.ts'

/** `tap3` is the fourth socket. `up:firewall` upgrades the first one not yet upgraded. `fiber` widens the busiest cable. */
export type Want = `tap${number}` | Kind | `up:${Kind | 'tap'}` | 'fiber'
export type Plan = { name: string; wants: Want[]; then: Want[]; early?: boolean; atServer?: boolean }

const around = (i: number) => { const { x, y } = spot(i); return [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].filter(([a, b]) => a >= 0 && b >= 0 && a < WIDTH && b < HEIGHT).map(([a, b]) => index(a, b)) }

const doors = new Set(SERVER.flatMap((s) => around(index(s.x, s.y))))

/** The cable to lay so that `to` touches one of the goals. */
function wire(run: Run, to: number, goals: Set<number>): number[] | undefined {
  const from = new Map<number, number>(), queue: number[] = []
  for (const i of around(to)) if (canCable(run, i)) { from.set(i, -1); queue.push(i) }
  for (let n = 0; n < queue.length; n++) {
    const i = queue[n]
    if (goals.has(i)) {
      const path = []
      for (let at = i; at !== -1; at = from.get(at)!) if (!run.cables[at]) path.push(at)
      return path
    }
    for (const next of around(i)) {
      if (from.has(next) || !canCable(run, next)) continue
      from.set(next, i)
      queue.push(next)
    }
  }
}

function watched(i: number, range: number, lane: LaneName) {
  const { x, y } = spot(i)
  let n = 0
  for (const t of lanes[lane].tiles) { const s = spot(t); if ((s.x - x) ** 2 + (s.y - y) ** 2 <= range * range) n++ }
  return n
}

/** The best tile for a device: it watches much lane, above all a lane that is coming and is still little watched. */
function choose(run: Run, kind: Kind, atServer: boolean) {
  const net = fed(run)
  const range = DEVICES[kind].range[0]
  const coming = new Set([...preview(run).map((p) => p.lane), ...run.enemies.map((e) => e.lane), ...(run.wave > 3 ? run.lanes : [run.lanes[0]])])
  const guard = (lane: LaneName) => run.built.filter((b) => b.kind !== 'tap' && watched(index(b.x, b.y), DEVICES[b.kind].range[b.level], lane) > 1).length
  let best: { i: number; path: number[]; worth: number } | undefined
  for (let i = 0; i < WIDTH * HEIGHT; i++) {
    if (!canBuild(run, kind, i)) continue
    let worth = 0
    for (const lane of coming) worth += watched(i, range, lane) / (1 + guard(lane) * 0.6)
    if (atServer) worth = (worth ? 1 : 0) + (spot(i).x >= 18 ? 100 + spot(i).x : 0) + worth * 0.1
    if (best && worth <= best.worth) continue
    const path = wire(run, i, net)
    if (!path || path.includes(i)) continue
    worth -= path.length * 0.12
    if (!best || worth > best.worth) best = { i, path, worth }
  }
  return best
}

export function player(plan: Plan) {
  const laid = new Set<number>(), fibers = new Set<number>()
  let next = 0, wait = 0
  const lay = (run: Run, path: number[]) => { for (const i of path) { addCable(run, i); laid.add(i) } }

  /** True when the want is done, or can never be. */
  function get(run: Run, want: Want): boolean {
    if (want === 'fiber') {
      const busy = [...laid].filter((i) => run.cables[i] && !run.cables[i]!.fiber).sort((a, b) => run.cables[b]!.load - run.cables[a]!.load).slice(0, 8)
      if (run.credits < busy.length * 6) return false
      for (const i of busy) { addFiber(run, i); fibers.add(i) }
      return true
    }
    if (want.startsWith('up:')) {
      const b = run.built.find((b) => b.kind === want.slice(3) && !b.level)
      return !b || (run.credits >= upgradeCost(b) && upgrade(run, b))
    }
    if (want.startsWith('tap')) {
      const i = index(SOCKETS[Number(want.slice(3))].x, SOCKETS[Number(want.slice(3))].y)
      if (builtAt(run, i)) return true
      const net = fed(run)
      const path = wire(run, i, net.size ? net : doors)
      if (!path) return true
      if (run.credits < TAP.cost + path.length * CABLE.cost) return false
      build(run, 'tap', i)
      lay(run, path)
      return true
    }
    const found = choose(run, want as Kind, !!plan.atServer)
    if (!found) return true
    if (run.credits < DEVICES[want as Kind].cost + found.path.length * CABLE.cost) return false
    lay(run, found.path)
    build(run, want as Kind, found.i)
    return true
  }

  return (run: Run) => {
    if ((wait -= STEP) > 0) return
    wait = 0.5
    for (const i of laid) {
      if (!run.cables[i]) addCable(run, i)
      else if (fibers.has(i)) addFiber(run, i)
    }
    for (let n = 0; n < 4; n++) {
      const want = next < plan.wants.length ? plan.wants[next] : plan.then[(next - plan.wants.length) % plan.then.length]
      if (!want || !get(run, want)) break
      next++
    }
    // The first wave is called once something is standing. Eager players call whenever the lanes are clear.
    if (canCall(run) && ((!run.wave && run.built.length > 1) || (plan.early && run.wave && !run.enemies.length && run.credits < 45))) call(run)
  }
}

/** Balance tests play only these; the rest are there to lose. */
export const SENSIBLE = ['balanced', 'far economy', 'limiters', 'fiber backbone']

/** Plays a whole run and says how it ended. */
export function play(plan: Plan, seed: number) {
  const run = start(seed), turn = player(plan)
  while (run.state === 'playing' && run.time < 40 * 60) {
    turn(run)
    step(run)
    run.events.length = 0
  }
  return run
}

export const PLANS: Plan[] = [
  { name: 'balanced', wants: ['tap0', 'firewall', 'firewall', 'tap1', 'firewall', 'tap2', 'scanner', 'firewall', 'limiter', 'up:firewall', 'tap3', 'scanner', 'up:firewall', 'fiber'], then: ['firewall', 'up:scanner', 'up:tap', 'up:firewall', 'scanner', 'fiber'] },
  { name: 'far economy', wants: ['tap0', 'firewall', 'firewall', 'tap4', 'firewall', 'fiber', 'scanner', 'tap5', 'firewall', 'fiber', 'scanner', 'fiber', 'up:tap', 'scanner', 'firewall'], then: ['up:scanner', 'firewall', 'scanner', 'fiber', 'up:firewall', 'limiter'] },
  { name: 'limiters', wants: ['tap0', 'firewall', 'firewall', 'tap1', 'limiter', 'firewall', 'tap2', 'limiter', 'scanner', 'firewall', 'tap3', 'limiter'], then: ['firewall', 'up:firewall', 'scanner', 'up:limiter', 'fiber', 'up:tap'] },
  { name: 'eager', early: true, wants: ['tap2', 'firewall', 'firewall', 'tap0', 'firewall', 'tap3', 'scanner', 'firewall', 'tap1', 'scanner'], then: ['up:firewall', 'firewall', 'up:scanner', 'fiber', 'up:tap', 'limiter'] },
  { name: 'fiber backbone', wants: ['tap0', 'firewall', 'firewall', 'tap2', 'firewall', 'tap3', 'fiber', 'scanner', 'firewall', 'tap1', 'fiber', 'scanner', 'limiter'], then: ['up:firewall', 'up:scanner', 'firewall', 'fiber', 'up:tap'] },
  { name: 'only firewalls', wants: ['tap0', 'firewall', 'firewall', 'tap1', 'firewall', 'tap2', 'firewall', 'firewall', 'tap3'], then: ['firewall', 'firewall', 'up:firewall', 'up:tap', 'fiber'] },
  { name: 'only scanners', wants: ['tap0', 'scanner', 'tap1', 'scanner', 'tap2', 'scanner', 'tap3'], then: ['scanner', 'up:scanner', 'up:tap', 'fiber'] },
  { name: 'wall at the server', atServer: true, wants: ['tap0', 'firewall', 'firewall', 'tap1', 'firewall', 'firewall', 'scanner', 'firewall', 'tap2'], then: ['firewall', 'up:firewall', 'scanner', 'up:tap', 'fiber', 'limiter'] },
  { name: 'two taps and no more', wants: ['tap0', 'firewall', 'firewall', 'tap1'], then: ['firewall', 'up:firewall', 'scanner'] },
]
