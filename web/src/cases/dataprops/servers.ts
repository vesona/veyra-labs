/**
 * Racks and servers: the glass rack, thin and large servers, and a whole stack at the cost of a few draws.
 */
import * as THREE from 'three'
import { bev, box, cyl, drawn, face, fuse, label, lit, m, port, screw, slots, socket, solid, sub, unit, words } from './parts'
import { hinged, mover, run, type Movers, type Openable } from './moving'

/** Unit numbers, one above another, at the pitch `serverStack` fills a rack with. */
function unitNumbers(into: THREE.Object3D, x: number, z: number) {
  drawn(into, 0.017, 40 * 0.047, 32, (g, W, H) => {
    g.fillStyle = '#2f3740'
    g.fillRect(0, 0, W, H)
    g.fillStyle = '#e3e8ee'
    g.font = '700 17px sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    for (let u = 0; u < 40; u++) {
      const y = H - ((u + 0.5) * H) / 40
      g.fillText(String(u + 1), W / 2, y)
      g.fillRect(0, y + H / 80, W, 1)
    }
  }, x, 0.0585 + 20 * 0.047, z)
}

/** 1. A rack with a glass door, numbered rails and vented sides. */
export function glassRack(): Openable {
  const g = new THREE.Group(), w = 0.62, h = 2.02, d = 0.88, t = 0.032
  for (const y of [t / 2, h - t / 2]) bev(g, [w, t, d], m.graphite, 0, y, 0, 0.008)
  for (const s of [-1, 1]) {
    box(g, [t, h - t * 2, d], m.graphite, (s * (w - t)) / 2, h / 2)
    // A lift-off side panel with its vents, latch and screws.
    bev(g, [0.006, h - 0.14, d - 0.1], m.frame, s * (w / 2 + 0.001), h / 2)
    for (const y of [0.42, 1.6]) slots(g, s * (w / 2 + 0.0045), y, 0, 9, 12, 0.062, 0.026, 0.042, 0.009, 'x')
    bev(g, [0.008, 0.05, 0.028], m.shade, s * (w / 2 + 0.005), h / 2)
    for (const y of [0.1, h - 0.1]) for (const z of [-0.36, 0.36]) screw(g, s * (w / 2 + 0.005), y, z, 'x', 0.007)
  }
  box(g, [w - t * 2, h - t * 2, t], m.shade, 0, h / 2, -d / 2 + t / 2)
  // Cable entry with a brush in the roof.
  box(g, [0.3, 0.003, 0.08], m.shade, 0, h + 0.001, -0.3)
  slots(g, 0, h + 0.003, -0.3, 24, 1, 0.012, 0, 0.004, 0.07, 'y', m.rubber)
  // Four rails with three square holes to a unit; the front pair carry the unit numbers.
  for (const x of [-0.24, 0.24]) for (const z of [0.272, -d / 2 + 0.1]) {
    box(g, [0.025, h - t * 2, 0.018], m.bright, x, h / 2, z)
    for (let u = 0; u < 40; u++) for (const dy of [-0.0145, 0, 0.0145]) box(g, [0.007, 0.007, 0.001], m.shade, x + Math.sign(x) * 0.006, 0.082 + u * 0.047 + dy, z + 0.0095)
  }
  for (const x of [-0.2435, 0.2435]) unitNumbers(g, x - Math.sign(x) * 0.0005, 0.2825)
  const dw = w - t * 2, dh = h - t * 2
  return hinged(g, -w / 2 + t, d / 2 + 0.006, 1.65, (leaf, movers) => {
    for (const x of [0.019, dw - 0.019]) bev(leaf, [0.038, dh, 0.022], m.graphite, x, h / 2, 0.011)
    for (const y of [h / 2 + dh / 2 - 0.019, h / 2 - dh / 2 + 0.019]) bev(leaf, [dw - 0.076, 0.038, 0.022], m.graphite, dw / 2, y, 0.011)
    box(leaf, [dw - 0.084, dh - 0.084, 0.008], m.tinted, dw / 2, h / 2, 0.011)
    // A pale band, so a shut door does not read as an open one.
    box(leaf, [dw - 0.084, 0.028, 0.01], m.white, dw / 2, 1.76, 0.011)
    for (const y of [0.22, h / 2, h - 0.22]) cyl(leaf, 0.01, 0.09, m.bright, 0.004, y, 0.022)
    // A swing handle on its plate, with the key above it.
    bev(leaf, [0.032, 0.2, 0.008], m.frame, dw - 0.019, h / 2, 0.026)
    const latch = sub(leaf, dw - 0.019, h / 2 + 0.05, 0.038)
    bev(latch, [0.022, 0.15, 0.018], m.bright, 0, -0.07, 0)
    fuse(latch)
    mover(movers, 'latch', latch, 'turn', 'z', 0, -1.4)
    cyl(leaf, 0.008, 0.008, m.gold, dw - 0.019, h / 2 + 0.078, 0.032, Math.PI / 2)
    label(leaf, 0.11, 0.03, ['RACK A3'], dw / 2, h - 0.055, 0.0225)
  })
}

