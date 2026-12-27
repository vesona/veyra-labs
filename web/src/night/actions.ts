/**
 * The small things that happen in the night office: the steam off the drinks, and what a click on a thing does.
 * To make one more thing answer a click, add an entry to `effects` under the thing's id (the ids are in things.ts):
 * `run` starts it, and `tick`, if it has one, moves it along each frame.
 */
import * as THREE from 'three'
import type { buildLift } from './lift'
import type { buildOffice } from './office'
import { softDot } from './textures'
import type { Variation } from './variants'
import { loose, timed, type buildWings, type Effect } from './wings'

/** The steam that rises from the drinks. `drift` is called every frame. */
export function buildSteam(scene: THREE.Scene, office: ReturnType<typeof buildOffice>) {
  const dot = softDot()
  const puffs = office.steam.flatMap((from, source) => Array.from({ length: 5 }, (_, i) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: 0xbfc8d6, transparent: true, depthWrite: false, opacity: 0 }))
    scene.add(sprite)
    return { sprite, from, offset: i / 5 + source * 0.37 }
  }))
  /** `brewing` is how far the coffee machine is into making a cup, which thickens its steam. */
  const drift = (t: number, still: boolean, brewing: number) => {
    for (const puff of puffs) {
      const age = still ? puff.offset % 1 : (t * 0.22 + puff.offset) % 1
      puff.sprite.position.set(puff.from.x + Math.sin(age * 7 + puff.offset * 9) * 0.035 * age, puff.from.y + age * 0.42, puff.from.z)
      // The coffee machine's mug is the last to be poured, so its steam is the one that thickens.
      const more = puff.from.x < -7 ? 1 + brewing * 2.5 : 1
      puff.sprite.scale.setScalar((0.07 + age * 0.17) * more)
      puff.sprite.material.opacity = Math.sin(age * Math.PI) * 0.13 * more
    }
  }
  return { drift }
}

type Parts = {
  office: ReturnType<typeof buildOffice>
  wings: ReturnType<typeof buildWings>
  lift: ReturnType<typeof buildLift>
  vary: Variation
  deskLamp: THREE.Object3D & { intensity: number }
  floorLamp: THREE.PointLight
  ceilingLights: THREE.PointLight[]
}

