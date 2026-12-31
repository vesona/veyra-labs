/** The game's sounds, all made on the spot from tones. They start quiet, and nothing plays until the player acts. */
import { feel } from '../../places/feel'
import type { Event } from './sim.ts'

const LOUD = 0.12

export function createSound() {
  let audio: AudioContext | undefined, out: GainNode | undefined, quiet = localStorage.getItem('veyralabs.games.lasthop.quiet') === '1'
  const last: Record<string, number> = {}

  function tone(name: string, from: number, to: number, seconds: number, volume: number, type: OscillatorType = 'sine', gap = 0.06, later = 0) {
    if (!audio || !out || quiet || !feel.sound || audio.state !== 'running') return
    const now = audio.currentTime + later
    // The same sound never piles up on itself.
    if (now - (last[name] ?? -1) < gap) return
    last[name] = now
    const osc = audio.createOscillator(), gain = audio.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(from, now)
    osc.frequency.exponentialRampToValueAtTime(to, now + seconds)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + seconds)
    osc.connect(gain).connect(out)
    osc.start(now)
    osc.stop(now + seconds + 0.02)
  }

  return {
    quiet: () => quiet,
    setQuiet(value: boolean) {
      quiet = value
      localStorage.setItem('veyralabs.games.lasthop.quiet', value ? '1' : '0')
    },
    /** Call from a click or a key press: browsers only let sound start then. */
    wake() {
      if (!audio) {
        audio = new AudioContext()
        out = audio.createGain()
        out.gain.value = LOUD
        out.connect(audio.destination)
      }
      if (audio.state === 'suspended') void audio.resume()
    },
    rest: () => void audio?.suspend(),
    close: () => void audio?.close(),
    place: () => tone('place', 330, 220, 0.09, 0.5, 'triangle', 0.02),
    deny: () => tone('deny', 140, 110, 0.12, 0.45, 'square', 0.1),
    play(e: Event) {
      if (e.is === 'shot' && e.kind === 'scanner') tone('scan', 620, 140, 0.18, 0.5, 'sawtooth', 0.12)
      else if (e.is === 'shot') tone('shot', 900, 420, 0.05, 0.16, 'square', 0.09)
      else if (e.is === 'kill') tone('kill', e.foe === 'zeroday' ? 180 : 320, e.foe === 'zeroday' ? 40 : 90, e.foe === 'zeroday' ? 0.8 : 0.14, 0.6, 'triangle', 0.07)
      else if (e.is === 'leak') tone('leak', 160, 60, 0.35, 0.9, 'sine', 0.15)
      else if (e.is === 'cut') tone('cut', 1200, 200, 0.2, 0.35, 'sawtooth', 0.3)
      else if (e.is === 'income') tone('income', 1250, 1350, 0.04, 0.07, 'sine', 0.22)
      else if (e.is === 'wave') { tone('wave', 392, 392, 0.16, 0.5, 'triangle'); tone('wave2', 523, 523, 0.22, 0.5, 'triangle', 0, 0.17) }
      else if (e.is === 'won') [523, 659, 784, 1047].forEach((f, n) => tone(`won${n}`, f, f, 0.35, 0.5, 'triangle', 0, n * 0.14))
      else if (e.is === 'lost') [330, 262, 196].forEach((f, n) => tone(`lost${n}`, f, f * 0.96, 0.4, 0.55, 'triangle', 0, n * 0.2))
    },
  }
}

export type Sound = ReturnType<typeof createSound>
