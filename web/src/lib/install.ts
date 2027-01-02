import { useEffect, useSyncExternalStore } from 'react'
import { request } from './api'

export type InstallState = { current: string; available: boolean; why: string | null; stage: 'idle' | 'downloading' | 'checking' | 'restarting' | 'failed'; percent: number; message: string | null; programBytes: number; previousBytes: number }

// The notice and the Settings section show the same install, so it is followed once and shared.
let latest: { state?: InstallState; failure: string } = { failure: '' }
let opened = false
let following = false
const listeners = new Set<() => void>()
const publish = (next: Partial<typeof latest>) => { latest = { ...latest, ...next }; listeners.forEach((f) => f()) }
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
const read = () => request<InstallState>('/api/updates/install')

const EVERY = 700
// Longer than the old program waits for the new one to start and, failing that, to come back itself.
const GIVE_UP = 4 * 60_000

/** Asks until the install fails, or a newer version answers and the page is loaded again from it. */
async function follow(from: string) {
  if (following) return
  following = true
  let silentSince = 0
  for (;;) {
    await new Promise((done) => setTimeout(done, EVERY))
    try {
      const state = await read()
      silentSince = 0
      if (state.current !== from) return location.reload()
      publish({ state })
      if (state.stage === 'failed' || state.stage === 'idle') break
    } catch {
      // Nothing answers while one program makes way for the other.
      silentSince ||= Date.now()
      if (Date.now() - silentSince > GIVE_UP) {
        publish({ failure: 'Veyra Labs has not come back. Close its window and start it again.' })
        break
      }
    }
  }
  following = false
}

export async function installUpdate(version: string) {
  publish({ failure: '' })
  try {
    const state = await request<InstallState>('/api/updates/install', 'POST', { version, confirmed: true })
    publish({ state })
    void follow(state.current)
  } catch (e) {
    publish({ failure: (e as Error).message })
  }
}

export function useInstall() {
  const value = useSyncExternalStore(subscribe, () => latest)
  useEffect(() => {
    if (opened) return
    opened = true
    read().then((state) => {
      publish({ state })
      if (state.stage !== 'idle' && state.stage !== 'failed') void follow(state.current)
    }, () => { opened = false })
  }, [])
  return value
}
