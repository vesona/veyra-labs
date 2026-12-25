/**
 * The Last Hop game. It fills whatever room it is given, takes its colours from the desktop's variables and stops
 * completely while it cannot be seen or another window is in front. It knows nothing of rooms or the server.
 */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { browserScores, type Scores } from '../scores'
import { useFront, useShown, useWindowKeys } from '../useShown'
import { draw, drawFloor, type Colors } from './draw.ts'
import { createEffects } from './effects.ts'
import { coach, type Tool } from './guide.ts'
import { CABLE, DEVICES, FIBER, FOES, HEIGHT, TAP, WAVES, WIDTH } from './level.ts'
import { addCable, addFiber, build, builtAt, call, canBuild, canCable, canCall, index, preview, remove, score, spot, start, step, STEP,
  upgrade, upgradeCost, prefer, type Run } from './sim.ts'
import { createSound } from './sound.ts'
import './lasthop.css'

/** A run in progress stays, paused, while the player steps away from the computer. */
const kept = new Map<string, Run>()
const seed = () => 1 + Math.floor(Math.random() * 1e9)

const TOOLS: { tool: Tool; key: string; name: string; cost: string; tip: string }[] = [
  { tool: 'cable', key: '1', name: 'Cable', cost: `${CABLE.cost}`, tip: `Drag to lay. Carries ${CABLE.rate} packets a second.` },
  { tool: 'fiber', key: '2', name: 'Fiber', cost: `${FIBER.cost}`, tip: `Drag over cable. Carries ${FIBER.rate} packets a second and is harder to cut.` },
  { tool: 'tap', key: '3', name: 'Tap', cost: `${TAP.cost}`, tip: 'Goes on a round socket and sends packets. More dots, more packets.' },
  { tool: 'firewall', key: '4', name: 'Firewall', cost: `${DEVICES.firewall.cost}`, tip: DEVICES.firewall.does },
  { tool: 'scanner', key: '5', name: 'Scanner', cost: `${DEVICES.scanner.cost}`, tip: DEVICES.scanner.does },
  { tool: 'limiter', key: '6', name: 'Limiter', cost: `${DEVICES.limiter.cost}`, tip: DEVICES.limiter.does },
  { tool: 'remove', key: 'X', name: 'Remove', cost: '', tip: 'Takes a device or cable away. Right-click does the same.' },
]

/** Whether the tool in hand can do something on a tile. */
function fits(run: Run, i: number, tool: Tool) {
  if (tool === 'cable') return !!run.cables[i] || canCable(run, i)
  if (tool === 'fiber') return !!run.cables[i]
  if (tool === 'remove') return !!run.cables[i] || !!builtAt(run, i)
  return canBuild(run, tool, i)
}

const LANE_NAMES = { west: 'West', north: 'North', south: 'South' }

/** A wave in words, lane by lane: "West: 3 sniffers, 14 worms". */
function byLane(run: Run, wave: number) {
  const all = preview(run, wave)
  return (['west', 'north', 'south'] as const).flatMap((lane) => {
    const here = all.filter((g) => g.lane === lane).map((g) => (g.count > 1 ? `${g.count} ${FOES[g.foe].many}` : FOES[g.foe].name.toLowerCase()))
    return here.length ? [`${LANE_NAMES[lane]}: ${here.join(', ')}`] : []
  })
}

