/**
 * Where the app's dialogs and warnings are drawn while a full desktop is open. The desktop is a modal dialog, so
 * anything drawn on the page itself would open behind it, unseen.
 */
import { useSyncExternalStore } from 'react'

let host: HTMLElement | null = null
const readers = new Set<() => void>()
const subscribe = (read: () => void) => { readers.add(read); return () => { readers.delete(read) } }

export const overlayHost = () => host

export function setOverlayHost(element: HTMLElement | null) {
  host = element
  readers.forEach((read) => read())
}

export const useOverlayHost = () => useSyncExternalStore(subscribe, overlayHost)
