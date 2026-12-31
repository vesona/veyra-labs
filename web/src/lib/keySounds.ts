// The rooms' two keyboard recordings, heard while typing in a terminal or a text box anywhere in the app. Password and
// key fields are silent. Settings: All sounds and Typing sounds; in a room, the room's own Sound switch too.
import { useEffect } from 'react'
import { feel, room } from '../places/feel'
import { output } from './sounds'

const keys = ['key-0', 'key-1']
let asked = false
let sounds: AudioBuffer[] = []

const level = () => (feel.sound && feel.typingSound && (!room.open || feel.nightSound) ? 0.4 * (feel.nightVolume / 100) ** 2 : 0)

// Fetched and decoded ahead, so a key press only has to start a sound. Decoding this way opens no sound device.
function load() {
  if (asked || typeof OfflineAudioContext === 'undefined') return
  asked = true
  const context = new OfflineAudioContext(1, 1, 48000)
  void Promise.all(keys.map((name) => fetch(`/night/sfx/${name}.ogg`).then((r) => r.arrayBuffer()).then((data) => context.decodeAudioData(data))))
    .then((decoded) => { sounds = decoded }).catch(() => {})
}

/** A box for words or commands. A terminal's own hidden box is one. */
function written(at: EventTarget | null) {
  if (at instanceof HTMLTextAreaElement) return !at.readOnly
  if (at instanceof HTMLInputElement) return ['text', 'search', 'email', 'url', 'tel', 'number'].includes(at.type) && !at.readOnly && !at.closest('[data-quiet]')
  return at instanceof HTMLElement && at.isContentEditable
}

// Keys that write nothing. In a terminal, Tab and Escape do something, so they are heard there.
const silent = ['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock']

function typed(e: KeyboardEvent) {
  const gain = level()
  if (!gain || e.repeat || silent.includes(e.key) || !written(e.target)) return
  if ((e.key === 'Tab' || e.key === 'Escape') && !(e.target as Element).closest('.xterm')) return
  load()
  const buffer = sounds[Math.floor(Math.random() * sounds.length)]
  const audio = buffer && output()
  if (!audio) return
  const out = new GainNode(audio, { gain })
  const source = new AudioBufferSourceNode(audio, { buffer })
  source.connect(out).connect(audio.destination)
  source.onended = () => out.disconnect()
  source.start()
}

/** Once, for the whole app. */
export function useKeySounds() {
  useEffect(() => {
    if (level()) load()
    // On the way down, before a terminal, which keeps its keys to itself.
    window.addEventListener('keydown', typed, true)
    return () => window.removeEventListener('keydown', typed, true)
  }, [])
}
