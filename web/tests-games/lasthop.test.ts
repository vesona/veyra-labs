// node --test tests-games/lasthop.test.ts
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { play, PLANS, SENSIBLE } from '../src/games/lasthop/bots.ts'
import { RACKS, SOCKETS, WAVES } from '../src/games/lasthop/level.ts'
import { addCable, build, call, fed, index, isLane, ports, start, step, STEP } from '../src/games/lasthop/sim.ts'

const plan = (name: string) => PLANS.find((p) => p.name === name)!

/** A tap by the server, cable along to it, and nothing else. */
function wired() {
  const run = start(1)
  assert.ok(build(run, 'tap', index(13, 6)))
  for (let x = 14; x <= 20; x++) assert.ok(addCable(run, index(x, 7)))
  assert.ok(addCable(run, index(14, 6)))
  return run
}
const wait = (run: ReturnType<typeof start>, seconds: number) => { for (let t = 0; t < seconds; t += STEP) step(run) }

test('nothing on the floor is in the way of something else', () => {
  for (const s of [...SOCKETS, ...RACKS]) assert.ok(!isLane(index(s.x, s.y)), `${s.x},${s.y} is on a lane`)
})

test('packets nobody needs reach the server and pay', () => {
  const run = wired(), before = run.credits
  wait(run, 10)
  assert.ok(run.credits > before + 10)
})

test('a device takes packets first, and one out of reach of the cable gets none', () => {
  const run = wired()
  assert.ok(build(run, 'firewall', index(14, 5)))
  run.credits = 100
  assert.ok(build(run, 'firewall', index(1, 1)))
  wait(run, 8)
  const [near, far] = run.built.filter((b) => b.kind === 'firewall')
  assert.equal(Math.round(near.packets), 6)
  assert.equal(far.packets, 0)
  assert.ok(!ports(run, far).some((i) => fed(run).has(i)))
})

test('a cut cable stops the packets', () => {
  const run = wired()
  run.cables[index(17, 7)] = undefined
  const before = run.credits
  wait(run, 10)
  assert.equal(run.credits, before)
})

test('calling early pays a credit a second', () => {
  const run = wired()
  call(run)
  run.coming = []
  run.enemies = []
  run.rest = 20.5
  const before = run.credits
  call(run)
  assert.equal(run.credits, before + 20)
})

test('the same seed and moves give the same run', () => {
  const a = play(plan('balanced'), 7), b = play(plan('balanced'), 7)
  assert.deepEqual([a.time, a.integrity, a.kills, a.credits], [b.time, b.integrity, b.kills, b.credits])
})

test('different sensible builds win, in a quarter of an hour or less', () => {
  for (const name of SENSIBLE) {
    const run = play(plan(name), 2)
    assert.equal(run.state, 'won', name)
    assert.equal(run.wave, WAVES.length)
    assert.ok(run.time > 8 * 60 && run.time < 15 * 60, `${name} took ${Math.round(run.time / 60)} minutes`)
  }
})

test('one trick is not enough', () => {
  for (const name of ['only firewalls', 'only scanners', 'wall at the server', 'two taps and no more']) {
    assert.equal(play(plan(name), 2).state, 'lost', name)
  }
})
