/**
 * "Frame cap": a most, never a target. A picture is drawn on every so-manyth refresh of the screen, at the highest
 * even rate that is not above the cap, because a rate that does not divide into the screen's holds some pictures
 * longer than others and that is seen as jitter. So 60 on a 165 Hz screen is 55. Only the player changes it.
 */
/** How many refreshes each picture stays up for. A screen a shade off a round rate, such as 59.94, counts as it. */
export const capStep = (rate: number, cap: number) => cap > 0 && rate > 0 ? Math.max(1, Math.ceil(rate / cap - 0.03)) : 1

/** The screen's refresh rate as last measured, in a 3D place; 0 before that. For the menu to say what a cap comes to. */
export const screen = { rate: 0 }
/** What a cap comes to on this screen, in pictures a second. */
export const capped = (rate: number, cap: number) => Math.floor(rate / capStep(rate, cap) + 0.1)

/** `asked` is the cap chosen, or 0 for none. */
export function frameCap(asked: () => number) {
  const gaps: number[] = []
  let last = 0, drawn = 0, interval = 0, since = 0
  return {
    /** Called on every refresh with its time: whether this one draws a picture. */
    due(stamp: number) {
      const gap = stamp - last
      last = stamp
      // Gaps outside any screen's are a hidden tab or a stall.
      if (gap > 2 && gap < 50) gaps[since++ % 90] = gap
      // The shorter gaps are the screen's own: a frame that was slow to draw makes a longer one.
      if (gap > 2 && since % 30 === 0 && since) {
        interval = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length * 0.3)]
        screen.rate = 1000 / interval
      }
      const step = capStep(screen.rate, asked())
      if (step > 1 && stamp - drawn < (step - 0.5) * interval) return false
      drawn = stamp
      return true
    },
    /**
     * A frame's gap as the watch for slowness should read it: the wait the cap asks for is not the machine's.
     * In milliseconds.
     */
    judged(gap: number) {
      const step = capStep(screen.rate, asked())
      return step > 1 ? Math.max(0, gap - Math.max(0, step * interval - 1000 / 60)) : gap
    },
  }
}
