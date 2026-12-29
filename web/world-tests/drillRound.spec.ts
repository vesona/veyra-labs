/** The timed round of drills: what counts, when it ends and which round is the best. */
import { expect, test } from '@playwright/test'
import { answered, beats, clock, emptyRound, finished, ROUND } from '../src/lib/drillRound'

const play = (right: number, each: number) => Array.from({ length: ROUND }, (_, i) => i < right)
  .reduce((round, ok) => answered(round, ok, each), emptyRound)

test('a round ends after ten answers and then takes no more', () => {
  const round = play(7, 2000)
  expect(round).toEqual({ asked: 10, right: 7, ms: 20000 })
  expect(finished(round)).toBe(true)
  expect(answered(round, true, 500)).toBe(round)
  expect(finished(answered(emptyRound, true, 500))).toBe(false)
})

test('more right beats faster, and time settles a tie', () => {
  expect(beats(play(9, 9000), play(8, 1000))).toBe(true)
  expect(beats(play(8, 1000), play(9, 9000))).toBe(false)
  expect(beats(play(8, 900), play(8, 1000))).toBe(true)
  expect(beats(play(8, 1000), play(8, 1000))).toBe(false)
  expect(beats(play(0, 1000), undefined)).toBe(true)
})

test('time is shown in minutes and seconds', () => {
  expect(clock(0)).toBe('0:00')
  expect(clock(75999)).toBe('1:15')
  expect(clock(600000)).toBe('10:00')
})