/** What a click does, by the thing's id. The getters say what the actions have changed, for the frame to act on. */
export function buildActions(scene: THREE.Scene, { office, wings, lift, vary, deskLamp, floorLamp, ceilingLights }: Parts) {
  const effects: Record<string, Effect> = { ...wings.effects, ...lift.effects }
  /** A switch for a light that is partly painted on: a dark cap goes over the bright part. */
  const lampSwitch = (light: THREE.Object3D & { intensity: number }, at: [number, number, number], size: [number, number, number]): Effect => {
    // A lampshade is covered face by face, so it reads as the same shade unlit. A desk lamp's head is one small cap.
    const cap = loose(scene, at, (k) => {
      if (size[1] < 0.1) return k.box(0, -size[1] / 2, 0, size[0], size[1], size[2], 0x2a2620)
      for (const side of [-1, 1]) {
        k.box(0, -size[1] / 2, side * 0.182, 0.386, size[1], 0.006, 0x6b5740, { surface: 'satin' })
        k.box(side * 0.182, -size[1] / 2, 0, 0.006, size[1], 0.358, 0x6b5740, { surface: 'satin' })
      }
    })
    const full = light.intensity
    cap.visible = false
    return { run: () => { cap.visible = !cap.visible; light.intensity = cap.visible ? 0 : full } }
  }
  effects['desk-lamp'] = lampSwitch(deskLamp, [office.lampAt.x, office.lampAt.y + 0.015, office.lampAt.z], [0.17, 0.03, 0.13])
  effects['floor-lamp'] = lampSwitch(floorLamp, [office.floorLamp.x, office.floorLamp.y + 0.03, office.floorLamp.z], [0.375, 0.312, 0.375])
  const brew = timed(7)
  let brewing = 0
  effects.coffee = { run: brew.start, tick: (delta) => { brewing = brew.step(delta) } }
  const page = loose(scene, [0.36, 0.735, 4.6], (k) => k.box(0, 0, 0, 0.24, 0.006, 0.2, 0xe4e2d8))
  page.visible = false
  const print = timed(8)
  effects.printer = {
    run: () => { print.start(); page.visible = true },
    tick: (delta) => {
      const k = print.step(delta)
      page.position.x = 0.36 - Math.min(1, (1 - k) * 4) * 0.2
      if (k === 0) page.visible = false
    },
  }
  const boost = timed(8)
  let fan = 5
  effects.cooling = { run: boost.start, tick: (delta) => { fan = 5 + 22 * Math.sin(Math.min(1, boost.step(delta) * 1.4) * Math.PI / 2) } }
  effects.whiteboard = { run: office.nextTip }
  // Two bubbles rise through the cooler's bottle.
  const bubbles = [-0.05, 0.05].map((dx) => loose(scene, [0.85 - 0.135, 1.0, -2.75 + dx], (k) => k.box(0, 0, 0, 0.012, 0.03, 0.03, 0xdcefff, { surface: 'glow', power: 0.7 })))
  bubbles.forEach((b) => (b.visible = false))
  const pour = timed(3)
  effects.cooler = {
    run: pour.start,
    tick: (delta) => {
      const k = pour.step(delta)
      bubbles.forEach((b, i) => {
        b.visible = k > 0
        b.position.y = 1.0 + (((1 - k) * 3 + i * 0.5) % 1) * 0.3
      })
    },
  }
  const book = loose(scene, [-7.72, 0.91, -4.6], (k) => {
    k.box(0, 0, 0, 0.27, 0.32, 0.065, 0xa8442f, { surface: 'satin' })
    k.box(0.137, 0.22, 0, 0.004, 0.028, 0.055, 0xd9b94a, { surface: 'metal' })
  })
  book.visible = false
  const read = timed(5)
  effects.bookshelf = {
    run: () => { read.start(); book.visible = true },
    tick: (delta) => {
      const k = read.step(delta)
      book.position.x = -7.72 + THREE.MathUtils.smoothstep(Math.min(k, 1 - k), 0, 0.2) * 0.2
      if (k === 0) book.visible = false
    },
  }
  const knob = loose(scene, [-2.54, 1.19, 8.45], (k) => k.box(0, 0, 0, 0.022, 0.035, 0.022, 0xc9a45a, { surface: 'metal' }))
  const ring = timed(0.4)
  effects.bell = { run: ring.start, tick: (delta) => { knob.position.y = 1.19 - Math.sin(ring.step(delta) * Math.PI) * 0.018 } }
  effects.clock = { run: office.watchClock }
  // The desk phone: the handset lifts and the line light comes on.
  const handset = loose(scene, [-1.815, 0.84, -3.61], (k) => {
    k.box(0, 0, 0, 0.05, 0.03, 0.22, 0x15171a, { surface: 'satin' })
    for (const z of [-0.085, 0.085]) k.box(0, -0.02, z, 0.055, 0.025, 0.05, 0x15171a, { surface: 'satin' })
  })
  const line = loose(scene, [-1.71, 0.826, -3.55], (k) => k.box(0, 0, 0, 0.02, 0.008, 0.02, 0x5dd68a, { surface: 'glow', power: 1.8 }))
  line.visible = false
  const call = timed(5)
  effects.phone = {
    run: () => { call.start(); line.visible = true },
    tick: (delta) => {
      const k = call.step(delta)
      handset.position.y = 0.84 + THREE.MathUtils.smoothstep(Math.min(k, 1 - k), 0, 0.2) * 0.09
      if (k === 0) line.visible = false
    },
  }
  // It lies on the phone drawn on the desk, as part of it.
  handset.userData.object = 'desk phone'
  handset.visible = vary.has.phone!
  // A paper ball, thrown at the bin by the partition.
  const ball = loose(scene, [-3.0, 0.9, -2.6], (k) => k.box(0, 0, 0, 0.07, 0.07, 0.07, 0xd5d3c8))
  ball.visible = false
  const toss = timed(1.1)
  effects.bin = {
    run: () => { toss.start(); ball.visible = true },
    tick: (delta) => {
      const k = toss.step(delta), t = 1 - k
      ball.position.set(-3.0 - 0.55 * t, 0.9 - 0.62 * t + Math.sin(t * Math.PI) * 0.45, -2.6 - 0.5 * t)
      ball.rotation.set(t * 7, t * 4, 0)
      if (k === 0) ball.visible = false
    },
  }
  let dark = false
  const full = ceilingLights.map((l) => l.intensity)
  effects.breaker = {
    run: () => {
      dark = !dark
      ceilingLights.forEach((l, i) => (l.intensity = dark ? 0 : full[i]))
    },
  }

  return {
    effects,
    /** How far the coffee machine is into making a cup, from 0 to 1. */
    brewing: () => brewing,
    /** How fast the servers' fan turns. */
    fan: () => fan,
    /** The breaker is off. */
    dark: () => dark,
  }
}
