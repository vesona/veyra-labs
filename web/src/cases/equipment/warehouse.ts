/**
 * Loading bay machines: the conveyor and the loading door.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bev, box, cable, cyl, fuse, mover, type Movers, screw } from '../dataprops'
import { body, card, cream, deep, lamp, machine, paint, pale, red, rubber, side, sign, sub, type V, yellow } from './machine'

export type ConveyorState = 'ok' | 'off' | 'warning' | 'failed' | 'jammed'

/** A belt with cartons riding it, straight or turning a quarter. Its mushroom button is the door 'estop'. */
export function conveyor(shape: 'straight' | 'corner' = 'straight', name = shape === 'corner' ? 'LINE B CORNER' : 'BAY CONVEYOR 01') {
  const g = new THREE.Group(), y = 0.78, wide = 0.64, corner = shape === 'corner'
  // The corner turns about (-0.6, -0.6); `at` gives the place and heading a share of the way along either shape.
  const radius = 0.6, mid = -0.6
  const at = (t: number, off = 0) => {
    if (!corner) return { x: -0.9 + t * 1.8, z: off, turn: 0 }
    const a = (1 - t) * (Math.PI / 2)
    return { x: mid + Math.cos(a) * (radius + off), z: mid + Math.sin(a) * (radius + off), turn: Math.PI / 2 - a }
  }
  const pieces = corner ? 8 : 1, long = (off: number) => (corner ? ((radius + off) * Math.PI) / 2 / pieces + 0.012 : 1.8)
  const along = (t: number, off: number, size: V, material: THREE.Material, height: number) => {
    const p = at(t, off)
    box(g, size, material, p.x, height, p.z).rotation.y = p.turn
  }
  for (let i = 0; i < pieces; i++) {
    const t = (i + 0.5) / pieces
    along(t, 0, [long(wide / 2), 0.03, wide], deep, y - 0.01)
    along(t, 0, [long(wide / 2), 0.022, wide - 0.02], rubber, y + 0.018)
    for (const off of [-wide / 2 - 0.025, wide / 2 + 0.025]) {
      along(t, off, [long(off), 0.11, 0.05], side, y)
      along(t, off, [long(off), 0.024, 0.02], yellow, y + 0.066)
      along(t, off, [long(off), 0.012, 0.056], pale, y - 0.05)
    }
  }
  // Seams across the belt, a roller at each end, and the bolts that hold the rails.
  for (let i = 1; i < 16; i++) {
    const p = at(i / 16)
    box(g, [0.006, 0.002, wide - 0.03], deep, p.x, y + 0.03, p.z).rotation.y = p.turn
  }
  for (const t of [0, 1]) {
    const p = at(t), end = sub(g, p.x, y, p.z)
    end.rotation.y = p.turn
    cyl(end, 0.034, wide - 0.02, pale, 0, 0.002, 0, Math.PI / 2, 0, 10)
    for (const s of [-1, 1]) cyl(end, 0.014, 0.07, deep, 0, 0.002, s * (wide / 2 + 0.01), Math.PI / 2, 0, 8)
    for (const part of [...end.children]) { end.updateMatrix(); part.updateMatrix(); part.applyMatrix4(end.matrix); g.add(part) }
    g.remove(end)
  }
  for (let i = 0; i <= 8; i++) for (const off of [-wide / 2 - 0.052, wide / 2 + 0.052]) {
    const p = at(0.04 + i * 0.115, off)
    cyl(g, 0.007, 0.006, pale, p.x, y + 0.025, p.z, Math.PI / 2, 0, 6).rotation.y = p.turn
  }
  for (const t of corner ? [0.08, 0.92] : [0.08, 0.92]) {
    for (const off of [-0.29, 0.29]) {
      const p = at(t, off)
      bev(g, [0.055, y - 0.07, 0.055], body, p.x, (y - 0.07) / 2 + 0.035, p.z)
      cyl(g, 0.016, 0.03, pale, p.x, 0.027, p.z)
      cyl(g, 0.045, 0.014, rubber, p.x, 0.007, p.z, 0, 0, 10)
      bev(g, [0.075, 0.05, 0.075], deep, p.x, y - 0.075, p.z)
    }
    const a = at(t, -0.29), b = at(t, 0.29)
    box(g, [0.032, 0.032, 0.56], body, (a.x + b.x) / 2, 0.2, (a.z + b.z) / 2).rotation.y = a.turn
  }
  // Motor, button and beacon all hang on the outer rail, where a hand reaches.
  const fix = (t: number, out: number) => {
    const p = at(t, wide / 2 + out), holder = sub(g, p.x, 0, p.z)
    holder.rotation.y = p.turn
    return holder
  }
  const drive = fix(0.78, 0.11)
  bev(drive, [0.11, 0.11, 0.13], deep, -0.11, y - 0.085, 0, 0.018)
  cyl(drive, 0.074, 0.17, paint(0x3a70a8), 0.035, y - 0.09, 0.04, 0, Math.PI / 2, 12)
  for (let i = 0; i < 6; i++) cyl(drive, 0.083, 0.008, paint(0x3a70a8), -0.02 + i * 0.023, y - 0.09, 0.04, 0, Math.PI / 2, 12)
  cyl(drive, 0.079, 0.02, pale, 0.125, y - 0.09, 0.04, 0, Math.PI / 2, 12)
  bev(drive, [0.07, 0.035, 0.06], side, 0.035, y - 0.005, 0.045)
  cable(drive, [[0.035, y - 0.005, 0.07], [-0.04, y - 0.01, 0.1], [-0.11, y - 0.14, 0.04], [-0.13, y - 0.24, -0.05]], rubber, 0.012)
  const fan = box(drive, [0.012, 0.11, 0.02], yellow, 0.141, y - 0.09, 0.04)
  fan.userData.keep = true
  fuse(drive)
  const stop = fix(0.16, 0.06)
  box(stop, [0.05, 0.06, 0.06], deep, 0, y + 0.02, -0.02)
  bev(stop, [0.11, 0.11, 0.07], yellow, 0, y + 0.1, 0, 0.012)
  for (const x of [-0.042, 0.042]) for (const up of [-0.042, 0.042]) screw(stop, x, y + 0.1 + up, 0.036)
  cyl(stop, 0.038, 0.008, deep, 0, y + 0.1, 0.038, Math.PI / 2, 0, 12)
  // The mushroom head: a wide domed cap on the travelling stem.
  const movers: Movers = {}
  const button = cyl(stop, 0.032, 0.035, red, 0, y + 0.1, 0.05, Math.PI / 2, 0, 12)
  button.geometry = new THREE.CylinderGeometry(0.026, 0.038, 0.035, 12)
  button.userData.keep = true
  const post = fix(0.03, 0.06)
  box(post, [0.04, 0.05, 0.07], deep, 0, y, -0.025)
  cyl(post, 0.016, 0.46, pale, 0, y + 0.25, 0, 0, 0, 10)
  for (let i = 0; i < 4; i++) cyl(post, 0.03, 0.009, deep, 0, y + 0.318 + i * 0.045, 0, 0, 0, 12)
  cyl(post, 0.018, 0.012, deep, 0, y + 0.486, 0)
  const lamps = [0, 1, 2].map((i) => lamp(post, 0, y + 0.34 + i * 0.045, 0, 0.026, true))
  const plate = fix(0.5, 0.056)
  bev(plate, [0.44, 0.084, 0.006], pale, 0, y - 0.005, -0.004, 0.002)
  sign(plate, 0.42, 0.074, name, 0, y - 0.005, 0.0005)
  for (const x of [-0.205, 0.205]) screw(plate, x, y - 0.005, 0.001, 'z', 0.006)
  const cartons = Array.from({ length: corner ? 2 : 3 }, (_, i) => {
    const carton = sub(g)
    bev(carton, [0.26, 0.2, 0.26], card, 0, 0.1, 0, 0.008)
    box(carton, [0.265, 0.004, 0.045], cream, 0, 0.202)
    for (const s of [-1, 1]) box(carton, [0.003, 0.06, 0.045], cream, s * 0.131, 0.17)
    box(carton, [0.1, 0.065, 0.002], pale, 0.045, 0.09, 0.131)
    for (let b = 0; b < 9; b++) box(carton, [b % 3 ? 0.003 : 0.006, 0.026, 0.001], rubber, 0.01 + b * 0.0085, 0.078, 0.1325)
    fuse(carton)
    return { carton, t: i / (corner ? 2 : 3) }
  })
  fuse(g)
  return machine<ConveyorState>(g, {
    first: 'ok',
    movers: (mover(movers, 'estop', button, 'press', 'z', 0, -0.022, 0.12), movers),
    show: ({ state, blink, time, dt, open }) => {
      const speed = open('estop') > 0.5 ? 0 : state === 'ok' ? 1 : state === 'warning' ? 0.45 : 0
      fan.rotation.x += dt * 8 * speed
      for (const [i, c] of cartons.entries()) {
        c.t = (c.t + dt * 0.18 * speed) % 1
        const p = at(0.08 + c.t * 0.84)
        const shake = state === 'jammed' && i === 0 ? Math.sin(time * 22) * 0.008 : 0
        c.carton.position.set(p.x + shake, y + 0.03, p.z)
        c.carton.rotation.y = p.turn + (state === 'jammed' && i === 0 ? 0.5 : 0)
      }
      lamps[0](state === 'ok' ? 'ok' : 'off')
      lamps[1](state === 'jammed' || (state === 'warning' && blink) ? 'warn' : 'off')
      lamps[2](state === 'failed' && blink ? 'fail' : 'off')
    },
  })
}

