import type * as THREE from 'three'

/**
 * Keeps a room's picture the size of the element that holds it. Call it once before the room's shaders are asked for,
 * while the graphics card has nothing to do, and again whenever the element changes size.
 */
export function fitter(renderer: THREE.WebGLRenderer, host: HTMLElement, camera: THREE.PerspectiveCamera, finish?: { setSize: (w: number, h: number) => void } | null) {
  let sized = ''
  return () => {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight)
    // Set again only when it changes: resizing waits for the card to finish what it was asked for.
    if (sized === (sized = `${w} ${h} ${renderer.getPixelRatio()}`)) return
    renderer.setSize(w, h, false)
    finish?.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
}
