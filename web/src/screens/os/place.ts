/** Where a new window opens: over as little of the others as there is room for. */
type Box = { x: number; y: number; w: number; h: number }

const shared = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))

/** `icons` is how far the desktop's icons reach from the left. */
export function place(wide: number, high: number, w: number, h: number, open: Box[], icons = 110): { x: number; y: number } {
  const right = Math.max(8, wide - w - 8), bottom = Math.max(8, high - h - 8)
  // The usual corner first, then beside and below each window that is there, then the far edges.
  const across = [Math.min(Math.max(120, icons + 8), right), ...open.map((o) => o.x + o.w + 8), ...open.map((o) => o.x - w - 8), right]
  const down = [Math.min(12, bottom), ...open.map((o) => o.y + o.h + 8), bottom]
  let best = { x: across[0], y: down[0] }, least = Infinity
  for (const y of down) {
    for (const x of across) {
      // The icons down the left are not free space while there is room past them.
      if (x < Math.min(icons, right) || x > right || y > bottom) continue
      // A step's worth of difference in where it starts keeps one window from hiding another completely.
      const over = open.reduce((sum, o) => sum + shared({ x, y, w, h }, o) + (Math.abs(o.x - x) < 24 && Math.abs(o.y - y) < 24 ? w * h : 0), 0)
      if (over < least) { best = { x, y }; least = over }
    }
  }
  // Nowhere is clear of an exact stack, so step off it.
  return stepOff(best, open, right, bottom)
}

/** Steps a window off one that starts in the very same spot: down and to the right, or back where that leaves the screen. */
export function stepOff(at: { x: number; y: number }, open: Box[], right: number, bottom: number) {
  for (const way of [1, -1]) {
    for (let n = 0; n <= open.length; n++) {
      const x = at.x + way * 30 * n, y = Math.max(0, Math.min(bottom, at.y + way * 28 * n))
      if (x >= 0 && x <= right && !open.some((o) => Math.abs(o.x - x) < 24 && Math.abs(o.y - y) < 24)) return { x, y }
    }
  }
  return at
}

/** A window brought whole into a screen of this size: moved, and made smaller only if it has to be. */
export function onto<W extends Box>(win: W, wide: number, high: number): W {
  const w = Math.min(win.w, wide - 24), h = Math.min(win.h, high - 16)
  const x = Math.max(0, Math.min(wide - w, win.x)), y = Math.max(0, Math.min(high - h, win.y))
  return x === win.x && y === win.y && w === win.w && h === win.h ? win : { ...win, x, y, w, h }
}
