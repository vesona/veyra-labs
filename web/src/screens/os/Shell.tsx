/**
 * A whole desktop on a computer in a 3D place: a wallpaper, icons, windows that overlap, snap and minimise, a taskbar
 * with a start menu and search, a tray, and menus. A window's contents know nothing of where the window is.
 */
import { backName } from '../../places/feel'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { cn } from '../../components/ui'
import { sizes, START, TextScale } from '../scale'
import { keepTab } from '../../lib/keepTab'
import DeskPartner from '../../components/partner/DeskPartner'
import type { Explain } from '../../components/partner/LabPartner'
import { onDesk } from '../../lib/labContext'
import { usePrefs } from '../../lib/prefs'
import { settings } from '../../lib/settings'
import { MOTIONS, timeOf } from './styles'
import { DeskContext, Icon, ShownContext, type IconName, type MenuItem } from './kit'
import { fade, glide, motionVars, still, timing, WINDOWS_MOTION, type Motion } from './motion'
import { onto, place, stepOff } from './place'
import { leave as keepLeft, left, keepPlaced, placed } from './left'
import { Wallpaper } from './Wallpaper'
import { spread, tile, type Manage, type Wm } from './manage'
import '../desktop.css'
import './shell.css'
import './manage.css'

export type App = {
  id: string
  title: string
  /** The server its windows show, when that is not the computer itself. Said on the window, not in the launcher. */
  on?: string
  icon: IconName
  body: ReactNode
  /** The room it asks for when it opens, in pixels. */
  size?: [number, number]
  /** Dark inside, for a terminal. */
  dark?: boolean
  /** A terminal measures itself and must not be zoomed. */
  wide?: boolean
  /** A program that needs room, such as a terminal or a log: its window grows with the screen. */
  large?: boolean
  /** Has no icon on the desktop. */
  offDesktop?: boolean
}
/** How far the desktop's icons reach, where the look shows them. */
const iconsEdge = (room: HTMLElement) => Math.max(0, ...[...room.querySelectorAll<HTMLElement>('.os-desktop > li')].filter((li) => li.offsetWidth).map((li) => (li.offsetParent as HTMLElement).offsetLeft + li.offsetLeft + li.offsetWidth))
/** A window's name, with the server it shows. */
const full = (a: App) => a.on ? `${a.title} · ${a.on}` : a.title
export type Found = { id: string; label: string; icon: IconName; run: () => void }

/** What another look needs to draw its own tray. */
export type Tray = {
  panel?: string; setPanel: (p?: string) => void; open: (id: string) => void
  network?: { fault?: string; open: string }; sound?: ReactNode; leave: () => void; fromPage?: boolean
  /** The text size steps, missing at the ends. */
  smaller?: () => void; larger?: () => void
  /** Shown in place of the real time and date. */
  clock?: string
  /** Workspaces, overview and tiling, where the look asked for them. */
  wm?: Wm
}

type Snap = 'left' | 'right' | 'full'
/** `float` marks a window taken out of the tiles by hand. */
type Win = { x: number; y: number; w: number; h: number; snap?: Snap; min?: boolean; space?: number; float?: boolean }
type Left = { wins: Record<string, Win>; order: string[]; space: number; tiled: boolean }
/** The programs that can be pinned. Any other stays where its desktop put it. */
const PINNABLE = settings.find((s) => s.id === 'deskPins')!.options!.map((o) => String(o.value))

