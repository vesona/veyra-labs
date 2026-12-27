/**
 * The server hall and its workshop: doors and cages, trays, floor tiles, cooling, cabinets, desks and screens.
 */
import * as THREE from 'three'
import { bev, box, cable, cyl, face, fuse, label, m, plug, screw, slots, sub, type V, words } from './parts'
import { hinged, mover, openable, run, type Movers, type Openable } from './moving'

/** 3. A glass wall section with a pair of doors that slide apart, across x. */
export function aisleDoor(width = 1.6, height = 2.05): Openable {
  const g = new THREE.Group(), side = width * 0.22, leaf = width / 2 - side
  // The track box over the doors, with its sensor.
  bev(g, [width, 0.08, 0.09], m.white, 0, height - 0.04, 0, 0.012)
  box(g, [width - 0.06, 0.008, 0.02], m.shade, 0, height - 0.082, 0.03)
  bev(g, [0.14, 0.04, 0.03], m.graphite, 0, height - 0.04, 0.056)
  for (const s of [-1, 1]) {
    bev(g, [0.06, height - 0.08, 0.08], m.white, s * (width / 2 - 0.03), (height - 0.08) / 2)
    const x = s * (width / 2 - 0.06 - (side - 0.06) / 2)
    box(g, [side - 0.06, height - 0.12, 0.012], m.tinted, x, (height - 0.08) / 2)
    box(g, [side - 0.06, 0.07, 0.02], m.bright, x, 0.035)
    for (const y of [0.3, 1.1, 1.8]) screw(g, s * (width / 2 - 0.03), y, 0.041)
    box(g, [side - 0.06, 0.07, 0.016], m.white, x, 1.35, 0)
  }
  const leaves = [-1, 1].map((s) => {
    const l = sub(g, (s * leaf) / 2, 0, 0.03), tall = height - 0.14
    box(l, [leaf - 0.03, tall - 0.08, 0.012], m.tinted, 0, (height - 0.1) / 2)
    for (const k of [-1, 1]) bev(l, [0.022, tall, 0.022], m.bright, k * (leaf / 2 - 0.016), (height - 0.1) / 2, 0, 0.003)
    bev(l, [leaf - 0.01, 0.08, 0.022], m.bright, 0, 0.07)
    bev(l, [leaf - 0.01, 0.03, 0.022], m.bright, 0, height - 0.09)
    for (const y of [0.92, 1.18]) box(l, [0.016, 0.016, 0.03], m.bright, -s * (leaf / 2 - 0.055), y, 0.02)
    cyl(l, 0.012, 0.34, m.graphite, -s * (leaf / 2 - 0.055), 1.05, 0.036)
    box(l, [leaf - 0.05, 0.07, 0.016], m.white, 0, 1.35, 0)
    return fuse(l)
  })
  fuse(g)
  const movers: Movers = {}
  leaves.forEach((l, i) => mover(movers, i ? 'leafRight' : 'leafLeft', l, 'slide', 'x', 0, (i ? 1 : -1) * leaf * 0.92, 0.4))
  return openable(g, movers, 'leafLeft', 'leafRight')
}

/** 4. A cable ladder hung at `y`, with its cables lying in runs along x and tied down. */
export function trayRun(length: number, y: number) {
  const g = new THREE.Group()
  for (const z of [-0.125, 0.125]) {
    box(g, [length, 0.05, 0.008], m.bright, 0, y + 0.02, z)
    box(g, [length, 0.006, 0.022], m.bright, 0, y + 0.046, z - Math.sign(z) * 0.007)
  }
  const rungs = Math.max(2, Math.round(length / 0.2))
  for (let i = 0; i < rungs; i++) {
    const x = -length / 2 + ((i + 0.5) * length) / rungs
    bev(g, [0.028, 0.012, 0.25], m.frame, x, y, 0, 0.003)
    for (const z of [-0.13, 0.13]) screw(g, x, y + 0.012, z, 'z', 0.005)
    if (i % 2 === 0) box(g, [0.01, 0.036, 0.19], m.shade, x + 0.02, y + 0.022, 0)
  }
  const steps = Math.max(3, Math.round(length / 0.35))
  ;[m.blue, m.blue, m.amber, m.amber, m.green, m.rubber].forEach((c, k) => {
    const z = (k - 2.5) * 0.03
    cable(g, Array.from({ length: steps + 1 }, (_, i): V => [-length / 2 + 0.01 + (i * (length - 0.02)) / steps, y + 0.017 + ((i + k) % 3) * 0.003, z + Math.sin(i * 1.7 + k) * 0.006]), c, 0.011)
  })
  return { group: fuse(g) }
}

