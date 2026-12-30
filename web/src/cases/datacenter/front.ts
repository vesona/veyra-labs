/** What a job's rack shows on its front: a screen, a beacon on top and the lights under the screen. */
import * as THREE from 'three'
import { type Kit, panel } from '../../night/kit'
import { painted, screenMaterial } from '../../night/textures'
import type { Job, Look, Shown } from './jobs'

export const amber = 0xefa53a, green = 0x35c97a, red = 0xe0453a, blue = 0x3aa0ee, off = 0x26323c
export const COLOR: Record<Look, number> = { broken: amber, healthy: green }
export const INK: Record<Look, string> = { broken: '#ffc463', healthy: '#74e0a3' }
export const STATE: Record<Look, string> = { broken: 'NEEDS WORK', healthy: 'HEALTHY' }
export const FONT = '"Source Sans 3 Variable", sans-serif'

/** The rack's recess and drive sleds, drawn with the other boxes. `at` stands on the floor facing +z. */
export function jobRecess(at: Kit, inside = 0.6) {
  // A shelf from side to side holds the drives, which hold the screen.
  at.box(0, 0.91, 0.33, inside, 0.022, 0.22, 0x59646f, { surface: 'metal' })
  at.box(0, 1.21, 0.41, 0.56, 0.48, 0.06, 0x11161c, { surface: 'satin' })
  for (let k = 0; k < 5; k++) at.box(-0.22 + k * 0.11, 0.932, 0.37, 0.095, 0.28, 0.14, 0x59646f, { surface: 'metal' })
}

export const shownBy = (shown: Record<string, Shown>, job: Job): Shown => shown[job.id] ?? { look: 'broken', line: job.look }

export type Row = { service: string; server: string; state: string; ink: string }

/** A board of services in two columns, on whatever colour is already there: what each is, where it runs and how it is. */
export function serviceBoard(g: CanvasRenderingContext2D, box: { w: number; h: number; pad: number; ink: string }, title: string, rows: Row[]) {
  const { w, h, pad } = box, top = pad + h * 0.13, tall = Math.min(64, (h - top - pad * 0.6) / Math.ceil(rows.length / 2)), wide = (w - pad * 3) / 2
  g.textBaseline = 'top'
  g.fillStyle = box.ink
  g.font = `700 ${Math.round(h * 0.09)}px ${FONT}`
  g.fillText(title, pad, pad * 0.8)
  rows.forEach((row, i) => {
    const x = pad + (i % 2) * (wide + pad), y = top + Math.floor(i / 2) * tall
    g.fillStyle = row.ink
    g.fillRect(x, y + 3, 7, tall - 12)
    g.font = `700 ${Math.round(tall * 0.42)}px ${FONT}`
    g.fillText(row.service, x + 16, y, wide - 16)
    g.font = `600 ${Math.round(tall * 0.34)}px ${FONT}`
    g.fillText(`${row.server} · ${row.state}`, x + 16, y + tall * 0.44, wide - 16)
  })
}

/** The jobs as rows of that board. */
export const jobRows = (jobs: Job[], shown: Record<string, Shown>): Row[] => jobs.map((job) => {
  const { look } = shownBy(shown, job)
  return { service: job.service, server: job.server, state: look === 'healthy' ? 'UP' : job.down, ink: INK[look] }
})

const DRIVES = 5, FANS = 4, LAMPS = DRIVES + FANS

/**
 * The parts of every job's front that change, added after the boxes are built. Each front has a screen of its own; the
 * lamps and beacons of all of them are drawn together, so another job costs one draw and not eleven.
 */
export function jobFronts(scene: THREE.Scene, list: { job: Job; at: Kit; turn: number }[]) {
  const lamps = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial(), list.length * LAMPS)
  const beacons = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.04, 0.07, 0.09, 8), new THREE.MeshBasicMaterial(), list.length)
  const m = new THREE.Matrix4(), size = new THREE.Vector3(), tint = new THREE.Color()
  const fronts = list.map(({ job, at, turn }, n) => {
    const lamp = (i: number, w: number, h: number, x: number, y: number) => lamps.setMatrixAt(n * LAMPS + i, m.makeRotationY(turn).scale(size.set(w, h, 1)).setPosition(at.point(x, y, 0.443)))
    for (let i = 0; i < DRIVES; i++) lamp(i, 0.05, 0.02, -0.22 + i * 0.11, 1.15)
    for (let i = 0; i < FANS; i++) lamp(DRIVES + i, 0.11, 0.014, -0.195 + i * 0.13, 1.21)
    beacons.setMatrixAt(n, m.makeTranslation(at.point(0, 2.26, 0.32)))
    return { job, ...jobScreen(scene, job, at, turn) }
  })
  for (const mesh of [lamps, beacons]) {
    mesh.userData.seeThrough = true
    mesh.computeBoundingSphere()
    scene.add(mesh)
  }
  return {
    fronts,
    tick(t: number) {
      fronts.forEach(({ job, look }, n) => {
        const broken = look() === 'broken', full = broken && job.lights === 'drives', busy = broken && job.lights === 'busy'
        beacons.setColorAt(n, tint.set(!broken || Math.sin(t * 5 + n * 1.7) > -0.3 ? COLOR[look()] : off))
        // Drives in trouble stay amber; a busy processor works the drive and fan lights hard.
        for (let i = 0; i < DRIVES; i++) lamps.setColorAt(n * LAMPS + i, tint.set(full ? amber : Math.sin(t * (busy ? 23 : 3) + i * 2.1 + n) > -0.2 ? green : off))
        for (let i = 0; i < FANS; i++) lamps.setColorAt(n * LAMPS + DRIVES + i, tint.set(busy ? (Math.sin(t * 18 - i * 1.4) > 0 ? red : off) : blue))
      })
      for (const mesh of [lamps, beacons]) if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    },
  }
}

/** The screen on one front, and where it is to be looked at. */
function jobScreen(scene: THREE.Scene, job: Job, at: Kit, turn: number) {
  let now: Shown = { look: 'broken', line: job.look }
  const screen = painted(560, 440, (g) => {
    g.fillStyle = now.look === 'broken' ? '#33230c' : '#0d2b1e'
    g.fillRect(0, 0, 560, 440)
    g.textBaseline = 'top'
    g.fillStyle = '#eef3f6'
    g.font = `700 84px ${FONT}`
    g.fillText(job.server, 30, 22)
    g.fillStyle = INK[now.look]
    g.font = `700 58px ${FONT}`
    g.fillText(STATE[now.look], 30, 128)
    g.fillStyle = '#d5dee5'
    g.font = `500 42px ${FONT}`
    let line = '', y = 224
    for (const word of now.line.split(' ')) {
      if (line && g.measureText(`${line} ${word}`).width > 500) { g.fillText(line, 30, y); line = word; y += 52 } else line = line ? `${line} ${word}` : word
      if (y > 372) return
    }
    g.fillText(line, 30, y)
  })
  panel(scene, 0.52, 0.41, screenMaterial(screen.texture, 0.95), at.point(0, 1.48, 0.445), turn)
  return {
    spot: (): { at: [number, number, number]; box: [number, number, number] } => {
      const p = at.point(0, 1.45, 0.45), side = Math.abs(Math.sin(turn)) > 0.5
      return { at: [p.x, p.y, p.z], box: side ? [0.12, 1, 0.56] : [0.56, 1, 0.12] }
    },
    set(next: Shown) {
      const same = next.look === now.look && next.line === now.line
      now = next
      if (!same) screen.paint()
    },
    look: () => now.look,
  }
}