export default function Shell({ desk, lasting, name, note, apps: programs, first, close, search, network, sound, covered, fromPage, look, wallpaper, tray, motion = WINDOWS_MOTION, dress, over, ask, manage, clock }: {
  desk: string
  /** Kept as it was left even after the page is reloaded. */
  lasting?: boolean
  name: string; note: string; apps: App[]; close: () => void
  /** Another system's look: a class its style sheet hangs everything on, and its own wallpaper. */
  look?: string
  wallpaper?: ReactNode
  /** How it moves, unless a window animation was chosen. */
  motion?: Motion
  /** What a style puts on the desktop itself: its name, its dock and its colors. */
  dress?: { style?: CSSProperties; 'data-style'?: string; 'data-dock'?: string; 'data-dark'?: string }
  /** Gives it workspaces, an overview and tiling. */
  manage?: Manage
  /** What the bar says in place of the real time and date, for a computer whose story has its own hour. */
  clock?: string
  /** Lies over the windows, such as notifications. It may open windows with useDesk(). */
  over?: ReactNode
  /** Draws the tray, and whatever pops up from it, in place of this one's. */
  tray?: (p: Tray) => ReactNode
  /** The window that is open the first time, or several, which open side by side. */
  first: string | string[]
  /** A window to bring up now, such as one a link outside the desktop asked for. A new object asks again. */
  ask?: { id: string }
  /** What else the start menu can find, such as files by name. */
  search?: (words: string, open: (id: string) => void) => Found[]
  /** How the machine's network stands, and the window that says more. A computer without one shows no icon. */
  network?: { fault?: string; open: string }
  /** The sound controls of the room the computer is in. */
  sound?: ReactNode
  /** Told when the desktop hides the room entirely, and when it no longer does, so the room need not be drawn. */
  covered?: (yes: boolean) => void
  /** Opened over a page of the app, not on a computer in a room, so leaving it closes it. */
  fromPage?: boolean
}) {
  const { prefs, set } = usePrefs()
  const move = MOTIONS[prefs.deskMotion] ?? motion
  const pins = prefs.deskPins.split(' ').filter(Boolean)
  const root = useRef<HTMLElement>(null)
  const area = useRef<HTMLDivElement>(null)
  const ghost = useRef<HTMLDivElement>(null)
  const [wins, setWins] = useState<Record<string, Win>>(() => left<Left>(desk, lasting)?.wins ?? {})
  const [order, setOrder] = useState<string[]>(() => left<Left>(desk, lasting)?.order ?? [])
  const [space, setSpace] = useState(() => left<Left>(desk, lasting)?.space ?? 0)
  const [tiled, setTiling] = useState(() => left<Left>(desk, lasting)?.tiled ?? manage?.tiled ?? false)
  const [spreading, setSpreading] = useState(false)
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] }>()
  const [panel, setPanel] = useState<string>()
  const [selected, setSelected] = useState('')
  const size = sizes.includes(prefs.deskTextSize) ? prefs.deskTextSize : START
  const setSize = (to: number) => set({ deskTextSize: to })
  // Another style brings its own way with windows. What was chosen by hand stands until then.
  const [styleTiled, setStyleTiled] = useState(manage?.tiled)
  if (styleTiled !== manage?.tiled) {
    setStyleTiled(manage?.tiled)
    setTiling(!!manage?.tiled)
  }
  const [leaving, setLeaving] = useState(false)
  // Every computer has the lab partner. With its button switched off it has no icon, and opens only when asked for.
  const [asked, setAsked] = useState<Explain | null>(null)
  const apps: App[] = [...programs, { id: 'partner', title: 'Lab partner', icon: 'partner', size: [420, 560], offDesktop: !prefs.partnerButton,
    body: <DeskPartner explain={asked} explained={() => setAsked(null)} /> }]
  useEffect(() => keepLeft<Left>(desk, { wins, order, space, tiled }, lasting), [desk, wins, order, space, tiled, lasting])

  const spaceOf = (id: string) => wins[id]?.space ?? 0
  const here = Object.keys(wins).filter((id) => spaceOf(id) === space)
  const front = order.filter((id) => here.includes(id) && !wins[id].min).at(-1)
  /** The windows sharing a workspace's tiles. Each workspace keeps its own, so one sliding away keeps its shape. */
  const tilesOf = (on: number) => tiled && manage ? Object.keys(wins).filter((id) => spaceOf(id) === on && !wins[id].min && !wins[id].snap && !wins[id].float) : []
  const tiles = Array.from({ length: manage?.spaces ?? 1 }, (_, n) => tilesOf(n)).flat()
  /** Where a window is laid out now, which for a tile is not what is kept for it. */
  const laid = (id: string) => { const el = element(id)!; return tiles.includes(id) ? { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight } : wins[id] }
  const leave = () => { if (still()) return close(); covered?.(false); setLeaving(true) }
  const cover = useRef(covered)
  useEffect(() => { cover.current = covered })
  // Without the opening movement the room is hidden from the start. However the desktop goes, the room comes back.
  useEffect(() => { if (still()) cover.current?.(true); return () => cover.current?.(false) }, [])
  const element = (id: string) => root.current?.querySelector<HTMLElement>(`[data-window="${id}"]`)
  const task = (id: string) => root.current?.querySelector<HTMLElement>(`[data-task="${id}"]`)
  const raise = (id: string) => {
    // A window that was behind another comes forward with a small movement.
    const win = front !== id && wins[id] && !wins[id].min && !still() ? element(id) : undefined
    win?.animate([{ scale: .98 }, { scale: 1 }], timing(win))
    setOrder((all) => all.at(-1) === id ? all : [...all.filter((o) => o !== id), id])
  }
  const change = (id: string, to: Partial<Win>) => setWins((all) => all[id] ? { ...all, [id]: { ...all[id], ...to } } : all)
  const focusWindow = (id: string) => requestAnimationFrame(() => {
    const win = root.current?.querySelector<HTMLElement>(`[data-window="${id}"]`)
    if (win && !win.contains(document.activeElement)) win.focus()
  })

  const open = (id: string) => {
    const app = apps.find((a) => a.id === id)
    if (!app) return
    setPanel(undefined)
    setMenu(undefined)
    setSpreading(false)
    if (wins[id]) setSpace(spaceOf(id))
    setWins((all) => {
      if (all[id]) return { ...all, [id]: { ...all[id], min: false } }
      const room = area.current!, kept = placed(id)
      const elsewhere = Object.values(all).filter((o) => !o.min && !o.snap && (o.space ?? 0) === space)
      let [wide, high] = app.size ?? [620, 440]
      if (app.large) {
        wide = Math.max(wide, Math.min(1280, Math.round(room.clientWidth * .56)))
        high = Math.max(high, Math.min(860, Math.round(room.clientHeight * .78)))
      }
      // It comes back as it was last left, brought onto this screen and stepped off a window that is in the very spot.
      if (kept) {
        const w = Math.min(kept.w, room.clientWidth - 24), h = Math.min(kept.h, room.clientHeight - 16)
        const right = room.clientWidth - w, bottom = room.clientHeight - h
        const at = stepOff({ x: Math.max(0, Math.min(right, kept.x)), y: Math.max(0, Math.min(bottom, kept.y)) }, elsewhere, right, bottom)
        return { ...all, [id]: { space, ...at, w, h, snap: kept.snap, float: true } }
      }
      // A window keeps clear of the desktop's icons, a little narrower if that is what it takes.
      const icons = iconsEdge(room), beside = room.clientWidth - icons - 16
      const w = Math.min(wide, room.clientWidth - 24, beside >= Math.min(wide, 440) ? beside : wide), h = Math.min(high, room.clientHeight - 16)
      // Only the windows on this workspace are in the way.
      // Where there is no room for useful windows, each takes the whole screen.
      const cramped = room.clientWidth < 720 || room.clientHeight < 440
      return { ...all, [id]: { space, w, h, snap: cramped ? 'full' : undefined, ...place(room.clientWidth, room.clientHeight, w, h, elsewhere, icons || undefined) } }
    })
    raise(id)
    focusWindow(id)
  }
  const shut = (id: string) => {
    // The keyboard goes on to the window now in front, or to the desktop.
    const held = element(id)?.contains(document.activeElement)
    const next = order.filter((o) => o !== id && here.includes(o) && !wins[o].min).at(-1)
    fade(element(id))
    setWins((all) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== id)))
    if (!held) return
    if (next) focusWindow(next)
    else root.current?.focus()
  }
  /** Where a window goes when it is minimised: into its own button on the taskbar. */
  const aim = (id: string) => {
    const win = element(id), button = task(id)
    if (!win || !button) return
    const a = win.getBoundingClientRect(), b = button.getBoundingClientRect()
    win.style.setProperty('--to-x', `${b.x + b.width / 2 - a.x - a.width / 2}px`)
    win.style.setProperty('--to-y', `${b.y + b.height / 2 - a.y - a.height / 2}px`)
  }
  const minimise = (id: string) => { aim(id); change(id, { min: true }); task(id)?.focus() }
  /** A change made by hand, which the program also opens with next time. */
  const put = (id: string, to: Partial<Win>) => {
    change(id, to)
    if (wins[id]) keepPlaced(id, { ...wins[id], ...to })
  }
  const snap = (id: string, to?: Snap) => {
    const win = element(id), from = win?.getBoundingClientRect()
    flushSync(() => put(id, { snap: to }))
    if (win && from) glide(win, from)
  }

  const go = (to: number) => {
    setSpace(to)
    setPanel(undefined)
    setMenu(undefined)
    root.current?.focus()
  }
  const setTiled = (on: boolean) => {
    setTiling(on)
    // Turned on, every window takes its place again.
    if (on) setWins((all) => Object.fromEntries(Object.entries(all).map(([id, w]) => [id, (w.space ?? 0) === space ? { ...w, snap: undefined, float: false } : w])))
  }
  const overview = () => { setPanel(undefined); setMenu(undefined); setSpreading(!spreading) }
  const pick = (id: string) => { setSpreading(false); change(id, { min: false }); raise(id); focusWindow(id) }
  // Every time the windows change while all are shown, they are shared out again.
  useLayoutEffect(() => {
    if (spreading) spread(area.current!, here.map((id) => element(id)!))
  })
  useEffect(() => { if (spreading) root.current?.querySelector<HTMLElement>('.os-pick, .os-overview button')?.focus() }, [spreading, space])

  // Tiles make room for each other: each glides from where it was laid out to where it is now.
  const places = useRef(new Map<string, DOMRect>())
  const tiledBefore = useRef('')
  useLayoutEffect(() => {
    if (!manage) return
    const room = area.current!.getBoundingClientRect(), now = tiles.join()
    for (const id of Object.keys(wins)) {
      const el = element(id)
      if (!el) continue
      const at = new DOMRect(room.x + el.offsetLeft, room.y + el.offsetTop, el.offsetWidth, el.offsetHeight), was = places.current.get(id)
      if (was && now !== tiledBefore.current && !spreading && (was.x !== at.x || was.y !== at.y || was.width !== at.width || was.height !== at.height)) glide(el, was)
      places.current.set(id, at)
    }
    tiledBefore.current = now
  })

  // A screen that is now smaller, than the day before or than a moment ago, keeps every window on it.
  useEffect(() => {
    const room = area.current!
    const watch = new ResizeObserver(() => {
      const { clientWidth: wide, clientHeight: high } = room
      // A screen that is put away has no size to go by.
      if (!wide || !high) return
      setWins((now) => {
        const all = Object.entries(now).map(([id, w]) => [id, onto(w, wide, high)] as const)
        return all.some(([id, w]) => w !== now[id]) ? Object.fromEntries(all) : now
      })
    })
    watch.observe(room)
    return () => watch.disconnect()
  }, [])

  // The first window is opened once the desktop has been measured.
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    if (left<Left>(desk, lasting)?.order.length) {
      const top = order.filter((id) => here.includes(id) && !wins[id].min).at(-1)
      if (top) focusWindow(top)
      else root.current?.focus()
      return
    }
    const all = [first].flat()
    all.forEach(open)
    // Tiled windows have their places already.
    if (all.length < 2 || tiled) return
    // Side by side in the middle, at their own sizes, or narrower where the screen is, with the wallpaper round them.
    // Windows that were placed by hand before, or fill the screen for lack of room, are left as they are.
    if (all.some((id) => placed(id))) return
    setWins((now) => {
      const room = area.current!, gap = 16
      if (all.some((id) => now[id]?.snap)) return now
      const asked = all.map((id) => now[id]?.w ?? 620)
      const fit = Math.min(1, (room.clientWidth - gap * (all.length + 1)) / asked.reduce((sum, w) => sum + w, 0))
      let x = (room.clientWidth - asked.reduce((sum, w) => sum + w * fit, 0) - gap * (all.length - 1)) / 2
      const next = { ...now }
      all.forEach((id, n) => {
        if (!next[id]) return
        const w = asked[n] * fit
        next[id] = { ...next[id], x, y: Math.max(8, (room.clientHeight - next[id].h) / 2), w }
        x += w + gap
      })
      return next
    })
  })
  // A button that goes away when it has done its work leaves the keyboard in its window, not nowhere.
  const last = useRef<[HTMLElement, HTMLElement]>(undefined)
  useEffect(() => {
    const [was, win] = last.current ?? []
    if (win?.isConnected && document.activeElement === document.body && !was!.isConnected) win.focus()
  })
  const bring = useRef(open)
  useEffect(() => { bring.current = open })
  useEffect(() => { if (ask) bring.current(ask.id) }, [ask])

  // The app's finder key finds on this computer too. It is heard on the window, because a button that was pressed and
  // then greyed out leaves the keyboard nowhere. In a terminal the key stays the shell's.
  useEffect(() => {
    const find = (e: globalThis.KeyboardEvent) => {
      // Alt+F1 is Linux's own key for this, and it is heard from a terminal too.
      const launcher = e.altKey && e.key === 'F1'
      if (!launcher && (e.key.toLowerCase() !== prefs.findShortcut || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey)) return
      const on = e.target as Element, desk = root.current!
      if (desk.closest('.desk-away') || (on !== document.body && !desk.contains(on))) return
      const asking = on.closest('[role="dialog"], [role="alertdialog"]')
      if ((!launcher && on.closest('.xterm, .term-log')) || (asking && desk.contains(asking))) return
      e.preventDefault()
      setMenu(undefined)
      setPanel('start')
    }
    window.addEventListener('keydown', find)
    return () => window.removeEventListener('keydown', find)
  }, [prefs.findShortcut])

  /** Where a menu goes: at the pointer, or by the thing when the keyboard asked. */
  const at = (e: MouseEvent, items: MenuItem[]) => {
    e.preventDefault()
    e.stopPropagation()
    const whole = root.current!.getBoundingClientRect(), thing = (e.target as HTMLElement).getBoundingClientRect()
    const keyboard = !e.clientX && !e.clientY
    setPanel(undefined)
    setMenu({ x: (keyboard ? thing.left + 8 : e.clientX) - whole.left, y: (keyboard ? thing.bottom : e.clientY) - whole.top, items })
  }

  /** The window follows the pointer by moving what is painted, and is only laid out again when it is let go. */
  const drag = (id: string) => (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
    const bar = e.currentTarget, win = bar.parentElement!, room = area.current!.getBoundingClientRect()
    const was = laid(id) as Win, from = { x: e.clientX, y: e.clientY }
    // A snapped window comes away at its own size, under the pointer.
    const x = was.snap ? Math.max(0, e.clientX - room.left - was.w / 2) : was.x, y = was.snap ? Math.max(0, e.clientY - room.top - 16) : was.y
    let to: Snap | undefined, moved = false, dx = 0, dy = 0
    bar.setPointerCapture(e.pointerId)
    const move = (m: globalThis.PointerEvent) => {
      if (!moved && Math.hypot(m.clientX - from.x, m.clientY - from.y) < 4) return
      if (!moved && was.snap) Object.assign(win.style, { left: `${x}px`, top: `${y}px`, width: `${was.w}px`, height: `${was.h}px` })
      moved = true
      dx = Math.max(60 - x - was.w, Math.min(room.width - 60 - x, m.clientX - from.x))
      dy = Math.max(-y, Math.min(room.height - 34 - y, m.clientY - from.y))
      win.style.transform = `translate(${dx}px, ${dy}px)`
      to = m.clientY - room.top < 6 ? 'full' : m.clientX - room.left < 12 ? 'left' : room.right - m.clientX < 12 ? 'right' : undefined
      ghost.current!.className = cn('os-ghost', to && `os-snap-${to}`)
    }
    bar.addEventListener('pointermove', move)
    bar.addEventListener('lostpointercapture', () => {
      bar.removeEventListener('pointermove', move)
      ghost.current!.className = 'os-ghost'
      const dropped = win.getBoundingClientRect()
      win.style.transform = ''
      if (!moved) return
      flushSync(() => put(id, { x: x + dx, y: y + dy, w: was.w, h: was.h, snap: to, float: true }))
      if (to) glide(win, dropped)
    }, { once: true })
  }
  const stretch = (id: string) => (e: PointerEvent<HTMLElement>) => {
    const grip = e.currentTarget, win = grip.parentElement!, from = { x: e.clientX, y: e.clientY }
    let w = win.offsetWidth, h = win.offsetHeight
    const start = { w, h }
    e.preventDefault()
    grip.setPointerCapture(e.pointerId)
    const move = (m: globalThis.PointerEvent) => {
      w = Math.max(300, start.w + m.clientX - from.x); h = Math.max(200, start.h + m.clientY - from.y)
      Object.assign(win.style, { width: `${w}px`, height: `${h}px` })
    }
    grip.addEventListener('pointermove', move)
    grip.addEventListener('lostpointercapture', () => { grip.removeEventListener('pointermove', move); put(id, { w, h }) }, { once: true })
  }

  const barKeys = (id: string) => (e: KeyboardEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return
    const by = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[e.key]
    if (e.key === 'Enter') { e.preventDefault(); snap(id, wins[id].snap === 'full' ? undefined : 'full') }
    if (!by) return
    e.preventDefault()
    e.stopPropagation()
    const now = laid(id)
    if (e.ctrlKey) snap(id, ({ ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'full', ArrowDown: undefined } as const)[e.key as 'ArrowLeft'])
    else if (e.shiftKey) put(id, { x: now.x, y: now.y, w: Math.max(300, now.w + by[0]), h: Math.max(200, now.h + by[1]), snap: undefined, float: true })
    else put(id, { x: now.x + by[0], y: Math.max(0, now.y + by[1]), w: now.w, h: now.h, snap: undefined, float: true })
  }
  /** Alt and the key above Tab goes round the open windows; Alt and Tab belongs to the real computer. */
  const keys = (e: KeyboardEvent) => {
    if (spreading && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setSpreading(false); root.current?.focus(); return }
    if (!e.altKey) return
    // Alt+W closes the window in front. Alt+F4 belongs to the real computer.
    if (e.code === 'KeyW' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); if (front) shut(front); return }
    const digit = manage ? Number(/^Digit([1-9])$/.exec(e.code)?.[1] ?? 0) : 0
    if (digit && digit <= manage!.spaces) { e.preventDefault(); return go(digit - 1) }
    // Alt and the arrows left and right are the browser's own, back and forward.
    if (manage && e.key === 'ArrowUp') { e.preventDefault(); return overview() }
    if (e.code !== 'Backquote') return
    e.preventDefault()
    const open = apps.map((a) => a.id).filter((id) => here.includes(id))
    if (!open.length) return
    const next = open[(open.indexOf(front ?? '') + (e.shiftKey ? open.length - 1 : 1)) % open.length]
    change(next, { min: false })
    raise(next)
    focusWindow(next)
  }

  const windowMenu = (id: string): MenuItem[] => [
    wins[id]?.min ? { label: 'Restore', run: () => open(id) } : { label: 'Minimize', run: () => minimise(id), off: !wins[id] },
    { label: wins[id]?.snap === 'full' ? 'Restore size' : 'Maximize', run: () => snap(id, wins[id].snap === 'full' ? undefined : 'full'), off: !wins[id] },
    { label: 'Snap left', hint: 'Ctrl+←', run: () => snap(id, 'left'), off: !wins[id] },
    { label: 'Snap right', hint: 'Ctrl+→', run: () => snap(id, 'right'), off: !wins[id] },
    'line',
    ...pinMenu(id),
    ...(manage && wins[id] ? Array.from({ length: manage.spaces }, (_, n) => n).filter((n) => n !== spaceOf(id)).map((n) => ({ label: `Move to workspace ${n + 1}`, run: () => change(id, { space: n, float: false }) })) : []),
    { label: 'Close', run: () => shut(id), off: !wins[id] },
  ]
  /** Keeping a program in the dock, and moving it along. */
  const pinMenu = (id: string): MenuItem[] => {
    if (!PINNABLE.includes(id)) return []
    const at = pins.indexOf(id)
    const keep = (to: string[]) => set({ deskPins: to.join(' ') })
    if (at < 0) return [{ label: 'Pin to the dock', run: () => keep([...pins, id]) }, 'line']
    const moved = (by: number) => { const to = pins.filter((p) => p !== id); to.splice(at + by, 0, id); keep(to) }
    return [
      { label: 'Unpin from the dock', run: () => keep(pins.filter((p) => p !== id)) },
      { label: 'Move earlier in the dock', run: () => moved(-1), off: at === 0 },
      { label: 'Move later in the dock', run: () => moved(1), off: at === pins.length - 1 },
      'line',
    ]
  }
  const desktopMenu = (): MenuItem[] => [
    ...apps.filter((a) => a.id === 'files' || a.id === 'shell').map((a) => ({ label: `Open ${a.title}`, run: () => open(a.id) })),
    'line',
    ...(manage ? [{ label: 'Show all windows', hint: 'Alt+↑', run: overview }, { label: tiled ? 'Stop tiling' : 'Tile windows', run: () => setTiled(!tiled) }] : []),
    { label: 'Show desktop', run: () => { Object.keys(wins).forEach(aim); setWins((all) => Object.fromEntries(Object.entries(all).map(([id, w]) => [id, { ...w, min: true }]))) } },
    { label: 'Larger text', run: () => setSize(sizes[Math.min(sizes.length - 1, sizes.indexOf(size) + 1)]), off: size === sizes.at(-1) },
    { label: 'Smaller text', run: () => setSize(sizes[Math.max(0, sizes.indexOf(size) - 1)]), off: size === sizes[0] },
  ]
  const wm: Wm | undefined = manage && { spaces: manage.spaces, space, used: [...new Set(Object.keys(wins).map(spaceOf))], go, over: spreading, overview, tiled, setTiled }
  const step = (by: number) => { const to = sizes[sizes.indexOf(size) + by]; return to === undefined ? undefined : () => setSize(to) }
  // Pinned programs come first, in their order, and any other program joins them while it is open.
  const rank = (a: App) => { const at = pins.indexOf(a.id); return at < 0 ? pins.length : at }
  const onTaskbar = apps.filter((a) => wins[a.id] || (!a.offDesktop && (!PINNABLE.includes(a.id) || pins.includes(a.id)))).sort((a, b) => rank(a) - rank(b))

  // The app's shortcut and its "ask" links come here while this desktop is in sight.
  const partner = useRef({ show: (_words?: string) => {}, toggle: () => {} })
  useEffect(() => {
    const box = () => element('partner')
    const show = (words?: string) => {
      if (words) setAsked({ id: Date.now(), text: words })
      open('partner')
      requestAnimationFrame(() => box()?.querySelector('textarea')?.focus())
    }
    partner.current = { show, toggle: () => front === 'partner' && box()?.contains(document.activeElement) ? shut('partner') : show() }
  })
  useEffect(() => onDesk({
    here: () => !!root.current && !root.current.closest('.desk-away'),
    show: (words) => partner.current.show(words),
    toggle: () => partner.current.toggle(),
  }), [])

  return (
    <TextScale value={size / START}>
      <DeskContext value={{ open, menu: at }}>
        <section ref={root} data-pad-screen="outside" tabIndex={-1} aria-label={name} {...dress} style={{ ...dress?.style, ...motionVars(move) } as CSSProperties} className={cn('desk os', look, manage && 'os-managed', leaving && 'desk-leaving')} onKeyDown={keys}
          onContextMenu={(e) => { if (!(e.target as HTMLElement).closest('input, textarea, .term-log')) e.preventDefault() }}
          onPointerDown={(e) => { const on = e.target as HTMLElement; if (!on.closest('.os-menu')) setMenu(undefined); if (!on.closest('.os-panel, [data-panel]')) setPanel(undefined) }}
          onAnimationEnd={(e) => {
            if (e.target !== e.currentTarget) return
            if (leaving) { setLeaving(false); close() } else covered?.(true)
          }}>
          <div ref={area} className="os-space" data-own-keys={spreading || undefined} data-lenis-prevent onPointerDown={(e) => { if (e.target === e.currentTarget) setSelected('') }}
            onContextMenu={(e) => { if (e.target === e.currentTarget) at(e, desktopMenu()) }}>
            {wallpaper ?? <Wallpaper />}
            <ul className="os-desktop" aria-label="Desktop">
              {apps.filter((a) => !a.offDesktop).map((a) => (
                <li key={a.id}>
                  <button type="button" aria-pressed={selected === a.id} title="Double-click to open" onClick={(e) => { setSelected(a.id); if (e.detail === 0) open(a.id) }} onDoubleClick={() => open(a.id)}
                    onContextMenu={(e) => { setSelected(a.id); at(e, [{ label: 'Open', run: () => open(a.id) }]) }}>
                    <span className={`os-tile os-tile-${a.icon}`}><Icon name={a.icon} /></span><span>{a.title}</span>
                  </button>
                </li>
              ))}
            </ul>
            <div ref={ghost} className="os-ghost" aria-hidden />
            {spreading && manage && (
              <div className="os-overview" onClick={(e) => { if (e.target === e.currentTarget) setSpreading(false) }}>
                <div role="group" aria-label="Workspaces">
                  {Array.from({ length: manage.spaces }, (_, n) => <button key={n} type="button" aria-pressed={n === space} onClick={() => go(n)}>Workspace {n + 1}</button>)}
                </div>
              </div>
            )}
            {apps.filter((a) => wins[a.id]).map((a) => {
              const win = wins[a.id], mine = tilesOf(spaceOf(a.id)), n = mine.indexOf(a.id), away = spaceOf(a.id) - space
              return (
                <article key={a.id} data-window={a.id} aria-label={full(a)} tabIndex={-1} onKeyDown={within} inert={!!away || (win.min && !spreading)}
                  className={cn('os-window', a.dark && 'os-window-dark', front === a.id && 'os-front', win.min && !spreading && 'os-min', win.snap && `os-snap-${win.snap}`, n >= 0 && 'os-tiled', away && 'os-away', spreading && !away && 'os-picking')}
                  style={{ zIndex: order.indexOf(a.id) + 1, ...({ '--away': away } as CSSProperties), ...(win.snap ? {} : n >= 0 ? tile(n, mine.length, manage!.gap) : { left: win.x, top: win.y, width: win.w, height: win.h }) } as CSSProperties}
                  onPointerDown={() => raise(a.id)} onFocus={(e) => { last.current = [e.target as HTMLElement, e.currentTarget]; raise(a.id) }}>
                  <h2 className="os-bar" tabIndex={0} aria-description="Arrows move, Shift and arrows resize, Control and arrows snap, Enter maximizes"
                    onKeyDown={barKeys(a.id)} onPointerDown={drag(a.id)} onDoubleClick={() => snap(a.id, win.snap ? undefined : 'full')} onContextMenu={(e) => at(e, windowMenu(a.id))}>
                    <Icon name={a.icon} /><span>{full(a)}</span>
                    <button type="button" aria-label={`Minimize ${full(a)}`} onClick={() => minimise(a.id)}><Icon name="minimise" /></button>
                    <button type="button" aria-label={win.snap ? `Restore ${full(a)}` : `Maximize ${full(a)}`} onClick={() => snap(a.id, win.snap ? undefined : 'full')}><Icon name={win.snap ? 'restore' : 'maximise'} /></button>
                    <button type="button" aria-label={`Close ${full(a)}`} className="os-close" onClick={() => shut(a.id)}><Icon name="close" /></button>
                  </h2>
                  <div className="os-body" style={a.wide ? undefined : { zoom: size }}><ShownContext value={!win.min && !away}>{a.body}</ShownContext></div>
                  {!win.snap && n < 0 && <span className="os-grip" aria-hidden onPointerDown={stretch(a.id)} />}
                  {spreading && !away && <button type="button" className="os-pick" aria-label={`Show ${full(a)}`} onClick={() => pick(a.id)} />}
                </article>
              )
            })}
          </div>
          <nav aria-label="Taskbar" className="os-taskbar">
            <span className="os-machine"><b>{name}</b><small>{note}</small></span>
            <div className="os-tasks" style={{ '--count': onTaskbar.length + 1 } as CSSProperties}>
              <button type="button" data-panel className="os-start" aria-label="Start" aria-expanded={panel === 'start'} onClick={() => setPanel(panel === 'start' ? undefined : 'start')}><Icon name="start" /></button>
              <button type="button" data-panel className="os-search" onClick={() => setPanel('start')}><Icon name="search" /><span>Search</span></button>
              {onTaskbar.map((a) => (
                <button key={a.id} type="button" data-task={a.id} aria-label={full(a)} title={full(a)} aria-pressed={front === a.id}
                  aria-description={!wins[a.id] ? undefined : wins[a.id].min ? 'Minimized' : spaceOf(a.id) === space ? 'Open' : `Open on workspace ${spaceOf(a.id) + 1}`} className={cn('os-task', wins[a.id] && 'os-running')}
                  onClick={() => front === a.id ? minimise(a.id) : open(a.id)} onContextMenu={(e) => at(e, windowMenu(a.id))}><Icon name={a.icon} /><span className="os-task-name" aria-hidden>{a.title}</span></button>
              ))}
            </div>
            <div className="os-tray">
              {tray ? tray({ panel, setPanel, open, network, sound, leave, fromPage, smaller: step(-1), larger: step(1), wm, clock }) : (<>
              {network && <button type="button" aria-label={network.fault ? `Network: ${network.fault}` : 'Network: connected'} title={network.fault ? `Not connected: ${network.fault}` : 'Connected'} onClick={() => open(network.open)}><Icon name={network.fault ? 'offline' : 'network'} /></button>}
              {sound && <button type="button" data-panel aria-label="Sound" aria-expanded={panel === 'sound'} onClick={() => setPanel(panel === 'sound' ? undefined : 'sound')}><Icon name="sound" /></button>}
              {clock ? <span className="os-clock">{clock}</span> : <Clock hours={prefs.deskClock} />}
              <button type="button" className="os-leave" onClick={leave}>{fromPage ? 'Close desktop' : 'Step back'} <kbd>{backName()}</kbd></button>
              </>)}
            </div>
          </nav>
          {panel === 'start' && <Start fromPage={fromPage} apps={apps} menu={(e, id) => at(e, [{ label: 'Open', run: () => open(id) }, ...pinMenu(id)])} open={open} search={search} leave={leave} close={() => { setPanel(undefined); root.current?.querySelector<HTMLElement>('.os-start')?.focus() }} />}
          {!tray && panel === 'sound' && <SoundPanel close={() => setPanel(undefined)}>{sound}</SoundPanel>}
          {over}
          {menu && <Context key={`${menu.x},${menu.y}`} {...menu} close={() => setMenu(undefined)} />}
        </section>
      </DeskContext>
    </TextScale>
  )
}