/** 5. A control desk with a curved row of three screens. */
export function controlDesk(screens: THREE.Texture[]) {
  const g = new THREE.Group()
  bev(g, [1.65, 0.04, 0.72], m.white, 0, 0.74, 0, 0.012)
  bev(g, [1.6, 0.012, 0.03], m.rubber, 0, 0.752, 0.352, 0.004)
  for (const x of [-0.7, 0.7]) {
    bev(g, [0.07, 0.7, 0.56], m.graphite, x, 0.37)
    bev(g, [0.1, 0.03, 0.66], m.frame, x, 0.015)
  }
  box(g, [1.34, 0.3, 0.018], m.frame, 0, 0.56, -0.24)
  box(g, [1.3, 0.03, 0.09], m.shade, 0, 0.68, -0.29)
  for (const x of [-0.5, 0, 0.5]) cyl(g, 0.028, 0.004, m.shade, x, 0.761, -0.3, 0, 0, 10)
  screens.slice(0, 3).forEach((map, i) => {
    const s = sub(g, (i - 1) * 0.5, 0.766, i === 1 ? -0.18 : -0.1)
    s.rotation.y = (1 - i) * 0.35
    bev(s, [0.18, 0.014, 0.13], m.graphite, 0, 0.001, 0, 0.005)
    bev(s, [0.045, 0.22, 0.02], m.frame, 0, 0.11, -0.035).rotation.x = -0.08
    bev(s, [0.46, 0.27, 0.022], m.graphite, 0, 0.28, 0, 0.006)
    bev(s, [0.24, 0.14, 0.02], m.frame, 0, 0.27, -0.018)
    slots(s, 0, 0.31, -0.029, 10, 2, 0.018, 0.014, 0.012, 0.005)
    cable(s, [[0.02, 0.22, -0.035], [0.035, 0.1, -0.075], [0, 0.012, -0.11]], m.rubber, 0.005)
    fuse(s)
    face(s, 0.43, 0.238, map, 0, 0.283, 0.012)
    box(s, [0.006, 0.004, 0.002], m.lampOk, 0.19, 0.153, 0.012)
  })
  return { group: fuse(g) }
}

