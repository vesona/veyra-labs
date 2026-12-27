/**
 * What every machine shares: its shape as code sees it, the paints, and the small parts they are built from.
 */
import * as THREE from 'three'
import { bev, box, cyl, face, label, m, type Movers } from '../dataprops'

export type V = [number, number, number]
export type Where = 'in' | 'out' | 'gone'

export type Machine<S extends string> = {
  group: THREE.Group
  /** Every part that moves in place, by name; `setOpen` is the same as `movers[name].set`. */
  movers: Movers
  setState: (state: S) => void
  setOpen: (name: string, v: number) => void
  setPart: (name: string, where: Where) => void
  part: (name: string) => THREE.Object3D | undefined
  setText: (text: string) => void
  tick: (dt: number) => void
}

const paints = new Map<number, THREE.MeshStandardMaterial>()

export function paint(color: number) {
  let found = paints.get(color)
  if (!found) paints.set(color, (found = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.15, flatShading: true })))
  return found
}

// Lighter than the racks' metal: these are seen close, in rooms that are not bright.
export const body = paint(0x5d6977), side = paint(0x75828f), deep = paint(0x3d4650), pale = paint(0xcfd4da), cream = paint(0xe0dbd0)
export const orange = paint(0xcc6432), yellow = paint(0xd4a63a), red = paint(0xb83c3c), card = paint(0xb08a62), rubber = paint(0x333a43)
const clamp = (v: number) => THREE.MathUtils.clamp(v, 0, 1)
const ease = (v: number) => v * v * (3 - 2 * v)
const step = (now: number, want: number, by: number) => now + Math.sign(want - now) * Math.min(Math.abs(want - now), by)

export function sub(into: THREE.Object3D, x = 0, y = 0, z = 0) {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  into.add(g)
  return g
}

export const feet = (g: THREE.Object3D, x: number, z: number, h = 0.02) => {
  for (const a of [-x, x]) for (const b of [-z, z]) {
    cyl(g, 0.022, h * 0.7, rubber, a, h * 0.35, b, 0, 0, 10)
    cyl(g, 0.009, h * 0.4, pale, a, h * 0.85, b)
  }
}

/** Floor, roof, back and two sides: open at the front, so what is inside can be seen and taken out. */
export function shell(g: THREE.Object3D, w: number, h: number, d: number, y: number, t = 0.022) {
  for (const at of [y + t / 2, y + h - t / 2]) bev(g, [w, t, d], body, 0, at, 0, 0.006)
  box(g, [w - t * 2, h - t * 2, t], deep, 0, y + h / 2, -d / 2 + t / 2)
  for (const s of [-1, 1]) bev(g, [t, h - t * 2, d], side, (s * (w - t)) / 2, y + h / 2, 0, 0.004)
}

type Light = 'ok' | 'warn' | 'fail' | 'off'

export function lamp(into: THREE.Object3D, x: number, y: number, z: number, r = 0.011, up = false, name = 'light') {
  const mesh = cyl(into, r, 0.01, m.lampOff, x, y, z, up ? 0 : Math.PI / 2, 0, 10)
  mesh.userData.keep = true
  mesh.name = name
  return (light: Light) => {
    mesh.material = light === 'ok' ? m.lampOk : light === 'warn' ? m.lampWarn : light === 'fail' ? m.lampFail : m.lampOff
  }
}

/** A small display, redrawn only when its words change. */
export function screen(into: THREE.Object3D, w: number, h: number, x: number, y: number, z: number, tilt = 0) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = Math.round((256 * h) / w)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  face(into, w, h, map, x, y, z).rotation.x = tilt
  let shown = ''
  return (ink: string, ...lines: string[]) => {
    const key = ink + lines.join('|')
    if (key === shown) return
    shown = key
    const g = canvas.getContext('2d')!
    g.fillStyle = '#1c232b'
    g.fillRect(0, 0, canvas.width, canvas.height)
    const row = canvas.height / (lines.length + 0.4)
    g.textBaseline = 'middle'
    lines.forEach((line, i) => {
      g.fillStyle = i ? '#d8dde3' : ink
      g.font = `700 ${Math.round(row * (i ? 0.56 : 0.8))}px "Source Sans 3 Variable", sans-serif`
      g.fillText(line, 14, row * (i + 0.7), 228)
    })
    map.needsUpdate = true
  }
}

export const GOOD = '#62d48c', WATCH = '#f0b84c', BAD = '#f07070'
export const sign = (into: THREE.Object3D, w: number, h: number, line: string, x: number, y: number, z: number) => label(into, w, h, [line], x, y, z)

type Spec<S> = {
  first: S
  /** Parts that come out, and the way each travels to be clear of the machine. */
  parts?: Record<string, { object: THREE.Object3D; travel: V; door?: string }>
  movers?: Movers
  show: (now: { state: S; blink: boolean; time: number; dt: number; has: (part: string) => boolean; open: (door: string) => number; text: string }) => void
}

export function machine<S extends string>(group: THREE.Group, spec: Spec<S>): Machine<S> {
  const parts = Object.entries(spec.parts ?? {}).map(([name, p]) => ({ name, ...p, home: p.object.position.clone(), where: 'in' as Where, now: 0 }))
  const movers = spec.movers ?? {}
  let state = spec.first, text = '', time = 0
  const run = (dt: number) => {
    time += dt
    for (const k in movers) movers[k].tick(dt)
    for (const p of parts) {
      p.now = step(p.now, p.where === 'in' ? 0 : 1, dt / 0.35)
      p.object.position.set(...p.travel).multiplyScalar(ease(p.now)).add(p.home)
      p.object.visible = p.where !== 'gone'
    }
    spec.show({
      state, time, dt, text, blink: Math.sin(time * 7) > 0,
      has: (name) => (parts.find((p) => p.name === name)?.where ?? 'in') === 'in',
      open: (name) => movers[name]?.value() ?? 0,
    })
  }
  const setOpen = (name: string, v: number) => movers[name]?.set(clamp(v))
  run(0)
  return {
    group,
    movers,
    setState: (s) => { state = s; run(0) },
    setOpen,
    setPart: (name, where) => {
      const p = parts.find((x) => x.name === name)
      if (!p) return
      p.where = where
      if (where !== 'in' && p.door) setOpen(p.door, 1)
      run(0)
    },
    part: (name) => parts.find((p) => p.name === name)?.object,
    setText: (t) => { text = t; run(0) },
    tick: run,
  }
}
