/**
 * The night office's lights, and what its metal reflects. Lamps marked `baked` never change, so they are worked out
 * once and then cost nothing to draw: to add a lamp that stays as it is, wrap it in `baked`.
 */
import * as THREE from 'three'
import { bakeLights } from './bake'
import { FLOOR } from './floor'
import type { nightOf } from './nights'
import type { buildOffice } from './office'

/** A dim box of light for metal to reflect. Dispose of both when the scene goes. */
export function reflections(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
  const pmrem = new THREE.PMREMGenerator(renderer)
  // A dim box of light for metal to reflect.
  const studio = new THREE.Scene()
  studio.background = new THREE.Color(0x0a0e14)
  const card = (color: number, w: number, h: number, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }))
    mesh.position.set(x, y, z)
    mesh.lookAt(0, 0, 0)
    studio.add(mesh)
  }
  card(0x6c86b8, 6, 3, -4, 3, -5)
  card(0xc08a52, 2, 2, -5, 1, 3)
  card(0x9fb8d8, 4, 1, 3, 5, 1)
  const environment = pmrem.fromScene(studio, 0.04)
  scene.environment = environment.texture
  scene.environmentIntensity = 0.8
  return { pmrem, environment }
}

/** Every lamp, added to the scene. `point` adds one more later on. */
export function buildLights(scene: THREE.Scene, night: ReturnType<typeof nightOf>, office: ReturnType<typeof buildOffice>) {
  scene.add(new THREE.HemisphereLight(night.skyLight, night.ground, 1.25))
  const moon = new THREE.DirectionalLight(night.moon, night.moonPower)
  moon.position.set(-8, 10, -13)
  moon.castShadow = true
  moon.shadow.mapSize.set(2048, 2048)
  Object.assign(moon.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 52 })
  moon.shadow.bias = -0.0003
  moon.shadow.normalBias = 0.025
  moon.shadow.radius = 2
  scene.add(moon)
  // Soft light from the open side, so the fronts of things are never lost.
  const fill = new THREE.DirectionalLight(0x8494b4, 0.6)
  fill.position.set(9, 8, 14)
  scene.add(fill)

  const spot = (color: number, power: number, from: THREE.Vector3, to: THREE.Vector3, angle: number, reach: number, shadows = true) => {
    const light = new THREE.SpotLight(color, power, reach, angle, 0.75, 1.6)
    light.position.copy(from)
    light.target.position.copy(to)
    light.castShadow = shadows
    light.shadow.mapSize.set(1024, 1024)
    light.shadow.bias = -0.0006
    light.shadow.normalBias = 0.02
    light.shadow.radius = 4
    scene.add(light, light.target)
    return light
  }
  /** A lamp that never changes: worked out once, then free to draw. */
  const baked = <T extends THREE.Light>(light: T) => {
    light.userData.bake = true
    return light
  }
  const point = (color: number, power: number, x: number, y: number, z: number, reach: number) => {
    const light = new THREE.PointLight(color, power, reach, 1.7)
    light.position.set(x, y, z)
    scene.add(light)
    return light
  }
  spot(0xffac5c, 3.8, office.lampAt, office.lampAt.clone().add(new THREE.Vector3(0.25, -1, 0.2)), 1.2, 6)
  const deskLamp = scene.children.filter((o) => o instanceof THREE.SpotLight).at(-1)!
  const floor = point(0xffa552, 9, office.floorLamp.x + 0.05, office.floorLamp.y, office.floorLamp.z, 8)
  // The moon and desk lamp carry the room's shadows. Point-light shadows cost six shadow views.
  floor.castShadow = false
  floor.shadow.mapSize.set(512, 512)
  floor.shadow.bias = -0.004
  floor.shadow.normalBias = 0.03
  floor.shadow.radius = 4
  baked(point(0xffb877, 2.2, -FLOOR.x + 0.55, 1.62, -0.3, 2.6))
  // A pendant's worth of warmth over the meeting table.
  baked(spot(0xffc58a, 12, new THREE.Vector3(-1.45, 3.1, 2.55), new THREE.Vector3(-1.45, 0, 2.55), 0.75, 5, false))
  spot(0xbcd6ff, 38, new THREE.Vector3(4.4, 3.2, 1.3), new THREE.Vector3(4.5, 0.2, -1), 1.05, 10, false)
  baked(point(0xa9c8ff, 5, 2.6, 2.9, 1.8, 6))
  // Moonlit air in the middle of the office, and warmth by the meeting table.
  baked(point(0x8ea6dc, 5, -2.8, 2.9, -1.2, 7))
  baked(point(0xa9c8ff, 7, 4.5, 2.5, 0.9, 5))
  baked(point(0xa9c8ff, 3, 6.6, 2.9, 2.6, 6))
  baked(point(0x3f9fb0, 3.5, 4.5, 1.6, -2.75, 4))
  // Enough to see the office and the coffee corner by, still a night.
  baked(point(0xffb877, 7, -6.9, 2.4, 0.4, 4.5))
  baked(point(0xb9c8e6, 10, -5, 3, -2.4, 7))
  baked(point(0xc9c2b4, 10, -2.6, 3, 1.6, 8))
  // The front rooms: warm in reception, cool in the network closet.
  const ceilingLights = [point(0xffc58a, 9, -3.6, 2.9, 7.4, 9), point(0xa9c8ff, 7, 4, 2.9, 7.6, 7)]
  const screenGlow = (x: number, y: number, z: number, turn: number, power: number) => {
    const light = new THREE.RectAreaLight(0x8fd2c4, power, 1.3, 0.5)
    light.position.set(x, y, z)
    light.rotation.y = turn + Math.PI
    scene.add(baked(light))
  }
  screenGlow(-4.7, 1.15, -3.8, 0, 2.6)
  screenGlow(-4.4, 1.15, 0.35, -Math.PI / 2, 2)

  // Only while the shadows are drawn: a lid, so the moon comes in through the windows alone.
  const lid = new THREE.Mesh(new THREE.BoxGeometry(FLOOR.x + FLOOR.east + 0.6, 0.1, FLOOR.front - FLOOR.back + 0.6), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }))
  lid.position.set((FLOOR.east - FLOOR.x) / 2, FLOOR.height + 0.16, (FLOOR.back + FLOOR.front) / 2)
  lid.castShadow = true
  scene.add(lid)

  // Everything that stands in for those lamps, over the whole building.
  const unbake = bakeLights(scene, new THREE.Box3(new THREE.Vector3(-FLOOR.x, -0.25, FLOOR.back), new THREE.Vector3(FLOOR.east, FLOOR.height + 0.25, FLOOR.front)))

  return { point, moon, deskLamp, floorLamp: floor, ceilingLights, lid, unbake }
}
