// What the alignment check finds and should not. Each one says why. Prefer data-layout="free" on the element itself
// when only one place is meant.

export const exceptions: { rule: string; at: RegExp; why: string }[] = [
  { rule: 'cut off', at: /li#palette-/, why: 'A search result is one line, ended with dots; choosing it shows the whole.' },
]
