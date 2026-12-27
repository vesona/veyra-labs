/**
 * The pieces props are built from: materials, boxes, screws, ports, cables and printed labels.
 */
import * as THREE from 'three'
import { shared } from '../../places/release'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

export const solid = (color: number, roughness = 0.6, metalness = 0.2) => new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true })
const glassy = (color: number, opacity: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.12, metalness: 0.1, transparent: true, opacity, depthWrite: false })
export const lit = (color: number) => new THREE.MeshBasicMaterial({ color })

export const m = shared({
  dark: solid(0x2a3038), slate: solid(0x3f4a57), steel: solid(0x8b99a8, 0.4, 0.6), bright: solid(0xc2ccd6, 0.3, 0.7),
  white: solid(0xd0d7df), brown: solid(0x5c5349), tan: solid(0x9b8d7a), wood: solid(0x7a624a), glass: glassy(0x98b6cc, 0.28),
  warmGlass: glassy(0xaca496, 0.22), blue: solid(0x3c6f9c), amber: solid(0xc48a3a), green: solid(0x3f8f66), brass: solid(0xb89650, 0.4, 0.7),
  lampOk: lit(0x4ee08a), lampWarn: lit(0xefa53a), lampFail: lit(0xff5a48), lampOff: lit(0x3a4148),
  // Mid tones for equipment seen close: modern gear is graphite and silver, old gear brown, tan and cream.
  graphite: solid(0x596673, 0.5, 0.35), frame: solid(0x6b7784, 0.45, 0.45), shade: solid(0x39424c, 0.75, 0.15),
  rubber: solid(0x454d57, 0.85, 0.05), cream: solid(0xd8d0bd), gold: solid(0xd2ae5a, 0.35, 0.75),
  tinted: glassy(0x5f95c2, 0.42), red: solid(0xb4463e), orange: solid(0xcc7038), yellow: solid(0xd4a93f), pcb: solid(0x2f7a58, 0.65, 0.1),
})

export type V = [number, number, number]
export const unit = new THREE.BoxGeometry(1, 1, 1)

/** A box of the given size with its middle at the given place. */
export function box(into: THREE.Object3D, [w, h, d]: V, material: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(unit, material)
  mesh.scale.set(w, h, d)
  mesh.position.set(x, y, z)
  into.add(mesh)
  return mesh
}

export function cyl(into: THREE.Object3D, r: number, h: number, material: THREE.Material, x = 0, y = 0, z = 0, rx = 0, rz = 0, sides = 8) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, sides), material)
  mesh.position.set(x, y, z)
  mesh.rotation.set(rx, 0, rz)
  into.add(mesh)
  return mesh
}

// Every plain opaque colour is baked into the corners of its pieces, so a group costs one draw for its painted parts
// and one for its metal, however many colours it has.
const painted = (roughness: number, metalness: number) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness, flatShading: true })
const matte = painted(0.6, 0.18), shiny = painted(0.42, 0.55)
const bakes = (m_: THREE.Material): m_ is THREE.MeshStandardMaterial => m_ instanceof THREE.MeshStandardMaterial && !m_.transparent && !m_.map

/** Join a group's own plain meshes. Groups inside it (the parts that move) are left alone. */
export function fuse<T extends THREE.Object3D>(group: T): T {
  const by = new Map<THREE.Material, THREE.Mesh[]>()
  for (const child of group.children) {
    if (!(child instanceof THREE.Mesh) || child instanceof THREE.InstancedMesh || child.userData.keep) continue
    const own = child.material as THREE.Material
    const into = own === matte || own === shiny || !bakes(own) ? own : own.metalness > 0.3 ? shiny : matte
    by.set(into, [...(by.get(into) ?? []), child])
  }
  for (const [material, meshes] of by) {
    // A piece on its own keeps its own material.
    if (meshes.length < 2) continue
    const parts = meshes.map((mesh) => {
      mesh.updateMatrix()
      const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()
      const own = mesh.material as THREE.MeshStandardMaterial
      if ((material === matte || material === shiny) && own !== material) {
        const colors = new Float32Array(g.attributes.position.count * 3)
        for (let i = 0; i < colors.length; i += 3) own.color.toArray(colors, i)
        g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      }
      return g.applyMatrix4(mesh.matrix)
    })
    group.add(new THREE.Mesh(mergeGeometries(parts), material))
    for (const mesh of meshes) group.remove(mesh)
    for (const part of parts) part.dispose()
  }
  return group
}

