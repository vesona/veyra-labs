/**
 * Physical security: card reader, badge, secured door, cameras and the door controller.
 */
import * as THREE from 'three'
import { bev, box, cable, cyl, drawn, fuse, label, m, screw, sub } from './parts'
import { hinged, mover, type Openable } from './moving'

export type ReaderState = 'idle' | 'granted' | 'denied' | 'offline'

/** 13. A card reader for a wall. Its origin is the middle of its back. */
export function cardReader() {
  const g = new THREE.Group()
  bev(g, [0.096, 0.158, 0.012], m.steel, 0, 0, 0.006, 0.004)
  bev(g, [0.084, 0.146, 0.026], m.graphite, 0, 0, 0.022, 0.01)
  // The tap area: a card and the waves coming off it.
  for (const [r, arc] of [[0.012, 1.7], [0.021, 1.7], [0.03, 1.7]]) {
    const wave = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0022, 4, 8, arc), m.white)
    wave.position.set(-0.012, -0.022, 0.0355)
    wave.rotation.z = -arc / 2
    g.add(wave)
  }
  box(g, [0.014, 0.022, 0.002], m.white, -0.022, -0.022, 0.0355)
  bev(g, [0.07, 0.02, 0.004], m.shade, 0, 0.05, 0.0345, 0.001)
  for (const y of [-0.064, 0.068]) screw(g, 0, y, 0.0355, 'z', 0.004)
  const lamp = box(g, [0.06, 0.01, 0.006], m.lampWarn, 0, 0.05, 0.0362)
  lamp.userData.keep = true
  fuse(g)
  let state: ReaderState = 'idle', clock = 0
  const show = () => (lamp.material = state === 'idle' ? m.lampWarn : state === 'granted' ? m.lampOk : state === 'denied' && Math.floor(clock * 10) % 2 === 0 ? m.lampFail : m.lampOff)
  return { group: g, setState: (s: ReaderState) => { state = s; show() }, tick: (dt: number) => { clock += dt; show() } }
}

/** 14. An employee's badge on its lanyard, hanging from its origin. */
export function badge(name: string, role: string) {
  const g = new THREE.Group()
  for (const s of [-1, 1]) box(g, [0.012, 0.125, 0.002], m.blue, s * 0.021, -0.05).rotation.z = s * 0.34
  bev(g, [0.022, 0.018, 0.008], m.bright, 0, -0.106, 0, 0.002)
  box(g, [0.01, 0.022, 0.003], m.steel, 0, -0.118, 0.003)
  bev(g, [0.096, 0.142, 0.005], m.white, 0, -0.194, 0, 0.002)
  box(g, [0.03, 0.006, 0.006], m.shade, 0, -0.132)
  drawn(g, 0.088, 0.122, 256, (c, W, H) => {
    c.fillStyle = '#eef1f5'
    c.fillRect(0, 0, W, H)
    c.fillStyle = '#3c6f9c'
    c.fillRect(0, 0, W, 56)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = '#ffffff'
    c.font = '700 32px sans-serif'
    c.fillText('ACCESS ID', W / 2, 30)
    c.fillStyle = '#c3ccd6'
    c.fillRect(W / 2 - 50, 70, 100, 118)
    c.fillStyle = '#6b7784'
    c.beginPath()
    c.arc(W / 2, 112, 26, 0, 7)
    c.ellipse(W / 2, 188, 42, 40, 0, Math.PI, 0)
    c.fill()
    c.fillStyle = '#2a3038'
    c.font = '700 30px sans-serif'
    c.fillText(name, W / 2, 222, W - 16)
    c.font = '600 24px sans-serif'
    c.fillText(role, W / 2, 256, W - 16)
    for (let x = 40, i = 0; x < W - 40; x += 7, i++) c.fillRect(x, H - 62, i % 3 ? 2 : 5, 40)
  }, 0, -0.2, 0.0029)
  return { group: fuse(g) }
}

