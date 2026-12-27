/**
 * The evidence locker and the key cabinet.
 */
import * as THREE from 'three'
import { bev, box, cyl, fuse, m, mover, type Movers, screw, slots } from '../dataprops'
import { card, cream, deep, feet, lamp, machine, paint, pale, red, rubber, shell, side, sign, sub, type V, yellow } from './machine'

export type LockerState = 'ok' | 'off' | 'warning' | 'failed' | 'unlocked' | 'tampered'

/** Six numbered lockers, doors 'door1' to 'door6', each with something in it. */
export function evidenceLocker() {
  const g = new THREE.Group(), w = 0.96, h = 1.62, d = 0.44, y = 0.04, t = 0.028
  const cw = (w - t * 2) / 2, ch = (h - t * 2) / 3
  feet(g, 0.4, 0.16, y)
  shell(g, w, h, d, y, t)
  box(g, [0.018, h - t * 2, d - 0.04], pale, 0, y + h / 2, -0.01)
  for (const s of [-1, 1]) {
    for (const at of [0.1, 0.62, 1.14, h - 0.1]) screw(g, s * (w / 2 + 0.001), y + at, 0.15, 'x', 0.008)
    slots(g, s * (w / 2 + 0.001), y + h - 0.24, -0.04, 6, 7, 0.04, 0.022, 0.026, 0.008, 'x')
  }
  for (const r of [1, 2]) box(g, [w - 0.05, 0.018, d - 0.04], pale, 0, y + t + r * ch, -0.01)
  const movers: Movers = {}
  for (let i = 0; i < 6; i++) {
    const col = i % 2, row = 2 - Math.floor(i / 2), floor = y + t + row * ch
    bev(g, [0.22, 0.09, 0.22], i % 2 ? cream : card, (col - 0.5) * cw, floor + 0.055, -0.02, 0.008)
    box(g, [0.035, 0.004, 0.222], red, (col - 0.5) * cw + 0.04, floor + 0.101, -0.02)
    sign(g, 0.1, 0.045, `BAG 0${i + 1}`, (col - 0.5) * cw - 0.03, floor + 0.05, 0.0915)
    const leaf = sub(g, -w / 2 + t + col * cw, floor, d / 2 + 0.008)
    bev(leaf, [cw - 0.008, ch - 0.008, 0.022], side, cw / 2, ch / 2, 0, 0.006)
    slots(leaf, cw / 2, 0.09, 0.0115, 1, 5, 0, 0.018, cw * 0.55, 0.007)
    for (const at of [0.08, ch - 0.08]) cyl(leaf, 0.008, 0.06, pale, 0.004, at, 0.012)
    bev(leaf, [0.036, 0.11, 0.006], deep, cw - 0.045, ch / 2, 0.012, 0.002)
    const latch = sub(leaf, cw - 0.045, ch / 2 + 0.012, 0.026)
    bev(latch, [0.016, 0.07, 0.02], pale, 0, -0.024, 0, 0.005)
    mover(movers, `latch${i + 1}`, latch, 'turn', 'z', 0, -1.3, 0.2)
    cyl(leaf, 0.01, 0.008, m.brass, cw - 0.045, ch / 2 + 0.037, 0.018, Math.PI / 2, 0, 10)
    box(leaf, [0.002, 0.009, 0.001], rubber, cw - 0.045, ch / 2 + 0.037, 0.0225)
    sign(leaf, 0.075, 0.056, `0${i + 1}`, 0.075, ch - 0.08, 0.012)
    fuse(leaf)
    mover(movers, `door${i + 1}`, leaf, 'hinge', 'y', 0, -1.85, 0.4)
  }
  const light = lamp(g, 0, y + h + 0.005, d / 2 - 0.06, 0.018, true, 'light-alarm')
  fuse(g)
  return machine<LockerState>(g, {
    first: 'ok',
    movers,
    show: ({ state, blink }) =>
      light(state === 'off' ? 'off' : state === 'ok' ? 'ok' : !blink ? 'off' : state === 'tampered' || state === 'failed' ? 'fail' : 'warn'),
  })
}

