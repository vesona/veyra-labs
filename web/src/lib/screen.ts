// What the lab partner is shown when the learner asks about their screen. Only Veyra Labs' own page is ever read, only
// when asked, and nothing is kept. The terminal is read through labContext, so it is left out here.

const MOST = 4000

/** What a 3D place knows about where the person is. Only names and tickets they can read themselves: never a cause or a fix. */
export const here = { place: '', job: '', looked: '' }

/**
 * The words visible in the page or an open dialog right now. Text in boxes and scrolled out of sight is not read. In a
 * 3D place the picture says what is there, so only a few words go with it: more would drown it out.
 */
export function screenText() {
  if (drawnView()) return placeLines()
  const lines: string[] = []
  let last: Element | null = null
  // Something that covers the whole window, such as a full screen terminal in the office, is all that is on screen.
  const cover = document.querySelector('main .fixed.inset-0')
  for (const root of cover ? [cover] : document.querySelectorAll('main, [role="dialog"]')) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.replace(/\s+/g, ' ').trim()
      const element = node.parentElement
      if (!text || !element || element.closest('.xterm, textarea, option, .partner, .phone, .sr-only, [aria-hidden="true"]')) continue
      if (!element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue
      const box = element.getBoundingClientRect()
      if (box.bottom <= 0 || box.right <= 0 || box.top >= innerHeight || box.left >= innerWidth) continue
      // Pieces of one element stay on one line.
      if (element === last) lines[lines.length - 1] += ` ${text}`
      else lines.push(text)
      last = element
    }
  }
  return lines.join('\n').slice(0, MOST)
}

const placeLines = () => [
  `A 3D place${here.place && `: ${here.place}`}`,
  here.job && `The job (the name of their ticket): ${here.job}`,
  here.looked && `Last looked at: ${here.looked}`,
].filter(Boolean).join('\n')

/** Whether the page holds a drawn view, such as the night office, that words alone do not describe. */
export const hasPicture = () => !!drawnView()

function drawnView() {
  const canvas = document.querySelector<HTMLCanvasElement>('main canvas:not(.xterm canvas)')
  if (!canvas) return null
  const box = canvas.getBoundingClientRect()
  // The work phone and the layer that puts it away lie over the room without being what is looked at.
  const top = document.elementsFromPoint(box.x + box.width / 2, box.y + box.height / 2).find((e) => !e.closest('.phone, [aria-hidden="true"]'))
  return top === canvas ? canvas : null
}

/** A small picture of that view, or nothing if it cannot be read. */
export async function screenPicture(): Promise<string> {
  const source = drawnView()
  if (!source?.width || !source.height) return ''
  const { copy, paper } = smaller(source.width, source.height)
  // A 3D view can only be read in the frame it was drawn in, and not every frame is drawn.
  for (let tries = 0; tries < 30; tries++) {
    await new Promise(requestAnimationFrame)
    paper.clearRect(0, 0, copy.width, copy.height)
    paper.drawImage(source, 0, 0, copy.width, copy.height)
    // An unreadable frame comes back as one flat colour.
    const row = paper.getImageData(0, copy.height >> 1, copy.width, 1).data
    if (row.some((value, i) => value !== row[i % 4])) return copy.toDataURL('image/jpeg', 0.8)
  }
  return ''
}

// No wider or taller than a model needs to read it.
function smaller(width: number, height: number) {
  const scale = Math.min(1, 1024 / Math.max(width, height))
  const copy = document.createElement('canvas')
  copy.width = Math.max(1, Math.round(width * scale))
  copy.height = Math.max(1, Math.round(height * scale))
  return { copy, paper: copy.getContext('2d', { willReadFrequently: true })! }
}

/** A picture the learner pasted or chose, made small in the browser. Nothing else from the file goes with it. */
export async function readPicture(file: Blob): Promise<string> {
  const source = await createImageBitmap(file).catch(() => null)
  if (!source) throw new Error('That file could not be read as a picture.')
  const { copy, paper } = smaller(source.width, source.height)
  // A see-through picture would otherwise turn black.
  paper.fillStyle = '#fff'
  paper.fillRect(0, 0, copy.width, copy.height)
  paper.drawImage(source, 0, 0, copy.width, copy.height)
  source.close()
  return copy.toDataURL('image/jpeg', 0.85)
}

/** Whether a typed line asks about what is on the screen. */
export const asksAboutScreen = (text: string) => text.length <= 200 && !text.includes('\n')
  && /\b(what('?s| is| do you see)\b.*\b(on (my|the|this) screen|am i looking at)|what am i looking at|(look at|describe|read|explain) (my|the|this) screen|what do you see)\b/i.test(text)
