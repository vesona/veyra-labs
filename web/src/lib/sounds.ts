/**
 * The app's own sounds: small, quiet and made here, so there is nothing to download. They are one family, a socket's click
 * and soft notes of one chord. A sound only repeats what the screen already says. Two settings turn them off: App
 * sounds, and All sounds. The 3D places have their own sound (places/sound.ts).
 */
import { feel } from '../places/feel'

export type Cue = 'plug' | 'right' | 'wrong' | 'done'

type Tone = { at: number; pitch: number; to?: number; length: number; level: number; wave?: OscillatorType }

// A D major chord: right answers climb it, a wrong one falls below it.
const D5 = 587.33, FSHARP5 = 739.99, A5 = 880, D6 = 1174.66

const cues: Record<Cue, Tone[]> = {
  plug: [{ at: 0, pitch: 1900, to: 700, length: 0.025, level: 0.05, wave: 'square' }, { at: 0.008, pitch: 190, to: 120, length: 0.06, level: 0.09 }],
  right: [{ at: 0, pitch: D5, length: 0.16, level: 0.07 }, { at: 0.09, pitch: A5, length: 0.26, level: 0.07 }],
  wrong: [{ at: 0, pitch: 174, to: 123, length: 0.22, level: 0.12, wave: 'triangle' }],
  done: [D5, FSHARP5, A5, D6].map((pitch, i) => ({ at: i * 0.085, pitch, length: i === 3 ? 0.5 : 0.22, level: 0.055 })),
}

let on = true
let context: AudioContext | undefined, resting: number | undefined

/** Where every sound outside the rooms goes. It rests after half a minute of quiet, so that a laptop's sound can sleep. */
export function output() {
  if (typeof AudioContext === 'undefined') return
  context ??= new AudioContext()
  if (context.state !== 'running') void context.resume()
  window.clearTimeout(resting)
  resting = window.setTimeout(() => void context?.suspend(), 30_000)
  return context
}

export const setSounds = (wanted: boolean) => { on = wanted }

/** Plays one. Call it from something the learner did: a browser allows no sound before that. */
export function cue(name: Cue) {
  const context = on && feel.sound ? output() : undefined
  if (!context) return
  const now = context.currentTime + 0.005
  for (const tone of cues[name]) {
    const from = now + tone.at, until = from + tone.length
    const source = new OscillatorNode(context, { type: tone.wave ?? 'sine', frequency: tone.pitch })
    if (tone.to) source.frequency.exponentialRampToValueAtTime(tone.to, until)
    const level = new GainNode(context, { gain: 0 })
    level.gain.setValueAtTime(0, from)
    level.gain.linearRampToValueAtTime(tone.level, from + 0.006)
    level.gain.exponentialRampToValueAtTime(0.0001, until)
    source.connect(level).connect(context.destination)
    source.start(from)
    source.stop(until)
  }
}
