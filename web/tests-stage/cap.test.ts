// The frame cap's steps: node --test tests-stage/cap.test.ts
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { capped, capStep, frameCap } from '../src/places/cap.ts'

test('takes the highest even rate that is not above the cap', () => {
  const rates = (rate: number) => [30, 60, 120].map((cap) => capped(rate, cap))
  assert.deepEqual(rates(60), [30, 60, 60])
  assert.deepEqual(rates(120), [30, 60, 120])
  assert.deepEqual(rates(144), [28, 48, 72])
  assert.deepEqual(rates(165), [27, 55, 82])
  assert.equal(capStep(59.94, 60), 1)
  assert.equal(capStep(165, 0), 1)
})

test('draws every third refresh at 60 on a 165 Hz screen, and every one with no cap', () => {
  const count = (cap: number) => {
    const gate = frameCap(() => cap)
    let drawn = 0
    // A second to learn the screen, then a second counted.
    for (let i = 0; i < 330; i++) if (gate.due(1000 + (i * 1000) / 165) && i >= 165) drawn++
    return drawn
  }
  assert.equal(count(0), 165)
  assert.equal(count(60), 55)
  assert.ok([82, 83].includes(count(120)))
})