/** `from` starts somewhere other than the beginning, for trying a late wave. */
export default function LastHop({ id = 'desktop', scores = browserScores, from }: { id?: string; scores?: Scores; from?: () => Run }) {
  const [first] = useState(() => kept.get(id) ?? from?.() ?? start(seed()))
  // The run is changed in place by its rules; the panels are told to look again.
  const [run, setRun] = useState(first)
  const [tool, setTool] = useState<Tool | undefined>('cable')
  const [selected, setSelected] = useState<number>()
  const [paused, setPaused] = useState(first.time > 0)
  const [fast, setFast] = useState(false)
  const [best, setBest] = useState(() => scores.read('lasthop'))
  const [record, setRecord] = useState(false)
  const [sound] = useState(createSound)
  const [quiet, setQuiet] = useState(sound.quiet())
  const [effects] = useState(() => createEffects(matchMedia('(prefers-reduced-motion: reduce)').matches))
  // The panels are read from the run a few times a second, and at once after a move.
  const [, setTick] = useState(0)
  const refresh = useCallback(() => setTick((n) => n + 1), [])

  const root = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const screen = useRef<{ made: string; tile: number; sharp: number; floor: HTMLCanvasElement; colors: Colors } | undefined>(undefined)
  const pointer = useRef<{ over?: number; down?: 'use' | 'remove'; last?: number }>({})
  const shown = useShown(root), front = useFront(root)
  const live = shown && front
  // Put away or behind another window, it pauses. It goes on when the player says so.
  const [wasLive, setWasLive] = useState(live)
  if (wasLive !== live) {
    setWasLive(live)
    if (!live && run.time > 0) setPaused(true)
  }
  useWindowKeys(root)
  // What the loop and the drawing read, without starting them again.
  const now = useRef({ tool, selected, paused, fast })
  useEffect(() => { now.current = { tool, selected, paused, fast } })
  useEffect(() => { kept.set(id, run) }, [id, run])
  useEffect(() => () => sound.close(), [sound])

  const paint = useCallback((ahead = 0) => {
    const s = screen.current, el = canvas.current
    if (!s || !el) return
    const pen = el.getContext('2d')!, shake = effects.shake * s.tile
    pen.setTransform(s.sharp, 0, 0, s.sharp, 0, 0)
    pen.save()
    if (shake) pen.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake)
    const over = pointer.current.over, chosen = now.current.tool
    draw(pen, s.floor, run, { tile: s.tile, tool: chosen, over, selected: now.current.selected, fits: over !== undefined && !!chosen && fits(run, over, chosen) }, s.colors, effects, ahead, performance.now())
    pen.restore()
  }, [effects, run])

  // The canvas is as big as its box, sharp on any screen. The floor is drawn again when size or colours change.
  const layout = useCallback(() => {
    const el = canvas.current, box = field.current
    if (!el || !box || !box.clientWidth) return
    const tile = Math.max(12, Math.floor(Math.min(box.clientWidth / WIDTH, box.clientHeight / HEIGHT)))
    // A desktop's text size zooms its windows, so the canvas needs that many more pixels.
    const sharp = (devicePixelRatio || 1) * ((box as { currentCSSZoom?: number }).currentCSSZoom ?? 1)
    const style = getComputedStyle(el), read = (name: string, otherwise: string) => style.getPropertyValue(name).trim() || otherwise
    const colors: Colors = { floor: read('--field', '#fff'), face: read('--face', '#f7f9f8'), alt: read('--face-alt', '#eaefee'), line: read('--face-line', '#d3dcda'),
      ink: read('--ink-face', '#1a2422'), dim: read('--dim-face', '#5b6a68'), accent: read('--accent', '#2f7f73'), danger: read('--danger', '#b3362b') }
    // Moving a window also lands here, and then nothing has changed.
    const made = `${tile} ${sharp} ${Object.values(colors).join(' ')}`
    if (screen.current?.made === made) return
    el.style.width = `${tile * WIDTH}px`
    el.style.height = `${tile * HEIGHT}px`
    el.width = Math.round(tile * WIDTH * sharp)
    el.height = Math.round(tile * HEIGHT * sharp)
    const floor = document.createElement('canvas')
    floor.width = el.width
    floor.height = el.height
    const pen = floor.getContext('2d')!
    pen.scale(sharp, sharp)
    drawFloor(pen, tile, colors)
    screen.current = { made, tile, sharp, floor, colors }
    paint()
  }, [paint])
  useEffect(() => {
    const size = new ResizeObserver(layout)
    size.observe(field.current!)
    // The desktop changes its colours on an element above the game.
    const theme = new MutationObserver(layout)
    for (let above = root.current!.parentElement; above; above = above.parentElement) theme.observe(above, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-scheme', 'data-accent', 'data-style', 'data-dark'] })
    return () => { size.disconnect(); theme.disconnect() }
  }, [layout])

  // The loop: whole steps of the rules, then one picture. It runs only while the game can be seen and is in front.
  useEffect(() => {
    if (!live) { sound.rest(); return }
    let frame = 0, before = performance.now(), owed = 0, told = 0
    const loop = (time: number) => {
      frame = requestAnimationFrame(loop)
      const passed = Math.min(0.1, (time - before) / 1000)
      before = time
      const r = run, going = !now.current.paused && r.state === 'playing'
      const speed = now.current.fast ? 2 : 1
      if (going) owed += passed * speed
      let ended = false
      while (owed >= STEP) {
        owed -= STEP
        step(r)
        ended ||= r.events.some((e) => e.is === 'won' || e.is === 'lost')
        for (const e of r.events) if (screen.current) { effects.add(e, screen.current.colors); sound.play(e) }
        r.events.length = 0
      }
      if (ended) {
        const points = score(r), old = scores.read('lasthop')
        if (r.state === 'won' && (old === undefined || points > old)) { scores.write('lasthop', points); setBest(points); setRecord(true) }
        refresh()
      }
      if (!now.current.paused) effects.step(passed * speed)
      if (time - told > 150) { told = time; if (going) refresh() }
      paint(going ? owed / STEP : 0)
    }
    frame = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(frame)
  }, [live, run, paint, effects, sound, scores, refresh])

  const act = (i: number, t: Tool) => {
    const r = run
    let done = false
    if (t === 'cable') done = !!r.cables[i] || addCable(r, i)
    else if (t === 'fiber') done = r.cables[i]?.fiber || addFiber(r, i)
    else if (t === 'remove') done = remove(r, i)
    else done = build(r, t, i)
    if (done) sound.place()
    return done
  }

  const tileAt = (e: PointerEvent) => {
    const box = canvas.current!.getBoundingClientRect()
    const x = Math.floor(((e.clientX - box.left) / box.width) * WIDTH), y = Math.floor(((e.clientY - box.top) / box.height) * HEIGHT)
    return x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT ? index(x, y) : undefined
  }

  /** Everything between two places the pointer was seen, one tile at a time, so that a quick drag leaves no gaps. */
  const sweep = (from: number, to: number, t: Tool) => {
    let { x, y } = spot(from)
    const end = spot(to)
    while (x !== end.x || y !== end.y) {
      if (Math.abs(end.x - x) >= Math.abs(end.y - y)) x += Math.sign(end.x - x)
      else y += Math.sign(end.y - y)
      act(index(x, y), t)
    }
  }

  const press = (e: PointerEvent) => {
    sound.wake()
    root.current!.focus({ preventScroll: true })
    const i = tileAt(e)
    if (i === undefined || run.state !== 'playing') return
    const there = builtAt(run, i)
    if (e.button === 2) { pointer.current.down = 'remove'; act(i, 'remove') }
    else if (e.button === 0 && there && tool !== 'remove') setSelected(there.id)
    else if (e.button === 0 && tool) {
      setSelected(undefined)
      canvas.current!.setPointerCapture(e.pointerId)
      pointer.current.down = 'use'
      if (!act(i, tool)) sound.deny()
    } else setSelected(undefined)
    pointer.current.last = i
    refresh()
    paint()
  }
  const move = (e: PointerEvent) => {
    const i = tileAt(e), p = pointer.current
    p.over = i
    if (i !== undefined && p.down && i !== p.last) {
      const t = p.down === 'remove' ? 'remove' : tool
      // Only lines are dragged: one click, one device.
      if (t === 'cable' || t === 'fiber' || t === 'remove') sweep(p.last ?? i, i, t)
      p.last = i
      refresh()
    }
    paint()
  }
  const release = () => { pointer.current.down = undefined }

  const chosen = run.built.find((b) => b.id === selected)
  const pick = (t: Tool) => { setTool(t); setSelected(undefined) }
  const send = () => { sound.wake(); if (call(run)) { setPaused(false); refresh() } }
  const pause = () => { sound.wake(); setPaused((p) => !p) }
  const restart = () => {
    const again = start(seed())
    kept.set(id, again)
    setRun(again)
    effects.clear()
    setPaused(false)
    setRecord(false)
    setSelected(undefined)
    setTool('cable')
    refresh()
    paint()
  }

  const keys = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return
    const key = e.key.toLowerCase(), p = pointer.current
    const found = TOOLS.find((t) => t.key.toLowerCase() === key)
    const arrow = { arrowleft: -1, arrowright: 1, arrowup: -WIDTH, arrowdown: WIDTH }[key]
    if (found) pick(found.tool)
    else if (arrow !== undefined) {
      const from = p.over ?? index(12, 7), to = from + arrow
      if (to >= 0 && to < WIDTH * HEIGHT && (Math.abs(arrow) !== 1 || Math.floor(to / WIDTH) === Math.floor(from / WIDTH))) p.over = to
      paint()
    } else if (key === 'enter' && (e.target as HTMLElement).tagName !== 'BUTTON' && p.over !== undefined) {
      sound.wake()
      const there = builtAt(run, p.over)
      if (there && tool !== 'remove') setSelected(there.id)
      else if (tool && !act(p.over, tool)) sound.deny()
      refresh()
      paint()
    } else if (key === 'n') send()
    else if (key === ' ' && (e.target as HTMLElement).tagName !== 'BUTTON') pause()
    else if (key === 'f') setFast((f) => !f)
    else if (key === 'u' && chosen) { if (upgrade(run, chosen)) sound.place(); refresh() }
    else if (key === 'p' && chosen && chosen.kind !== 'tap') { prefer(chosen); refresh() }
    else if (key === 'escape' && (selected !== undefined || tool)) { if (selected !== undefined) setSelected(undefined); else setTool(undefined) }
    else return
    e.preventDefault()
    e.stopPropagation()
  }

  // Something changed that the loop may not draw, such as a new tool while put away.
  useEffect(() => { paint() })

  const r = run
  const more = r.wave < WAVES.length
  const rest = r.rest === undefined ? undefined : Math.ceil(r.rest)
  const over = r.state !== 'playing'

  return (
    <div ref={root} className="lasthop" tabIndex={0} data-own-keys onKeyDown={keys}>
      <div className="lasthop-top">
        <span className={r.integrity <= 6 ? 'lasthop-low' : ''}>Server <b>{r.integrity}</b></span>
        <span>Credits <b>{Math.floor(r.credits)}</b></span>
        <span>Wave <b>{r.wave}/{WAVES.length}</b></span>
        <span className="lasthop-next">
          {over ? '' : r.coming.length ? 'Wave under way' : more ? <>Next: {byLane(r, r.wave).map((lane) => <span key={lane}>{lane}</span>)}</> : 'Last wave'}
        </span>
        <button type="button" className="lasthop-call" disabled={!canCall(r)} title="Send the next wave now (N). Early waves pay a credit a second." onClick={send}>
          {r.wave === 0 ? 'Start wave' : rest !== undefined && canCall(r) ? `Send now +${rest}` : 'Send now'}
        </button>
        <button type="button" aria-pressed={paused} title="Pause (Space)" onClick={pause}>{paused ? 'Resume' : 'Pause'}</button>
        <button type="button" aria-pressed={fast} title="Twice as fast (F)" onClick={() => setFast(!fast)}>2×</button>
        <button type="button" aria-pressed={!quiet} title="Sound on or off" onClick={() => { sound.wake(); sound.setQuiet(!quiet); setQuiet(!quiet) }}>{quiet ? 'Sound off' : 'Sound on'}</button>
      </div>

      <div ref={field} className="lasthop-field">
        <canvas ref={canvas} role="img" aria-label={`The floor. Server integrity ${r.integrity}, wave ${r.wave} of ${WAVES.length}.`}
          onPointerDown={press} onPointerMove={move} onPointerUp={release} onPointerCancel={release}
          onPointerLeave={() => { pointer.current.over = undefined; paint() }} onContextMenu={(e) => { e.preventDefault(); e.stopPropagation() }} />
        {over && (
          <div className="lasthop-end" role="dialog" aria-label={r.state === 'won' ? 'You held the server' : 'The server is down'}>
            <h3>{r.state === 'won' ? 'You held the server' : 'The server is down'}</h3>
            <p>{r.state === 'won' ? `${r.integrity} of 20 integrity left.` : `It fell in wave ${r.wave} of ${WAVES.length}.`} {r.kills} malware stopped, {r.earned} packets served.</p>
            <p className="lasthop-score">Score <b>{score(r)}</b>{record ? ' · a new best' : best !== undefined && ` · best ${best}`}</p>
            <button type="button" autoFocus onClick={restart}>Play again</button>
          </div>
        )}
        {r.wave > 0 && !over && (
          <p key={r.wave} className="lasthop-banner" aria-hidden>
            <b>{more ? `Wave ${r.wave}` : 'Last wave'}</b> {byLane(r, r.wave - 1).join(' · ')}
          </p>
        )}
        {paused && !over && <p className="lasthop-paused">Paused. You can still build.</p>}
      </div>

      <div className="lasthop-bottom">
        {chosen ? (
          <div className="lasthop-chosen">
            <b>{chosen.kind === 'tap' ? 'Tap' : DEVICES[chosen.kind].name}{chosen.level ? ' II' : ''}</b>
            <button type="button" disabled={!!chosen.level || r.credits < upgradeCost(chosen)} title="Upgrade (U)" onClick={() => { upgrade(r, chosen); sound.place(); refresh() }}>
              {chosen.level ? 'Upgraded' : `Upgrade ${upgradeCost(chosen)}`}
            </button>
            {chosen.kind !== 'tap' && <button type="button" aria-pressed={chosen.first} title="Gets packets before the others (P)" onClick={() => { prefer(chosen); refresh() }}>Packets first</button>}
            <button type="button" onClick={() => { remove(r, index(chosen.x, chosen.y)); setSelected(undefined); refresh() }}>Remove +{Math.floor(chosen.spent * 0.75)}</button>
            <button type="button" title="Esc" onClick={() => setSelected(undefined)}>Done</button>
          </div>
        ) : (
          <div className="lasthop-tools" role="toolbar" aria-label="Build">
            {TOOLS.map((t) => (
              <button key={t.tool} type="button" aria-pressed={tool === t.tool} title={`${t.tip} (${t.key})`} className={t.cost && r.credits < Number(t.cost) ? 'lasthop-dear' : ''} onClick={() => pick(t.tool)}>
                <kbd>{t.key}</kbd>{t.name}{t.cost && <i>{t.cost}</i>}
              </button>
            ))}
          </div>
        )}
        <p className="lasthop-coach" role="status">{coach(r, tool)}</p>
      </div>
    </div>
  )
}