/** 6. A tall old cabinet, hollow, with old machines on its shelves behind a vented door and a handwritten label. */
export function oldCabinet(label_ = 'Old DB - do not unplug'): Openable {
  const g = new THREE.Group(), w = 0.66, h = 1.98, d = 0.78
  for (const s of [-1, 1]) {
    bev(g, [0.025, h - 0.02, d - 0.03], m.brown, s * (w / 2 - 0.0125), h / 2 + 0.01, -0.015, 0.008)
    slots(g, s * (w / 2 + 0.001), 1.66, -0.02, 10, 6, 0.05, 0.03, 0.03, 0.01, 'x')
    for (const y of [0.1, 1.0, h - 0.08]) for (const z of [-0.34, 0.31]) screw(g, s * (w / 2 + 0.001), y, z, 'x', 0.008, m.brass)
    for (const z of [-0.33, 0.3]) cyl(g, 0.028, 0.02, m.rubber, s * 0.27, 0.01, z)
  }
  for (const y of [0.04, h - 0.02]) bev(g, [w, 0.04, d - 0.03], m.brown, 0, y, -0.015, 0.008)
  box(g, [w - 0.05, h - 0.08, 0.02], m.shade, 0, h / 2, -d / 2 + 0.01)
  const shelves = [0.4, 0.85, 1.3, 1.65]
  for (const y of shelves) {
    box(g, [w - 0.05, 0.012, d - 0.08], m.steel, 0, y - 0.003, -0.02)
    box(g, [w - 0.05, 0.022, 0.012], m.steel, 0, y - 0.008, d / 2 - 0.065)
  }
  // Old machines: each a beige or slate case with drive slots, a button and vents, facing the door.
  shelves.forEach((y, i) => {
    const bw = 0.42 - i * 0.03, bh = 0.09 + (i % 2) * 0.08, x = i % 2 ? 0.05 : -0.04, at = y + bh / 2 + 0.008, front = 0.23
    bev(g, [bw, bh, 0.5], i % 2 ? m.tan : m.frame, x, at, -0.02, 0.01)
    bev(g, [bw - 0.012, bh - 0.012, 0.01], i % 2 ? m.cream : m.graphite, x, at, front, 0.003)
    box(g, [bw * 0.32, 0.007, 0.002], m.shade, x + bw * 0.22, at + bh * 0.18, front + 0.006)
    box(g, [bw * 0.32, 0.018, 0.003], m.shade, x + bw * 0.22, at - bh * 0.08, front + 0.0055)
    cyl(g, 0.009, 0.006, m.rubber, x + bw * 0.4, at - bh * 0.28, front + 0.007, Math.PI / 2, 0, 10)
    slots(g, x - bw * 0.18, at - bh * 0.12, front + 0.0055, 8, 3, bw * 0.035, 0.012, bw * 0.02, 0.008)
    box(g, [0.012, 0.012, 0.006], i === 2 ? m.lampWarn : m.lampOk, -0.12, y + 0.05, 0.238)
    for (const s of [-1, 1]) cyl(g, 0.012, 0.008, m.rubber, x + s * (bw / 2 - 0.04), y + 0.004, 0.18)
  })
  // Grey and blue leads looping down the right side to a power strip on the floor of the cabinet.
  bev(g, [0.34, 0.05, 0.07], m.cream, 0.02, 0.085, 0.12, 0.012)
  for (let i = 0; i < 4; i++) {
    const x = -0.09 + i * 0.075, y = shelves[i] + 0.05
    box(g, [0.034, 0.002, 0.034], m.shade, x, 0.111, 0.12)
    bev(g, [0.028, 0.028, 0.03], m.rubber, x, 0.126, 0.12, 0.006)
    cable(g, [[x, 0.14, 0.12], [0.2 + i * 0.018, 0.22 + i * 0.05, 0.22 - i * 0.02], [0.275 - i * 0.012, y - 0.14, 0.27], [0.16, y - 0.012, 0.28], [0.1 - i * 0.03, y, 0.24]], i % 2 ? m.blue : m.rubber, 0.007)
    plug(g, 0.1 - i * 0.03, y, 0.232, i % 2 ? m.blue : m.rubber, 1.4)
  }
  return hinged(g, -w / 2, d / 2 - 0.009, 1.5, (leaf, movers) => {
    bev(leaf, [w, h, 0.028], m.tan, w / 2, h / 2, 0.014, 0.008)
    bev(leaf, [w - 0.09, h - 0.12, 0.006], m.tan, w / 2, h / 2, 0.029)
    slots(leaf, w / 2, 0.55, 0.033, 2, 9, 0.21, 0.038, 0.18, 0.016)
    slots(leaf, w / 2, 1.86, 0.033, 2, 2, 0.21, 0.034, 0.18, 0.014)
    for (const y of [0.18, h / 2, h - 0.18]) { cyl(leaf, 0.012, 0.11, m.brass, 0.008, y, 0.034); box(leaf, [0.03, 0.09, 0.004], m.brass, 0.03, y, 0.033) }
    bev(leaf, [0.045, 0.16, 0.012], m.brass, w - 0.055, 1.02, 0.036)
    cyl(leaf, 0.014, 0.05, m.brass, w - 0.055, 1.03, 0.058, Math.PI / 2)
    const knob = sub(leaf, w - 0.055, 1.03, 0.078)
    bev(knob, [0.022, 0.095, 0.02], m.brass, 0, -0.035, 0)
    mover(movers, 'latch', knob, 'turn', 'z', 0, -1.5)
    cyl(leaf, 0.008, 0.008, m.shade, w - 0.055, 1.075, 0.044, Math.PI / 2)
    face(leaf, 0.3, 0.11, words(384, 140, [label_], '#e5dcc5', '#2a3038'), w / 2, 1.55, 0.0335)
    for (const s of [-1, 1]) box(leaf, [0.055, 0.022, 0.001], m.cream, w / 2 + s * 0.135, 1.6, 0.0345).rotation.z = -s * 0.7
    for (const x of [0.04, w - 0.04]) for (const y of [0.05, h - 0.05]) screw(leaf, x, y, 0.03, 'z', 0.008, m.brass)
  })
}

