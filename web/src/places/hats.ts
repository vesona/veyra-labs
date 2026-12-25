/** Hats that are made on the head they sit on: a cap whose peak grows out of its band, and a hard hat in one shell. */
import * as THREE from 'three'
import type { Shape } from './head'

const { lerp, smoothstep } = THREE.MathUtils

/** Rows of points as one surface, with a colour for each. */
function sheet(rows: THREE.Vector3[][], shade: (row: number, col: number) => number, color: THREE.Color, flip = false) {
  const cols = rows[0].length, g = new THREE.BufferGeometry(), index: number[] = [], shades: number[] = []
  rows.forEach((row, j) => row.forEach((_, i) => {
    const by = shade(j, i)
    shades.push(color.r * by, color.g * by, color.b * by)
    if (j === rows.length - 1 || i === cols - 1) return
    const a = j * cols + i, b = a + cols
    if (flip) index.push(a, b, a + 1, a + 1, b, b + 1)
    else index.push(a, a + 1, b, a + 1, b + 1, b)
  }))
  g.setAttribute('position', new THREE.Float32BufferAttribute(rows.flat().flatMap((p) => p.toArray()), 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return g
}

/** A soft cap: it follows the skull a finger's width off it, and the short peak starts at the band itself. */
export function softCap(shape: Shape, color: THREE.Color): THREE.BufferGeometry[] {
  const COLS = 65, ROWS = 18, out = new THREE.Vector3()
  /** Where the band runs: low behind, above the ears at the sides, well above the brows in front. */
  const band = (a: number) => lerp(0.735, 0.575, (1 - Math.cos(a)) / 2)
  /** A place on the cap, `k` from the band (0) to the crown (1), `off` from the skull. */
  const on = (a: number, k: number, off: number) => {
    const low = shape.rowAt(a, band(a)), p = shape.at(a, low + (1 - low) * Math.sin(k * Math.PI / 2), new THREE.Vector3())
    out.set(p.x / 0.112, Math.max(0, p.y - 0.585) / 0.172, (p.z + 0.023) / 0.16).normalize()
    // The front stands up a little before it goes over the top.
    return p.addScaledVector(out, off + 0.014 * Math.max(0, Math.cos(a)) * Math.sin(k * Math.PI))
  }
  const rows: THREE.Vector3[][] = []
  for (let j = -1; j < ROWS; j++) rows.push(Array.from({ length: COLS }, (_, i) => {
    const a = ((i / (COLS - 1)) * 2 - 1) * Math.PI
    // The band is turned in against the head, so nothing shows between them.
    return j < 0 ? on(a, 0, -0.012) : on(a, j / (ROWS - 1), 0.036)
  }))
  // Six panels, with a seam between each two.
  const crown = sheet(rows, (j, i) => (j < 1 ? 0.6 : j < 3 ? 0.86 : 1 - 0.16 * Math.max(0, Math.cos((i / (COLS - 1)) * Math.PI * 12)) ** 24), color)
  const N = 25, LONG = 7, peak: THREE.Vector3[][] = []
  for (let j = 0; j < LONG * 2; j++) {
    const under = j >= LONG, s = (under ? LONG * 2 - 1 - j : j) / (LONG - 1)
    peak.push(Array.from({ length: N }, (_, i) => {
      const v = (i / (N - 1)) * 2 - 1, p = on(v * 1.02, 0.02, 0.028), far = 0.185 * Math.sqrt(Math.max(0, 1 - Math.abs(v) ** 2.6)) * s
      p.z += far
      p.y += (under ? -0.012 : 0) - far * 0.16
      return p
    }))
  }
  const button = new THREE.SphereGeometry(0.016, 8, 6).translate(0, 1.034, 0)
  const plain = new Float32Array(button.attributes.position.count * 3)
  for (let i = 0; i < plain.length; i += 3) plain.set([color.r * 0.8, color.g * 0.8, color.b * 0.8], i)
  button.setAttribute('color', new THREE.BufferAttribute(plain, 3))
  return [crown, sheet(peak, (j) => (j >= LONG ? 0.55 : 0.9), color, true), button]
}

/** A hard hat: a shell with a narrow brim all round that runs out into a peak in front, and three ridges over the top. */
export function hardHat(color: THREE.Color): THREE.BufferGeometry[] {
  const COLS = 61, X = 0.378, Z = 0.455, TOP = 1.1, BACK = -0.02, rows: THREE.Vector3[][] = []
  const edge = (a: number) => 0.735 + 0.018 * Math.cos(a)
  const ring = (y: (a: number) => number, r: number, more: (a: number) => number) => rows.push(Array.from({ length: COLS }, (_, i) => {
    const a = ((i / (COLS - 1)) * 2 - 1) * Math.PI, by = more(a)
    return new THREE.Vector3(Math.sin(a) * (X * r + by), y(a), BACK + Math.cos(a) * (Z * r + by))
  }))
  const brim = (a: number) => 0.034 + 0.075 * smoothstep(Math.cos(a), 0.25, 1)
  ring((a) => edge(a) - 0.004, 0.93, () => 0)
  ring((a) => edge(a) - 0.022, 1, brim)
  ring((a) => edge(a) - 0.01, 1, (a) => brim(a) + 0.004)
  ring((a) => edge(a) + 0.008, 1, () => 0.008)
  for (let j = 1; j <= 14; j++) { const f = (j / 14) * Math.PI / 2; ring((a) => lerp(edge(a), TOP, Math.sin(f)), Math.cos(f) ** 0.85, () => 0) }
  const parts = [sheet(rows, (j) => (j < 2 ? 0.6 : j < 4 ? 0.92 : 1), color)]
  for (const x of [-0.095, 0, 0.095]) {
    const path: THREE.Vector3[] = []
    for (let i = 0; i <= 16; i++) {
      const z = lerp(-0.8, 0.8, i / 16), r = Math.hypot(x / X, z), f = Math.acos(Math.min(1, r) ** (1 / 0.85))
      path.push(new THREE.Vector3(x, lerp(0.735, TOP, Math.sin(f)) - 0.004 - 0.02 * smoothstep(Math.abs(z), 0.6, 0.8), BACK + z * Z))
    }
    const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 24, 0.017, 7), n = tube.attributes.position.count, shades = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) shades.set([color.r, color.g, color.b], i * 3)
    tube.setAttribute('color', new THREE.BufferAttribute(shades, 3))
    tube.deleteAttribute('uv')
    parts.push(tube)
  }
  parts.forEach((g) => g.deleteAttribute('uv'))
  return parts
}