export type DriveState = 'ok' | 'busy' | 'failed' | 'empty'

export type Server = {
  group: THREE.Group
  movers: Movers
  pullDrive: (i: number) => void
  insertDrive: (i: number) => void
  setDrive: (i: number, state: DriveState) => void
  setPower: (on: boolean) => void
  tick: (dt: number) => void
}

/** A server chassis open at the front, one bay and one sled with depth for each drive. `old` gear is chunkier. */
function server(width: number, height: number, depth: number, body: THREE.Material, columns: number, states: DriveState[], old: boolean, extra?: (g: THREE.Group) => void): Server {
  const g = new THREE.Group(), rows = Math.ceil(states.length / columns)
  const bayW = (width - 0.08) / columns, bayH = (height - 0.008) / rows, bayD = 0.16, front = depth / 2
  const rear = -depth / 2, strip = width / 2 - 0.038
  // The shell round the bays, then the solid rear half.
  box(g, [width, height, depth - bayD], body, 0, height / 2, -bayD / 2)
  for (const y of [0.002, height - 0.002]) box(g, [width, 0.004, bayD], body, 0, y, front - bayD / 2)
  for (const s of [-1, 1]) box(g, [0.004, height, bayD], body, s * (width / 2 - 0.002), height / 2, front - bayD / 2)
  // The solid strip to the right carries the power button and lamps.
  bev(g, [0.072, height - 0.008, bayD], body, strip, height / 2, front - bayD / 2, 0.003)
  for (let c = 1; c < columns; c++) box(g, [0.004, height - 0.008, bayD], body, -width / 2 + 0.004 + c * bayW, height / 2, front - bayD / 2)
  for (let r = 1; r < rows; r++) box(g, [width - 0.08, 0.004, bayD], body, -0.036, 0.004 + r * bayH, front - bayD / 2)
  // The backplane connector each drive mates with, seen when a bay is empty.
  states.forEach((_, i) => {
    const x = -width / 2 + 0.004 + ((i % columns) + 0.5) * bayW, y = 0.004 + (rows - 1 - Math.floor(i / columns) + 0.5) * bayH
    box(g, [bayW - 0.012, bayH - 0.012, 0.003], m.shade, x, y, front - bayD + 0.0015)
    box(g, [bayW * 0.3, 0.008, 0.012], m.gold, x, y, front - bayD + 0.008)
  })
  // Slide rails, and a rack ear with its screws at each side.
  for (const s of [-1, 1]) {
    box(g, [0.012, 0.012, depth - 0.04], m.bright, s * (width / 2 + 0.006), height / 2)
    bev(g, [0.028, height, 0.005], old ? body : m.frame, s * (width / 2 + 0.014), height / 2, front - 0.004, 0.0015)
    for (const y of height > 0.1 ? [0.02, height - 0.02] : [height / 2]) screw(g, s * (width / 2 + 0.018), y, front - 0.0005, 'z', 0.0055, old ? m.brass : m.bright)
  }
  // Lid: a seam, vents towards the front and two captive screws.
  box(g, [width - 0.02, 0.0012, 0.003], m.shade, 0, height + 0.0006, front - bayD - 0.02)
  slots(g, 0, height + 0.0006, front - bayD - 0.07, 16, 4, (width - 0.08) / 16, 0.016, 0.012, 0.007, 'y')
  for (const x of [-width / 2 + 0.03, width / 2 - 0.03]) screw(g, x, height + 0.001, front - bayD - 0.02, 'y', 0.006)
  // Power button and lamps on the strip, a pull-out tag with the asset number on top.
  const movers: Movers = {}
  const press = sub(g, strip - 0.008, height / 2 - (rows > 1 ? 0.03 : 0), front + 0.002)
  cyl(press, 0.0095, 0.005, m.shade, 0, 0, 0, Math.PI / 2, 0, 10)
  mover(movers, 'powerButton', press, 'press', 'z', 0, -0.002, 0.08)
  if (rows > 1) {
    slots(g, strip, 0.028, front + 0.0006, 7, 2, 0.008, 0.008, 0.004, 0.004)
    for (const x of [-0.018, 0, 0.018]) box(g, [0.01, 0.004, 0.002], m.shade, strip + x, 0.085, front + 0.001)
  }
  // The back: two supplies with their fans, inlets and pull handles, and the network ports.
  const back = sub(g, 0, 0, rear)
  back.rotation.y = Math.PI
  const psu = Math.min(0.11, width * 0.22)
  for (const k of [0, 1]) {
    const x = -width / 2 + 0.012 + psu / 2 + k * (psu + 0.008), y = height / 2
    bev(back, [psu, height - 0.012, 0.008], m.frame, x, y, 0.002, 0.002)
    socket(back, x + psu * 0.22, y, 0.005, Math.min(1, height / 0.05))
    slots(back, x - psu * 0.24, y, 0.0068, 4, 3, 0.01, (height - 0.02) / 3, 0.006, (height - 0.03) / 3)
    box(back, [psu * 0.3, 0.004, 0.01], m.orange, x - psu * 0.2, height - 0.006, 0.008)
  }
  for (let i = 0; i < 4; i++) port(back, width / 2 - 0.03 - i * 0.026, height / 2, 0, 0.9)
  fuse(back)
  extra?.(g)
  const power = box(g, [0.01, 0.01, 0.004], m.lampOk, strip + 0.014, height / 2 - (rows > 1 ? 0.03 : 0), front + 0.002)
  power.userData.keep = true
  fuse(g)

  const sleds = states.map((_, i) => {
    const column = i % columns, row = rows - 1 - Math.floor(i / columns)
    const sled = sub(g, -width / 2 + 0.004 + (column + 0.5) * bayW, 0.004 + (row + 0.5) * bayH, front)
    const tall = bayH - 0.01, wide = bayW - 0.01
    bev(sled, [wide, tall, 0.012], old ? m.cream : m.bright, 0, 0, 0.006, 0.002)
    // The tray's two sides and the drive sitting in it, with its label and edge connector.
    for (const s of [-1, 1]) box(sled, [0.003, tall - 0.008, 0.14], m.graphite, s * (wide / 2 - 0.0045), 0, -0.07)
    bev(sled, [wide - 0.014, tall - 0.01, 0.128], m.graphite, 0, 0, -0.072, 0.003)
    box(sled, [wide * 0.6, 0.001, 0.07], m.white, 0, (tall - 0.01) / 2 + 0.0005, -0.06)
    box(sled, [wide * 0.45, 0.001, 0.008], m.shade, -wide * 0.05, (tall - 0.01) / 2 + 0.0012, -0.04)
    box(sled, [wide * 0.3, 0.006, 0.008], m.white, 0, 0, -0.14)
    for (const z of [-0.035, -0.11]) for (const s of [-1, 1]) screw(sled, s * (wide / 2 - 0.0025), 0, z, 'x', 0.003, m.white)
    if (old) {
      // A wire loop to pull by, and vents above it.
      const loop = sub(sled, 0, -tall * 0.18, 0.012)
      for (const s of [-1, 1]) box(loop, [0.006, 0.006, 0.02], m.shade, s * wide * 0.22, 0, 0.008)
      cyl(loop, 0.004, wide * 0.44 + 0.006, m.shade, 0, 0, 0.018, 0, Math.PI / 2)
      fuse(loop)
      mover(movers, `latch${i + 1}`, loop, 'hinge', 'x', 0, 0.9, 0.15)
      slots(sled, -wide * 0.08, tall * 0.2, 0.0125, 6, 2, wide * 0.1, 0.008, wide * 0.06, 0.004)
    } else {
      slots(sled, -wide * 0.06, tall * 0.14, 0.0125, 7, 2, wide * 0.095, tall * 0.24, wide * 0.055, tall * 0.13)
      // The latch lever, a little proud and tilted, with its release button.
      // Its hinge is at the left end, so the lever swings out towards the hand.
      const lever = sub(sled, -wide * 0.41, -tall * 0.28, 0.013)
      bev(lever, [wide * 0.62, tall * 0.26, 0.006], m.graphite, wide * 0.31, 0, 0.002, 0.002)
      mover(movers, `latch${i + 1}`, lever, 'hinge', 'y', 0, -0.9, 0.15)
      bev(sled, [wide * 0.14, tall * 0.3, 0.007], m.blue, wide * 0.3, -tall * 0.27, 0.015, 0.002)
    }
    fuse(sled)
    const lamp = box(sled, [0.007, 0.007, 0.004], m.lampOk, wide / 2 - 0.009, tall / 2 - 0.007, 0.0135)
    lamp.name = `light-drive${i + 1}`
    mover(movers, `sled${i + 1}`, sled, 'slide', 'z', 0, 0.15, 0.3)
    return { sled, lamp }
  })
  let on = true, clock = 0
  const light = () => {
    power.material = on ? m.lampOk : m.lampOff
    sleds.forEach(({ sled, lamp }, i) => {
      const state = states[i]
      sled.visible = state !== 'empty'
      lamp.material = !on ? m.lampOff : state === 'ok' ? m.lampOk : state === 'busy' ? (Math.floor(clock * 8) % 2 ? m.lampOff : m.lampWarn) : Math.floor(clock * 4) % 2 ? m.lampOff : m.lampFail
    })
  }
  light()
  power.name = 'light-power'
  return {
    group: g,
    movers,
    pullDrive: (i) => movers[`sled${i + 1}`]?.set(1),
    insertDrive: (i) => movers[`sled${i + 1}`]?.set(0),
    setDrive: (i, state) => { if (sleds[i]) { states[i] = state; light() } },
    setPower: (yes) => { on = yes; light() },
    tick(dt) {
      clock += dt
      run(movers, dt)
      light()
    },
  }
}