/** 15. A door in its frame with a closer and a lever handle, glass or solid, hinged on the left. */
export function securityDoor(glass = true): Openable {
  const g = new THREE.Group(), w = 0.94, h = 2.02
  for (const s of [-1, 1]) {
    bev(g, [0.06, h, 0.12], m.graphite, (s * w) / 2, h / 2)
    box(g, [0.012, h - 0.06, 0.02], m.rubber, s * (w / 2 - 0.032), h / 2 - 0.03, -0.035)
  }
  bev(g, [w + 0.06, 0.06, 0.12], m.graphite, 0, h)
  // Closer on the head, and the strike plate the latch meets.
  bev(g, [0.24, 0.06, 0.06], m.steel, -0.22, h - 0.08, 0.062, 0.01)
  for (const x of [-0.31, -0.13]) screw(g, x, h - 0.08, 0.093)
  box(g, [0.3, 0.012, 0.014], m.bright, -0.02, h - 0.042, 0.075)
  box(g, [0.004, 0.11, 0.03], m.bright, w / 2 - 0.032, 1.02, 0)
  const dw = w - 0.06
  return hinged(g, -w / 2 + 0.03, 0, 1.55, (leaf, movers) => {
    const slab = glass ? m.glass : m.brown
    if (glass) {
      box(leaf, [dw - 0.14, h - 0.22, 0.012], slab, dw / 2, h / 2)
      for (const x of [0.04, dw - 0.04]) bev(leaf, [0.08, h - 0.04, 0.042], m.frame, x, h / 2)
      for (const y of [0.11, h - 0.11]) bev(leaf, [dw - 0.16, 0.18, 0.042], m.frame, dw / 2, y)
    } else {
      bev(leaf, [dw, h - 0.04, 0.042], slab, dw / 2, h / 2)
      // A narrow vision panel.
      bev(leaf, [0.14, 0.46, 0.05], m.graphite, dw - 0.24, 1.46)
      box(leaf, [0.11, 0.43, 0.053], m.glass, dw - 0.24, 1.46)
    }
    box(leaf, [dw - 0.04, 0.16, 0.046], m.bright, dw / 2, 0.11)
    for (const x of [0.06, dw - 0.06]) for (const y of [0.06, 0.16]) screw(leaf, x, y, 0.025)
    for (const y of [0.24, h / 2, h - 0.24]) cyl(leaf, 0.013, 0.11, m.bright, 0.002, y, 0.028)
    bev(leaf, [0.045, 0.17, 0.008], m.bright, dw - 0.07, 1.02, 0.025)
    cyl(leaf, 0.026, 0.008, m.steel, dw - 0.07, 1.05, 0.033, Math.PI / 2, 0, 10)
    const lever = sub(leaf, dw - 0.07, 1.05, 0.052)
    cyl(lever, 0.011, 0.045, m.bright, 0, 0, 0, Math.PI / 2)
    cyl(lever, 0.012, 0.13, m.bright, -0.055, 0, 0.02, 0, Math.PI / 2)
    fuse(lever)
    mover(movers, 'latch', lever, 'turn', 'z', 0, 0.7, 0.15)
    cyl(leaf, 0.012, 0.008, m.shade, dw - 0.07, 0.975, 0.031, Math.PI / 2)
    box(leaf, [0.16, 0.014, 0.012], m.bright, 0.24, h - 0.075, 0.04).rotation.z = -0.18
  })
}

/** 16. A bullet or dome camera. Its origin is where it is fixed to the ceiling or an arm; it hangs from there. */
export function cctv(kind: 'bullet' | 'dome') {
  const g = new THREE.Group()
  cyl(g, 0.055, 0.016, m.white, 0, -0.008, 0, 0, 0, 12)
  for (const x of [-0.04, 0.04]) cyl(g, 0.006, 0.004, m.shade, x, -0.017, 0, 0, 0, 6)
  const head = sub(g, 0, kind === 'dome' ? -0.04 : -0.11)
  let lamp: THREE.Mesh
  if (kind === 'bullet') {
    cyl(g, 0.012, 0.06, m.steel, 0, -0.045)
    cyl(g, 0.02, 0.034, m.frame, 0, -0.07, 0, 0, Math.PI / 2, 8)
    cyl(head, 0.042, 0.17, m.white, 0, 0, 0.03, Math.PI / 2, 0, 12)
    cyl(head, 0.046, 0.02, m.graphite, 0, 0, -0.055, Math.PI / 2, 0, 12)
    // Sun hood, lens ring, glass and the ring of night emitters.
    bev(head, [0.07, 0.008, 0.2], m.white, 0, 0.046, 0.055, 0.003)
    for (const x of [-0.036, 0.036]) box(head, [0.006, 0.024, 0.19], m.white, x, 0.032, 0.055).rotation.z = x > 0 ? 0.6 : -0.6
    cyl(head, 0.038, 0.012, m.graphite, 0, 0, 0.12, Math.PI / 2, 0, 12)
    cyl(head, 0.018, 0.008, m.shade, 0, 0, 0.128, Math.PI / 2, 0, 10)
    cyl(head, 0.007, 0.004, m.blue, 0, 0, 0.133, Math.PI / 2, 0, 8)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      cyl(head, 0.004, 0.003, m.bright, Math.cos(a) * 0.028, Math.sin(a) * 0.028, 0.127, Math.PI / 2, 0, 6)
    }
    cable(head, [[0, -0.01, -0.06], [0, 0.012, -0.095], [0, 0.07, -0.07], [0, 0.1, -0.035]], m.rubber, 0.006)
    lamp = box(head, [0.01, 0.01, 0.006], m.lampOk, 0.028, -0.026, 0.118)
  } else {
    cyl(g, 0.078, 0.03, m.white, 0, -0.03, 0, 0, 0, 16)
    cyl(g, 0.066, 0.008, m.graphite, 0, -0.049, 0, 0, 0, 16)
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.6
      cyl(g, 0.005, 0.004, m.shade, Math.sin(a) * 0.07, -0.046, Math.cos(a) * 0.07, 0, 0, 6)
    }
    head.add(new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), m.graphite))
    head.position.y = -0.052
    cyl(head, 0.022, 0.014, m.shade, 0, -0.026, 0.045, Math.PI / 2 - 0.4, 0, 10)
    cyl(head, 0.012, 0.008, m.blue, 0, -0.03, 0.053, Math.PI / 2 - 0.4, 0, 8)
    lamp = box(g, [0.012, 0.01, 0.008], m.lampOk, 0, -0.03, 0.078)
  }
  lamp.userData.keep = true
  fuse(head)
  fuse(g)
  return {
    group: g,
    setOnline: (on: boolean) => { lamp.material = on ? m.lampOk : m.lampFail },
    /** Turn to a point in the scene. */
    lookAt: (x: number, y: number, z: number) => { head.lookAt(x, y, z) },
  }
}