export type ShutterState = 'ok' | 'off' | 'warning' | 'failed' | 'obstructed'

/** A roll-up loading door with its button box. Open it with 'door'; obstructed stops it a third of the way. */
export function loadingDoor() {
  const g = new THREE.Group(), w = 2.4, h = 2.2
  for (const [k, x] of [-w / 2 - 0.07, w / 2 + 0.07].entries()) {
    const inward = k ? -1 : 1
    bev(g, [0.14, h, 0.16], side, x, h / 2, 0, 0.012)
    // The channel the slats run in, and the bolts into the wall.
    box(g, [0.022, h, 0.05], deep, x + inward * 0.066, h / 2, 0.012)
    for (let i = 0; i < 6; i++) screw(g, x - inward * 0.035, 0.18 + i * 0.38, 0.081, 'z', 0.012)
    bev(g, [0.2, 0.012, 0.2], deep, x, 0.006, 0)
    cyl(g, 0.055, 0.62, yellow, x, 0.31, 0.22, 0, 0, 12)
    cyl(g, 0.058, 0.06, deep, x, 0.52, 0.22, 0, 0, 12)
    cyl(g, 0.058, 0.06, deep, x, 0.38, 0.22, 0, 0, 12)
    cyl(g, 0.036, 0.025, yellow, x, 0.632, 0.22, 0, 0, 12)
    cyl(g, 0.085, 0.012, deep, x, 0.006, 0.22, 0, 0, 12)
  }
  bev(g, [w + 0.28, 0.28, 0.24], body, 0, h + 0.14, 0.04, 0.02)
  for (const x of [-0.9, 0, 0.9]) {
    box(g, [0.006, 0.26, 0.002], deep, x, h + 0.14, 0.161)
    for (const at of [0.04, 0.24]) screw(g, x + 0.05, h + at, 0.161, 'z', 0.01)
  }
  const bx = w / 2 + 0.25, by = 1.25
  bev(g, [0.2, 0.3, 0.1], pale, bx, by, 0.08, 0.016)
  const movers: Movers = {}
  for (const [i, colour] of [0x3c945c, 0xb83c3c, 0x3a70a8].entries()) {
    const at = by + 0.075 - i * 0.075
    cyl(g, 0.03, 0.008, deep, bx - 0.035, at, 0.132, Math.PI / 2, 0, 12)
    const press = sub(g, bx - 0.035, at, 0.142)
    cyl(press, 0.022, 0.024, paint(colour), 0, 0, 0, Math.PI / 2, 0, 12)
    mover(movers, ['up', 'stop', 'down'][i], press, 'press', 'z', 0, -0.012, 0.08)
    sign(g, 0.07, 0.028, ['UP', 'STOP', 'DOWN'][i], bx + 0.04, at, 0.131)
  }
  cable(g, [[bx, by + 0.15, 0.08], [bx + 0.01, 1.7, 0.05], [bx - 0.02, 2.15, 0.05], [w / 2 + 0.1, h + 0.14, 0.06]], deep, 0.014)
  cyl(g, 0.04, 0.02, deep, bx, by + 0.165, 0.09, 0, 0, 10)
  const beacon = lamp(g, bx, by + 0.18, 0.09, 0.034, true, 'light-beacon')
  const tall = h / 10
  // Each slat is two ribbed halves; the lowest carries the rubber seal's colour and the lift handle.
  const half = new THREE.BoxGeometry(w - 0.02, tall / 2 - 0.012, 0.045)
  const ribbed = mergeGeometries([half.clone().translate(0, tall / 4 - 0.002, 0), half.clone().translate(0, -tall / 4 + 0.002, 0), new THREE.BoxGeometry(w - 0.02, tall - 0.004, 0.025)])
  const slats = Array.from({ length: 10 }, (_, i) => {
    const slat = new THREE.Mesh(ribbed, i === 0 ? yellow : i % 2 ? body : side)
    slat.position.y = (i + 0.5) * tall
    g.add(slat)
    return slat
  })
  for (const x of [-0.16, 0.16]) box(slats[0], [0.02, 0.02, 0.05], deep, x, 0, 0.04)
  box(slats[0], [0.36, 0.025, 0.025], deep, 0, 0, 0.066)
  box(slats[0], [w - 0.03, 0.03, 0.055], rubber, 0, -tall / 2 + 0.012, 0)
  for (const x of [-w / 2 + 0.16, w / 2 - 0.16]) box(slats[0], [0.16, 0.09, 0.004], deep, x, 0, 0.026)
  for (const slat of slats) slat.userData.keep = true
  fuse(g)
  let lift = 0, stuck = false
  const door = machine<ShutterState>(g, {
    first: 'ok',
    movers: (mover(movers, 'door', slats[0], 'slide', 'y', 0, h - 0.12, 1.4, (v) => {
      lift = stuck ? Math.min(v, 0.35) : v
      slats.forEach((slat, i) => {
        const at = (i + 0.5) * tall + lift * (h - 0.12)
        slat.position.y = Math.min(h, at)
        slat.visible = at < h + 0.02
      })
    }), movers),
    show: ({ state, blink }) => {
      stuck = state === 'obstructed'
      beacon(state === 'off' ? 'off' : state === 'failed' ? (blink ? 'fail' : 'off') : state === 'ok' ? 'ok' : blink ? 'warn' : 'off')
    },
  })
  return door
}