/** 8. A tape library, hollow behind its window, with cartridges on shelves and an arm that fetches them. */
export function tapeLibrary(width = 0.78) {
  const g = new THREE.Group(), h = 1.68, d = 0.62, low = 0.36, high = 1.48
  bev(g, [width, low, d], m.brown, 0, low / 2, 0, 0.012)
  bev(g, [width, h - high, d], m.brown, 0, (h + high) / 2, 0, 0.012)
  for (const s of [-1, 1]) box(g, [0.08, high - low, d - 0.004], m.brown, s * (width / 2 - 0.04), (low + high) / 2)
  box(g, [width - 0.16, high - low, 0.03], m.shade, 0, (low + high) / 2, -d / 2 + 0.015)
  const inner = width - 0.2
  for (let row = 0; row < 6; row++) {
    const y = low + 0.03 + row * 0.18
    box(g, [width - 0.16, 0.012, 0.22], m.steel, 0, y, -d / 2 + 0.14)
    for (let i = 0, x = -inner / 2; x <= inner / 2; i++, x += 0.085) {
      box(g, [0.004, 0.09, 0.2], m.frame, x + 0.0425, y + 0.05, -d / 2 + 0.13)
      if ((i * 7 + row * 3) % 6 === 0) continue
      bev(g, [0.07, 0.11, 0.16], [m.blue, m.blue, m.amber, m.green][(i + row) % 4], x, y + 0.062, -d / 2 + 0.13, 0.008)
      // A barcode label and the grip ridge under it.
      box(g, [0.05, 0.034, 0.002], m.white, x, y + 0.082, -d / 2 + 0.211)
      for (let b = 0; b < 6; b++) box(g, [b % 3 ? 0.002 : 0.004, 0.016, 0.001], m.shade, x - 0.017 + b * 0.007, y + 0.086, -d / 2 + 0.2125)
      box(g, [0.04, 0.012, 0.008], m.shade, x, y + 0.03, -d / 2 + 0.212)
    }
  }
  // The window's frame, and below it the front panel: display, keys, the slot tapes are posted through and vents.
  const front = d / 2
  for (const y of [low + 0.012, high - 0.012]) bev(g, [width - 0.14, 0.024, 0.014], m.graphite, 0, y, front - 0.004)
  for (const s of [-1, 1]) bev(g, [0.024, high - low, 0.014], m.graphite, s * (width / 2 - 0.08), (low + high) / 2, front - 0.004)
  bev(g, [0.21, 0.12, 0.012], m.graphite, -width * 0.24, 0.23, front + 0.004)
  face(g, 0.17, 0.055, words(256, 84, ['SLOTS 61/72'], '#20262d', '#f0c06d'), -width * 0.24, 0.256, front + 0.0108)
  for (let i = 0; i < 4; i++) bev(g, [0.028, 0.018, 0.008], m.cream, -width * 0.24 - 0.054 + i * 0.036, 0.195, front + 0.011, 0.002)
  bev(g, [0.2, 0.09, 0.008], m.frame, width * 0.2, 0.23, front + 0.003)
  box(g, [0.13, 0.016, 0.004], m.shade, width * 0.2, 0.232, front + 0.008)
  label(g, 0.1, 0.022, ['MAIL SLOT'], width * 0.2, 0.2, front + 0.0075)
  slots(g, 0, 0.09, front + 0.001, Math.round(width * 16), 4, 0.052, 0.022, 0.036, 0.009)
  for (const x of [-width / 2 + 0.03, width / 2 - 0.03]) for (const y of [0.05, 0.32, high + 0.04, h - 0.04]) screw(g, x, y, front + 0.001, 'z', 0.008, m.brass)
  label(g, 0.24, 0.05, ['TL-2 ARCHIVE'], 0, high + 0.1, front + 0.001, '#e5dcc5')
  box(g, [width - 0.16, high - low, 0.008], m.warmGlass, 0, (low + high) / 2, d / 2 - 0.02).userData.keep = true
  for (const y of [low + 0.03, high - 0.03]) box(g, [width - 0.18, 0.022, 0.022], m.bright, 0, y, 0.01)
  fuse(g)
  const rail = sub(g, 0, 0, 0.04)
  cyl(rail, 0.012, high - low, m.bright, 0, (low + high) / 2)
  for (const y of [low + 0.04, high - 0.04]) bev(rail, [0.06, 0.035, 0.045], m.graphite, 0, y)
  fuse(rail)
  rail.userData.travels = true
  const hand = sub(rail, 0, 0.6, 0)
  bev(hand, [0.1, 0.08, 0.07], m.brass, 0, 0, 0, 0.014)
  for (const x of [-0.04, 0.04]) {
    bev(hand, [0.012, 0.028, 0.12], m.bright, x, 0, -0.09, 0.003)
    box(hand, [0.016, 0.028, 0.012], m.rubber, x * 0.85, 0, -0.147)
  }
  box(hand, [0.012, 0.012, 0.004], m.lampOk, 0, 0.018, 0.037).userData.keep = true
  fuse(hand)
  let slot = 0, clock = 0
  const from = new THREE.Vector2(0, 0.6), to = new THREE.Vector2(0, 0.6)
  const moveToSlot = (i: number) => {
    slot = i
    from.set(rail.position.x, hand.position.y)
    to.set((((i * 0.618) % 1) - 0.5) * (inner - 0.1), low + 0.09 + (i % 6) * 0.18)
    clock = 0
  }
  return {
    group: g, moveToSlot,
    /** Left alone, the arm goes on to another slot every couple of seconds. */
    tick(dt: number) {
      clock += dt
      if (clock > 2.4) moveToSlot(slot + 1)
      const p = Math.min(1, clock * 1.8), e = p * p * (3 - 2 * p)
      rail.position.x = THREE.MathUtils.lerp(from.x, to.x, e)
      hand.position.y = THREE.MathUtils.lerp(from.y, to.y, e)
    },
  }
}

