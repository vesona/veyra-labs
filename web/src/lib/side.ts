/**
 * The two halves of the app: the chosen operating system, and Operations, which holds the work that belongs to none
 * (security and network operations, networks between sites, the cloud). Each has its own tabs (menus.ts).
 */
import { startTransition, useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { request } from './api'
import { usePrefs } from './prefs'

export type Side = 'system' | 'operations'

const starts = (path: string, roots: string[]) => roots.some((r) => path === r || path.startsWith(`${r}/`))
const operations = ['/operations', '/soc', '/noc', '/builder', '/cloud', '/networks', '/security', '/secops', '/case/warehouse', '/bench']
/** Pages of both halves. They belong to whichever one you came from. */
const shared = ['/settings', '/practice', '/attempts', '/sandbox', '/building']
/** The rooms that are walked. Coming back leads to their list, not into the room. */
const walked = ['/night', '/case', '/secops', '/datacenter', '/basement']

/** Which half a page is in, or undefined for one that both use. */
export const sideOf = (path: string): Side | undefined =>
  starts(path, operations) ? 'operations' : starts(path, shared) || path.startsWith('/learn/') ? undefined : 'system'

// Kept for this browser tab, so that a page of both halves is still in the right one after it is loaded again.
const KEY = 'veyralabs.view.side'
const lastKey = (side: Side) => `veyralabs.view.last.${side}`
let now: Side = sessionStorage.getItem(KEY) === 'operations' ? 'operations' : 'system'
const listeners = new Set<() => void>()
function enter(side: Side) {
  if (side === now) return
  now = side
  sessionStorage.setItem(KEY, side)
  for (const l of listeners) l()
}

const home: Record<Side, string> = { system: '/', operations: '/operations' }
/** Where a half was left. */
export const lastPage = (side: Side) => sessionStorage.getItem(lastKey(side)) ?? home[side]

/** The half on screen. */
export function useSide(): Side {
  const { pathname } = useLocation()
  const kept = useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => now)
  return sideOf(pathname) ?? kept
}

/** For the frame of the app only: remembers the half on screen and where in it one is. */
export function useKeptSide() {
  const { pathname, search } = useLocation()
  const side = useSide()
  useEffect(() => {
    enter(side)
    if (starts(pathname, ['/settings'])) return
    const list = side === 'operations' ? '/operations/places' : '/places'
    sessionStorage.setItem(lastKey(side), starts(pathname, walked) ? list : pathname + search)
  }, [side, pathname, search])
}

// The page whose tab stays lit while work taken from it is open.
let from: string | undefined
function comeFrom(page: string | undefined) {
  if (page === from) return
  from = page
  for (const l of listeners) l()
}

/** The page the open one belongs under in the menu: itself, or the list its work was taken from. */
export function useMenuPage() {
  const { pathname } = useLocation()
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l) }, () => from) ?? pathname
}

/** For a page of both halves that knows, once loaded, which one its work is from, and which list it was taken from. Work of an operating
 * system makes that system the chosen one, however the page was opened, so that the tabs above it are its own. */
export function useBelongs(side: Side | undefined, list?: string, system?: string | null) {
  const { prefs, set } = usePrefs()
  useEffect(() => {
    if (!side) return
    enter(side)
    comeFrom(list)
    return () => comeFrom(undefined)
  }, [side, list])
  useEffect(() => {
    if (side === 'system' && system && prefs.system !== system) set({ system })
  }, [side, system]) // eslint-disable-line react-hooks/exhaustive-deps
}

/** For a page whose work is of one system: that system becomes the chosen one, however the page was opened. */
export function useSystemOf(system: string) {
  const { prefs, set } = usePrefs()
  useEffect(() => { if (prefs.system !== system) set({ system }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * For a list that an address asks one thing of: goes to the system that thing belongs to, where the same list has it.
 * True once that system is on screen. Open the thing only then, because changing the system draws the page afresh.
 */
export function useSystemAsked(id: string | null | undefined) {
  const { system } = usePrefs().prefs
  const change = useSystemChange()
  const [settled, setSettled] = useState<string>()
  useEffect(() => {
    if (!id) return
    let here = true
    request<{ os: string | null }>(`/api/practice/system?id=${encodeURIComponent(id)}`)
      .then(({ os }) => {
        if (!here) return
        if (os && os !== system) void change(os)
        else setSettled(id)
      }, () => here && setSettled(id))
    return () => { here = false }
  }, [id, system, change])
  return !!id && settled === id
}

/** Pages that every system has. On any other, changing the system leads to Today. */
export const everywhere = ['/', '/places', '/learn', '/problems', '/projects', '/skills', '/history', '/practice', '/building', '/create']

/**
 * Changes the operating system and goes to a page of it, by default the one on screen. Nothing is loaded again but the
 * page itself: App.tsx draws it afresh for the new system.
 */
export function useSystemChange() {
  const { set } = usePrefs()
  const navigate = useNavigate()
  return useCallback(async (system: string, to?: string) => {
    // Saved first, so that whatever the page asks for next is the new system's.
    await request('/api/preferences', 'PATCH', { system })
    // What was searched for among the other system's problems is not here.
    sessionStorage.removeItem('veyralabs.view.problems.found')
    const { pathname, search } = window.location
    const here = everywhere.includes(pathname) || pathname.startsWith('/settings')
    const place = starts(pathname, walked) ? '/places' : '/'
    startTransition(() => {
      set({ system })
      navigate(to ?? (here ? pathname + search : place), { replace: !to && here })
    })
  }, [set, navigate])
}
