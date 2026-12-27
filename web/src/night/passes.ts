/**
 * The finishing passes over the drawn room, in order: rain on the windows, contact shadows, glow round bright things,
 * and a last grade that makes it look like a photograph of a model. A machine that is too slow skips them.
 */
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { shadersOn } from '../places/shadersOn'
import type { nightOf } from './nights'
import { WetGlass } from './wetGlass'

export function buildPasses(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, night: ReturnType<typeof nightOf>, time: { value: number }) {
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }))
  composer.addPass(new RenderPass(scene, camera))
  // On a night with rain the windows are drawn after the room, so that they can blur what is behind them.
  const panes: THREE.Mesh[] = []
  if (shadersOn() && night.fall.length) scene.traverse((o) => { if (o.userData.window) panes.push(o as THREE.Mesh) })
  const wet = panes.length ? new WetGlass(panes, camera, time) : undefined
  if (wet) composer.addPass(wet)
  const occlusion = new GTAOPass(scene, camera, 1, 1)
  occlusion.updateGtaoMaterial({ radius: 0.42, distanceExponent: 1.4, thickness: 0.6, scale: 1.35, samples: 16 })
  occlusion.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 })
  // Contact shadows are soft, so they are worked out at half size: at full size they were the dearest thing in the
  // picture, and on a wide screen made frames miss the screen's refresh.
  const sizeOcclusion = occlusion.setSize.bind(occlusion)
  occlusion.setSize = (w, h) => sizeOcclusion(Math.ceil(w / 2), Math.ceil(h / 2))
  // Glass, steam and the sky would read as solid walls to it.
  const unseen: THREE.Object3D[] = []
  scene.traverse((o) => { if (o.userData.glass || o instanceof THREE.Sprite || (o instanceof THREE.Mesh && o.geometry instanceof THREE.SphereGeometry)) unseen.push(o) })
  const occlude = occlusion.render.bind(occlusion)
  occlusion.render = (...args) => {
    const shown = unseen.map((o) => o.visible)
    unseen.forEach((o) => (o.visible = false))
    occlude(...args)
    unseen.forEach((o, i) => (o.visible = shown[i]))
  }
  composer.addPass(occlusion)
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.42, 0.42, 0.92)
  composer.addPass(bloom)
  composer.addPass(new OutputPass())
  // The finish of a photograph of a model: soft top and bottom edges, darker corners, a little grain.
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, time: { value: 0 }, texel: { value: new THREE.Vector2() }, blur: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform float time, blur; uniform vec2 texel; varying vec2 vUv;
      void main() {
        float edge = smoothstep(0.3, 0.52, abs(vUv.y - 0.5)) * blur;
        vec3 color = texture2D(tDiffuse, vUv).rgb;
        if (edge > 0.01) {
          for (int i = 0; i < 12; i++) {
            float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 12.0) * 4.5 * edge;
            color += texture2D(tDiffuse, vUv + vec2(cos(a), sin(a)) * r * texel).rgb;
          }
          color /= 13.0;
        }
        vec2 from = vUv - 0.5;
        color *= 1.0 - 0.42 * smoothstep(0.32, 0.82, length(from * vec2(1.0, 0.9)));
        // Cool shadows against warm lamps.
        float light = dot(color, vec3(0.2126, 0.7152, 0.0722));
        color += vec3(-0.004, 0.0, 0.01) * (1.0 - smoothstep(0.0, 0.4, light));
        color += (fract(sin(dot(vUv + fract(time), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.006;
        gl_FragColor = vec4(color, 1.0);
      }`,
  })
  composer.addPass(grade)
  return { composer, wet, occlusion, grade }
}