/** 9. A raised floor tile that lifts off its pedestals and shows the cables. */
export function floorTile(): Openable {
  const g = new THREE.Group()
  box(g, [0.6, 0.004, 0.6], m.shade, 0, 0.002)
  ;[m.blue, m.blue, m.amber, m.green, m.rubber].forEach((c, i) => {
    const z = (i - 2) * 0.085
    cable(g, [[-0.29, 0.018, z], [-0.15, 0.018, z + Math.sin(i * 2) * 0.03], [0.02, 0.024, z - Math.cos(i) * 0.035], [0.17, 0.018, z + 0.012], [0.29, 0.018, z]], c, i === 4 ? 0.017 : 0.012)
  })
  for (const x of [-0.27, 0.27]) for (const z of [-0.27, 0.27]) {
    bev(g, [0.07, 0.006, 0.07], m.steel, x, 0.007, z, 0.002)
    cyl(g, 0.014, 0.04, m.steel, x, 0.03, z)
    cyl(g, 0.024, 0.01, m.brass, x, 0.022, z, 0, 0, 6)
    bev(g, [0.06, 0.006, 0.06], m.bright, x, 0.047, z, 0.002)
  }
  fuse(g)
  const tile = sub(g)
  bev(tile, [0.585, 0.03, 0.585], m.tan, 0, 0.065, 0, 0.007)
  box(tile, [0.592, 0.008, 0.592], m.rubber, 0, 0.066)
  slots(tile, 0, 0.0808, 0, 9, 7, 0.046, 0.055, 0.028, 0.016, 'y')
  for (const x of [-0.25, 0.25]) for (const z of [-0.25, 0.25]) screw(tile, x, 0.081, z, 'y', 0.012)
  fuse(tile)
  const movers: Movers = {}
  mover(movers, 'tile', tile, 'slide', 'x', 0, 0.5, 0.4, (v) => { tile.position.set(v * 0.5, v * 0.05, 0); tile.rotation.z = -v * 0.12 })
  return openable(g, movers, 'tile')
}

/** 10. A wire gate in a frame, padlocked. Its hinge is on the left. */
export function cageGate(width = 1.4, height = 1.9): Openable {
  const g = new THREE.Group()
  for (const s of [-1, 1]) {
    bev(g, [0.05, height, 0.05], m.graphite, (s * width) / 2, height / 2)
    bev(g, [0.11, 0.012, 0.11], m.frame, (s * width) / 2, 0.006)
    for (const x of [-0.035, 0.035]) screw(g, (s * width) / 2 + x, 0.014, 0.035, 'y', 0.008)
  }
  bev(g, [width, 0.05, 0.05], m.graphite, 0, height)
  const inner = width - 0.08
  return hinged(g, -width / 2 + 0.03, 0, 1.45, (leaf, movers) => {
    for (const y of [0.08, height / 2, height - 0.1]) bev(leaf, [inner, 0.04, 0.035], m.graphite, inner / 2, y)
    for (const x of [0.012, inner - 0.012]) bev(leaf, [0.024, height - 0.14, 0.03], m.graphite, x, height / 2 - 0.01)
    for (let x = 0.02; x <= inner; x += (inner - 0.04) / 16) cyl(leaf, 0.004, height - 0.18, m.steel, x, height / 2 - 0.01, 0, 0, 0, 5)
    for (let y = 0.2; y < height - 0.14; y += 0.11) cyl(leaf, 0.004, inner - 0.03, m.steel, inner / 2, y, 0.007, 0, Math.PI / 2, 5)
    for (const y of [0.3, height - 0.35]) { cyl(leaf, 0.018, 0.1, m.frame, -0.012, y, 0); box(leaf, [0.06, 0.05, 0.008], m.frame, 0.03, y, 0.022) }
    // Hasp and padlock.
    bev(leaf, [0.1, 0.05, 0.012], m.frame, inner - 0.05, 1.0, 0.024)
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 6, 8, Math.PI), m.bright)
    shackle.position.set(inner - 0.04, 0.985, 0.042)
    leaf.add(shackle)
    for (const x of [-0.022, 0.022]) cyl(leaf, 0.006, 0.02, m.bright, inner - 0.04 + x, 0.976, 0.042)
    const lock = sub(leaf, inner - 0.04, 0.94, 0.042)
    bev(lock, [0.07, 0.06, 0.03], m.brass, 0, 0, 0, 0.008)
    cyl(lock, 0.007, 0.004, m.shade, 0, -0.005, 0.017, Math.PI / 2)
    fuse(lock)
    mover(movers, 'padlock', lock, 'slide', 'y', 0, -0.014, 0.15)
    label(leaf, 0.24, 0.08, ['AUTHORISED', 'STAFF ONLY'], inner / 2, height / 2 + 0.16, 0.02, '#d4a93f', '#2a2416')
  })
}