/** 2. A thin server with four drives. */
export const thinServer = (states: DriveState[] = ['ok', 'ok', 'busy', 'ok']) => server(0.44, 0.044, 0.54, m.graphite, 4, [...states], false)

/** 7. A large old server with eight drives, a handle each side and a name on a small display. */
export const largeServer = (name = 'NODE-OLD04', states: DriveState[] = ['ok', 'busy', 'ok', 'failed', 'ok', 'ok', 'empty', 'ok']) =>
  server(0.48, 0.176, 0.58, m.brown, 4, [...states], true, (g) => {
    for (const s of [-1, 1]) {
      for (const y of [0.044, 0.132]) box(g, [0.012, 0.012, 0.034], m.brass, s * 0.258, y, 0.303)
      cyl(g, 0.008, 0.11, m.brass, s * 0.258, 0.088, 0.32)
    }
    bev(g, [0.066, 0.036, 0.004], m.shade, 0.204, 0.13, 0.292, 0.001)
    face(g, 0.058, 0.028, words(192, 96, [name], '#20262d', '#f0c06d'), 0.204, 0.13, 0.2945)
    label(g, 0.052, 0.018, ['EST. 2009'], 0.204, 0.157, 0.2945, '#d8d0bd')
  })

/** A rack's worth of thin servers as four instanced meshes, however many there are. */
export function serverStack(count = 40) {
  const g = new THREE.Group()
  const bodies = new THREE.InstancedMesh(unit, m.graphite, count), sleds = new THREE.InstancedMesh(unit, m.bright, count * 4)
  // Ears, vents, latch levers and release tabs: one mesh, coloured piece by piece.
  const bits: [number, number, number, number, number, number, number][] = []
  const lamps = new THREE.InstancedMesh(unit, lit(0xffffff), count * 4)
  const at = new THREE.Matrix4(), tint = new THREE.Color()
  for (let u = 0; u < count; u++) {
    const y = u * 0.047 + 0.022
    bodies.setMatrixAt(u, at.makeScale(0.44, 0.042, 0.54).setPosition(0, y, 0))
    for (let i = 0; i < 4; i++) {
      const n = u * 4 + i, x = -0.162 + i * 0.087
      sleds.setMatrixAt(n, at.makeScale(0.08, 0.032, 0.012).setPosition(x, y, 0.276))
      bits.push([0.05, 0.007, 0.004, x - 0.008, y - 0.008, 0.2835, 0x39424c], [0.011, 0.009, 0.005, x + 0.028, y - 0.008, 0.284, 0x4b86bd], [0.05, 0.005, 0.001, x - 0.008, y + 0.006, 0.2825, 0x59636e])
      lamps.setMatrixAt(n, at.makeScale(0.007, 0.007, 0.004).setPosition(x + 0.028, y + 0.007, 0.283))
      lamps.setColorAt(n, tint.set(u % 5 === 0 && i === 1 ? 0xefa53a : 0x4ee08a))
    }
    for (const s of [-1, 1]) bits.push([0.034, 0.042, 0.004, s * 0.237, y, 0.285, 0x8e9aa6], [0.008, 0.008, 0.002, s * 0.243, y, 0.288, 0x39424c])
    for (let k = 0; k < 4; k++) bits.push([0.004, 0.028, 0.002, 0.18 + k * 0.009, y, 0.2705, 0x2f3740])
  }
  const detail = new THREE.InstancedMesh(unit, solid(0xffffff, 0.5, 0.35), bits.length)
  bits.forEach(([w, h, d, x, y, z, color], i) => {
    detail.setMatrixAt(i, at.makeScale(w, h, d).setPosition(x, y, z))
    detail.setColorAt(i, tint.set(color))
  })
  for (const mesh of [bodies, sleds, detail, lamps]) {
    mesh.userData.seeThrough = true
    mesh.computeBoundingSphere()
    g.add(mesh)
  }
  return { group: g }
}
