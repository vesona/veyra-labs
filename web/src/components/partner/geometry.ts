// Where the lab partner sits in each shape, and how it travels between them.

/** Whether the top bar has slid out of the window. */
export const barFolded = () => document.documentElement.hasAttribute('data-bar-folded')

export type Mode = 'closed' | 'dock' | 'float'
export type Box = { x: number; y: number; width: number; height: number }
export type Layout = { shape: 'dock' | 'float'; dockWidth: number; float: Box }
type Rect = { left: number; top: number; width: number; height: number }

export const DOCK_LIMITS = { min: 320, max: 640 }
/** The spine that runs up the margin while the panel opens and closes. */
export const SPINE_WIDTH = 26
// The closed tab stands on end in a strip the page leaves free, so it never lies over anything.
const TAB = { width: 30, height: 148 }
const SMALL_TAB = { width: 22, height: 44 }
const KEY = 'veyralabs.partner'

// Without the scroll bar, so nothing here sits underneath it.
export const viewport = () => ({ width: document.documentElement.clientWidth, height: window.innerHeight })
const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), Math.max(low, high))

export function clampFloat(box: Box): Box {
  const view = viewport()
  const width = clamp(box.width, 300, view.width - 16)
  const height = clamp(box.height, 420, view.height - 16)
  return { width, height, x: clamp(box.x, 8, view.width - width - 8), y: clamp(box.y, 8, view.height - height - 8) }
}

export function loadLayout(): Layout {
  const fallback: Layout = { shape: 'dock', dockWidth: 384, float: { x: window.innerWidth - 440, y: window.innerHeight - 600, width: 400, height: 540 } }
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch {
    return fallback
  }
}

export const saveLayout = (layout: Layout) => localStorage.setItem(KEY, JSON.stringify(layout))

export function rectFor(mode: Mode, layout: Layout): Rect {
  const view = viewport()
  if (mode === 'closed') {
    // A narrow window shows only the mark.
    const tab = view.width < 640 ? SMALL_TAB : TAB
    return { left: view.width - tab.width, top: Math.round((view.height - tab.height) / 2), ...tab }
  }
  if (mode === 'dock') {
    // A narrow screen has no room beside the work, so the panel covers it.
    const width = view.width < 640 ? view.width : Math.min(layout.dockWidth, view.width)
    // Below the top bar, or in its room once it has slid away (slide.ts).
    const top = view.width < 640 || barFolded() ? 0 : Math.max(0, document.getElementById('masthead')?.getBoundingClientRect().bottom ?? 0)
    return { left: view.width - width, top, width, height: view.height - top }
  }
  const { x, y, width, height } = clampFloat(layout.float)
  return { left: x, top: y, width, height }
}

/** How much of the window's width the page leaves free for the partner. */
export function pageSpace(mode: Mode, layout: Layout) {
  const width = viewport().width
  // Beside the work only where both still fit; otherwise the panel lies over the page.
  return mode === 'dock' && width >= 1100 ? layout.dockWidth : 0
}

const px = (r: Rect) => ({ left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` })
const gather = 'cubic-bezier(0.55, 0, 0.3, 1)'
const settle = 'cubic-bezier(0.16, 1, 0.3, 1)'

/**
 * From the tab, a spine first runs the height of the margin and then opens like a page. Between panel and window
 * it lifts off, draws in a little and lands. Only this one fixed element changes size; the page is left alone.
 */
export function morph(element: HTMLElement, from: Rect, to: Rect, was: Mode, becomes: Mode) {
  let middle: Rect & { offset: number }
  if (was === 'closed') middle = { left: from.left + from.width - SPINE_WIDTH, top: to.top, width: SPINE_WIDTH, height: to.height, offset: 0.34 }
  else if (becomes === 'closed') middle = { left: to.left + to.width - SPINE_WIDTH, top: from.top, width: SPINE_WIDTH, height: from.height, offset: 0.62 }
  else {
    const mix = (a: number, b: number) => (a + b) / 2
    const width = Math.min(from.width, to.width) * 0.94
    const height = mix(from.height, to.height) * 0.9
    middle = {
      left: mix(from.left + from.width / 2, to.left + to.width / 2) - width / 2 - 24,
      top: Math.max(8, mix(from.top + from.height / 2, to.top + to.height / 2) - height / 2 - 20),
      width, height, offset: 0.45,
    }
  }
  const { offset, ...rect } = middle
  return element.animate(
    [{ ...px(from), easing: gather }, { ...px(rect), offset, easing: settle }, px(to)],
    { duration: becomes === 'closed' ? 420 : 560 },
  )
}