/** 11. A workbench with spare drives, screwdrivers and a server with its lid off. */
export function workbench() {
  const g = new THREE.Group()
  bev(g, [1.5, 0.05, 0.72], m.wood, 0, 0.78, 0, 0.01)
  for (const x of [-0.66, 0.66]) {
    for (const z of [-0.28, 0.28]) { bev(g, [0.055, 0.74, 0.055], m.graphite, x, 0.385, z); cyl(g, 0.028, 0.016, m.rubber, x, 0.008, z) }
    box(g, [0.035, 0.035, 0.52], m.graphite, x, 0.2, 0)
  }
  box(g, [1.29, 0.03, 0.4], m.frame, 0, 0.22, -0.05)
  // Anti-static mat with its earth lead.
  bev(g, [0.72, 0.006, 0.56], m.blue, 0.3, 0.808, 0.01, 0.002)
  cable(g, [[0.64, 0.812, -0.24], [0.71, 0.815, -0.33], [0.72, 0.7, -0.37], [0.69, 0.45, -0.32]], m.yellow, 0.004)
  // Two spare drives, label up, connector towards the back.
  for (const x of [-0.54, -0.36]) {
    bev(g, [0.11, 0.028, 0.15], m.steel, x, 0.819, 0.12, 0.006)
    box(g, [0.075, 0.001, 0.09], m.white, x, 0.8335, 0.13)
    box(g, [0.055, 0.001, 0.012], m.blue, x - 0.006, 0.8343, 0.1)
    box(g, [0.05, 0.01, 0.008], m.gold, x, 0.819, 0.042)
    for (const a of [-0.045, 0.045]) screw(g, x + a, 0.834, 0.06, 'y', 0.004)
  }
  // Three screwdrivers with faceted handles, not quite straight.
  for (const [i, handle] of [m.amber, m.red, m.blue].entries()) {
    const s = sub(g, -0.5 + i * 0.05, 0.818, -0.13)
    s.rotation.y = (i - 1) * 0.16
    cyl(s, 0.013, 0.07, handle, 0, 0, 0.035, Math.PI / 2, 0, 6)
    cyl(s, 0.009, 0.012, m.rubber, 0, 0, -0.005, Math.PI / 2, 0, 6)
    cyl(s, 0.004, 0.1, m.bright, 0, 0, -0.06, Math.PI / 2, 0, 6)
  }
  // The open server: tray, board, processor under its heatsink, memory, fans and a supply.
  const tray = sub(g, 0.34, 0.811, 0)
  box(tray, [0.46, 0.008, 0.44], m.frame)
  for (const s of [-1, 1]) {
    box(tray, [0.008, 0.075, 0.44], m.frame, s * 0.226, 0.037)
    box(tray, [0.46, 0.075, 0.008], m.frame, 0, 0.037, s * 0.216)
    box(tray, [0.012, 0.012, 0.4], m.bright, s * 0.236, 0.04)
  }
  box(tray, [0.3, 0.004, 0.3], m.pcb, -0.06, 0.008, -0.04)
  box(tray, [0.08, 0.008, 0.08], m.bright, -0.09, 0.014, -0.05)
  for (let i = 0; i < 9; i++) box(tray, [0.072, 0.03, 0.003], m.steel, -0.09, 0.033, -0.082 + i * 0.008)
  for (let i = 0; i < 4; i++) {
    box(tray, [0.009, 0.006, 0.14], m.rubber, -0.015 + i * 0.022, 0.013, -0.05)
    if (i !== 2) { box(tray, [0.004, 0.028, 0.13], m.pcb, -0.015 + i * 0.022, 0.028, -0.05); box(tray, [0.005, 0.014, 0.1], m.shade, -0.015 + i * 0.022, 0.03, -0.05) }
  }
  for (let i = 0; i < 4; i++) {
    const x = -0.165 + i * 0.11
    bev(tray, [0.1, 0.066, 0.03], m.graphite, x, 0.038, 0.15, 0.004)
    cyl(tray, 0.028, 0.004, m.shade, x, 0.038, 0.167, Math.PI / 2, 0, 10)
    for (const a of [0, 1, 2]) box(tray, [0.05, 0.007, 0.002], m.steel, x, 0.038, 0.169).rotation.z = (a * Math.PI) / 3
    cyl(tray, 0.008, 0.005, m.bright, x, 0.038, 0.171, Math.PI / 2)
  }
  bev(tray, [0.1, 0.05, 0.17], m.steel, 0.16, 0.031, -0.12, 0.004)
  label(tray, 0.07, 0.03, ['800 W'], 0.16, 0.057, -0.12).rotation.x = -Math.PI / 2
  cable(tray, [[0.13, 0.045, -0.04], [0.11, 0.075, 0.01], [0.09, 0.02, 0.05]], m.yellow, 0.007)
  cable(tray, [[0.1, 0.012, -0.02], [0.08, 0.05, 0.08], [0.02, 0.014, 0.11]], m.red, 0.004)
  // The lid, leaning on the bench leg.
  const lid = sub(g, 0.735, 0.227, 0.05)
  lid.rotation.z = 0.2
  bev(lid, [0.012, 0.46, 0.44], m.frame, 0, 0, 0, 0.003)
  slots(lid, 0.0065, 0.08, 0, 8, 5, 0.035, 0.03, 0.022, 0.01, 'x')
  fuse(lid)
  fuse(tray)
  return { group: fuse(g) }
}

