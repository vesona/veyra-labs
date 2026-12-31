// The alignment check, run inside a page (page.evaluate), so it uses nothing from outside its own body.
// It reads the boxes the browser drew and says where they are a little off. See e2e/zlayout.spec.ts.

export type Fault = { rule: string; at: string; detail: string }

export function audit(): Fault[] {
  const faults: Fault[] = []
  const view = { width: document.documentElement.clientWidth, height: window.innerHeight }
  // An open window over the page is what is looked at; the page behind it is out of reach.
  const dialogs = [...document.querySelectorAll('[role=dialog][data-state=open], dialog[open]')]
  const root: Element = dialogs.at(-1) ?? document.body
  // Terminals, drawings and the 3D places place their own contents. `data-layout="free"` says why at the element.
  const free = '.xterm, svg, canvas, [data-layout="free"], .sr-only, [aria-hidden="true"], [inert]'
  const controls = 'button, input:not([type=hidden]), select, textarea, [role=button], a[href]'

  const name = (el: Element) => {
    const one = (e: Element) => e.tagName.toLowerCase() + (e.id && !e.id.startsWith('radix') && !e.id.startsWith(':') ? `#${e.id}` : '')
      + [...e.classList].filter((c) => !/[[(:]/.test(c)).slice(0, 3).map((c) => `.${c}`).join('')
    const words = (el.getAttribute('aria-label') || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30)
    return `${el.parentElement ? `${one(el.parentElement)} > ` : ''}${one(el)}${words ? ` "${words}"` : ''}`
  }
  const add = (rule: string, el: Element, detail: string) => faults.push({ rule, at: name(el), detail })
  const px = (n: number) => `${Math.round(n * 10) / 10}px`
  const styles = new Map<Element, CSSStyleDeclaration>()
  const css = (el: Element) => styles.get(el) ?? styles.set(el, getComputedStyle(el)).get(el)!

  const shown = (el: Element) => {
    const box = el.getBoundingClientRect()
    return box.width > 1 && box.height > 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true }) && !el.closest(free)
  }
  // The window itself too, as it can scroll.
  const all = [root, ...root.querySelectorAll('*')].filter(shown)

  const scrolls = (el: Element, axis: 'X' | 'Y') => /auto|scroll/.test(css(el)[`overflow${axis}`])
  const clips = (el: Element, axis: 'X' | 'Y') => /hidden|clip/.test(css(el)[`overflow${axis}`])
  /** The parents that can cut or scroll it. None can past a thing fixed to the screen, such as a simulated desktop. */
  const up = function* (el: Element) {
    for (let e = el; css(e).position !== 'fixed' && e.parentElement && e.parentElement !== document.documentElement;) yield e = e.parentElement
  }
  /** What of this box can be seen, after every parent that cuts or scrolls it. */
  const seen = (el: Element, box: DOMRect) => {
    let { left, right, top, bottom } = box
    for (const parent of up(el)) {
      const edge = parent.getBoundingClientRect()
      if (scrolls(parent, 'X') || clips(parent, 'X')) { left = Math.max(left, edge.left); right = Math.min(right, edge.right) }
      if (scrolls(parent, 'Y') || clips(parent, 'Y')) { top = Math.max(top, edge.top); bottom = Math.min(bottom, edge.bottom) }
    }
    return { left, right, top, bottom }
  }
  /** Things that float over the page (fixed, sticky or placed by hand) are only compared with their own kind. */
  const layer = (el: Element): Element => {
    for (let e: Element | null = el; e && e !== document.body; e = e.parentElement) if (css(e).position !== 'static' && css(e).position !== 'relative') return e
    return document.body
  }
  const ownText = (el: Element) => [...el.childNodes].filter((n): n is Text => n.nodeType === 3 && !!n.textContent!.trim())

  // 1. Wider than the window.
  const wide = document.documentElement.scrollWidth - view.width
  if (wide > 1) add('wider than the window', document.body, `the page scrolls sideways by ${px(wide)}`)
  for (const el of all) {
    const box = el.getBoundingClientRect(), visible = seen(el, box)
    if ((visible.right > view.width + 1.5 || visible.left < -1.5) && visible.right > visible.left && !(el.parentElement && el.parentElement.getBoundingClientRect().right > view.width + 1.5)) {
      add('wider than the window', el, `reaches ${px(Math.max(visible.right - view.width, -visible.left))} past the window`)
    }
    if (scrolls(el, 'X') && el.scrollWidth - el.clientWidth > 2 && !el.matches('pre, code, table, textarea, input') && !el.closest('[data-layout="sideways"]') && !el.querySelector(':scope > table, :scope > pre')) {
      add('scrolls sideways', el, `its contents are ${px(el.scrollWidth - el.clientWidth)} wider than it`)
    }
  }

  // 2. Text or controls cut off.
  for (const el of all) {
    if (el.matches('input, textarea, select')) continue
    const style = css(el), words = ownText(el).length > 0 || el.matches('button, a')
    if (words && (clips(el, 'X') && el.scrollWidth - el.clientWidth > 1) && !(style.textOverflow === 'ellipsis' && el.closest('[title]'))) {
      add('cut off', el, `${px(el.scrollWidth - el.clientWidth)} of its width is hidden`)
    }
    if (words && clips(el, 'Y') && el.scrollHeight - el.clientHeight > 3 && !(Number(style.webkitLineClamp) > 0)) {
      add('cut off', el, `${px(el.scrollHeight - el.clientHeight)} of its height is hidden`)
    }
    if (!words) continue
    const box = el.getBoundingClientRect()
    for (const parent of up(el)) {
      if (scrolls(parent, 'X') || scrolls(parent, 'Y')) break
      if (!clips(parent, 'X') && !clips(parent, 'Y')) continue
      const edge = parent.getBoundingClientRect()
      const over = Math.max(clips(parent, 'X') ? Math.max(box.right - edge.right, edge.left - box.left) : 0,
        clips(parent, 'Y') ? Math.max(box.bottom - edge.bottom, edge.top - box.top) : 0)
      // Wholly outside is folded away on purpose; partly outside is cut.
      const inside = box.left < edge.right && box.right > edge.left && box.top < edge.bottom && box.bottom > edge.top
      if (over > 2.5 && inside && edge.width > 1 && edge.height > 1) { add('cut off', el, `${px(over)} is outside ${name(parent)}`); break }
    }
  }

  // 3. Text and controls on top of each other.
  type Item = { el: Element; box: { left: number; right: number; top: number; bottom: number }; layer: Element }
  const items: Item[] = []
  for (const el of all) {
    if (el.matches('input, select, textarea, button')) items.push({ el, box: seen(el, el.getBoundingClientRect()), layer: layer(el) })
    else for (const text of ownText(el)) {
      const range = document.createRange()
      range.selectNodeContents(text)
      for (const line of range.getClientRects()) {
        // A line's box is taller than its letters; only the middle counts.
        const trim = line.height * 0.18
        const box = seen(el, new DOMRect(line.left, line.top + trim, line.width, line.height - 2 * trim))
        // Words past the end of their own box are not drawn over anything when it cuts them off.
        if (clips(el, 'X')) box.right = Math.min(box.right, el.getBoundingClientRect().right)
        items.push({ el, box, layer: layer(el) })
      }
    }
  }
  const real = items.filter((i) => i.box.right - i.box.left > 1 && i.box.bottom - i.box.top > 1).sort((a, b) => a.box.top - b.box.top)
  for (let i = 0; i < real.length; i++) {
    const a = real[i]
    for (let j = i + 1; j < real.length && real[j].box.top < a.box.bottom - 2; j++) {
      const b = real[j]
      if (a.layer !== b.layer || a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue
      const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left)
      const down = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top)
      if (across > 2.5 && down > 2.5) add('overlap', a.el, `covers ${name(b.el)} by ${px(across)} by ${px(down)}`)
    }
  }

  const boxed = (el: Element) => {
    const s = css(el)
    return ['Top', 'Right', 'Bottom', 'Left'].filter((side) => parseFloat(s.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0 && !/transparent|rgba\(0, 0, 0, 0\)/.test(s.getPropertyValue(`border-${side.toLowerCase()}-color`))).length >= 3
  }
  // 4. Words in one row that do not stand on one line: a label beside another, or beside what is typed in a box.
  const pen = document.createElement('canvas').getContext('2d')!
  const metrics = (el: Element) => {
    const s = css(el)
    pen.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`
    const m = pen.measureText('Hx')
    return { up: m.fontBoundingBoxAscent, down: m.fontBoundingBoxDescent }
  }
  type Run = { el: Element; left: number; right: number; top: number; bottom: number; base: number; layer: Element; lines: number }
  const runs: Run[] = []
  for (const el of all) {
    if (el.matches('select, input:not([type=checkbox], [type=radio], [type=range], [type=color], [type=hidden])')) {
      const box = el.getBoundingClientRect(), { up, down } = metrics(el)
      // What is typed stands in the middle of its box.
      runs.push({ el, left: box.left, right: box.right, top: box.top, bottom: box.bottom, base: (box.top + box.bottom + up - down) / 2, layer: layer(el), lines: 1 })
    } else if (!el.matches('textarea, option') && !el.closest('.hint')) for (const text of ownText(el)) {
      const range = document.createRange()
      range.selectNodeContents(text)
      const lines = range.getClientRects(), line = lines[0]
      if (!line || line.width < 2) continue
      const { up, down } = metrics(el)
      runs.push({ el, left: line.left, right: line.right, top: line.top, bottom: line.bottom, base: line.top + (line.height - up - down) / 2 + up, layer: layer(el), lines: new Set([...lines].map((l) => Math.round(l.top))).size })
    }
  }
  /** Whether two things share a row: a flex or grid box close above both, in which each of their parts is low. */
  const shareRow = (a: Element, b: Element) => {
    let left = a
    for (let i = 0; i < 4 && left.parentElement && left.parentElement !== document.body; i++, left = left.parentElement) {
      const row: Element = left.parentElement
      if (!row.contains(b)) continue
      if (!/flex|grid/.test(css(row).display) || css(row).flexDirection.startsWith('column')) return false
      let right: Element = b
      while (right.parentElement !== row) right = right.parentElement!
      // A part with lines under each other, such as a name with its note, is a block and may be centred on.
      const oneLine = (part: Element) => {
        const inside = runs.filter((r) => part.contains(r.el))
        return inside.every((r) => r.lines === 1 && inside.every((o) => r.top < o.bottom && o.top < r.bottom))
      }
      return left !== right && oneLine(left) && oneLine(right) ? row : false
    }
    return false
  }
  /** The frame a thing stands in, inside the row: two framed things are compared by their frames, not their words. */
  const frame = (el: Element, row: Element) => {
    for (let e: Element | null = el; e && e !== row; e = e.parentElement) if (boxed(e)) return e
    return null
  }
  /** Small words centred on a large control, such as beside a clock, are meant to be level by their middles. */
  const centred = (a: Element, b: Element, row: Element) => {
    if (css(row).alignItems !== 'center' || Math.abs(parseFloat(css(a).fontSize) - parseFloat(css(b).fontSize)) <= 2) return false
    return !!(frame(a, row) || frame(b, row))
  }
  for (const [i, a] of runs.entries()) for (const b of runs.slice(i + 1)) {
    // A page's name is centred with what can be done there.
    if (a.layer !== b.layer || a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el) || a.el.closest('h1') || b.el.closest('h1')) continue
    const off = Math.abs(a.base - b.base)
    if (off <= 2.5 || off >= 12 || (a.left < b.right - 1 && b.left < a.right - 1)) continue
    const down = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
    const row = down > Math.min(a.bottom - a.top, b.bottom - b.top) / 2 && shareRow(a.el, b.el)
    if (row && !centred(a.el, b.el, row) && !(frame(a.el, row) && frame(b.el, row))) add('words not on one line', b.el, `${px(off)} off the line of ${name(a.el)}`)
  }

  // 5. Rows of one list that are not laid out alike: what stands beside the title on one row is under it on the next.
  const pairs = new Map<Element, Map<string, { beside: Element[]; under: Element[] }>>()
  for (const el of all) {
    if (!/flex/.test(css(el).display) || css(el).flexWrap !== 'wrap' || el.children.length !== 2) continue
    const list = el.closest('ol, ul, tbody')
    if (!list || !shown(el.children[0]) || !shown(el.children[1])) continue
    const kind = `${el.tagName} ${el.getAttribute('class') ?? ''}`
    const byKind = pairs.get(list) ?? pairs.set(list, new Map()).get(list)!
    const rows = byKind.get(kind) ?? byKind.set(kind, { beside: [], under: [] }).get(kind)!
    rows[el.children[1].getBoundingClientRect().top >= el.children[0].getBoundingClientRect().bottom - 2 ? 'under' : 'beside'].push(el)
  }
  for (const byKind of pairs.values()) for (const { beside, under } of byKind.values()) {
    if (beside.length && under.length) add('rows not alike', under[0], `its second part is under the first; beside it on ${beside.length} other rows`)
  }
  // 6. Edges that nearly line up. Boxes are compared with boxes and words with words.
  const scroller = (el: Element) => { for (const p of up(el)) if (scrolls(p, 'Y') || scrolls(p, 'X')) return p; return document.body }
  const main = root === document.body ? (root.querySelector('main') ?? root) : root
  type Edge = { el: Element; left: number; right: number; top: number; bottom: number; layer: Element; scroller: Element }
  const edges = (of: Element[], words: boolean): Edge[] => of.map((el) => {
    const box = el.getBoundingClientRect(), s = css(el)
    return {
      el, top: box.top, bottom: box.bottom, layer: layer(el), scroller: scroller(el),
      // A list with a rule down its side starts at the rule.
      left: box.left + (words && !parseFloat(s.borderLeftWidth) ? parseFloat(s.paddingLeft) : 0),
      right: box.right - (words ? parseFloat(s.paddingRight) + parseFloat(s.borderRightWidth) : 0),
    }
  })
  const inMain = all.filter((el) => main.contains(el))
  const boxes = edges(inMain.filter((el) => !el.matches('button, a, input, select, label, span, code, kbd') && boxed(el) && el.getBoundingClientRect().width > 120), false)
  const texts = edges(inMain.filter((el) => el.matches('h1, h2, h3, h4, p, ul, ol, dl, .label') && !el.closest('button, a, label, table, li, .note, [data-layout="free"]')
    && !/center|right|end/.test(css(el).textAlign) && ownText(el).length + el.childElementCount > 0 && !boxed(el)), true)
  for (const [kind, list] of [['box', boxes], ['text', texts]] as const) {
    for (const [i, a] of list.entries()) for (const b of list.slice(i + 1)) {
      if (a.layer !== b.layer || a.scroller !== b.scroller || a.el.contains(b.el) || b.el.contains(a.el)) continue
      // Frames beside each other in one row start level.
      const apart = a.right <= b.left + 1 || b.right <= a.left + 1
      const level = Math.abs(a.top - b.top)
      if (kind === 'box' && apart && a.el.parentElement === b.el.parentElement && level > 1.5 && level < 12) add('side by side, not level', b.el, `starts ${px(level)} off ${name(a.el)}`)
      const stacked = a.bottom <= b.top + 1 || b.bottom <= a.top + 1
      const shared = Math.min(a.right, b.right) - Math.max(a.left, b.left)
      if (!stacked || shared < 40) continue
      const left = Math.abs(a.left - b.left), right = kind === 'box' ? Math.abs(a.right - b.right) : 0
      if (left > 1.5 && left < 8) add('nearly aligned', b.el, `${kind} starts ${px(left)} from ${name(a.el)}`)
      else if (right > 1.5 && right < 8 && left <= 1.5) add('nearly aligned', b.el, `${kind} ends ${px(right)} from ${name(a.el)}`)
    }
  }

  const title = texts.find((t) => t.el.matches('h1'))
  if (title) for (const box of boxes) {
    const off = Math.abs(box.left - title.left)
    if (box.top >= title.bottom - 1 && box.layer === title.layer && box.scroller === title.scroller && off > 1.5 && off < 8) add('nearly aligned', box.el, `box starts ${px(off)} from the page's name`)
  }

  // 7. Controls in one row that are not on one line, or not one height.
  const rows = new Map<Element, Element[]>()
  for (const el of all.filter((e) => e.matches('button, input:not([type=checkbox], [type=radio]), select, a[href]') && (boxed(e) || e.matches('button')))) {
    const holder = el.parentElement!
    rows.set(holder, [...rows.get(holder) ?? [], el])
  }
  for (const [holder, group] of rows) {
    if (css(holder).flexDirection.startsWith('column') && css(holder).display.includes('flex')) continue
    for (let i = 1; i < group.length; i++) {
      const a = group[i - 1].getBoundingClientRect(), b = group[i].getBoundingClientRect()
      const down = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
      if (down < Math.min(a.height, b.height) / 2 || (a.left < b.right - 1 && b.left < a.right - 1)) continue
      const top = Math.abs(a.top - b.top), middle = Math.abs(a.top + a.bottom - b.top - b.bottom) / 2, bottom = Math.abs(a.bottom - b.bottom)
      if (top > 1.5 && middle > 1.5 && bottom > 1.5) add('not on one line', group[i], `${px(middle)} off the middle of ${name(group[i - 1])}`)
      else if (boxed(group[i]) && boxed(group[i - 1]) && Math.abs(a.height - b.height) > 1.5) add('unequal heights', group[i], `${px(b.height)} beside ${px(a.height)}: ${name(group[i - 1])}`)
    }
  }

  // 8. Uneven gaps between equal items.
  for (const parent of all) {
    const kin = new Map<string, Element[]>()
    for (const child of parent.children) {
      if (!shown(child) || !['static', 'relative'].includes(css(child).position) || css(child).display.startsWith('inline') && !/flex|grid/.test(css(parent).display)) continue
      const key = `${child.tagName} ${child.getAttribute('class') ?? ''}`
      kin.set(key, [...kin.get(key) ?? [], child])
    }
    for (const group of kin.values()) {
      if (group.length < 3) continue
      const boxesOf = group.map((c) => c.getBoundingClientRect())
      for (const [from, to, side, far] of [['top', 'bottom', 'left', 'column'], ['left', 'right', 'top', 'row']] as const) {
        const gaps = boxesOf.slice(1).flatMap((box, i) => {
          const before = boxesOf[i]
          // Only neighbours, with nothing of another kind between them.
          const next = group[i].nextElementSibling === group[i + 1]
          return next && Math.abs(box[side] - before[side]) < 1.5 && box[from] >= before[to] - 1 ? [box[from] - before[to]] : []
        })
        if (gaps.length >= 2 && Math.max(...gaps) - Math.min(...gaps) > 2) add('uneven gaps', group[0], `gaps of ${[...new Set(gaps.map(px))].join(', ')} in a ${far}`)
      }
    }
  }

  // One line for each kind of fault at each kind of place, so a list of a hundred rows says it once.
  const once = new Map(faults.map((f) => [`${f.rule}|${f.at.replace(/ ".*/, '')}|${f.detail.replace(/ ".*?"/g, '').replace(/[\d.]+px/g, '')}`, f]))
  return [...once.values()]
}