export const sub = (into: THREE.Object3D, x = 0, y = 0, z = 0) => {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  into.add(g)
  return g
}

/** A flat face with something drawn on it, lit by itself. */
export function face(into: THREE.Object3D, w: number, h: number, map: THREE.Texture, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map }))
  mesh.position.set(x, y, z)
  into.add(mesh)
  return mesh
}

export function words(w: number, h: number, lines: string[], back: string, ink: string) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const g = canvas.getContext('2d')!
  g.fillStyle = back
  g.fillRect(0, 0, w, h)
  g.fillStyle = ink
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  const size = Math.floor(h / (lines.length + 1.2))
  g.font = `700 ${size}px "Source Sans 3 Variable", sans-serif`
  lines.forEach((t, i) => g.fillText(t, w / 2, (h * (i + 1)) / (lines.length + 1), w - 12))
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

const shapes = new Map<string, THREE.BufferGeometry>()

/** A box with its edges taken off, for the parts whose outline is seen close. */
export function bev(into: THREE.Object3D, [w, h, d]: V, material: THREE.Material, x = 0, y = 0, z = 0, r = 0.006) {
  r = Math.min(r, Math.min(w, h, d) * 0.3)
  const key = [w, h, d, r].join()
  let shape = shapes.get(key)
  if (!shape) shapes.set(key, (shape = new RoundedBoxGeometry(w, h, d, 1, r)))
  const mesh = new THREE.Mesh(shape, material)
  mesh.position.set(x, y, z)
  into.add(mesh)
  return mesh
}

/** A slotted screw head lying on a face that looks along +z, +x or +y. */
export function screw(into: THREE.Object3D, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'z', r = 0.005, head: THREE.Material = m.bright) {
  cyl(into, r, 0.003, head, x, y, z, axis === 'z' ? Math.PI / 2 : 0, axis === 'x' ? Math.PI / 2 : 0, 6)
  const slot: V = axis === 'z' ? [r * 1.3, r * 0.3, 0.001] : axis === 'x' ? [0.001, r * 0.3, r * 1.3] : [r * 1.3, 0.001, r * 0.3]
  box(into, slot, m.shade, x + (axis === 'x' ? Math.sign(x || 1) * 0.0018 : 0), y + (axis === 'y' ? 0.0018 : 0), z + (axis === 'z' ? 0.0018 : 0))
}

/** A grid of vent slots, `cols` by `rows`, centred on a face that looks along the named axis. */
export function slots(into: THREE.Object3D, x: number, y: number, z: number, cols: number, rows: number, dx: number, dy: number, w: number, h: number, axis: 'x' | 'y' | 'z' = 'z', material: THREE.Material = m.shade) {
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    const a = (c - (cols - 1) / 2) * dx, b = (r - (rows - 1) / 2) * dy
    if (axis === 'z') box(into, [w, h, 0.0016], material, x + a, y + b, z)
    else if (axis === 'x') box(into, [0.0016, h, w], material, x, y + b, z + a)
    else box(into, [w, 0.0016, h], material, x + a, y, z + b)
  }
}

/** A network port facing +z: a metal lip round a hole, the latch notch below and the gold contacts above. */
export function port(into: THREE.Object3D, x: number, y: number, z: number, s = 1) {
  const w = 0.016 * s, h = 0.013 * s, t = 0.0022 * s
  box(into, [w, h, 0.002], m.shade, x, y, z + 0.001)
  for (const k of [-1, 1]) {
    box(into, [t, h + t * 2, 0.005], m.bright, x + k * (w + t) / 2, y, z + 0.0025)
    box(into, [w, t, 0.005], m.bright, x, y + k * (h + t) / 2, z + 0.0025)
  }
  box(into, [w * 0.45, h * 0.24, 0.001], m.rubber, x, y - h * 0.34, z + 0.0026)
  box(into, [w * 0.7, h * 0.16, 0.001], m.gold, x, y + h * 0.3, z + 0.0026)
}