/** 12. A floor-standing cooling unit: a fan turning behind a ring guard, its controls and temperature. */
export function coolingUnit(body: THREE.Material = m.tan, temperature = '19.5°C') {
  const g = new THREE.Group(), movers: Movers = {}
  bev(g, [0.84, 1.8, 0.56], body, 0, 0.98, 0, 0.016)
  bev(g, [0.82, 0.08, 0.54], m.graphite, 0, 0.04)
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.032, 6, 24), m.frame)
  ring.position.set(0, 1.3, 0.29)
  g.add(ring)
  cyl(g, 0.29, 0.012, m.shade, 0, 1.3, 0.276, Math.PI / 2, 0, 24)
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2
    screw(g, Math.cos(a) * 0.3, 1.3 + Math.sin(a) * 0.3, 0.323, 'z', 0.009)
  }
  // Intake louvres in their frame, each blade tipped.
  bev(g, [0.72, 0.46, 0.012], m.frame, 0, 0.36, 0.281)
  box(g, [0.67, 0.42, 0.004], m.shade, 0, 0.36, 0.287)
  for (let i = 0; i < 10; i++) box(g, [0.66, 0.026, 0.006], m.steel, 0, 0.17 + i * 0.042, 0.296).rotation.x = -0.6
  // Control panel.
  bev(g, [0.46, 0.2, 0.014], m.graphite, 0, 0.75, 0.283)
  face(g, 0.22, 0.11, words(256, 128, [temperature], '#20262d', '#9ad1ad'), -0.08, 0.76, 0.2905)
  for (let i = 0; i < 3; i++) {
    const key = sub(g, 0.09 + (i % 2) * 0.06, 0.785 - Math.floor(i / 2) * 0.052, 0.294)
    bev(key, [0.04, 0.032, 0.012], i === 0 ? m.cream : m.frame, 0, 0, 0, 0.006)
    mover(movers, `key${i + 1}`, key, 'press', 'z', 0, -0.005, 0.08)
  }
  box(g, [0.014, 0.014, 0.004], m.lampOk, 0.15, 0.733, 0.291)
  label(g, 0.2, 0.034, ['ROOM UNIT'], 0, 1.74, 0.2815)
  // Service door edge with its two quarter-turn latches, and screws at the corners.
  box(g, [0.76, 0.004, 0.002], m.shade, 0, 0.895, 0.281)
  for (const x of [-0.36, 0.36]) {
    const turn = sub(g, x, 0.75, 0.283)
    cyl(turn, 0.018, 0.008, m.bright, 0, 0, 0, Math.PI / 2, 0, 10)
    box(turn, [0.022, 0.005, 0.003], m.shade, 0, 0, 0.005)
    mover(movers, x < 0 ? 'latch1' : 'latch2', turn, 'turn', 'z', 0, Math.PI / 2, 0.2)
    for (const y of [0.11, 1.84]) screw(g, x * 1.08, y, 0.281, 'z', 0.008)
  }
  slots(g, 0.421, 1.4, 0, 8, 10, 0.05, 0.045, 0.032, 0.014, 'x')
  slots(g, -0.421, 1.4, 0, 8, 10, 0.05, 0.045, 0.032, 0.014, 'x')
  fuse(g)
  const fan = sub(g, 0, 1.3, 0.3)
  cyl(fan, 0.055, 0.03, m.frame, 0, 0, 0, Math.PI / 2, 0, 10)
  cyl(fan, 0.025, 0.012, m.bright, 0, 0, 0.02, Math.PI / 2, 0, 10)
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2
    const blade = sub(fan)
    blade.rotation.z = a
    box(blade, [0.085, 0.2, 0.006], m.steel, 0.012, 0.15).rotation.set(0, 0.45, -0.18)
    blade.updateMatrix()
    for (const part of [...blade.children]) { part.updateMatrix(); part.applyMatrix4(blade.matrix); fan.add(part) }
    fan.remove(blade)
  }
  fuse(fan)
  // The wire guard in front of the blades: rings and four crossed bars.
  for (const r of [0.09, 0.16, 0.23]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(r, 0.004, 4, 24), m.graphite)
    hoop.position.set(0, 1.3, 0.335)
    g.add(hoop)
  }
  for (let i = 0; i < 4; i++) box(g, [0.58, 0.008, 0.008], m.graphite, 0, 1.3, 0.337).rotation.z = (i * Math.PI) / 4
  cyl(g, 0.04, 0.01, m.bright, 0, 1.3, 0.341, Math.PI / 2, 0, 10)
  mover(movers, 'fan', fan, 'spin', 'z', 0, -4.5)
  return { group: fuse(g), movers, tick: (dt: number) => run(movers, dt) }
}

