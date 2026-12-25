/** What each file held when the typing on it began, so a change made meanwhile is not written over unasked. */
const began = new WeakMap<Map<string, string>, Map<string, string>>()

export function startsOf(drafts: Map<string, string>) {
  const starts = began.get(drafts) ?? new Map<string, string>()
  began.set(drafts, starts)
  return starts
}
