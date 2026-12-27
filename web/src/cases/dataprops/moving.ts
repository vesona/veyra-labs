/**
 * Parts that move: a slide from 0 to 1, a named mover on a hinge or rail, and doors.
 */
import * as THREE from 'three'
import { fuse, sub } from './parts'

/** Something that goes from 0 to 1 and back over a short time: a door, a drive, a tile. */
function slide(apply: (v: number) => void, seconds = 0.4) {
  let now = 0, want = 0
  apply(0)
  return {
    set: (v: number) => { want = THREE.MathUtils.clamp(v, 0, 1) },
    get: () => want,
    tick(dt: number) {
      if (now === want) return
      now += Math.sign(want - now) * Math.min(Math.abs(want - now), dt / seconds)
      apply(now * now * (3 - 2 * now))
    },
  }
}

export type MoveKind = 'hinge' | 'slide' | 'turn' | 'press' | 'spin'

/**
 * A part that moves. `object` has its origin on the hinge (or where the part rests) and carries this as
 * `userData.mover`. `from` and `to` are radians or metres from rest along `axis`; for a spin, `to` is radians a second
 * at full speed. `set` takes 0 to 1 from outside, and the owning prop's `tick` moves it there.
 */
export type Mover = {
  name: string; object: THREE.Object3D; kind: MoveKind; axis: 'x' | 'y' | 'z'; from: number; to: number
  set: (v: number) => void; value: () => number; tick: (dt: number) => void
}

export type Movers = Record<string, Mover>

export function mover(movers: Movers, name: string, object: THREE.Object3D, kind: MoveKind, axis: 'x' | 'y' | 'z', from: number, to: number, seconds = 0.25, apply?: (v: number) => void): Mover {
  const home = kind === 'slide' || kind === 'press' ? object.position[axis] : object.rotation[axis]
  let speed = 1
  const move = apply ?? ((v: number) => {
    const at = home + from + (to - from) * v
    if (kind === 'slide' || kind === 'press') object.position[axis] = at
    else object.rotation[axis] = at
  })
  const s = kind === 'spin'
    ? { set: (v: number) => { speed = v }, get: () => speed, tick: (dt: number) => { object.rotation[axis] += dt * to * speed } }
    : slide(move, seconds)
  const made: Mover = { name, object, kind, axis, from, to, set: s.set, value: s.get, tick: s.tick }
  object.name = name
  object.userData.mover = made
  return (movers[name] = made)
}

export const run = (movers: Movers, dt: number) => { for (const k in movers) movers[k].tick(dt) }
export type Openable = { group: THREE.Group; movers?: Movers; setOpen: (v: number) => void; tick: (dt: number) => void }

/** A prop whose `setOpen` works the named movers together. */
export const openable = (group: THREE.Group, movers: Movers, ...opens: string[]): Openable =>
  ({ group, movers, setOpen: (v) => opens.forEach((n) => movers[n].set(v)), tick: (dt) => run(movers, dt) })

/** A door on a left-hand hinge at x = `left`, swinging towards +z. */
export function hinged(group: THREE.Group, left: number, z: number, angle: number, make: (leaf: THREE.Group, movers: Movers) => void, name = 'door') {
  const leaf = sub(group, left, 0, z), movers: Movers = {}
  make(leaf, movers)
  fuse(leaf)
  fuse(group)
  mover(movers, name, leaf, 'hinge', 'y', 0, -angle, 0.4)
  return openable(group, movers, name)
}