/** 18. Six screens on a floor stand, each showing its own texture. */
export function monitorWall(screens: THREE.Texture[]) {
  const g = new THREE.Group()
  // Two mounting bars, a bezel with a back housing for each screen, and the stand.
  for (const y of [0.86, 1.24]) box(g, [1.6, 0.05, 0.03], m.frame, 0, y, -0.035)
  for (const x of [-0.55, 0.55]) {
    bev(g, [0.08, 1.2, 0.06], m.graphite, x, 0.63, -0.07)
    bev(g, [0.12, 0.035, 0.46], m.frame, x, 0.018, -0.04, 0.008)
    for (const z of [-0.24, 0.16]) cyl(g, 0.03, 0.012, m.rubber, x, 0.006, z)
    cable(g, [[x * 0.6, 0.72, -0.06], [x * 0.9, 0.5, -0.11], [x * 0.6, 0.04, -0.12]], m.rubber, 0.012)
  }
  // The two small players the screens run from, where the stand's leads end.
  for (const x of [-0.33, 0.33]) {
    bev(g, [0.14, 0.045, 0.1], m.graphite, x, 0.023, -0.12, 0.006)
    box(g, [0.008, 0.005, 0.002], m.lampOk, x + 0.05, 0.028, -0.171)
  }
  for (let i = 0; i < 6; i++) {
    const x = -0.54 + (i % 3) * 0.54, y = i < 3 ? 1.24 : 0.86
    bev(g, [0.53, 0.37, 0.028], m.graphite, x, y, 0, 0.006)
    bev(g, [0.3, 0.22, 0.02], m.shade, x, y, -0.02)
    box(g, [0.008, 0.005, 0.002], m.lampOk, x + 0.235, y - 0.178, 0.0145)
  }
  fuse(g)
  for (let i = 0; i < 6; i++) {
    const map = screens[i] ?? words(256, 160, [`CAM ${i + 1}`], '#2a3340', '#9ad1ad')
    face(g, 0.5, 0.34, map, -0.54 + (i % 3) * 0.54, i < 3 ? 1.243 : 0.863, 0.0145)
  }
  return { group: g }
}

/** Stand a prop in a scene. */
export function put<T extends { group: THREE.Group }>(scene: THREE.Scene, prop: T, x: number, y: number, z: number, turn = 0): T {
  prop.group.userData.object ??= `prop at ${x} ${z}`
  prop.group.position.set(x, y, z)
  prop.group.rotation.y = turn
  scene.add(prop.group)
  return prop
}