export type KeyState = 'ok' | 'off' | 'warning' | 'failed' | 'missingKey' | 'openAlarm'

/** A wall cabinet with four tagged keys, parts 'key1' to 'key4', behind its door. */
export function keyCabinet(tags = ['RACK', 'BAY', 'MED', 'SEC']) {
  const g = new THREE.Group(), w = 0.44, h = 0.56, d = 0.14
  const inside = sub(g, 0, 0, d / 2)
  shell(inside, w, h, d, -h / 2, 0.02)
  for (const at of [0.11, -0.09]) {
    bev(inside, [w - 0.06, 0.024, 0.014], pale, 0, at, -0.04, 0.004)
    for (const x of [-0.175, 0.175]) screw(inside, x, at, -0.032)
  }
  const keys: Record<string, { object: THREE.Object3D; travel: V; door: string }> = {}
  tags.slice(0, 4).forEach((tag, i) => {
    const x = i % 2 ? 0.1 : -0.1, at = i < 2 ? 0.11 : -0.09
    cyl(inside, 0.006, 0.032, m.brass, x, at, -0.022, Math.PI / 2, 0, 6)
    sign(inside, 0.09, 0.04, tag, x, at + 0.045, -0.0495)
    const key = sub(inside, x, at - 0.01, -0.008)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.004, 6, 10), m.brass)
    key.add(ring)
    cyl(key, 0.012, 0.005, pale, 0, -0.022, 0, Math.PI / 2, 0, 8)
    box(key, [0.006, 0.05, 0.004], pale, 0, -0.052)
    for (const [at, long] of [[-0.058, 0.009], [-0.068, 0.006], [-0.075, 0.009]]) box(key, [long, 0.005, 0.004], pale, 0.003 + long / 2, at)
    bev(key, [0.03, 0.044, 0.008], i % 2 ? yellow : paint(0x3a70a8), 0.022, -0.03, 0.004, 0.003)
    box(key, [0.02, 0.014, 0.001], m.white, 0.022, -0.036, 0.0085)
    fuse(key)
    keys[`key${i + 1}`] = { object: key, travel: [0, 0, 0.22], door: 'door' }
  })
  fuse(inside)
  const leaf = sub(g, -w / 2, 0, d + 0.01)
  bev(leaf, [w, h, 0.02], side, w / 2, 0, 0, 0.006)
  bev(leaf, [w - 0.05, h - 0.05, 0.004], side, w / 2, 0, 0.0085, 0.001)
  for (const up of [-h / 2 + 0.08, h / 2 - 0.08]) cyl(leaf, 0.008, 0.08, pale, 0.002, up, 0.012)
  cyl(leaf, 0.022, 0.006, pale, w - 0.05, 0, 0.014, Math.PI / 2, 0, 12)
  const movers: Movers = {}
  const lock = sub(leaf, w - 0.05, 0, 0.018)
  cyl(lock, 0.016, 0.018, m.brass, 0, 0, 0, Math.PI / 2, 0, 10)
  box(lock, [0.003, 0.016, 0.001], rubber, 0, 0, 0.0095)
  mover(movers, 'lock', lock, 'turn', 'z', 0, -Math.PI / 2, 0.2)
  sign(leaf, 0.18, 0.06, 'KEYS', w / 2, h / 2 - 0.1, 0.012)
  const light = lamp(leaf, w - 0.05, h / 2 - 0.04, 0.014, 0.011, false, 'light-alarm')
  fuse(leaf)
  return machine<KeyState>(g, {
    first: 'ok',
    parts: keys,
    movers: (mover(movers, 'door', leaf, 'hinge', 'y', 0, -1.95, 0.45), movers),
    show: ({ state, blink, has }) => {
      const missing = [1, 2, 3, 4].some((i) => !has(`key${i}`))
      const bad = state === 'openAlarm' || state === 'failed', watch = state === 'warning' || state === 'missingKey' || missing
      light(state === 'off' ? 'off' : bad ? (blink ? 'fail' : 'off') : watch ? (blink ? 'warn' : 'off') : 'ok')
    },
  })
}