/** The room's sound controls. It takes the keyboard while open and puts it back when it closes. */
function SoundPanel({ close, children }: { close: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = box.current!, before = document.activeElement as HTMLElement | null
    el.querySelector<HTMLElement>('input, button')?.focus()
    return () => { if (el.contains(document.activeElement)) before?.focus() }
  }, [])
  return <div ref={box} className="os-panel os-sound" role="dialog" aria-label="Sound" data-own-keys onKeyDown={(e) => { keepTab(e); if (e.key === 'Escape') { e.stopPropagation(); close() } }}>{children}</div>
}

/** Fades what the ref is on when it is taken away. */
function useFarewell(ref: RefObject<HTMLDivElement | null>) {
  useLayoutEffect(() => { const el = ref.current; return () => fade(el) }, [ref])
}

function Start({ fromPage, apps, menu, open, search, leave, close }: { apps: App[]; menu: (e: MouseEvent, id: string) => void; open: (id: string) => void; search?: (words: string, open: (id: string) => void) => Found[]; leave: () => void; close: () => void; fromPage?: boolean }) {
  const [words, setWords] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useFarewell(box)
  const asked = words.trim().toLowerCase()
  const found: Found[] = [
    ...apps.filter((a) => a.title.toLowerCase().includes(asked)).map((a) => ({ id: a.id, label: a.title, icon: a.icon, run: () => open(a.id) })),
    // Every program is listed, and the list scrolls; only what else was found is cut short.
    ...(asked ? (search?.(asked, open) ?? []).slice(0, 12) : []),
  ]
  const run = (one: Found) => { close(); one.run() }
  return (
    <div ref={box} className="os-panel os-startmenu" role="dialog" aria-label="Start" data-own-keys
      onKeyDown={(e) => {
        keepTab(e)
        if (e.key === 'Escape') { e.stopPropagation(); close() }
        step(e)
      }}>
      <input autoFocus aria-label="Search programs and files" placeholder="Search programs and files" value={words} autoComplete="off" onChange={(e) => setWords(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && found[0]) { e.preventDefault(); run(found[0]) } }} />
      <ul>{found.map((one) => <li key={one.id}><button type="button" data-app={one.id} onClick={() => run(one)} onContextMenu={apps.some((a) => a.id === one.id) ? (e) => menu(e, one.id) : undefined}><Icon name={one.icon} />{one.label}</button></li>)}</ul>
      {!found.length && <p>No programs or files match.</p>}
      <p className="os-keys">Alt+F1 opens this list. Alt+` switches windows. Alt+W closes one.</p>
      <button type="button" className="os-off" onClick={leave}><Icon name="leave" />{fromPage ? 'Close desktop' : 'Step back from the computer'}</button>
    </div>
  )
}

/** Keys inside a window, as a desktop has them: Tab goes into what it shows, and arrows go through a list. */
function within(e: KeyboardEvent<HTMLElement>) {
  if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
  const on = e.target as HTMLElement
  // From a window just opened, past its title bar. Shift and Tab still go back to it.
  if (on === e.currentTarget && e.key === 'Tab') {
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('.os-body :is(button, input, select, textarea, a[href], [tabindex="0"]):not(:disabled)')].filter((el) => el.offsetParent)
    // Where there is a text to type in, that is what was opened.
    const first = all.find((el) => el.tagName === 'TEXTAREA') ?? all[0]
    if (first) { e.preventDefault(); first.focus() }
    return
  }
  const row = on.tagName === 'BUTTON' ? on.closest('tbody tr') : null
  if (!row) return
  const rows = [...row.parentElement!.children].filter((r) => r.querySelector('button')), at = rows.indexOf(row)
  const to = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: rows.length - 1 }[e.key]
  if (to === undefined) return
  e.preventDefault()
  rows[Math.max(0, Math.min(rows.length - 1, to))].querySelector('button')!.focus()
}

/** Arrows move through the launcher as it is laid out, in one column or in a grid. */
function step(e: KeyboardEvent<HTMLElement>) {
  const box = e.currentTarget.querySelector('input')!, all = [...e.currentTarget.querySelectorAll<HTMLElement>('li button')]
  const at = all.indexOf(e.target as HTMLElement), across = all.filter((b) => b.offsetTop === all[0].offsetTop).length || 1
  const to = e.key === 'ArrowDown' ? (at < 0 ? 0 : Math.min(at + across, all.length - 1)) : e.key === 'ArrowUp' ? (at < 0 ? all.length - 1 : at - across)
    // In the search box, left and right belong to the words.
    : at >= 0 && e.key === 'ArrowRight' ? Math.min(at + 1, all.length - 1) : at >= 0 && e.key === 'ArrowLeft' ? Math.max(at - 1, 0) : undefined
  if (to === undefined) return
  e.preventDefault()
  ;(to < 0 ? box : all[to])?.focus()
}

/** A menu opened with the right button or the menu key. Arrows go through it and Escape puts the keyboard back. */
function Context({ x, y, items, close }: { x: number; y: number; items: MenuItem[]; close: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  useFarewell(box)
  const before = useRef(document.activeElement as HTMLElement | null)
  useEffect(() => {
    const el = box.current!, whole = el.parentElement!
    // Kept on the screen.
    el.style.left = `${Math.min(x, whole.clientWidth - el.offsetWidth - 4)}px`
    el.style.top = `${Math.min(y, whole.clientHeight - el.offsetHeight - 4)}px`
    el.querySelector<HTMLElement>('button:not(:disabled)')?.focus()
  }, [x, y])
  const done = () => { close(); before.current?.focus() }
  return (
    <div ref={box} role="menu" className="os-menu" data-own-keys style={{ left: x, top: y }}
      onKeyDown={(e) => {
        const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled)')], at = all.indexOf(e.target as HTMLElement)
        if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); e.stopPropagation(); done() }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); all[(at + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length]?.focus() }
      }}>
      {items.map((item, i) => item === 'line' ? <hr key={i} /> : (
        // The keyboard goes back first, so what is chosen can take it somewhere else.
        <button key={item.label} type="button" role="menuitem" disabled={item.off} onClick={() => { done(); item.run() }}><span>{item.label}</span>{item.hint && <kbd>{item.hint}</kbd>}</button>
      ))}
    </div>
  )
}

function Clock({ hours }: { hours: string }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const tick = setInterval(() => setNow(new Date()), 15_000); return () => clearInterval(tick) }, [])
  return (
    <time className="os-clock">
      <span>{timeOf(now, hours)}</span>
      <span>{now.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}</span>
    </time>
  )
}
