/**
 * The lights on the racks: amber while a server is broken, green from the floor upwards once it is well again.
 */
import * as THREE from 'three'
import { RACK, type buildServers, type Led } from './servers'

const amber = new THREE.Color(0xffa01e), green = new THREE.Color(0x35e08a)

type Racks = { name: string; light: THREE.PointLight; beacon: { material: THREE.MeshBasicMaterial } }[]

/** `healed` is when each server last came right, in the scene's seconds. Returns what draws the lights each frame. */
export function ledLights(servers: ReturnType<typeof buildServers>, racks: Racks, healed: Map<string, number>, camera: THREE.Camera) {
  const color = new THREE.Color()
  const blink = (led: Led, t: number, rate: number) => Math.sin(t * rate + led.phase) + Math.sin(t * rate * 2.7 + led.phase * 3.1) > 0.35

  // Converting a colour from its hex code is slow enough to matter for hundreds of lights every frame.
  const converted = new Map<number, THREE.Color>()
  const linear = (hex: number) => {
    let known = converted.get(hex)
    if (!known) converted.set(hex, (known = new THREE.Color(hex)))
    return known
  }
  return (t: number, still: boolean) => {
    const pulse = still ? 1 : 0.55 + 0.45 * Math.sin(t * 4.2)
    servers.leds.forEach((led, i) => {
      // After a fix the green climbs the rack from the floor.
      const since = led.rack ? t - healed.get(led.rack)! : Infinity
      const well = since > led.position.y * 0.55
      let power: number
      if (!well) {
        color.copy(amber)
        power = led.kind === 'fault' ? 0.5 + 1.9 * pulse : led.kind === 'power' ? 1.7 : !still && blink(led, t, 2.2) ? 0.9 : 0.1
      } else {
        color.copy(linear(led.color))
        if (led.kind === 'fault') color.copy(green)
        power = led.kind === 'activity' || led.kind === 'port' ? (still || blink(led, t, 7) ? 2.1 : 0.25) : led.kind === 'fault' ? 2.2 : 1.6
        if (led.rack && since - led.position.y * 0.55 < 0.35) power = 4.5
      }
      servers.lights.setColorAt(i, color.multiplyScalar(power))
    })
    servers.lights.instanceColor!.needsUpdate = true
    for (const r of racks) {
      const well = t - healed.get(r.name)! > RACK.height * 0.55
      r.beacon.material.color.copy(well ? green : amber).multiplyScalar(well ? 1.1 : 0.35 + 3 * pulse)
      r.light.color.copy(well ? green : amber)
      // Gentler up close, where it would wash out the name plate.
      const near = THREE.MathUtils.smoothstep(camera.position.distanceTo(r.light.position), 3.5, 13)
      r.light.intensity = well ? 1 + near : 1.2 + near * 3 + (1.5 + near * 6) * pulse
    }
  }
}