/** A plug pushed into a port at the same place. Returns where its cable starts. */
export function plug(into: THREE.Object3D, x: number, y: number, z: number, boot: THREE.Material, s = 1): V {
  box(into, [0.014 * s, 0.011 * s, 0.012 * s], m.white, x, y, z + 0.008 * s)
  bev(into, [0.015 * s, 0.013 * s, 0.018 * s], boot, x, y, z + 0.022 * s, 0.003)
  box(into, [0.006 * s, 0.002 * s, 0.018 * s], boot, x, y + 0.008 * s, z + 0.014 * s).rotation.x = -0.18
  return [x, y, z + 0.03 * s]
}

/** A cable through the given points, bending smoothly. */
export function cable(into: THREE.Object3D, points: V[], material: THREE.Material, r = 0.004) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal')
  const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, points.length * 7, r, 6), material)
  mesh.userData.cable = true
  into.add(mesh)
  return mesh
}

/** A three-pin power inlet facing +z. */
export function socket(into: THREE.Object3D, x: number, y: number, z: number, s = 1) {
  bev(into, [0.038 * s, 0.03 * s, 0.006], m.graphite, x, y, z + 0.003, 0.002)
  box(into, [0.028 * s, 0.02 * s, 0.001], m.shade, x, y, z + 0.0062)
  for (const [a, b] of [[-0.007, -0.003], [0.007, -0.003], [0, 0.004]]) box(into, [0.003 * s, 0.007 * s, 0.002], m.gold, x + a * s, y + b * s, z + 0.007)
}

const SHEET = 1024
const labels = new Map<string, THREE.PlaneGeometry>()
let sheet: { g: CanvasRenderingContext2D; material: THREE.MeshBasicMaterial; x: number; y: number; row: number } | undefined

/** A place for a picture of this size on the shared sheet, as texture coordinates of a plane. */
function onSheet(w: number, h: number, picture: CanvasImageSource) {
  if (!sheet) {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = SHEET
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 4
    sheet = { g: canvas.getContext('2d')!, material: new THREE.MeshBasicMaterial({ map }), x: 0, y: 0, row: 0 }
  }
  if (sheet.x + w > SHEET) { sheet.x = 0; sheet.y += sheet.row; sheet.row = 0 }
  if (sheet.y + h > SHEET) return
  const { x, y } = sheet
  sheet.g.drawImage(picture, x, y, w, h)
  sheet.material.map!.needsUpdate = true
  sheet.x += w + 2
  sheet.row = Math.max(sheet.row, h + 2)
  const plane = new THREE.PlaneGeometry(1, 1), uv = plane.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * w) / SHEET, 1 - (y + (1 - uv.getY(i)) * h) / SHEET)
  return plane
}

/** A printed label. The same words at the same shape share one place on the sheet. */
export function label(into: THREE.Object3D, w: number, h: number, lines: string[], x: number, y: number, z: number, back = '#e8ecf0', ink = '#2a3038') {
  const tall = Math.max(24, Math.round((256 * h) / w)), key = [tall, back, ink, ...lines].join('|')
  let plane = labels.get(key)
  if (!plane) {
    const picture = words(256, tall, lines, back, ink)
    plane = onSheet(256, tall, picture.image as HTMLCanvasElement)
    // The sheet is full: this one has a picture to itself.
    if (!plane) return face(into, w, h, picture, x, y, z)
    labels.set(key, plane)
    picture.dispose()
  }
  const mesh = new THREE.Mesh(plane, sheet!.material)
  mesh.scale.set(w, h, 1)
  mesh.position.set(x, y, z)
  into.add(mesh)
  return mesh
}

/** A picture drawn by hand onto a face. */
export function drawn(into: THREE.Object3D, w: number, h: number, pixels: number, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void, x: number, y: number, z: number, clear = false) {
  const canvas = document.createElement('canvas')
  canvas.width = pixels
  canvas.height = Math.round((pixels * h) / w)
  draw(canvas.getContext('2d')!, canvas.width, canvas.height)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  const mesh = face(into, w, h, map, x, y, z)
  if (clear) { (mesh.material as THREE.MeshBasicMaterial).transparent = true; (mesh.material as THREE.MeshBasicMaterial).depthWrite = false }
  return mesh
}
