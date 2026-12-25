import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'

/**
 * What the contact shadows need to know about each spot in the picture, how far away it is and which way it faces,
 * read off the room's own drawing. Drawing the whole room a second time for it costs a modest computer a lot, and
 * working the facing out inside the shadow shader, once for every one of its samples, costs the card more.
 */
export function createNearness() {
  const target = new THREE.WebGLRenderTarget(1, 1, { count: 2, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false })
  const [distance, facing] = target.textures
  // No bigger than they need to be: the shadows read them many times for every pixel.
  distance.format = THREE.RedFormat
  facing.type = THREE.HalfFloatType
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { drawn: { value: null as THREE.Texture | null }, unproject: { value: new THREE.Matrix4() } },
    vertexShader: `out vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform sampler2D drawn; uniform mat4 unproject; in vec2 vUv;
      layout(location = 0) out vec4 outDistance;
      layout(location = 1) out vec4 outFacing;
      ivec2 size;
      vec3 seen(ivec2 at) {
        at = clamp(at, ivec2(0), size - 1);
        vec4 point = unproject * vec4(vec3((vec2(at) + 0.5) / vec2(size), texelFetch(drawn, at, 0).x) * 2.0 - 1.0, 1.0);
        return point.xyz / point.w;
      }
      void main() {
        size = textureSize(drawn, 0);
        ivec2 at = ivec2(vUv * vec2(size));
        vec3 here = seen(at);
        vec3 left = here - seen(at - ivec2(1, 0)), right = seen(at + ivec2(1, 0)) - here;
        vec3 down = here - seen(at - ivec2(0, 1)), up = seen(at + ivec2(0, 1)) - here;
        // The nearer neighbour on each side, so an edge does not tilt the answer towards what is behind it.
        vec3 across = abs(left.z) < abs(right.z) ? left : right;
        vec3 along = abs(down.z) < abs(up.z) ? down : up;
        outDistance = vec4(texelFetch(drawn, at, 0).x);
        outFacing = vec4(normalize(cross(across, along)) * 0.5 + 0.5, 1.0);
      }`,
  })
  const quad = new FullScreenQuad(material)
  return {
    distance,
    facing,
    setSize: (w: number, h: number) => target.setSize(w, h),
    read(renderer: THREE.WebGLRenderer, drawn: THREE.Texture, camera: THREE.PerspectiveCamera) {
      material.uniforms.drawn.value = drawn
      material.uniforms.unproject.value.copy(camera.projectionMatrixInverse)
      renderer.setRenderTarget(target)
      quad.render(renderer)
    },
    dispose() {
      target.dispose()
      material.dispose()
      quad.dispose()
    },
  }
}
