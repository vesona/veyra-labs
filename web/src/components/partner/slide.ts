// The docked panel stands under the top bar and takes its room when the bar slides away. The movement itself is in topBar.css.
import { barFolded } from './geometry'

/** At rest: `data-slide` is there while the panel has the bar's room, so the next movement has somewhere to start. */
export function settle(element: HTMLElement, docked: boolean) {
  if (docked && barFolded()) element.dataset.slide = ''
  else delete element.dataset.slide
}

/** A conversation read at its end stays with the foot of the panel. One read further up stays with its head. */
function pin(element: HTMLElement) {
  const box = element.querySelector('.pc-scroll')
  const over = box ? box.scrollHeight - box.clientHeight : 0
  element.toggleAttribute('data-pinned', !!box && (over > 1 ? over - box.scrollTop < 2 : !!box.querySelector('.pc-start')))
}

export function followBar(element: HTMLElement, { able, place, still }: { able: () => boolean; place: () => void; still: () => boolean }) {
  let folded = barFolded()
  // It gets its smaller height only once it has arrived under the bar.
  const arrived = (e: TransitionEvent) => { if (e.target === element && e.propertyName === 'transform' && !barFolded() && able()) place() }
  const turned = () => {
    if (barFolded() === folded) return
    folded = !folded
    if (!able()) return
    if (still()) return place()
    // Caught on the way, it turns around by itself.
    const moving = element.getAnimations().length > 0
    if (moving) return
    pin(element)
    if (!folded) return
    // The larger height first, drawn where the panel was.
    place()
    element.dataset.slide = 'start'
    element.getBoundingClientRect()
    element.dataset.slide = ''
  }
  const watch = new MutationObserver(turned)
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-bar-folded'] })
  element.addEventListener('transitionend', arrived)
  return () => { watch.disconnect(); element.removeEventListener('transitionend', arrived) }
}