/** 17. A door controller on a wall, its board and labelled terminals behind a hinged lid. */
export function doorController(): Openable {
  const g = new THREE.Group()
  box(g, [0.36, 0.44, 0.02], m.frame, 0, 0, 0.01)
  for (const s of [-1, 1]) {
    box(g, [0.012, 0.44, 0.08], m.frame, s * 0.174, 0, 0.06)
    box(g, [0.36, 0.012, 0.08], m.frame, 0, s * 0.214, 0.06)
  }
  // Board on standoffs: chips, relay, and a screw terminal beside each printed name.
  box(g, [0.29, 0.3, 0.004], m.pcb, 0, 0.035, 0.024)
  for (const x of [-0.13, 0.13]) for (const y of [-0.1, 0.17]) screw(g, x, y, 0.028, 'z', 0.007)
  const names = ['12V +', 'GND', 'LOCK', 'REX', 'DOOR SENSE']
  drawn(g, 0.13, 0.25, 256, (c, W, H) => {
    c.fillStyle = '#eef3ee'
    c.font = '700 40px sans-serif'
    c.textAlign = 'right'
    c.textBaseline = 'middle'
    names.forEach((t, i) => c.fillText(t, W - 6, (H * (i + 0.5)) / 5, W - 10))
  }, -0.005, 0.035, 0.0265, true)
  const colors = [m.red, m.rubber, m.yellow, m.blue, m.green]
  for (let i = 0; i < 5; i++) {
    const y = 0.135 - i * 0.05
    bev(g, [0.04, 0.032, 0.022], m.green, 0.095, y, 0.037, 0.003)
    screw(g, 0.095, y, 0.049, 'z', 0.008, m.brass)
    cable(g, [[0.114, y, 0.038], [0.14, y - 0.012, 0.045], [0.135 - i * 0.005, -0.13, 0.042], [0.05 - i * 0.012, -0.19, 0.05], [0.05 - i * 0.012, -0.214, 0.05]], colors[i], 0.0035)
  }
  bev(g, [0.055, 0.045, 0.028], m.blue, -0.09, -0.07, 0.04, 0.004)
  box(g, [0.045, 0.045, 0.008], m.shade, -0.085, 0.13, 0.03)
  for (let i = 0; i < 4; i++) cyl(g, 0.008, 0.02, m.graphite, -0.105 + i * 0.022, 0.07, 0.036, Math.PI / 2)
  box(g, [0.01, 0.01, 0.004], m.lampOk, -0.085, -0.025, 0.028)
  bev(g, [0.11, 0.02, 0.04], m.graphite, 0.026, -0.21, 0.05)
  cable(g, [[0.026, -0.21, 0.05], [0.026, -0.26, 0.045], [0.03, -0.31, 0.012]], m.rubber, 0.012)
  return hinged(g, -0.18, 0.102, 1.7, (leaf) => {
    bev(leaf, [0.36, 0.44, 0.016], m.steel, 0.18, 0, 0.008, 0.005)
    bev(leaf, [0.3, 0.38, 0.004], m.steel, 0.18, 0, 0.017, 0.002)
    for (const y of [-0.15, 0.15]) cyl(leaf, 0.008, 0.07, m.frame, 0.002, y, 0.016)
    cyl(leaf, 0.014, 0.012, m.bright, 0.315, 0, 0.022, Math.PI / 2, 0, 10)
    box(leaf, [0.003, 0.014, 0.002], m.shade, 0.315, 0, 0.029)
    label(leaf, 0.2, 0.06, ['DOOR 1', 'CONTROLLER'], 0.17, 0.13, 0.0195)
    for (const x of [0.04, 0.32]) for (const y of [-0.18, 0.18]) screw(leaf, x, y, 0.02, 'z', 0.006)
  }, 'lid')
}
