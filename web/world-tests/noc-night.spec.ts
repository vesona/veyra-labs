/** Change nights: the plan works, what can go wrong does, and both finishing and rolling back are good ends. */
import { expect, test } from '@playwright/test'
import { run as type, type Mode } from '../src/cases/warehouse/cli'
import { failing } from '../src/noc/checks'
import { CHANGES, asBefore, changeOf, done, finish, gradeNight, putBack, runChecks, saveCopy, snagsOf, startNight, type Change } from '../src/noc/night'
import { change, type Shift } from '../src/noc/shift'
import { cable } from '../src/site/model'

const site = (shift: Shift) => shift.company.sites[changeOf(shift.night!).site]
function cli(shift: Shift, ...lines: string[]): Shift {
  let mode: Mode = { at: 'exec' }
  for (const line of lines) {
    const next = type(site(shift), mode, line)
    mode = next.mode
    if (next.site !== site(shift)) shift = change(shift, changeOf(shift.night!).site, next.site)
  }
  return shift
}
const lead = (shift: Shift, device: string, port: number) => change(shift, changeOf(shift.night!).site, cable(site(shift), device, port), undefined, 2)
const night = (c: Change, snag: string) => {
  for (let seed = 0; ; seed++) { const s = startNight(seed); if (s.night!.change === c.id && s.night!.snag === snag) return s }
}

/** Does what the plan says, on the port given. */
function follow(shift: Shift, to?: number): Shift {
  const c = changeOf(shift.night!)
  if (c.kind === 'restart') return cli(shift, 'reload')
  const port = to ?? c.to
  shift = cli(shift, 'conf t', `int g0/${port}`, 'switchport access vlan 10', 'no shutdown')
  shift = lead(shift, c.device, port)
  return cli(shift, 'conf t', `int g0/${c.from}`, 'shutdown', 'end', 'write memory')
}

/** Undoes it: the copy goes back on the switch, the lead goes back by hand, and it is saved. */
function rollBack(shift: Shift): Shift {
  const c = changeOf(shift.night!)
  shift = putBack(shift)
  if (c.kind === 'move') shift = lead(shift, c.device, c.from)
  return cli(shift, 'write memory')
}

const score = (shift: Shift, claim: 'done' | 'back') => gradeNight(finish(runChecks(shift), claim, ''))

test('a night starts with everything working, whatever is waiting', () => {
  for (let seed = 0; seed < 30; seed++) expect(failing(startNight(seed).company), `seed ${seed}`).toEqual([])
})

for (const c of CHANGES) {
  test(`${c.id}: on a quiet night the plan works`, () => {
    const shift = follow(saveCopy(night(c, 'none')))
    expect(failing(shift.company)).toEqual([])
    expect(done(shift)).toBe(true)
    expect(score(shift, 'done').score).toBe(100)
  })

  for (const snag of snagsOf(c).filter((s) => s !== 'none')) {
    test(`${c.id}, ${snag}: the plan breaks something, rolling back mends it and it can also be finished`, () => {
      const followed = follow(saveCopy(night(c, snag)))
      expect(failing(followed.company).length).toBeGreaterThan(0)
      expect(score(followed, 'done').score).toBeLessThan(70)

      const back = rollBack(followed)
      expect(failing(back.company)).toEqual([])
      expect(score(back, 'back').score).toBe(100)

      const start = saveCopy(night(c, snag))
      const forward = snag === 'secured' && c.kind === 'move'
        ? cli(followed, 'conf t', `int g0/${c.to}`, 'no switchport port-security', 'shutdown', 'no shutdown', 'end', 'write memory')
        : snag === 'badport' && c.kind === 'move' ? follow(start, 6)
          : follow(cli(start, 'write memory'))
      expect(failing(forward.company)).toEqual([])
      expect(done(forward)).toBe(true)
      expect(score(forward, 'done').score).toBe(100)
    })
  }
}

test('doing nothing scores nothing, and a change left half done does not pass', () => {
  expect(score(night(CHANGES[0], 'none'), 'back').score).toBe(0)
  const half = lead(night(CHANGES[0], 'none'), 'printer', 8)
  expect(score(half, 'done').score).toBeLessThan(70)
  expect(score(half, 'back').score).toBeLessThan(70)
  expect(asBefore(site(half), half.night!.before)).toBe(false)
})

test('every change and every snag comes up', () => {
  const seen = new Set(Array.from({ length: 200 }, (_, seed) => { const n = startNight(seed).night!; return `${n.change} ${n.snag}` }))
  expect(seen.size).toBe(CHANGES.reduce((sum, c) => sum + snagsOf(c).length, 0))
})
