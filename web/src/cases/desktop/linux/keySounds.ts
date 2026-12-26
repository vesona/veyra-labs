// The rooms' two keyboard recordings, heard while typing in a terminal on the simulated desktop.
import { useEffect, useRef, type RefObject } from 'react'

const keys = ['key-0', 'key-1']

export function useKeySounds(box: RefObject<HTMLElement | null>, on: boolean, volume: number) {
  // Read at each key, so a change in Settings counts at once.
  const level = useRef(0)
  level.current = on ? 0.4 * (volume / 100) ** 2 : 0
  useEffect(() => {
    const desk = box.current
    if (!desk) return
    let audio: AudioContext | undefined
    let sounds: AudioBuffer[] = []
    // Fetched and decoded ahead, so a key press only has to start one.
    const load = () => {
      if (audio) return
      const context = (audio = new AudioContext())
      void Promise.all(keys.map((name) => fetch(`/night/sfx/${name}.ogg`).then((r) => r.arrayBuffer()).then((data) => context.decodeAudioData(data))))
        .then((decoded) => { sounds = decoded }).catch(() => {})
    }
    if (level.current) load()
    const typed = (e: KeyboardEvent) => {
      if (!level.current || e.repeat || !(e.target as Element).closest('.xterm')) return
      load()
      if (audio!.state === 'suspended') void audio!.resume()
      const buffer = sounds[Math.floor(Math.random() * sounds.length)]
      if (!buffer) return
      const gain = new GainNode(audio!, { gain: level.current })
      const source = new AudioBufferSourceNode(audio!, { buffer })
      source.connect(gain).connect(audio!.destination)
      source.onended = () => gain.disconnect()
      source.start()
    }
    // Before the terminal, which keeps its keys to itself.
    desk.addEventListener('keydown', typed, true)
    return () => {
      desk.removeEventListener('keydown', typed, true)
      void audio?.close()
    }
  }, [box])
}
